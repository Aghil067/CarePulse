const express = require('express');
const Consultation = require('../models/Consultation');
const PatientProfile = require('../models/PatientProfile');
const { getIsConnected } = require('../config/db');
const fileStore = require('../utils/fileStore');
const { auth } = require('../middleware/auth');
const { findScan, summarize, gateway } = require('./aiRoutes');

const router = express.Router();
const provenanceVersion = 2;

function ownedFilter(id, userId) {
  return { _id: id, userId, provenanceVersion };
}

async function findConsultation(id, userId) {
  const filter = ownedFilter(id, userId);
  if (!getIsConnected()) return fileStore.findOne('consultations', filter);
  return /^[\da-f]{24}$/i.test(id) ? Consultation.findOne(filter).lean() : null;
}

router.use(auth);

router.post('/', gateway(async (req, res) => {
  const userId = req.user.id;
  const { symptomsText = '', speechTranscript = '', scanId, transcriptSource } = req.body;
  if ([symptomsText, speechTranscript].some(value => typeof value !== 'string' || value.length > 8000)) {
    return res.status(422).json({ message: 'Each note or transcript must be at most 8,000 characters.' });
  }
  const scan = scanId ? findScan(scanId, userId) : null;
  if (scanId && !scan) return res.status(404).json({ message: 'Scan not found.' });
  const profile = getIsConnected()
    ? await PatientProfile.findOne({ userId }).lean()
    : fileStore.findOne('patientProfiles', { userId });

  const profileFields = ['age', 'gender', 'existingConditions', 'allergies', 'medications'];
  const patientProfileSnapshot = profile?.verifiedAt
    ? Object.fromEntries(profileFields.filter(key => profile[key] != null).map(key => [key, profile[key]]))
    : {};
  const imageAnalysis = scan ? { ...scan.analysis, scanId: scan._id } : null;
  const summary = await summarize({ patientProfile: patientProfileSnapshot, symptomsText, speechTranscript, imageAnalysis });
  const record = {
    userId,
    provenanceVersion,
    title: scan ? scan.analysis.supportedDomain + ' intake' : 'Symptom intake',
    symptomsText: symptomsText.trim(),
    speechTranscript: speechTranscript.trim(),
    patientProfileSnapshot,
    imageAnalysis,
    aiResponse: { engine: summary.engine, findingsSummary: summary.findingsSummary, disclaimer: summary.disclaimer },
    explanation: summary.explanation,
    reviewNotes: [],
    transcriptSource: speechTranscript.trim() && ['browser', 'browser_local', 'local_whisper', 'windows_dictation', 'mixed', 'manual'].includes(transcriptSource)
      ? transcriptSource : null,
    status: 'completed',
  };
  const consultation = getIsConnected()
    ? await Consultation.create(record)
    : fileStore.insertOne('consultations', record);
  res.status(201).json({ consultation });
}));

router.get('/', gateway(async (req, res) => {
  const query = { userId: req.user.id, provenanceVersion };
  const search = String(req.query.search || '').trim().toLowerCase();
  const requestedLimit = Number.parseInt(req.query.limit, 10);
  const limit = Number.isFinite(requestedLimit) ? Math.max(1, Math.min(requestedLimit, 250)) : 50;
  const records = getIsConnected()
    ? await Consultation.find(query).sort({ createdAt: -1 }).lean()
    : fileStore.find('consultations', query).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json(records.filter(record => !search || [record.title, record.symptomsText, record.speechTranscript]
    .some(value => value?.toLowerCase().includes(search))).slice(0, limit));
}));

router.get('/:id', gateway(async (req, res) => {
  const consultation = await findConsultation(req.params.id, req.user.id);
  if (!consultation) return res.status(404).json({ message: 'Consultation not found in the verified workspace.' });
  res.json(consultation);
}));

router.get('/:id/evidence', gateway(async (req, res) => {
  const record = await findConsultation(req.params.id, req.user.id);
  if (!record) return res.status(404).json({ message: 'Consultation not found.' });
  const scan = record.imageAnalysis;
  // Exclude account IDs, raw notes, excerpts, file bytes, review notes and personal details.
  const manifest = {
    schemaVersion: provenanceVersion,
    processingEngine: record.aiResponse?.engine,
    inputTypes: record.explanation?.usedInputs,
    summaryMethod: record.explanation?.method,
    image: scan ? {
      domain: scan.supportedDomain,
      status: scan.scanStatus,
      dimensions: { width: scan.quality.width, height: scan.quality.height },
      checkpoint: scan.model,
      detectionCount: scan.scanStatus === 'inference_completed' ? scan.detections.length : null,
    } : null,
  };
  res.attachment('carepulse-evidence.json').json(manifest);
}));

router.get('/:id/assistant', gateway(async (req, res) => {
  const record = await findConsultation(req.params.id, req.user.id);
  if (!record) return res.status(404).json({ message: 'Consultation not found.' });
  const scan = record.imageAnalysis;
  const matches = record.explanation?.matches ?? [];
  const topic = req.query.topic;
  const freeQuery = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  let answer;
  let evidence = [];
  if (topic === 'symptoms') {
    answer = matches.length
      ? 'These terms appeared in the intake. Read the original wording to check whether the patient reported, denied, or described them in the past.'
      : 'The English keyword index found no matches in this intake.';
    evidence = matches.map(({ label, source, excerpt }) => ({ label, source, excerpt }));
  } else if (topic === 'scan') {
    answer = scan?.scanStatus === 'inference_completed'
      ? `The detector returned ${scan.detections.length} candidate boxes.`
      : scan ? 'This scan has technical image measurements and OpenCV diagnostic views. Detector inference was unavailable.' : 'This intake has no attached scan.';
    if (scan) evidence = [{ label: scan.supportedDomain, source: 'uploaded_image', excerpt: `${scan.quality.width} × ${scan.quality.height} pixels` }];
  } else if (topic === 'coverage') {
    const inputs = new Set(record.explanation?.usedInputs ?? []);
    const fields = record.explanation?.profileFields ?? [];
    evidence = [
      { label: 'Typed notes', source: 'typed_notes', excerpt: inputs.has('typed_notes') ? 'Included' : 'Missing' },
      { label: 'Reviewed transcript', source: 'voice_transcript', excerpt: inputs.has('voice_transcript') ? 'Included' : 'Missing' },
      { label: 'Scan', source: 'uploaded_image', excerpt: inputs.has('uploaded_image') ? 'Included' : 'Missing' },
      { label: 'Profile snapshot', source: 'profile', excerpt: fields.length ? `${fields.length} fields included` : 'Missing' },
    ];
    answer = 'Review which inputs were present when this intake was processed.';
  } else if (freeQuery) {
    if (/\b(?:scan|image|x-ray|xray|skin|wound|sharp|exposure|pixel|fingerprint|sha)\b/.test(freeQuery)) {
      if (!scan) {
        answer = 'This intake does not have an attached scan.';
      } else {
        const sharpness = scan.assessment?.sharpnessLabel ? ` Quality: ${scan.assessment.sharpnessLabel}, ${scan.assessment.exposureLabel}.` : '';
        answer = `${scan.supportedDomain} scan (${scan.quality.width} × ${scan.quality.height} px, SHA-256 ${scan.sha256.slice(0, 12)}…).${sharpness} ${scan.scanStatus === 'inference_completed' ? `Detector returned ${scan.detections.length} boxes.` : 'Processed with OpenCV technical measurements.'}`;
        evidence = [{ label: scan.supportedDomain, source: 'uploaded_image', excerpt: `${scan.quality.width} × ${scan.quality.height} px` }];
      }
    } else if (/\b(?:profile|age|allerg|condition|medication|gender|history)\b/.test(freeQuery)) {
      const snap = record.patientProfileSnapshot || {};
      const entries = Object.entries(snap).filter(([, v]) => v != null && (!Array.isArray(v) || v.length));
      if (!entries.length) {
        answer = 'No verified profile snapshot fields were saved at the time of this intake.';
      } else {
        answer = `Profile snapshot at intake: ${entries.map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ')}.`;
        evidence = entries.map(([k, v]) => ({ label: k, source: 'profile', excerpt: Array.isArray(v) ? v.join(', ') : String(v) }));
      }
    } else if (/\b(?:note|review|timeline|doctor|clinician)\b/.test(freeQuery)) {
      const notes = record.reviewNotes || [];
      answer = notes.length
        ? `There ${notes.length === 1 ? 'is 1 review note' : `are ${notes.length} review notes`}. Latest: "${notes[notes.length - 1].text}"`
        : 'No clinician or reviewer notes have been added to this intake yet.';
      if (record.symptomsText) evidence.push({ label: 'Typed notes', source: 'typed_notes', excerpt: record.symptomsText.slice(0, 90) });
    } else {
      const terms = [...new Set(matches.map(m => m.label))];
      answer = `${record.aiResponse?.findingsSummary || 'Summary recorded.'} ${terms.length ? `Matched terms: ${terms.join(', ')}.` : ''}`.trim();
      evidence = matches.map(({ label, source, excerpt }) => ({ label, source, excerpt }));
      if (!evidence.length && record.symptomsText) {
        evidence.push({ label: 'Typed notes', source: 'typed_notes', excerpt: record.symptomsText.slice(0, 90) });
      }
      if (!evidence.length && record.speechTranscript) {
        evidence.push({ label: 'Reviewed transcript', source: 'voice_transcript', excerpt: record.speechTranscript.slice(0, 90) });
      }
    }
  } else {
    return res.status(422).json({ message: 'Choose a question or type a query about this intake.' });
  }
  res.set('Cache-Control', 'private, no-store').json({ answer, evidence });
}));

router.post('/:id/replay', gateway(async (req, res) => {
  const record = await findConsultation(req.params.id, req.user.id);
  if (!record) return res.status(404).json({ message: 'Consultation not found.' });

  const inputs = {
    typed_notes: ['symptomsText', record.symptomsText],
    voice_transcript: ['speechTranscript', record.speechTranscript],
    uploaded_image: ['imageAnalysis', record.imageAnalysis],
  };
  const available = Object.keys(inputs).filter(source => Boolean(inputs[source][1]));
  const requested = req.body?.sources;
  if (!Array.isArray(requested) || !requested.length || requested.length > available.length ||
      new Set(requested).size !== requested.length || requested.some(source => !available.includes(source))) {
    return res.status(422).json({ message: 'Select at least one available source from this intake.' });
  }

  const payload = sources => Object.fromEntries(sources.map(source => inputs[source]));
  const baseline = await summarize(payload(available));
  const replay = requested.length === available.length ? baseline : await summarize(payload(requested));
  const remaining = new Set(replay.extractedSymptoms);
  const seen = new Set(baseline.extractedSymptoms);
  res.set('Cache-Control', 'private, no-store').json({
    baseline: baseline.findingsSummary,
    replay: replay.findingsSummary,
    matches: replay.explanation.matches,
    removed: baseline.extractedSymptoms.filter(label => !remaining.has(label)),
    retained: replay.extractedSymptoms.filter(label => seen.has(label)),
    scanIncluded: requested.includes('uploaded_image'),
  });
}));

router.post('/:id/review-notes', gateway(async (req, res) => {
  const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 1500) return res.status(422).json({ message: 'Enter a review note of 1–1,500 characters.' });
  const note = { text, createdAt: new Date().toISOString() };
  const record = await findConsultation(req.params.id, req.user.id);
  if (!record) return res.status(404).json({ message: 'Consultation not found.' });
  const filter = ownedFilter(req.params.id, req.user.id);
  if (getIsConnected()) {
    await Consultation.updateOne(filter, { $push: { reviewNotes: note } });
  } else {
    const current = fileStore.findOne('consultations', filter);
    fileStore.updateOne('consultations', filter, { reviewNotes: [...current.reviewNotes, note] });
  }
  res.status(201).json(note);
}));

router.delete('/:id', gateway(async (req, res) => {
  const record = await findConsultation(req.params.id, req.user.id);
  if (!record) return res.status(404).json({ message: 'Consultation not found.' });
  const filter = ownedFilter(req.params.id, req.user.id);
  if (getIsConnected()) await Consultation.deleteOne(filter);
  else fileStore.deleteOne('consultations', filter);
  res.sendStatus(204);
}));

module.exports = router;
module.exports.findConsultation = findConsultation;
