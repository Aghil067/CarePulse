import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, Volume2 } from 'lucide-react';
import API, { errorMessage } from '../services/api';
import { speakText } from '../services/voiceAudio';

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
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef(null);
  const stopVoiceRef = useRef(null);

  useEffect(() => () => {
    request.current?.abort();
    stopVoiceRef.current?.();
  }, []);

  async function ask(params, displayQuestion) {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage('');
    setExchange(null);
    stopVoiceRef.current?.();
    try {
      const { data } = await API.get(`/consultations/${id}/assistant`, { params, signal: controller.signal });
      setExchange({ question: displayQuestion, ...data });
    } catch (error) {
      if (!controller.signal.aborted) setMessage(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function speakAnswer() {
    if (!exchange?.answer) return;
    stopVoiceRef.current?.();
    stopVoiceRef.current = speakText(exchange.answer, {
      language: 'en',
      onError: () => setMessage('An English speaking voice is unavailable on this device.'),
    });
  }

  return (
    <section className="panel stack">
      <div className="section-bar"><h2>Ask this intake</h2><MessageCircle size={18} aria-hidden="true" /></div>
      <p className="muted">Ask a predefined audit question or type your own question about this record. Answers link directly to the source.</p>
      <div className="button-row">
        {Object.entries(questions).map(([topic, question]) => (
          <button key={topic} type="button" className="button secondary" disabled={busy} onClick={() => ask({ topic }, question)}>
            {question}
          </button>
        ))}
      </div>
      <form
        className="voice-text-form"
        onSubmit={event => {
          event.preventDefault();
          if (!query.trim() || busy) return;
          const q = query.trim();
          setQuery('');
          ask({ q }, q);
        }}
      >
        <input
          type="text"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Ask anything about this intake (e.g. scan sharpness, profile allergies, review notes)…"
          disabled={busy}
        />
        <button type="submit" className="button" disabled={busy || !query.trim()}>
          <Send size={15} /> Ask
        </button>
      </form>
      {busy && <p role="status">Reading the saved intake…</p>}
      {message && <p className="notice" role="status">{message}</p>}
      {exchange && (
        <article className="inset stack" aria-live="polite">
          <h3>{exchange.question}</h3>
          <p>{exchange.answer}</p>
          {exchange.evidence.length > 0 && (
            <dl className="facts">
              {exchange.evidence.map(({ label, source, excerpt }, idx) => {
                const [name, target] = sourceLinks[source] || ['Original inputs', 'record-inputs'];
                return (
                  <div key={`${source}-${label}-${idx}`}>
                    <dt>{label}</dt>
                    <dd>{excerpt}</dd>
                    <dd>{(source === 'uploaded_image' && !hasScan) || excerpt === 'Missing' ? name : <a className="text-link" href={`#${target}`}>{name}</a>}</dd>
                  </div>
                );
              })}
            </dl>
          )}
          <button type="button" className="button secondary fit" onClick={speakAnswer}>
            <Volume2 size={16} /> Read answer aloud
          </button>
        </article>
      )}
    </section>
  );
}
