import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AudioLines, Check, RotateCcw, Volume2 } from 'lucide-react';
import AudioRecorder, { speechLanguages } from '../components/AudioRecorder';
import { localVoice } from '../services/voiceAudio';

const questions = [
  { label: 'Main observation', prompt: { en: 'What did you notice?', ta: 'நீங்கள் என்ன கவனித்தீர்கள்?', hi: 'आपने क्या महसूस किया?' } },
  { label: 'When it started', prompt: { en: 'When did it start, and how long has it been happening?', ta: 'இது எப்போது தொடங்கியது? எவ்வளவு காலமாக இருக்கிறது?', hi: 'यह कब शुरू हुआ और कितने समय से हो रहा है?' } },
  { label: 'Changes', prompt: { en: 'What makes it better or worse?', ta: 'எது இதைக் குறைக்கிறது அல்லது அதிகரிக்கிறது?', hi: 'किस वजह से यह कम या ज़्यादा होता है?' } },
];

export default function VoiceInputPage() {
  const [language, setLanguage] = useState('en');
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [preview, setPreview] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const confirmed = questions.map((item, index) => ({ ...item, ...answers[index] })).filter(item => item.text);
  const text = confirmed.map(item => `${item.label}\n${item.text}`).join('\n\n');
  const sources = new Set(confirmed.map(item => item.source));
  const source = sources.size > 1 ? 'mixed' : confirmed[0]?.source;
  const prompt = questions[step].prompt[language];

  function speak(value) {
    setMessage(localVoice(value, language) ? '' : 'A local speaking voice is unavailable for this language.');
  }

  function confirm(value, inputSource) {
    setAnswers(current => ({ ...current, [step]: { text: value, source: inputSource } }));
    window.speechSynthesis?.cancel();
    setMessage('');
    if (step === questions.length - 1) setPreview(true);
    else setStep(value => value + 1);
  }

  function selectQuestion(index) {
    window.speechSynthesis?.cancel();
    setMessage('');
    setStep(index);
    setPreview(false);
  }

  return <div className="stack page">
    <header className="overview-hero">
      <div><h1>Voice assistant</h1><p>Answer three short questions, replay what the recognizer heard, then review your intake.</p></div>
      <AudioLines size={36} aria-hidden="true" />
    </header>
    <div className="voice-workspace">
      <aside className="panel stack">
        <label>Interview language<select value={language} onChange={event => { setLanguage(event.target.value); selectQuestion(step); }}>
          {Object.entries(speechLanguages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select></label>
        <nav className="voice-steps" aria-label="Interview questions">
          {questions.map((item, index) => <button type="button" key={item.label} onClick={() => selectQuestion(index)} aria-current={!preview && index === step ? 'step' : undefined}>
            <span className="voice-step-marker">{answers[index] ? <Check size={15} /> : index + 1}</span>{item.label}
          </button>)}
        </nav>
        <button className="button secondary fit" type="button" onClick={() => setPreview(true)} disabled={!confirmed.length}>Review {confirmed.length || ''} {confirmed.length === 1 ? 'answer' : 'answers'}</button>
      </aside>
      <section className="panel stack" aria-label={preview ? 'Reviewed voice intake' : 'Interview question'}>
        {preview ? <>
          <div className="section-bar"><h2>Review your voice intake</h2>{confirmed.length > 0 && <button className="button secondary" onClick={() => speak(confirmed.map(item => item.text).join('. '))}><Volume2 size={16} /> Read answers aloud</button>}</div>
          {confirmed.length === 0 && <p>No answers confirmed yet. Choose a question to continue.</p>}
          {questions.map((item, index) => answers[index] && <article className="inset stack" key={item.label}><h3>{item.label}</h3><p className="prewrap">{answers[index].text}</p><button className="text-link fit" onClick={() => selectQuestion(index)}>Edit answer</button></article>)}
          {text.length > 8000 && <p className="notice error">The intake is over 8,000 characters. Shorten an answer before continuing.</p>}
          {confirmed.length > 0 && text.length <= 8000 && <Link className="button fit" to="/new-consultation" state={{ transcript: { text, source } }}>Open intake with reviewed answers</Link>}
        </> : <>
          <div className="section-bar"><span className="badge">Question {step + 1} of {questions.length}</span><button type="button" className="button secondary" onClick={() => speak(prompt)}><Volume2 size={16} /> Hear question</button></div>
          <h2>{prompt}</h2>
          <AudioRecorder key={`${step}-${language}`} language={language} initialText={answers[step]?.text} initialSource={answers[step]?.source} onTranscriptApproved={confirm} />
          <button type="button" className="text-link fit" onClick={() => step < questions.length - 1 ? selectQuestion(step + 1) : setPreview(true)}>{step < questions.length - 1 ? 'Skip question' : 'Review confirmed answers'}</button>
          {answers[step] && <button type="button" className="text-link fit" onClick={() => setAnswers(current => Object.fromEntries(Object.entries(current).filter(([index]) => Number(index) !== step)))}><RotateCcw size={14} /> Remove confirmed answer</button>}
        </>}
        {message && <p className="notice" role="status">{message}</p>}
      </section>
    </div>
  </div>;
}
