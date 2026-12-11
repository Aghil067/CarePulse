import { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, AudioLines, ClipboardPlus, FileScan, Fingerprint,
  GitCompareArrows, Layers3, Plus, Search,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AuthContext } from '../context/AuthContext';
import API, { errorMessage } from '../services/api';

export function displayDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

const sourceBadge = { typed_notes: 'Notes', voice_transcript: 'Voice', uploaded_image: 'Scan' };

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
    ['Saved intakes', records?.length, Layers3],
    ['With scan evidence', records?.filter(item => item.imageAnalysis).length, FileScan],
    ['With voice transcripts', records?.filter(item => item.speechTranscript).length, AudioLines],
  ];

  const symptomCounts = {};
  (records || []).forEach(record => {
    const unique = new Set((record.explanation?.matches || []).map(m => m.label));
    unique.forEach(label => { symptomCounts[label] = (symptomCounts[label] || 0) + 1; });
  });
  const chartData = Object.entries(symptomCounts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const filtered = records?.filter(item =>
    [item.title, item.symptomsText, item.speechTranscript].some(text => text?.toLowerCase().includes(query.trim().toLowerCase()))
  );

  return (
    <div className="stack page">
      <section className="overview-hero">
        <div>
          <h1>Welcome back, {user.name.split(' ')[0]}</h1>
          <p>Capture multimodal health intakes, talk with CarePulse Voice AI, and audit every summary back to its source.</p>
        </div>
        <div className="button-row">
          <Link className="button" to="/voice-input"><AudioLines size={18} /> Talk to Voice AI</Link>
          <Link className="button secondary-hero" to="/new-consultation"><Plus size={18} /> New intake</Link>
        </div>
      </section>

      {error && <p className="notice error" role="alert">{error}</p>}

      <section className="quick-actions" aria-label="Workspace tools">
        <Link className="quick-card" to="/voice-input">
          <span className="quick-icon"><AudioLines size={20} /></span>
          <div><strong>Voice AI Assistant</strong><span>Speak naturally & get grounded answers</span></div>
        </Link>
        <Link className="quick-card" to="/image-analysis">
          <span className="quick-icon"><FileScan size={20} /></span>
          <div><strong>Scan Workbench</strong><span>CLAHE contrast, edges & SHA-256</span></div>
        </Link>
        <Link className="quick-card" to="/new-consultation">
          <span className="quick-icon"><ClipboardPlus size={20} /></span>
          <div><strong>New Multimodal Intake</strong><span>Combine notes, voice & scan</span></div>
        </Link>
        <Link className="quick-card" to={records?.length >= 2 ? '/compare' : records?.length ? `/consultation/${records[0]._id}` : '/evidence'}>
          <span className="quick-icon">{records?.length === 1 ? <Fingerprint size={20} /> : <GitCompareArrows size={20} />}</span>
          <div><strong>{records?.length === 1 ? 'Evidence Replay' : 'Compare & Audit'}</strong><span>{records?.length === 1 ? 'Test counterfactual inputs' : 'Diff intakes & image hashes'}</span></div>
        </Link>
      </section>

      <section className="metric-grid" aria-label="Saved intake counts">
        {stats.map(([label, value, Icon]) => (
          <article className="panel metric" key={label}>
            <div className="metric-top"><Icon size={18} /><span>{label}</span></div>
            <strong>{value ?? '—'}</strong>
          </article>
        ))}
      </section>

      {chartData.length > 0 && (
        <section className="panel stack">
          <div className="section-bar">
            <div>
              <h2>Symptom Mentions Across Intakes</h2>
              <p>Frequency of indexed English symptom mentions across your saved workspace.</p>
            </div>
            <span className="badge">{chartData.length} categories</span>
          </div>
          <div style={{ width: '100%', height: 190 }}>
            <ResponsiveContainer>
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#33544c' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#50665f' }} />
                <Tooltip />
                <Bar dataKey="count" name="Intakes" fill="#176d61" radius={[7, 7, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {records?.length > 0 && (
        <section className="panel section-bar">
          <div>
            <h2><Fingerprint size={21} /> Evidence Replay</h2>
            <p>Toggle typed notes, reviewed transcripts, or scan evidence on your latest record to prove what changes.</p>
          </div>
          <Link className="button secondary" to={`/consultation/${records[0]._id}`}>
            Replay latest intake <ArrowRight size={16} />
          </Link>
        </section>
      )}

      <section className="panel stack">
        <div className="section-bar">
          <div><h2>Intake history</h2><p>Showing up to 250 of your latest saved intakes.</p></div>
          <label className="search">
            <Search size={17} />
            <input aria-label="Search intakes" placeholder="Search intake notes" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
        </div>
        {!records && !error && <p>Loading your records…</p>}
        {filtered?.length === 0 && <div className="empty">{query ? 'No records match that search.' : 'Your saved intakes will appear here once created.'}</div>}
        {filtered?.length > 0 && (
          <ul className="record-list">
            {filtered.map(record => {
              const terms = [...new Set((record.explanation?.matches || []).map(m => m.label))];
              return (
                <li key={record._id}>
                  <Link to={`/consultation/${record._id}`}>
                    <div className="stack" style={{ gap: 6 }}>
                      <div className="button-row">
                        <strong>{record.title}</strong>
                        {(record.explanation?.usedInputs || []).map(inp => (
                          <span className="badge" key={inp}>{sourceBadge[inp] || inp}</span>
                        ))}
                      </div>
                      <span>{displayDate(record.createdAt)}{terms.length ? ` · ${terms.join(', ')}` : ''}</span>
                    </div>
                    <ArrowRight size={18} />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
