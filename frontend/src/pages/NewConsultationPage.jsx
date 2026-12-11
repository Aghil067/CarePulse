import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ClipboardPlus, UploadCloud } from 'lucide-react';
import AudioRecorder from '../components/AudioRecorder';
import { analyzeScan, domains } from '../components/ScanEvidence';
import API, { errorMessage } from '../services/api';

const liveKeywordRules = [
  ['Cough', /\b(?:cough|coughing)\b/i],
  ['Fever', /\b(?:fever|feverish|chills)\b/i],
  ['Chest discomfort', /\bchest (?:pain|tightness|discomfort)\b/i],
  ['Breathing difficulty', /\b(?:shortness of breath|difficulty breathing|breathlessness)\b/i],
  ['Fatigue', /\b(?:fatigue|tiredness|tired)\b/i],
  ['Headache', /\b(?:headache|migraine)\b/i],
  ['Skin concern', /\b(?:rash|itching|skin lesion)\b/i],
];

export default function NewConsultationPage() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const [scan, setScan] = useState(state?.scan);
  const [image, setImage] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [domain, setDomain] = useState(domains[0]);
  const [transcript, setTranscript] = useState(state?.transcript);
  const [text, setText] = useState('');
  const [showVoice, setShowVoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!image) { setImagePreview(''); return; }
    const url = URL.createObjectURL(image);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const combinedText = `${text} ${transcript?.text || ''}`;
  const previewMatches = liveKeywordRules.filter(([, regex]) => regex.test(combinedText)).map(([label]) => label);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const processedScan = scan || (image ? await analyzeScan(image, domain) : null);
      if (processedScan) setScan(processedScan);
      const { data } = await API.post('/consultations', {
        symptomsText: text, speechTranscript: transcript?.text, transcriptSource: transcript?.source, scanId: processedScan?.scanId,
      });
      navigate(`/consultation/${data.consultation._id}`);
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack page">
      <header className="overview-hero">
        <div>
          <h1>New multimodal intake</h1>
          <p>Combine typed notes, a reviewed voice transcript, and a processed scan image into one auditable record.</p>
        </div>
        <ClipboardPlus size={36} aria-hidden="true" />
      </header>

      <form className="panel stack" onSubmit={submit}>
        <label>
          Typed notes
          <textarea
            placeholder="Describe observations, symptom duration, and context in your own words…"
            value={text}
            onChange={event => setText(event.target.value)}
            rows={5}
            maxLength={8000}
            disabled={busy}
          />
        </label>

        {previewMatches.length > 0 && (
          <div className="button-row">
            <span className="muted">Live keyword preview:</span>
            {previewMatches.map(label => <span className="badge" key={label}>{label}</span>)}
          </div>
        )}

        <div className="two-column">
          <section className="inset stack">
            <h2>Voice transcript</h2>
            {transcript ? (
              <>
                <p className="prewrap">{transcript.text}</p>
                <button type="button" className="button secondary fit" onClick={() => setTranscript(null)} disabled={busy}>Remove transcript</button>
              </>
            ) : (
              <p className="muted">Optional — record here or bring a conversation from Voice AI.</p>
            )}
            <div className="button-row">
              <button className="button secondary fit" type="button" onClick={() => setShowVoice(value => !value)} disabled={busy}>
                {showVoice ? 'Close inline recorder' : 'Open inline voice capture'}
              </button>
              <Link className="text-link" to="/voice-input">Open Voice AI studio</Link>
            </div>
          </section>

          <section className="inset stack">
            <h2>Image evidence</h2>
            {scan ? (
              <>
                <p><strong>{scan.supportedDomain}</strong> · {scan.quality.width} × {scan.quality.height} px</p>
                <button type="button" className="button secondary fit" onClick={() => { setScan(null); setImage(null); }} disabled={busy}>Remove scan</button>
              </>
            ) : (
              <>
                <label>
                  Image category
                  <select disabled={busy} value={domain} onChange={event => setDomain(event.target.value)}>
                    {domains.map(value => <option key={value}>{value}</option>)}
                  </select>
                </label>
                <label className="dropzone">
                  <UploadCloud size={18} />
                  <span>{image ? `${image.name} (${Math.round(image.size / 1024)} KB)` : 'Optional JPEG or PNG scan'}</span>
                  <input type="file" accept="image/jpeg,image/png" disabled={busy} onChange={event => setImage(event.target.files[0] || null)} />
                </label>
                {imagePreview && <img src={imagePreview} alt="Selected scan preview" className="intake-preview-img" />}
              </>
            )}
          </section>
        </div>

        {showVoice && <AudioRecorder onTranscriptApproved={(value, source) => { setTranscript({ text: value, source }); setShowVoice(false); }} />}
        <p className="muted">Your verified profile snapshot is attached automatically at save time. <Link className="text-link" to="/patient-profile">Review profile</Link></p>
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="button fit" disabled={busy || !(text.trim() || transcript || scan || image)}>
          {busy ? 'Processing & saving intake…' : 'Process and save intake'}
        </button>
      </form>
    </div>
  );
}
