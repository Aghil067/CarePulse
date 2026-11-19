import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import API, { errorMessage } from '../services/api';
import { displayDate } from './DashboardPage';

const sources = { typed_notes: 'Typed notes', voice_transcript: 'Reviewed transcript', uploaded_image: 'Image' };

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
  const rows = [
    ['Intake date', item => displayDate(item.createdAt)],
    ['Inputs', item => item.explanation.usedInputs.map(input => sources[input]).join(', ')],
    ['Matched terms', item => keywords(item).join(', ') || 'None matched'],
    ['Image category', item => item.imageAnalysis?.supportedDomain || 'No image'],
    ['Image dimensions', item => item.imageAnalysis ? `${item.imageAnalysis.quality.width} × ${item.imageAnalysis.quality.height} px` : '—'],
    ['Candidate boxes', item => item.imageAnalysis?.scanStatus === 'inference_completed' ? item.imageAnalysis.detections.length : 'Inference unavailable'],
    ['Review notes', item => item.reviewNotes.length],
  ];

  return <div className="stack page">
    <header className="page-heading"><h1>Compare records</h1><p>Review which inputs changed between two saved intakes and check whether the same image was uploaded.</p></header>
    {error && <p className="notice error" role="alert">{error}</p>}
    {!records && !error && <p>Loading intake history…</p>}
    {records && records.length < 2 && <section className="panel stack"><p>Save at least two intakes to compare them.</p><Link className="button fit" to="/new-consultation">New intake</Link></section>}
    {records?.length >= 2 && <section className="panel stack">
      <div className="two-column">
        {[[left, setLeft, right, 'First intake'], [right, setRight, left, 'Second intake']].map(([value, setter, other, label]) =>
          <label key={label}>{label}<select value={value} onChange={event => setter(event.target.value)}>{records.filter(item => item._id !== other).map(item => <option value={item._id} key={item._id}>{item.title} · {displayDate(item.createdAt)}</option>)}</select></label>)}
      </div>
      {a && b && <><div className="table-scroll"><table><thead><tr><th>Evidence</th><th><Link className="text-link" to={`/consultation/${a._id}`}>First intake</Link></th><th><Link className="text-link" to={`/consultation/${b._id}`}>Second intake</Link></th></tr></thead>
        <tbody>{rows.map(([label, render]) => <tr key={label}><th scope="row">{label}</th><td>{render(a)}</td><td>{render(b)}</td></tr>)}</tbody></table></div>
        {sameUpload && <p className="notice">Both records use identical image bytes. Their SHA-256 fingerprints match.</p>}</>}
    </section>}
  </div>;
}
