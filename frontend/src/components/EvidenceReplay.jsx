import { useEffect, useRef, useState } from 'react';
import { ArrowDown, AudioLines, CircuitBoard, FileImage, FileText, Fingerprint, Play, RotateCcw } from 'lucide-react';
import API, { errorMessage } from '../services/api';
import './evidenceReplay.css';

const sources = [
  { id: 'typed_notes', field: 'symptomsText', label: 'Typed notes', icon: FileText },
  { id: 'voice_transcript', field: 'speechTranscript', label: 'Reviewed transcript', icon: AudioLines },
  { id: 'uploaded_image', field: 'imageAnalysis', label: 'Image evidence', icon: FileImage },
];

function Witness({ match, record }) {
  const source = sources.find(item => item.id === match.source);
  const value = Array.from(record[source.field].trim());
  const prefix = value.slice(Math.max(0, match.start - 88), match.start).join('');
  const suffix = value.slice(match.end, match.end + 120).join('');
  return <details className="replay-witness">
    <summary><strong>{match.label}</strong><span>{source.label}</span></summary>
    <p className="prewrap">{match.start > 88 ? '…' : ''}{prefix}<mark>{match.excerpt}</mark>{suffix}{value.length > match.end + 120 ? '…' : ''}</p>
  </details>;
}

export default function EvidenceReplay({ record }) {
  const available = sources.filter(source => record[source.field]);
  const all = available.map(source => source.id);
  const [selected, setSelected] = useState(all);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef(null);

  useEffect(() => () => request.current?.abort(), []);

  function choose(next) {
    setSelected(next);
    setResult(null);
    setError('');
  }

  async function replay() {
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const { data } = await API.post(`/consultations/${record._id}/replay`, { sources: selected }, { signal: controller.signal });
      setResult(data);
    } catch (issue) {
      if (!controller.signal.aborted) setError(errorMessage(issue));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return <section className="replay" id="evidence-replay" aria-labelledby="replay-heading">
    <div className="replay-header">
      <div><h2 id="replay-heading">Evidence Replay</h2><p>Switch inputs off and rerun the intake to see exactly what changes.</p></div>
      <Fingerprint size={46} aria-hidden="true" />
    </div>
    <fieldset className="replay-sources" disabled={loading}>
      <legend>Inputs for this replay</legend>
      {sources.map(({ id, field, label, icon: Icon }) => <label key={id} className="replay-source" data-selected={selected.includes(id)}>
        <Icon size={20} aria-hidden="true" /><strong>{label}</strong>
        {record[field] ? <input type="checkbox" checked={selected.includes(id)} onChange={event => choose(event.target.checked ? [...selected, id] : selected.filter(item => item !== id))} /> : <span className="replay-missing">Unavailable</span>}
      </label>)}
    </fieldset>
    <div className="replay-controls">
      <span><CircuitBoard size={18} /> {selected.length} of {all.length} available inputs</span>
      <button type="button" className="replay-reset" disabled={loading || selected.length === all.length} onClick={() => choose(all)}><RotateCcw size={15} /> Reset</button>
      <button type="button" className="button replay-run" disabled={loading || !selected.length} onClick={replay}><Play size={16} /> {loading ? 'Replaying…' : 'Run replay'}</button>
    </div>
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className="replay-results" aria-live="polite">
      {!result ? <p className="replay-caption">Replay uses the current keyword engine and leaves the saved intake untouched.</p> : <>
        <div className="replay-compare">
          <article><h3>All available inputs</h3><p>{result.baseline}</p></article>
          <article><h3>Selected inputs</h3><p>{result.replay}</p></article>
        </div>
        <div className="replay-delta">
          <span><ArrowDown size={16} /> {result.removed.length ? `Disappeared: ${result.removed.join(', ')}` : 'No keyword mentions disappeared'}</span>
          {result.retained.length > 0 && <span>Still present: {result.retained.join(', ')}</span>}
          {record.imageAnalysis && !result.scanIncluded && <span>Scan evidence omitted</span>}
        </div>
        <div className="replay-witnesses">
          <h3>Trace a mention to its source</h3>
          {result.matches.length ? result.matches.map(match => <Witness key={`${match.source}-${match.label}`} match={match} record={record} />) : <p>No English keyword matches in the selected inputs.</p>}
        </div>
        <p className="replay-caption">Keyword matches may include negated or past mentions. Replay checks what the summary used.</p>
      </>}
    </div>
  </section>;
}
