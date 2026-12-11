const express = require('express');
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const { mkdir, writeFile, unlink } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { auth } = require('../middleware/auth');
const fileStore = require('../utils/fileStore');
const Consultation = require('../models/Consultation');
const PatientProfile = require('../models/PatientProfile');
const { getIsConnected } = require('../config/db');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const scanDirectory = path.resolve(process.env.CAREPULSE_DATA_DIR || path.join(__dirname, '../../data'), 'scans');
const python = axios.create({
  baseURL: process.env.PYTHON_AI_SERVICE_URL || 'http://127.0.0.1:8000',
  timeout: 120000
});

function gateway(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res);
    } catch (error) {
      if (!axios.isAxiosError(error)) return next(error);
      const status = [400, 413, 422, 503].includes(error.response?.status) ? error.response.status : 503;
      const detail = error.response?.data?.detail;
      res.status(status).json({
        message: typeof detail === 'string' ? detail : 'The processing service is unavailable. Please try again.'
      });
    }
  };
}

function audioOrImage(req) {
  const form = new FormData();
  form.append('file', req.file.buffer, { filename: req.file.originalname, contentType: req.file.mimetype });
  return form;
}

function findScan(id, userId) {
  return fileStore.findOne('scanEvidence', { _id: id, userId });
}

async function summarize(data) {
  const response = await python.post('/multimodal-assistant', data);
  return response.data;
}

router.get('/status', auth, gateway(async (req, res) => {
  const response = await python.get('/health', { timeout: 3500 });
  res.json(response.data);
}));

router.post('/image-analysis', auth, upload.single('image'), gateway(async (req, res) => {
  const bytes = req.file?.buffer;
  const png = bytes?.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpg = bytes?.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  if (!png && !jpg) return res.status(422).json({ message: 'Upload a valid JPEG or PNG image.' });

  const form = audioOrImage(req);
  form.append('domain', req.body.domain || 'Chest X-Ray');
  const response = await python.post('/analyze-image', form, { headers: form.getHeaders() });
  const id = randomUUID();
  const filename = path.join(scanDirectory, id);
  await mkdir(scanDirectory, { recursive: true });
  await writeFile(filename, bytes, { flag: 'wx' });
  try {
    fileStore.insertOne('scanEvidence', {
      _id: id, userId: req.user.id, mimeType: png ? 'image/png' : 'image/jpeg', analysis: response.data
    });
  } catch (error) {
    await unlink(filename);
    throw error;
  }
  res.status(201).json({ ...response.data, scanId: id });
}));

router.get('/scans/:id', auth, (req, res) => {
  const scan = findScan(req.params.id, req.user.id);
  if (!scan) return res.status(404).json({ message: 'Scan not found.' });
  res.set('Cache-Control', 'private, no-store');
  res.type(scan.mimeType).sendFile(path.join(scanDirectory, scan._id));
});

router.post('/speech-to-text', auth, upload.single('audio'), gateway(async (req, res) => {
  if (!req.file) return res.status(422).json({ message: 'An audio recording is required.' });
  const form = audioOrImage(req);
  if (req.body.language) form.append('language', req.body.language);
  const response = await python.post('/speech-to-text', form, { headers: form.getHeaders() });
  res.json(response.data);
}));

router.post('/health-assistant', auth, gateway(async (req, res) => {
  const { symptomsText = '', speechTranscript = '', scanId } = req.body;
  const imageAnalysis = scanId ? findScan(scanId, req.user.id)?.analysis : null;
  if (scanId && !imageAnalysis) return res.status(404).json({ message: 'Scan not found.' });
  res.json(await summarize({ symptomsText, speechTranscript, imageAnalysis }));
}));

router.post('/voice-chat', auth, gateway(async (req, res) => {
  const userId = req.user.id;
  const { message = '', language = 'en', history = [] } = req.body || {};
  const profile = getIsConnected()
    ? await PatientProfile.findOne({ userId }).lean()
    : fileStore.findOne('patientProfiles', { userId });
  const profileFields = ['fullName', 'age', 'gender', 'bloodGroup', 'existingConditions', 'allergies', 'medications'];
  const patientProfile = profile?.verifiedAt
    ? Object.fromEntries(profileFields.filter(key => profile[key] != null).map(key => [key, profile[key]]))
    : { fullName: req.user.name || '' };

  const records = getIsConnected()
    ? await Consultation.find({ userId, provenanceVersion: 2 }).sort({ createdAt: -1 }).limit(5).lean()
    : fileStore.find('consultations', { userId, provenanceVersion: 2 })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 5);

  const recentConsultations = records.map(item => ({
    id: item._id,
    title: item.title,
    createdAt: item.createdAt,
    extractedSymptoms: [...new Set((item.explanation?.matches || []).map(match => match.label))],
    imageAnalysis: item.imageAnalysis || null,
  }));

  const safeHistory = Array.isArray(history) ? history.slice(-16) : [];
  const response = await python.post('/voice-chat', {
    message: typeof message === 'string' ? message.slice(0, 2000) : '',
    language,
    history: safeHistory,
    patientProfile,
    recentConsultations,
  });
  res.json(response.data);
}));

router.post('/voice-tts', auth, gateway(async (req, res) => {
  const { text = '', gender = 'Female', rate = 0 } = req.body || {};
  const response = await python.post('/voice-tts', { text, gender, rate }, { responseType: 'arraybuffer' });
  res.set('Cache-Control', 'private, no-store');
  res.type('audio/wav').send(Buffer.from(response.data));
}));

module.exports = router;
module.exports.findScan = findScan;
module.exports.summarize = summarize;
module.exports.gateway = gateway;
