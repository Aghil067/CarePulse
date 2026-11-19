import { useEffect, useRef, useState } from 'react';
import { Mic, Play, Square } from 'lucide-react';
import API, { errorMessage } from '../services/api';
import { MAX_RECORD_SECONDS, speechWav } from '../services/voiceAudio';

export const speechLanguages = { en: 'English', ta: 'Tamil', hi: 'Hindi' };
const locales = { en: 'en-IN', ta: 'ta-IN', hi: 'hi-IN' };
const maxBytes = 15 * 1024 * 1024;

export default function AudioRecorder({ onTranscriptApproved, language: fixedLanguage, initialText = '', initialSource = 'manual' }) {
  const [language, setLanguage] = useState(fixedLanguage || 'en');
  const [phase, setPhase] = useState('');
  const [text, setText] = useState(initialText);
  const [source, setSource] = useState(initialSource);
  const [error, setError] = useState('');
  const [engines, setEngines] = useState(null);
  const [result, setResult] = useState(null);
  const [clip, setClip] = useState('');
  const [timer, setTimer] = useState(0);
  const resources = useRef({});
  const audio = useRef(null);

  useEffect(() => {
    const life = new AbortController();
    const current = { life };
    resources.current = current;
    API.get('/ai/status', { signal: life.signal })
      .then(({ data }) => setEngines(data.modules.speechEngines || []))
      .catch(() => { if (!life.signal.aborted) setEngines([]); });
    return () => {
      life.abort();
      current.recognition?.abort();
      clearInterval(current.clock);
      current.stream?.getTracks().forEach(track => track.stop());
      if (current.url) URL.revokeObjectURL(current.url);
    };
  }, []);

  const selected = fixedLanguage || language;
  const engine = engines?.find(item => item.languages.includes(selected));
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  async function transcribe(file, prepared = false) {
    const current = resources.current;
    setError('');
    setPhase('processing');
    setResult(null);
    try {
      if (file.size > maxBytes) throw new Error('Choose an audio file under 15 MB.');
      const wav = prepared ? file : await speechWav(file);
      if (current.life.signal.aborted) return;
      if (!prepared) {
        if (current.url) URL.revokeObjectURL(current.url);
        current.wav = wav;
        current.url = URL.createObjectURL(wav);
        setClip(current.url);
      }
      if (!engine) return;
      const form = new FormData();
      form.append('audio', wav, 'recording.wav');
      form.append('language', selected);
      const { data } = await API.post('/ai/speech-to-text', form, { signal: current.life.signal });
      setText(data.transcript.slice(0, 8000));
      setSource(data.source);
      setResult(data);
    } catch (issue) {
      if (!current.life.signal.aborted) setError(issue.response ? errorMessage(issue) : issue.message);
    } finally {
      if (!current.life.signal.aborted) setPhase('');
    }
  }

  async function record() {
    const current = resources.current;
    window.speechSynthesis?.cancel();
    setError('');
    setTimer(0);
    setPhase('permission');
    try {
      current.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (current.life.signal.aborted) {
        current.stream.getTracks().forEach(track => track.stop());
        return;
      }
      const chunks = [];
      const recorder = new MediaRecorder(current.stream);
      current.recorder = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        clearInterval(current.clock);
        current.stream.getTracks().forEach(track => track.stop());
        if (!current.life.signal.aborted) transcribe(new Blob(chunks, { type: recorder.mimeType }));
      };
      recorder.start();
      setPhase('recording');
      const started = performance.now();
      current.clock = setInterval(() => {
        const seconds = Math.floor((performance.now() - started) / 1000);
        setTimer(seconds);
        if (seconds >= MAX_RECORD_SECONDS - 1 && recorder.state === 'recording') recorder.stop();
      }, 250);
    } catch {
      current.stream?.getTracks().forEach(track => track.stop());
      if (!current.life.signal.aborted) {
        setError('Microphone access failed. You can upload a recording or enter your answer.');
        setPhase('');
      }
    }
  }

  function browserDictation(localLocale) {
    window.speechSynthesis?.cancel();
    const current = resources.current;
    setError('');
    try {
      const recognition = new Recognition();
      current.recognition = recognition;
      recognition.lang = localLocale || locales[selected];
      if (localLocale) recognition.processLocally = true;
      recognition.interimResults = true;
      recognition.onend = () => { if (!current.life.signal.aborted) setPhase(''); };
      recognition.onerror = () => { if (!current.life.signal.aborted) setError('Browser dictation could not continue. You can type your answer.'); };
      recognition.onresult = event => {
        if (current.life.signal.aborted) return;
        const finalText = Array.from(event.results)
          .filter(item => item.isFinal).map(item => item[0].transcript).join(' ').trim();
        if (!finalText) return;
        setResult(null);
        setText(finalText.slice(0, 8000));
        setSource(localLocale ? 'browser_local' : 'browser');
      };
      recognition.start();
      setPhase('browser');
    } catch {
      setError('Browser dictation could not start.');
    }
  }

  async function offlineDictation() {
    const { life } = resources.current;
    setError('');
    setPhase('checking-offline');
    try {
      const choices = selected === 'en' ? ['en-IN', 'en-US'] : [locales[selected]];
      const packs = await Promise.all(choices.map(async locale => ({
        locale, status: await Recognition.available({ langs: [locale], processLocally: true }),
      })));
      if (life.signal.aborted) return;
      const installed = packs.find(pack => pack.status === 'available');
      if (installed) {
        setPhase('');
        browserDictation(installed.locale);
        return;
      }
      const downloadable = packs.find(pack => pack.status === 'downloadable' || pack.status === 'downloading');
      if (!downloadable) throw new Error('This browser has no offline dictation pack for the selected language.');
      const ready = await Recognition.install({ langs: [downloadable.locale], processLocally: true });
      if (life.signal.aborted) return;
      setError(ready ? 'Language pack installed. Select Offline browser dictation again to begin.' : 'The offline language pack download failed.');
      setPhase('');
    } catch (issue) {
      if (!life.signal.aborted) {
        setError(issue.message || 'Offline dictation could not start.');
        setPhase('');
      }
    }
  }

  function playPhrase(segment) {
    const player = audio.current;
    if (!player) return;
    player.currentTime = segment.start;
    player.play().catch(() => setError('The recording could not be played.'));
  }

  return (
    <section className="stack">
      {!fixedLanguage && <label className="fit">Spoken language<select value={language} disabled={Boolean(phase)} onChange={event => setLanguage(event.target.value)}>
        {Object.entries(speechLanguages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select></label>}
      <div className="button-row">
        {phase === 'recording' || phase === 'browser' ? (
          <button type="button" className="button" onClick={() => phase === 'recording' ? resources.current.recorder?.stop() : resources.current.recognition?.stop()}><Square size={16} /> Stop{phase === 'recording' ? ` · ${timer}s` : ''}</button>
        ) : (
          <button type="button" className="button" onClick={record} disabled={Boolean(phase) || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder}><Mic size={16} /> {engine ? 'Record locally' : 'Record for review'}</button>
        )}
        <label className="audio-file">Upload recording<input type="file" accept="audio/*" disabled={Boolean(phase)} onChange={event => { const file = event.target.files[0]; if (file) transcribe(file); event.target.value = ''; }} /></label>
      </div>
      {engines && Recognition && <div className="stack">
        <div className="button-row">
          {Recognition.available && Recognition.install && <button type="button" className="button secondary" disabled={Boolean(phase)} onClick={offlineDictation}>Offline browser dictation</button>}
          <button type="button" className="button secondary" disabled={Boolean(phase)} onClick={() => browserDictation()}>Online browser dictation</button>
        </div>
        <p className="muted">Online dictation may send microphone audio to the browser provider.</p>
      </div>}
      {phase === 'checking-offline' && <p role="status">Checking the offline browser language pack.</p>}
      <p className="muted" role="status">{phase === 'processing' ? (engine ? 'Transcribing on this computer.' : 'Preparing audio for playback.') : phase === 'permission' ? 'Waiting for microphone access.' : engine ? `${engine.model} · recordings up to ${MAX_RECORD_SECONDS} seconds. The intake saves the reviewed text.` : engines ? 'Local transcription is unavailable for this language. Record and replay your answer, or enter it below.' : 'Checking local speech engines.'}</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      {clip && <audio ref={audio} src={clip} controls preload="metadata" aria-label="Original recording" className="voice-audio" />}
      {clip && engine && error && <button type="button" className="button secondary fit" disabled={Boolean(phase)} onClick={() => transcribe(resources.current.wav, true)}>Retry this recording</button>}
      {result && <details className="voice-detail" open><summary>Original transcript · {result.durationSeconds}s</summary>
        <ul>{result.segments.map((segment, index) => <li key={index}><button type="button" className="button secondary" aria-label={`Play from ${segment.start} seconds`} onClick={() => playPhrase(segment)}><Play size={13} />{segment.start.toFixed(1)}s</button><span>{segment.text} {segment.review && (segment.reviewReasons?.length ? segment.reviewReasons : ['Check phrase']).map(reason => <span className="badge" key={reason}>{reason}</span>)}</span></li>)}</ul>
      </details>}
      <label>Review and edit your answer<textarea value={text} maxLength={8000} disabled={Boolean(phase)} onChange={event => setText(event.target.value)} rows={4} placeholder="Review the transcript or type your answer" /></label>
      <button type="button" className="button secondary fit" disabled={!text.trim() || Boolean(phase)} onClick={() => onTranscriptApproved(text.trim(), source)}>Confirm answer</button>
    </section>
  );
}
