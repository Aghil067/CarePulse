import { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, AudioLines, FileScan, Fingerprint, Layers3, Plus, Search } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import API, { errorMessage } from '../services/api';

export function displayDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export default function DashboardPage() {
  const { user } = useContext(AuthContext);
  const [records, setRecords] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    API.get('/consultations', { params: { limit: 250 } })
      .then(({ data }) => setRecords(data)).catch(issue => setError(errorMessage(issue)));
  }, []);

  const stats = [
    ['Intakes', records?.length, Layers3],
    ['With uploaded images', records?.filter(item => item.imageAnalysis).length, FileScan],
    ['With reviewed transcripts', records?.filter(item => item.speechTranscript).length, AudioLines],
  ];
  const filtered = records?.filter(item => [item.title, item.symptomsText, item.speechTranscript].some(text => text?.toLowerCase().includes(query.trim().toLowerCase())));
  return (
    <div className="stack page">
      <section className="overview-hero">
        <div><h1>Welcome, {user.name.split(' ')[0]}</h1><p>Start a multimodal intake or review the evidence behind a saved record.</p></div>
        <Link className="button" to="/new-consultation"><Plus size={18} /> New intake</Link>
      </section>
      {error && <p className="notice error" role="alert">{error}</p>}
      <section className="panel section-bar">
        <div><h2><Fingerprint size={21} /> Evidence Replay</h2><p>Switch off an input and see which terms still appear in the summary.</p></div>
        <Link className="button secondary" to={records?.length ? `/consultation/${records[0]._id}` : '/new-consultation'}>{records?.length ? 'Replay latest intake' : 'Start an intake'} <ArrowRight size={16} /></Link>
      </section>
      <section className="metric-grid" aria-label="Saved intake counts">
        {stats.map(([label, value, Icon]) => <article className="panel metric" key={label}><Icon size={18} /><strong>{value ?? '—'}</strong><span>{label}</span></article>)}
      </section>
      <section className="panel stack">
        <div className="section-bar"><div><h2>Intake history</h2><p>Showing up to 250 of your latest saved intakes.</p></div>
          <label className="search"><Search size={17} /><input aria-label="Search intakes" placeholder="Search intake notes" value={query} onChange={event => setQuery(event.target.value)} /></label>
        </div>
        {!records && !error && <p>Loading your records…</p>}
        {filtered?.length === 0 && <div className="empty">{query ? 'No records match that search.' : 'Your saved intakes will appear here.'}</div>}
        {filtered?.length > 0 && <ul className="record-list">{filtered.map(record => <li key={record._id}><Link to={`/consultation/${record._id}`}><div><strong>{record.title}</strong><span>{displayDate(record.createdAt)}</span></div><ArrowRight size={18} /></Link></li>)}</ul>}
      </section>
    </div>
  );
}
