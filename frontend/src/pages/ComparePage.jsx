import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { GitCompareArrows } from 'lucide-react';
import API, { errorMessage } from '../services/api';
import { displayDate } from './DashboardPage';

const sources = { typed_notes: 'Typed notes', voice_transcript: 'Reviewed transcript', uploaded_image: 'Image' };

function ScanThumb({ scan, label }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!scan?.scanId) { setSrc(''); return; }
    const controller = new AbortController();
    let localUrl = '';
    API.get(`/ai/scans/${scan.scanId}`, { responseType: 'blob', signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        localUrl = URL.createObjectURL(data);
        setSrc(localUrl);
      })
      .catch(() => {});
    return () => {
      controller.abort();
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [scan?.scanId]);

  return (
    <div className="inset stack">
      <strong>{label} · {scan ? scan.supportedDomain : 'No image'}</strong>
      <div className="compare-thumb">
        {src ? <img src={src} alt={`${label} scan`} /> : <span className="muted">{scan ? 'Loading preview…' : 'No scan attached'}</span>}
      </div>
      {scan && <code className="fingerprint" style={{ fontSize: '.75rem' }}>SHA-256: {scan.sha256.slice(0, 20)}…</code>}
    </div>
  );
}

export default function ComparePage() {
  const { state } = useLocation();
  const [records, setRecords] = useState(null);
  const [left, setLeft] = useState(state?.left || '');
  const [right, setRight] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    API.get('/consultations', { params: { limit: 250 } }).then(({ data }) => {
      setRecords(data);
      const first = data.find(item => item._id === state?.left) || data[0];
      setLeft(first?._id || '');
      setRight(data.find(item => item._id !== first?._id)?._id || '');
    }).catch(issue => setError(errorMessage(issue)));
  }, [state?.left]);

  const a = records?.find(item => item._id === left);
  const b = records?.find(item => item._id === right);
  const sameUpload = a?.imageAnalysis?.sha256 && a.imageAnalysis.sha256 === b?.imageAnalysis?.sha256;
  const keywords = item => [...new Set(item.explanation.matches.map(match => match.label))];
  const aTerms = a ? keywords(a) : [];
  const bTerms = b ? keywords(b) : [];
  const shared = aTerms.filter(t => bTerms.includes(t));
  const onlyA = aTerms.filter(t => !bTerms.includes(t));
  const onlyB = bTerms.filter(t => !aTerms.includes(t));

  const rows = [
    ['Intake date', item => displayDate(item.createdAt)],
    ['Inputs', item => item.explanation.usedInputs.map(input => sources[input]).join(', ')],
    ['Matched terms', item => keywords(item).join(', ') || 'None matched'],
    ['Image category', item => item.imageAnalysis?.supportedDomain || 'No image'],
    ['Image dimensions', item => item.imageAnalysis ? `${item.imageAnalysis.quality.width} × ${item.imageAnalysis.quality.height} px` : '—'],
    ['Sharpness / Edge var', item => item.imageAnalysis ? `${item.imageAnalysis.quality.laplacianVariance}${item.imageAnalysis.assessment?.sharpnessLabel ? ` (${item.imageAnalysis.assessment.sharpnessLabel})` : ''}` : '—'],
    ['Candidate boxes', item => item.imageAnalysis?.scanStatus === 'inference_completed' ? item.imageAnalysis.detections.length : 'OpenCV only'],
    ['Review notes', item => item.reviewNotes.length],
  ];

  return (
    <div className="stack page">
      <header className="overview-hero">
        <div>
          <h1>Compare records</h1>
          <p>Side-by-side comparison of modality inputs, symptom diffs, and SHA-256 image fingerprints.</p>
        </div>
        <GitCompareArrows size={36} aria-hidden="true" />
      </header>
      {error && <p className="notice error" role="alert">{error}</p>}
      {!records && !error && <p>Loading intake history…</p>}
      {records && records.length < 2 && (
        <section className="panel stack">
          <p>Save at least two intakes to compare them side by side.</p>
          <Link className="button fit" to="/new-consultation">New intake</Link>
        </section>
      )}
      {records?.length >= 2 && (
        <section className="panel stack">
          <div className="two-column">
            {[[left, setLeft, right, 'First intake'], [right, setRight, left, 'Second intake']].map(([value, setter, other, label]) => (
              <label key={label}>
                {label}
                <select value={value} onChange={event => setter(event.target.value)}>
                  {records.filter(item => item._id !== other).map(item => (
                    <option value={item._id} key={item._id}>{item.title} · {displayDate(item.createdAt)}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {a && b && (
            <>
              {(a.imageAnalysis || b.imageAnalysis) && (
                <div className="two-column">
                  <ScanThumb scan={a.imageAnalysis} label="First intake" />
                  <ScanThumb scan={b.imageAnalysis} label="Second intake" />
                </div>
              )}

              {(shared.length > 0 || onlyA.length > 0 || onlyB.length > 0) && (
                <div className="inset stack">
                  <h3>Symptom Term Diff</h3>
                  <div className="button-row">
                    {shared.map(t => <span key={`s-${t}`} className="badge">Shared: {t}</span>)}
                    {onlyA.map(t => <span key={`a-${t}`} className="badge badge-caution">Only First: {t}</span>)}
                    {onlyB.map(t => <span key={`b-${t}`} className="badge badge-urgent">Only Second: {t}</span>)}
                  </div>
                </div>
              )}

              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Evidence</th>
                      <th><Link className="text-link" to={`/consultation/${a._id}`}>First intake</Link></th>
                      <th><Link className="text-link" to={`/consultation/${b._id}`}>Second intake</Link></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([label, render]) => (
                      <tr key={label}><th scope="row">{label}</th><td>{render(a)}</td><td>{render(b)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {sameUpload && <p className="notice">Both records use identical image bytes. Their SHA-256 fingerprints match.</p>}
            </>
          )}
        </section>
      )}
    </div>
  );
}
