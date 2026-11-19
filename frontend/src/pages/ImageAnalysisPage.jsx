import { useState } from 'react';
import { Link } from 'react-router-dom';
import ScanEvidence, { analyzeScan, domains } from '../components/ScanEvidence';
import { errorMessage } from '../services/api';

export default function ImageAnalysisPage() {
  const [domain, setDomain] = useState(domains[0]);
  const [file, setFile] = useState(null);
  const [scan, setScan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setError('');
    setScan(null);
    setBusy(true);
    try { setScan(await analyzeScan(file, domain)); }
    catch (issue) { setError(errorMessage(issue)); }
    finally { setBusy(false); }
  }

  return <div className="stack page">
    <header className="page-heading"><h1>Scan workbench</h1><p>Inspect the original upload, pixel measurements, file fingerprint, and model output when a detector is configured.</p></header>
    <form className="panel stack" onSubmit={submit}>
      <div className="two-column">
        <label>Image category<select disabled={busy} value={domain} onChange={event => { setDomain(event.target.value); setScan(null); }}>{domains.map(value => <option key={value}>{value}</option>)}</select></label>
        <label>JPEG or PNG image<input type="file" accept="image/jpeg,image/png" required disabled={busy} onChange={event => { setFile(event.target.files[0]); setScan(null); }} /></label>
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="button fit" disabled={busy || !file}>{busy ? 'Processing scan…' : 'Inspect scan'}</button>
    </form>
    {scan && <section className="panel stack"><ScanEvidence scan={scan} /><Link className="button fit" to="/new-consultation" state={{ scan }}>Open intake with this scan</Link></section>}
  </div>;
}
