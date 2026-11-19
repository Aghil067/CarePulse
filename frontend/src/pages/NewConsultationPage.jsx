import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AudioRecorder from '../components/AudioRecorder';
import { analyzeScan, domains } from '../components/ScanEvidence';
import API, { errorMessage } from '../services/api';

export default function NewConsultationPage() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const [scan, setScan] = useState(state?.scan);
  const [image, setImage] = useState(null);
  const [domain, setDomain] = useState(domains[0]);
  const [transcript, setTranscript] = useState(state?.transcript);
  const [text, setText] = useState('');
  const [showVoice, setShowVoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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

  return <div className="stack page">
    <header className="page-heading"><h1>New intake</h1><p>Save typed notes, a reviewed voice transcript, or a processed image in one record.</p></header>
    <form className="panel stack" onSubmit={submit}>
      <label>Typed notes<textarea placeholder="Describe your observations in your own words" value={text} onChange={event => setText(event.target.value)} rows={6} maxLength={8000} disabled={busy} /></label>
      <div className="two-column">
        <section className="inset stack"><h2>Voice transcript</h2>{transcript ? <><p className="prewrap">{transcript.text}</p><button type="button" className="button secondary fit" onClick={() => setTranscript(null)} disabled={busy}>Remove transcript</button></> : <p className="muted">Optional</p>}
          <button className="button secondary fit" type="button" onClick={() => setShowVoice(value => !value)} disabled={busy}>{showVoice ? 'Close voice capture' : 'Open voice capture'}</button>
        </section>
        <section className="inset stack"><h2>Image evidence</h2>
          {scan ? <><p>{scan.supportedDomain}</p><button type="button" className="button secondary fit" onClick={() => { setScan(null); setImage(null); }} disabled={busy}>Remove scan</button></> : <>
            <label>Image category<select disabled={busy} value={domain} onChange={event => setDomain(event.target.value)}>{domains.map(value => <option key={value}>{value}</option>)}</select></label>
            <label>JPEG or PNG image (optional)<input type="file" accept="image/jpeg,image/png" disabled={busy} onChange={event => setImage(event.target.files[0] || null)} /></label>
          </>}
        </section>
      </div>
      {showVoice && <AudioRecorder onTranscriptApproved={(value, source) => { setTranscript({ text: value, source }); setShowVoice(false); }} />}
      <p className="muted">A profile you have saved is included with this record. <Link className="text-link" to="/patient-profile">Review profile</Link></p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button fit" disabled={busy || !(text.trim() || transcript || scan || image)}>{busy ? 'Saving intake…' : 'Process and save intake'}</button>
    </form>
  </div>;
}
