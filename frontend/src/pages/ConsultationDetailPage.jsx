import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import ScanEvidence from '../components/ScanEvidence';
import RecordAssistant from '../components/RecordAssistant';
import EvidenceReplay from '../components/EvidenceReplay';
import API, { download, errorMessage } from '../services/api';
import { displayDate } from './DashboardPage';

const sourceNames = {
  typed_notes: 'Typed notes',
  voice_transcript: 'Reviewed transcript',
  uploaded_image: 'Uploaded image',
  browser: 'Browser dictation',
  browser_local: 'Offline browser dictation',
  local_whisper: 'Local Whisper',
  windows_dictation: 'Windows offline dictation',
  mixed: 'Mixed capture methods',
  manual: 'Manual entry',
};

function HighlightedText({ text, matches }) {
  if (!text) return null;
  if (!matches?.length) return <>{text}</>;
  const sorted = [...matches].sort((a, b) => a.start - b.start);
  const chars = Array.from(text.trim());
  const parts = [];
  let cursor = 0;
  for (const m of sorted) {
    if (m.start < cursor || m.end > chars.length) continue;
    if (m.start > cursor) parts.push(chars.slice(cursor, m.start).join(''));
    parts.push(<mark key={`${m.start}-${m.end}`} title={m.label}>{chars.slice(m.start, m.end).join('')}</mark>);
    cursor = m.end;
  }
  if (cursor < chars.length) parts.push(chars.slice(cursor).join(''));
  return <>{parts}</>;
}

export default function ConsultationDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [record, setRecord] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setError('');
    setRecord(null);
    API.get(`/consultations/${id}`).then(({ data }) => setRecord(data)).catch(issue => setError(errorMessage(issue)));
  }, [id]);

  async function act(operation) {
    setError('');
    setBusy(true);
    try { await operation(); } catch (issue) { setError(errorMessage(issue)); } finally { setBusy(false); }
  }
  if (!record) return <div className="panel">{error ? <p role="alert">{error}</p> : <p>Loading intake…</p>}</div>;
  const explanation = record.explanation;
  const profile = record.patientProfileSnapshot || {};
  const details = Object.entries(profile).filter(([, value]) => value != null && (!Array.isArray(value) || value.length));
  const profileLabels = { age: 'Age', gender: 'Gender', existingConditions: 'Conditions', allergies: 'Allergies', medications: 'Medications' };
  const typedMatches = explanation.matches.filter(m => m.source === 'typed_notes');
  const voiceMatches = explanation.matches.filter(m => m.source === 'voice_transcript');

  return (
    <div className="stack page">
      <header className="page-heading">
        <Link className="text-link" to="/dashboard">← Overview</Link>
        <h1>{record.title}</h1>
        <p>{displayDate(record.createdAt)}</p>
      </header>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="button-row">
        <button className="button secondary" disabled={busy} onClick={() => act(() => download(API.post('/reports/generate', { consultationId: id }, { responseType: 'blob' }), 'carepulse-intake.pdf'))}><Download size={16} /> Intake PDF</button>
        <button className="button secondary" disabled={busy} onClick={() => act(() => download(API.get(`/consultations/${id}/evidence`, { responseType: 'blob' }), 'carepulse-evidence.json'))}><Download size={16} /> Evidence JSON without notes</button>
        <Link className="button secondary" to="/compare" state={{ left: id }}>Compare intake</Link>
      </div>
      <EvidenceReplay key={id} record={record} />
      <section className="panel stack">
        <div className="section-bar"><h2>Processing summary</h2><span className="badge">{record.aiResponse.engine}</span></div>
        <p>{record.aiResponse.findingsSummary}</p>
        <p className="muted">{record.aiResponse.disclaimer}</p>
        <div className="button-row">{explanation.usedInputs.map(input => <span className="badge" key={input}>{sourceNames[input]}</span>)}</div>
        {explanation.matches.length > 0 && (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Keyword match</th><th>Source</th><th>Matched text</th></tr></thead>
              <tbody>{explanation.matches.map(({ label, source, excerpt }) => <tr key={label + source}><td>{label}</td><td>{sourceNames[source]}</td><td>{excerpt}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
      <RecordAssistant key={id} id={id} hasScan={Boolean(record.imageAnalysis)} />
      <section className="panel stack" id="record-inputs">
        <h2>Original inputs (matched spans highlighted)</h2>
        <div className="two-column">
          <div className="inset stack" id="record-notes">
            <h3>Typed notes</h3>
            <p className="prewrap highlighted-copy">{record.symptomsText ? <HighlightedText text={record.symptomsText} matches={typedMatches} /> : 'No notes entered.'}</p>
          </div>
          <div className="inset stack" id="record-transcript">
            <h3>Reviewed transcript</h3>
            <p className="prewrap highlighted-copy">{record.speechTranscript ? <HighlightedText text={record.speechTranscript} matches={voiceMatches} /> : 'No transcript included.'}</p>
            {record.transcriptSource && <p className="muted">{sourceNames[record.transcriptSource]}</p>}
          </div>
        </div>
        {details.length > 0 && (
          <div>
            <h3>Profile at intake</h3>
            <dl className="facts">{details.map(([key, value]) => <div key={key}><dt>{profileLabels[key]}</dt><dd>{Array.isArray(value) ? value.join(', ') : value}</dd></div>)}</dl>
          </div>
        )}
      </section>
      {record.imageAnalysis && <section className="panel" id="record-scan"><ScanEvidence scan={record.imageAnalysis} /></section>}
      <section className="panel stack">
        <h2>Review timeline</h2>
        {record.reviewNotes.length === 0 ? <p className="muted">No review notes yet.</p> : <ol className="timeline">{record.reviewNotes.map((item, index) => <li key={index}><time>{displayDate(item.createdAt)}</time><p className="prewrap">{item.text}</p></li>)}</ol>}
        <form className="stack" onSubmit={event => {
          event.preventDefault();
          act(async () => {
            const { data } = await API.post(`/consultations/${id}/review-notes`, { text: note });
            setRecord(current => ({ ...current, reviewNotes: [...current.reviewNotes, data] }));
            setNote('');
          });
        }}>
          <label>Add a review note<textarea value={note} onChange={event => setNote(event.target.value)} maxLength={1500} rows={3} disabled={busy} /></label>
          <button className="button fit" disabled={busy || !note.trim()}>Save review note</button>
        </form>
      </section>
      <button className="button danger fit" disabled={busy} onClick={() => {
        if (window.confirm('Delete this intake and its review notes?')) act(async () => { await API.delete(`/consultations/${id}`); navigate('/dashboard'); });
      }}>Delete intake</button>
    </div>
  );
}
