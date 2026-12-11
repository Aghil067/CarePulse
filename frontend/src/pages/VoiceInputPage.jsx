import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AudioLines, Check, Mic, Radio, RotateCcw, Send, Sparkles,
  Square, Upload, Volume2, VolumeX, Waves,
} from 'lucide-react';
import AudioRecorder, { speechLanguages } from '../components/AudioRecorder';
import API, { errorMessage } from '../services/api';
import { MAX_RECORD_SECONDS, speakText, speechWav } from '../services/voiceAudio';

const guidedQuestions = [
  { label: 'Main observation', prompt: { en: 'What did you notice?', ta: 'நீங்கள் என்ன கவனித்தீர்கள்?', hi: 'आपने क्या महसूस किया?' } },
  { label: 'When it started', prompt: { en: 'When did it start, and how long has it been happening?', ta: 'இது எப்போது தொடங்கியது? எவ்வளவு காலமாக இருக்கிறது?', hi: 'यह कब शुरू हुआ और कितने समय से हो रहा है?' } },
  { label: 'Changes', prompt: { en: 'What makes it better or worse?', ta: 'எது இதைக் குறைக்கிறது அல்லது அதிகரிக்கிறது?', hi: 'किस वजह से यह कम या ज़्यादा होता है?' } },
];

const locales = { en: 'en-IN', ta: 'ta-IN', hi: 'hi-IN' };

const demoPrompts = [
  'I have had a dry cough and fever for 3 days, no chest pain',
  'What red flags should I watch for?',
  'What allergies or conditions are on my profile?',
  'What did my latest scan show?',
  'How does CarePulse explain its answers?',
  'What AI models are active right now?',
];

const initialAssistantMessage = {
  id: 'welcome',
  role: 'assistant',
  text: "Hi! I'm CarePulse Voice AI. Tap the microphone to ask about symptoms, your saved profile or scan records, or how CarePulse explains its outputs.",
  spokenText: "Hi! I'm CarePulse Voice AI. Tap the microphone and ask me anything about your symptoms, your saved records, or how CarePulse works.",
  intent: 'greeting',
  urgency: 'normal',
  grounding: [{ label: 'Voice AI', detail: 'Conversational + source-grounded', source: 'system' }],
  suggestions: [
    'I have had a dry cough and fever for 3 days, no chest pain',
    'What did my latest scan show?',
    'How does CarePulse explain its answers?',
  ],
};

function GuidedIntakeMode({ language, setLanguage }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [preview, setPreview] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const confirmed = guidedQuestions.map((item, index) => ({ ...item, ...answers[index] })).filter(item => item.text);
  const text = confirmed.map(item => `${item.label}\n${item.text}`).join('\n\n');
  const sources = new Set(confirmed.map(item => item.source));
  const source = sources.size > 1 ? 'mixed' : confirmed[0]?.source;
  const prompt = guidedQuestions[step].prompt[language];

  function speak(value) {
    speakText(value, {
      language,
      onError: () => setMessage('A speaking voice could not be started for this language.'),
    });
  }

  function confirm(value, inputSource) {
    setAnswers(current => ({ ...current, [step]: { text: value, source: inputSource } }));
    window.speechSynthesis?.cancel();
    setMessage('');
    if (step === guidedQuestions.length - 1) setPreview(true);
    else setStep(value => value + 1);
  }

  function selectQuestion(index) {
    window.speechSynthesis?.cancel();
    setMessage('');
    setStep(index);
    setPreview(false);
  }

  return (
    <div className="voice-workspace">
      <aside className="panel stack">
        <label>Interview language<select value={language} onChange={event => { setLanguage(event.target.value); selectQuestion(step); }}>
          {Object.entries(speechLanguages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select></label>
        <nav className="voice-steps" aria-label="Interview questions">
          {guidedQuestions.map((item, index) => <button type="button" key={item.label} onClick={() => selectQuestion(index)} aria-current={!preview && index === step ? 'step' : undefined}>
            <span className="voice-step-marker">{answers[index] ? <Check size={15} /> : index + 1}</span>{item.label}
          </button>)}
        </nav>
        <button className="button secondary fit" type="button" onClick={() => setPreview(true)} disabled={!confirmed.length}>Review {confirmed.length || ''} {confirmed.length === 1 ? 'answer' : 'answers'}</button>
      </aside>
      <section className="panel stack" aria-label={preview ? 'Reviewed voice intake' : 'Interview question'}>
        {preview ? <>
          <div className="section-bar"><h2>Review your voice intake</h2>{confirmed.length > 0 && <button className="button secondary" onClick={() => speak(confirmed.map(item => item.text).join('. '))}><Volume2 size={16} /> Read answers aloud</button>}</div>
          {confirmed.length === 0 && <p>No answers confirmed yet. Choose a question to continue.</p>}
          {guidedQuestions.map((item, index) => answers[index] && <article className="inset stack" key={item.label}><h3>{item.label}</h3><p className="prewrap">{answers[index].text}</p><button className="text-link fit" onClick={() => selectQuestion(index)}>Edit answer</button></article>)}
          {text.length > 8000 && <p className="notice error">The intake is over 8,000 characters. Shorten an answer before continuing.</p>}
          {confirmed.length > 0 && text.length <= 8000 && <Link className="button fit" to="/new-consultation" state={{ transcript: { text, source } }}>Open intake with reviewed answers</Link>}
        </> : <>
          <div className="section-bar"><span className="badge">Question {step + 1} of {guidedQuestions.length}</span><button type="button" className="button secondary" onClick={() => speak(prompt)}><Volume2 size={16} /> Hear question</button></div>
          <h2>{prompt}</h2>
          <AudioRecorder key={`${step}-${language}`} language={language} initialText={answers[step]?.text} initialSource={answers[step]?.source} onTranscriptApproved={confirm} />
          <button type="button" className="text-link fit" onClick={() => step < guidedQuestions.length - 1 ? selectQuestion(step + 1) : setPreview(true)}>{step < guidedQuestions.length - 1 ? 'Skip question' : 'Review confirmed answers'}</button>
          {answers[step] && <button type="button" className="text-link fit" onClick={() => setAnswers(current => Object.fromEntries(Object.entries(current).filter(([index]) => Number(index) !== step)))}><RotateCcw size={14} /> Remove confirmed answer</button>}
        </>}
        {message && <p className="notice" role="status">{message}</p>}
      </section>
    </div>
  );
}

export default function VoiceInputPage() {
  const [mode, setMode] = useState('conversation');
  const [language, setLanguage] = useState('en');
  const [messages, setMessages] = useState([initialAssistantMessage]);
  const [input, setInput] = useState('');
  const [interim, setInterim] = useState('');
  const [aiState, setAiState] = useState('idle'); // idle | listening | thinking | speaking
  const [listenKind, setListenKind] = useState(''); // browser | offline
  const [micMode, setMicMode] = useState('offline'); // offline | browser
  const [micLevel, setMicLevel] = useState(0);
  const [timer, setTimer] = useState(0);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [handsFree, setHandsFree] = useState(false);
  const [voiceGender, setVoiceGender] = useState('Female');
  const [speechRate, setSpeechRate] = useState(1);
  const [engines, setEngines] = useState([]);
  const [detected, setDetected] = useState({ positiveSymptoms: [], negatedSymptoms: [], duration: null, severity: null });
  const [intakeDraft, setIntakeDraft] = useState(null);
  const [captureSource, setCaptureSource] = useState('manual');
  const [error, setError] = useState('');

  const chatEndRef = useRef(null);
  const stopSpeakingRef = useRef(null);
  const recognitionRef = useRef(null);
  const finalTextRef = useRef('');
  const interimTextRef = useRef('');
  const stopHandledRef = useRef(false);
  const stopTimerRef = useRef(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const meterRef = useRef(null);
  const clockRef = useRef(null);
  const stateRef = useRef({ handsFree, autoSpeak, language, voiceGender, speechRate, messages, micMode });
  stateRef.current = { handsFree, autoSpeak, language, voiceGender, speechRate, messages, micMode };

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const offlineEngine = engines.find(item => item.languages.includes(language));

  useEffect(() => {
    const controller = new AbortController();
    API.get('/ai/status', { signal: controller.signal })
      .then(({ data }) => {
        const list = data.modules?.speechEngines || [];
        setEngines(list);
        if (!list.length && (window.SpeechRecognition || window.webkitSpeechRecognition)) {
          setMicMode('browser');
        }
      })
      .catch(() => {});
    window.speechSynthesis?.getVoices();
    return () => {
      controller.abort();
      stopAllAudio();
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, interim, aiState]);

  function stopMicResources() {
    clearInterval(clockRef.current);
    clearTimeout(stopTimerRef.current);
    if (meterRef.current) {
      meterRef.current.active = false;
      cancelAnimationFrame(meterRef.current.raf);
      meterRef.current.ctx?.close().catch(() => {});
      meterRef.current = null;
    }
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setMicLevel(0);
    setTimer(0);
  }

  function stopSpeaking() {
    stopSpeakingRef.current?.();
    stopSpeakingRef.current = null;
    setAiState(current => (current === 'speaking' ? 'idle' : current));
  }

  function stopAllAudio() {
    stopSpeaking();
    stopHandledRef.current = true;
    try { recognitionRef.current?.abort(); } catch {}
    recognitionRef.current = null;
    finalTextRef.current = '';
    interimTextRef.current = '';
    if (recorderRef.current?.state === 'recording') {
      try { recorderRef.current.onstop = null; recorderRef.current.stop(); } catch {}
    }
    recorderRef.current = null;
    stopMicResources();
    setListenKind('');
    setInterim('');
    setAiState('idle');
  }

  function startMicMeter(stream) {
    try {
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const state = { ctx, raf: 0, active: true, lastUpdate: 0 };
      meterRef.current = state;
      const tick = now => {
        if (!state.active) return;
        if (now - state.lastUpdate > 65) {
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((sum, val) => sum + val, 0) / data.length;
          setMicLevel(Math.min(1, avg / 65));
          state.lastUpdate = now;
        }
        state.raf = requestAnimationFrame(tick);
      };
      state.raf = requestAnimationFrame(tick);
    } catch {}
  }

  function speakOut(text, { triggerLoop = false } = {}) {
    stopSpeaking();
    const { language: lang, voiceGender: gender, speechRate: rate } = stateRef.current;
    setAiState('speaking');
    stopSpeakingRef.current = speakText(text, {
      language: lang,
      gender,
      rate,
      onStart: () => setAiState('speaking'),
      onEnd: () => {
        stopSpeakingRef.current = null;
        setAiState('idle');
        if (triggerLoop && stateRef.current.handsFree) {
          setTimeout(() => startPreferredMic(), 350);
        }
      },
      onError: () => {
        stopSpeakingRef.current = null;
        setAiState('idle');
      },
    });
  }

  async function sendTurn(text, source = 'manual', fromVoice = false) {
    const clean = text.trim();
    if (!clean) return;
    setError('');
    setInterim('');
    stopSpeaking();

    const userMsg = { id: `u_${Date.now()}`, role: 'user', text: clean, source };
    const nextHistory = [...stateRef.current.messages, userMsg];
    setMessages(nextHistory);
    setCaptureSource(prev => (prev === 'manual' ? source : prev === source ? source : 'mixed'));
    setAiState('thinking');

    try {
      const historyPayload = nextHistory
        .filter(item => item.id !== 'welcome')
        .slice(-14)
        .map(({ role, text: msgText }) => ({ role, text: msgText }));

      const { data } = await API.post('/ai/voice-chat', {
        message: clean,
        language: stateRef.current.language,
        history: historyPayload,
      });

      const assistantMsg = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: data.reply,
        spokenText: data.spokenReply || data.reply,
        intent: data.intent,
        urgency: data.urgency || 'normal',
        grounding: data.grounding || [],
        suggestions: data.followUpSuggestions || [],
      };
      setMessages(curr => [...curr, assistantMsg]);
      setDetected(data.detected || { positiveSymptoms: [], negatedSymptoms: [], duration: null, severity: null });
      setIntakeDraft(data.intakeDraft || null);

      if (stateRef.current.autoSpeak) {
        speakOut(assistantMsg.spokenText, { triggerLoop: fromVoice });
      } else {
        setAiState('idle');
      }
    } catch (issue) {
      setAiState('idle');
      setError(errorMessage(issue));
    }
  }

  function finalizeBrowserStop() {
    if (stopHandledRef.current) return;
    stopHandledRef.current = true;
    clearTimeout(stopTimerRef.current);
    const captured = `${finalTextRef.current} ${interimTextRef.current}`.trim();
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    finalTextRef.current = '';
    interimTextRef.current = '';
    setListenKind('');
    setInterim('');
    try { rec?.abort(); } catch {}

    if (captured) {
      sendTurn(captured, 'browser', true);
    } else {
      setAiState('idle');
      setError(
        offlineEngine
          ? 'Browser live speech did not capture words. Switching to Offline Windows Mic—tap the orb again or type below.'
          : 'No speech was captured. Speak closer to the microphone or type your question below.'
      );
      if (offlineEngine) setMicMode('offline');
    }
  }

  function startLiveMic() {
    if (!Recognition) {
      startOfflineMic();
      return;
    }
    stopAllAudio();
    setError('');
    setInterim('');
    finalTextRef.current = '';
    interimTextRef.current = '';
    stopHandledRef.current = false;
    setListenKind('browser');
    setAiState('listening');

    try {
      const recognition = new Recognition();
      recognitionRef.current = recognition;
      recognition.lang = locales[stateRef.current.language] || 'en-IN';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = event => {
        let finals = '';
        let interims = '';
        for (let i = 0; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) finals += `${piece} `;
          else interims += `${piece} `;
        }
        finalTextRef.current = finals.trim();
        interimTextRef.current = interims.trim();
        setInterim(`${finalTextRef.current} ${interimTextRef.current}`.trim());
      };

      recognition.onerror = event => {
        if (stopHandledRef.current || event.error === 'aborted') return;
        stopHandledRef.current = true;
        clearTimeout(stopTimerRef.current);
        recognitionRef.current = null;
        setListenKind('');
        setInterim('');
        setAiState('idle');
        if (event.error === 'not-allowed') {
          setError('Microphone permission was denied. Allow mic access in browser settings or type below.');
        } else if (offlineEngine) {
          setMicMode('offline');
          setError('Browser live speech was unavailable (' + event.error + '). Switched to Offline Windows Mic—tap the orb to record.');
        } else {
          setError('Browser live speech failed (' + event.error + '). Try again or type your question.');
        }
      };

      recognition.onend = () => {
        if (!stopHandledRef.current) {
          finalizeBrowserStop();
        }
      };

      recognition.start();
    } catch {
      setListenKind('');
      setAiState('idle');
      if (offlineEngine) {
        setMicMode('offline');
        setError('Browser live speech could not start. Switched to Offline Windows Mic.');
      } else {
        setError('Could not start microphone recognition.');
      }
    }
  }

  function stopLiveMic() {
    if (!recognitionRef.current) {
      finalizeBrowserStop();
      return;
    }
    try { recognitionRef.current.stop(); } catch {}
    clearTimeout(stopTimerRef.current);
    stopTimerRef.current = setTimeout(() => finalizeBrowserStop(), 350);
  }

  async function transcribeAudioFile(blobOrFile) {
    setError('');
    setAiState('thinking');
    try {
      const wav = await speechWav(blobOrFile);
      const form = new FormData();
      form.append('audio', wav, 'recording.wav');
      form.append('language', stateRef.current.language);
      const { data } = await API.post('/ai/speech-to-text', form);
      await sendTurn(data.transcript, data.source, true);
    } catch (issue) {
      setAiState('idle');
      setError(issue.response ? errorMessage(issue) : issue.message);
    }
  }

  async function startOfflineMic() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError('Microphone recording is unavailable in this browser. Type your question below.');
      return;
    }
    stopAllAudio();
    setError('');
    setListenKind('offline');
    setAiState('listening');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      startMicMeter(stream);
      const chunks = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        stopMicResources();
        recorderRef.current = null;
        setListenKind('');
        if (chunks.length) {
          transcribeAudioFile(new Blob(chunks, { type: recorder.mimeType }));
        } else {
          setAiState('idle');
        }
      };
      recorder.start();
      const started = performance.now();
      clockRef.current = setInterval(() => {
        const secs = Math.floor((performance.now() - started) / 1000);
        setTimer(secs);
        if (secs >= MAX_RECORD_SECONDS - 1 && recorder.state === 'recording') recorder.stop();
      }, 250);
    } catch {
      stopMicResources();
      setListenKind('');
      setAiState('idle');
      setError('Microphone access failed. Allow mic access or type your question.');
    }
  }

  function stopActiveListening() {
    if (listenKind === 'browser') stopLiveMic();
    else if (listenKind === 'offline') {
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
      else {
        stopMicResources();
        setListenKind('');
        setAiState('idle');
      }
    }
  }

  function startPreferredMic() {
    const modeChoice = stateRef.current.micMode;
    if (modeChoice === 'browser' && Recognition) startLiveMic();
    else if (offlineEngine) startOfflineMic();
    else if (Recognition) startLiveMic();
    else startOfflineMic();
  }

  function handleOrbClick() {
    if (aiState === 'listening') {
      stopActiveListening();
      return;
    }
    if (aiState === 'speaking') {
      stopSpeaking();
      startPreferredMic();
      return;
    }
    if (aiState === 'thinking') return;
    startPreferredMic();
  }

  function resetConversation() {
    stopAllAudio();
    setMessages([initialAssistantMessage]);
    setDetected({ positiveSymptoms: [], negatedSymptoms: [], duration: null, severity: null });
    setIntakeDraft(null);
    setCaptureSource('manual');
    setError('');
  }

  const orbStatusLabel = {
    idle: micMode === 'offline' && offlineEngine ? 'Ready · Tap to record offline' : 'Ready · Tap to talk',
    listening: listenKind === 'offline' ? `Recording offline (${timer}s) · Tap Stop & send` : 'Listening… tap Stop & send when done',
    thinking: 'Processing & checking your records…',
    speaking: 'CarePulse AI is speaking…',
  }[aiState];

  const barHeights = [0.45, 0.78, 1, 0.7, 0.52].map((weight, idx) => {
    if (aiState === 'listening') return Math.max(22, Math.round((0.28 + micLevel * weight * 0.95) * 100));
    if (aiState === 'speaking') return 35 + ((idx * 17) % 55);
    return 24;
  });

  return (
    <div className="stack page">
      <header className="overview-hero">
        <div>
          <h1>Voice AI Assistant</h1>
          <p>Talk naturally, ask questions about your symptoms or saved records, and inspect every grounded answer.</p>
        </div>
        <div className="voice-mode-switch" role="tablist" aria-label="Voice assistant mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'conversation'}
            className={mode === 'conversation' ? 'active' : ''}
            onClick={() => setMode('conversation')}
          >
            <Sparkles size={16} /> Voice AI Chat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'guided'}
            className={mode === 'guided' ? 'active' : ''}
            onClick={() => { stopAllAudio(); setMode('guided'); }}
          >
            <AudioLines size={16} /> Guided 3-Step Intake
          </button>
        </div>
      </header>

      {mode === 'guided' ? (
        <GuidedIntakeMode language={language} setLanguage={setLanguage} />
      ) : (
        <div className="voice-ai-grid">
          <div className="stack">
            <section className="voice-stage" aria-label="Voice AI control stage">
              <div className="voice-stage-top">
                <div className="voice-status-pill" data-state={aiState}>
                  <span className="voice-dot" />
                  <span>{orbStatusLabel}</span>
                </div>
                <div className="voice-toggles">
                  <button
                    type="button"
                    className="voice-chip-btn"
                    onClick={() => {
                      const next = !autoSpeak;
                      setAutoSpeak(next);
                      if (!next) stopSpeaking();
                    }}
                  >
                    {autoSpeak ? <Volume2 size={15} /> : <VolumeX size={15} />}
                    {autoSpeak ? 'Auto-speak ON' : 'Muted'}
                  </button>
                  {Recognition && (
                    <button
                      type="button"
                      className={`voice-chip-btn ${handsFree ? 'is-on' : ''}`}
                      onClick={() => setHandsFree(value => !value)}
                    >
                      <Waves size={15} />
                      {handsFree ? 'Hands-free ON' : 'Hands-free OFF'}
                    </button>
                  )}
                </div>
              </div>

              <div className="voice-orb-wrap">
                <button
                  type="button"
                  className="voice-orb"
                  data-state={aiState}
                  onClick={handleOrbClick}
                  disabled={aiState === 'thinking'}
                  aria-label={orbStatusLabel}
                  style={aiState === 'listening' ? { '--mic-scale': (1 + micLevel * 0.28).toFixed(3) } : undefined}
                >
                  <span className="voice-orb-ring" aria-hidden="true" />
                  <span className="voice-orb-core" aria-hidden="true">
                    {aiState === 'listening' ? (
                      <Square size={26} />
                    ) : aiState === 'speaking' ? (
                      <span className="voice-eq">
                        {barHeights.map((h, idx) => <i key={idx} style={{ '--bar-delay': `${idx * 0.12}s`, height: `${h}%` }} />)}
                      </span>
                    ) : (
                      <Mic size={30} />
                    )}
                  </span>
                </button>

                {aiState === 'listening' && (
                  <p className="voice-live-caption" aria-live="polite">
                    {interim ? `“${interim}”` : listenKind === 'offline' ? 'Recording locally… speak clearly, then click Stop & send.' : 'Listening… speak clearly, then click Stop & send.'}
                  </p>
                )}

                <div className="voice-stage-actions">
                  {aiState === 'listening' ? (
                    <>
                      <button type="button" className="voice-action-btn primary" onClick={stopActiveListening}>
                        <Square size={15} /> Stop & send {listenKind === 'offline' ? `(${timer}s)` : ''}
                      </button>
                      <button type="button" className="voice-action-btn" onClick={stopAllAudio}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      {offlineEngine && (
                        <button
                          type="button"
                          className={`voice-action-btn ${micMode !== 'browser' ? 'primary' : ''}`}
                          disabled={aiState === 'thinking' || !navigator.mediaDevices?.getUserMedia}
                          onClick={() => { setMicMode('offline'); startOfflineMic(); }}
                        >
                          <Mic size={15} /> Record & ask (Offline mic)
                        </button>
                      )}
                      {Recognition && (
                        <button
                          type="button"
                          className={`voice-action-btn ${!offlineEngine || micMode === 'browser' ? 'primary' : ''}`}
                          disabled={aiState === 'thinking'}
                          onClick={() => { setMicMode('browser'); startLiveMic(); }}
                        >
                          <Radio size={15} /> Browser live speech
                        </button>
                      )}
                      {aiState === 'speaking' && (
                        <button type="button" className="voice-action-btn" onClick={stopSpeaking}>
                          <VolumeX size={15} /> Stop voice
                        </button>
                      )}
                      {offlineEngine && (
                        <label className="voice-action-btn upload-label">
                          <Upload size={15} /> Audio file
                          <input
                            type="file"
                            accept="audio/*"
                            disabled={aiState === 'thinking'}
                            onChange={event => {
                              const file = event.target.files[0];
                              if (file) transcribeAudioFile(file);
                              event.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="voice-stage-settings">
                <label>
                  Language
                  <select value={language} disabled={aiState === 'listening'} onChange={event => setLanguage(event.target.value)}>
                    {Object.entries(speechLanguages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                  </select>
                </label>
                <label>
                  AI Voice
                  <select value={voiceGender} onChange={event => setVoiceGender(event.target.value)}>
                    <option value="Female">Natural Female</option>
                    <option value="Male">Natural Male</option>
                  </select>
                </label>
                <label>
                  Speed
                  <select value={speechRate} onChange={event => setSpeechRate(Number(event.target.value))}>
                    <option value={0.9}>0.9x Calm</option>
                    <option value={1}>1.0x Normal</option>
                    <option value={1.15}>1.15x Crisp</option>
                  </select>
                </label>
              </div>
            </section>

            {error && <p className="notice error" role="alert">{error}</p>}

            <section className="panel stack" aria-label="Voice conversation transcript">
              <div className="section-bar">
                <h2>Conversation</h2>
                <button type="button" className="button secondary" onClick={resetConversation}>
                  <RotateCcw size={15} /> New chat
                </button>
              </div>

              <div className="voice-chat-log">
                {messages.map((item, idx) => {
                  const isLast = idx === messages.length - 1;
                  return (
                    <article key={item.id} className={`voice-bubble ${item.role} urgency-${item.urgency || 'normal'}`}>
                      <div className="voice-bubble-head">
                        <strong>{item.role === 'user' ? 'You' : 'CarePulse Voice AI'}</strong>
                        <div className="button-row">
                          {item.urgency === 'urgent' && <span className="badge badge-urgent">Urgent red flag check</span>}
                          {item.urgency === 'caution' && <span className="badge badge-caution">Caution</span>}
                          {item.role === 'assistant' && (
                            <button
                              type="button"
                              className="voice-mini-speak"
                              onClick={() => speakOut(item.spokenText || item.text)}
                            >
                              <Volume2 size={14} /> Speak
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="prewrap">{item.text}</p>
                      {item.grounding?.length > 0 && (
                        <div className="voice-grounding">
                          {item.grounding.map((g, gIdx) => (
                            <span key={gIdx} className="badge" title={g.detail}>
                              {g.label}: {g.detail}
                            </span>
                          ))}
                        </div>
                      )}
                      {item.role === 'assistant' && isLast && item.suggestions?.length > 0 && (
                        <div className="voice-suggestions">
                          {item.suggestions.map(promptText => (
                            <button
                              key={promptText}
                              type="button"
                              className="voice-suggestion-chip"
                              disabled={aiState === 'thinking'}
                              onClick={() => sendTurn(promptText, 'manual', false)}
                            >
                              {promptText}
                            </button>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
                {aiState === 'thinking' && (
                  <article className="voice-bubble assistant">
                    <strong>CarePulse Voice AI</strong>
                    <p className="muted">Analyzing your question and checking saved context…</p>
                  </article>
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                className="voice-text-form"
                onSubmit={event => {
                  event.preventDefault();
                  if (!input.trim() || aiState === 'thinking') return;
                  const next = input;
                  setInput('');
                  sendTurn(next, 'manual', false);
                }}
              >
                <input
                  type="text"
                  value={input}
                  onChange={event => setInput(event.target.value)}
                  placeholder="Ask a question or describe symptoms (AI will answer & speak)…"
                  maxLength={2000}
                  disabled={aiState === 'thinking'}
                />
                <button type="submit" className="button" disabled={!input.trim() || aiState === 'thinking'}>
                  <Send size={16} /> Ask
                </button>
              </form>
            </section>
          </div>

          <aside className="stack">
            <section className="panel stack">
              <h2>Live Captured Intake</h2>
              <p className="muted">Symptoms, negations, and timeline extracted from your conversation.</p>
              <dl className="facts">
                <div>
                  <dt>Reported</dt>
                  <dd>{detected.positiveSymptoms.length ? detected.positiveSymptoms.join(', ') : 'None yet'}</dd>
                </div>
                <div>
                  <dt>Ruled out</dt>
                  <dd>{detected.negatedSymptoms.length ? detected.negatedSymptoms.join(', ') : 'None noted'}</dd>
                </div>
                <div>
                  <dt>Duration</dt>
                  <dd>{detected.duration || 'Not stated'}</dd>
                </div>
                <div>
                  <dt>Severity</dt>
                  <dd>{detected.severity || 'Not stated'}</dd>
                </div>
              </dl>
              {intakeDraft?.transcript ? (
                <Link
                  className="button"
                  to="/new-consultation"
                  state={{ transcript: { text: intakeDraft.transcript, source: captureSource } }}
                >
                  Save conversation as Intake
                </Link>
              ) : (
                <p className="muted">Speak or ask a symptom question to prepare a verified intake record.</p>
              )}
            </section>

            <section className="panel stack">
              <h2>Try Asking (Demo Prompts)</h2>
              <p className="muted">Click any prompt to hear CarePulse answer aloud and see live grounding.</p>
              <div className="stack">
                {demoPrompts.map(promptText => (
                  <button
                    key={promptText}
                    type="button"
                    className="voice-demo-prompt"
                    disabled={aiState === 'thinking'}
                    onClick={() => sendTurn(promptText, 'manual', false)}
                  >
                    “{promptText}”
                  </button>
                ))}
              </div>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
