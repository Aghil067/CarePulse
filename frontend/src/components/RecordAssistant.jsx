import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Volume2 } from 'lucide-react';
import API, { errorMessage } from '../services/api';
import { localVoice } from '../services/voiceAudio';

const questions = {
  symptoms: 'Which symptom terms were mentioned?',
  scan: 'What did the scan analysis return?',
  coverage: 'Which inputs were included?',
};
const sourceLinks = {
  typed_notes: ['Typed notes', 'record-notes'],
  voice_transcript: ['Reviewed transcript', 'record-transcript'],
  uploaded_image: ['Image evidence', 'record-scan'],
  profile: ['Profile snapshot', 'record-inputs'],
};

export default function RecordAssistant({ id, hasScan }) {
  const [exchange, setExchange] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef(null);

  useEffect(() => () => {
    request.current?.abort();
    window.speechSynthesis?.cancel();
  }, []);

  async function ask(topic) {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage('');
    setExchange(null);
    window.speechSynthesis?.cancel();
    try {
      const { data } = await API.get(`/consultations/${id}/assistant`, { params: { topic }, signal: controller.signal });
      setExchange({ question: questions[topic], ...data });
    } catch (error) {
      if (!controller.signal.aborted) setMessage(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <section className="panel stack">
    <div className="section-bar"><h2>Ask this intake</h2><MessageCircle size={18} aria-hidden="true" /></div>
    <p className="muted">Answers are generated from the saved record using predefined questions.</p>
    <div className="button-row">{Object.entries(questions).map(([topic, question]) => <button key={topic} type="button" className="button secondary" disabled={busy} onClick={() => ask(topic)}>{question}</button>)}</div>
    {busy && <p role="status">Reading the saved intake.</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {exchange && <article className="inset stack" aria-live="polite">
      <h3>{exchange.question}</h3><p>{exchange.answer}</p>
      {exchange.evidence.length > 0 && <dl className="facts">{exchange.evidence.map(({ label, source, excerpt }) => {
        const [name, target] = sourceLinks[source];
        return <div key={`${source}-${label}`}><dt>{label}</dt><dd>{excerpt}</dd><dd>{source === 'uploaded_image' && !hasScan || excerpt === 'Missing' ? name : <a className="text-link" href={`#${target}`}>{name}</a>}</dd></div>;
      })}</dl>}
      <button type="button" className="button secondary fit" onClick={() => setMessage(localVoice(exchange.answer, 'en') ? '' : 'An English speaking voice is unavailable on this device.')}><Volume2 size={16} /> Read answer aloud</button>
    </article>}
  </section>;
}
