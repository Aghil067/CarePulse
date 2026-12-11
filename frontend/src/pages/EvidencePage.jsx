import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import API, { errorMessage } from '../services/api';

export default function EvidencePage() {
  const [checks, setChecks] = useState(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setBusy(true);
    const results = await Promise.allSettled([API.get('/health'), API.get('/ai/status')]);
    setChecks(results);
    setBusy(false);
  }

  useEffect(() => { refresh(); }, []);

  const api = checks?.[0].value?.data;
  const processing = checks?.[1].value?.data?.modules;
  const speech = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  return <div className="stack page">
    <header className="page-heading"><h1>Processing status</h1><p>Check which services and models are available before a walkthrough.</p></header>
    <section className="panel stack">
      <div className="section-bar"><h2>Current capabilities</h2><button className="button secondary" onClick={refresh} disabled={busy}><RefreshCw size={16} /> {busy ? 'Checking…' : 'Refresh'}</button></div>
      <dl className="facts">
        <div><dt>Record API</dt><dd>{api ? `Online · ${api.store}` : checks ? 'Unavailable' : 'Checking'}</dd></div>
        <div><dt>Python processing</dt><dd>{processing ? 'Online' : checks ? 'Unavailable' : 'Checking'}</dd></div>
        <div><dt>Image measurements</dt><dd>{processing?.scanQuality || 'Unavailable'}</dd></div>
        <div><dt>Voice AI conversation</dt><dd>{processing?.voiceAssistant || 'Unavailable'}</dd></div>
        <div><dt>Multimodal summary</dt><dd>{processing?.summary || 'Unavailable'}</dd></div>
        <div><dt>Browser dictation</dt><dd>{speech ? 'Browser API present' : 'Browser API unavailable'}</dd></div>
        <div><dt>Windows offline dictation</dt><dd>{processing?.speechEngines?.find(engine => engine.id === 'windows_dictation')?.model || 'Unavailable'}</dd></div>
        <div><dt>Local Whisper</dt><dd>{processing?.localWhisperConfigured ? 'Model files and runtime present' : 'Unavailable'}</dd></div>
      </dl>
      {checks?.[1].status === 'rejected' && <p className="notice error" role="alert">{errorMessage(checks[1].reason)}</p>}
    </section>
    {processing && <section className="panel stack"><h2>Detection checkpoints by image category</h2><dl className="facts">
      {Object.entries(processing.detectors).map(([domain, details]) => <div key={domain}><dt>{domain}</dt><dd>{details.configured ? details.checkpoint : 'Unavailable'}</dd></div>)}
    </dl><p className="muted">Configuration checks confirm the runtime and file are present. The scan workbench reports whether inference ran for each upload.</p></section>}
  </div>;
}
