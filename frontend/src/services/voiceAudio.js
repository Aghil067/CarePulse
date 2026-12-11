import API from './api';

export const MAX_RECORD_SECONDS = 60;

export async function speechWav(file) {
  const context = new AudioContext();
  try {
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    if (buffer.duration < 0.3 || buffer.duration > MAX_RECORD_SECONDS) {
      throw new Error('Use a clip between 0.3 and 60 seconds.');
    }
    const rate = 16000;
    const frames = Math.ceil(buffer.duration * rate);
    const render = new OfflineAudioContext(1, frames, rate);
    const input = render.createBufferSource();
    input.buffer = buffer;
    input.connect(render.destination);
    input.start();
    const samples = (await render.startRendering()).getChannelData(0);
    const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
    function tag(offset, value) {
      for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    }
    tag(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    tag(8, 'WAVE');
    tag(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    tag(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    samples.forEach((sample, index) => {
      view.setInt16(44 + index * 2, Math.max(-32768, Math.min(32767, Math.round(sample * 32768))), true);
    });
    return new Blob([view], { type: 'audio/wav' });
  } finally {
    await context.close();
  }
}

export function pickVoice(language = 'en', gender = 'Female') {
  const synthesis = window.speechSynthesis;
  if (!synthesis) return null;
  const voices = synthesis.getVoices();
  if (!voices.length) return null;
  const prefix = language.toLowerCase();
  const matching = voices.filter(item => item.lang.toLowerCase().startsWith(prefix));
  const pool = matching.length ? matching : voices;

  const maleHints = ['david', 'mark', 'guy', 'ravi', 'prabhat', 'male', 'daniel'];
  const femaleHints = ['aria', 'jenny', 'zira', 'neerja', 'swara', 'pallavi', 'female', 'samantha', 'google'];
  const preferredHints = gender === 'Male' ? maleHints : femaleHints;

  const naturalMatch = pool.find(item =>
    /natural|neural|online/i.test(item.name) && preferredHints.some(hint => item.name.toLowerCase().includes(hint))
  );
  if (naturalMatch) return naturalMatch;

  const genderMatch = pool.find(item => preferredHints.some(hint => item.name.toLowerCase().includes(hint)));
  if (genderMatch) return genderMatch;

  return pool.find(item => item.localService) || pool[0] || null;
}

export function localVoice(text, language) {
  const synthesis = window.speechSynthesis;
  if (!synthesis) return false;
  const voice = pickVoice(language);
  synthesis.cancel();
  const speech = new SpeechSynthesisUtterance(text);
  if (voice) {
    speech.voice = voice;
    speech.lang = voice.lang;
  } else {
    speech.lang = language === 'ta' ? 'ta-IN' : language === 'hi' ? 'hi-IN' : 'en-US';
  }
  synthesis.speak(speech);
  return true;
}

export function speakText(text, { language = 'en', rate = 1, gender = 'Female', onStart, onEnd, onError } = {}) {
  let cancelled = false;
  let activeAudio = null;
  let activeUrl = '';

  const cleanupAudio = () => {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio = null;
    }
    if (activeUrl) {
      URL.revokeObjectURL(activeUrl);
      activeUrl = '';
    }
  };

  const playServerFallback = async () => {
    if (cancelled) return;
    try {
      const rateInt = Math.round((rate - 1) * 6);
      const response = await API.post('/ai/voice-tts', { text, gender, rate: rateInt }, { responseType: 'blob' });
      if (cancelled) return;
      activeUrl = URL.createObjectURL(response.data);
      activeAudio = new Audio(activeUrl);
      activeAudio.onplay = () => { if (!cancelled) onStart?.(); };
      activeAudio.onended = () => { cleanupAudio(); if (!cancelled) onEnd?.(); };
      activeAudio.onerror = () => { cleanupAudio(); if (!cancelled) onError?.(); };
      await activeAudio.play();
    } catch {
      cleanupAudio();
      if (!cancelled) onError?.();
    }
  };

  const synthesis = window.speechSynthesis;
  const voice = pickVoice(language, gender);
  const canUseBrowser = Boolean(synthesis) && (language === 'en' || Boolean(voice));

  if (canUseBrowser) {
    try {
      synthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = language === 'ta' ? 'ta-IN' : language === 'hi' ? 'hi-IN' : 'en-US';
      }
      utterance.rate = rate;
      let started = false;
      utterance.onstart = () => {
        started = true;
        if (!cancelled) onStart?.();
      };
      utterance.onend = () => {
        if (!cancelled) onEnd?.();
      };
      utterance.onerror = () => {
        if (cancelled) return;
        if (!started && language === 'en') {
          playServerFallback();
        } else {
          onError?.();
        }
      };
      synthesis.speak(utterance);
      // Safety fallback if browser speechSynthesis silently hangs without firing onstart
      setTimeout(() => {
        if (!cancelled && !started && !synthesis.speaking && language === 'en') {
          synthesis.cancel();
          playServerFallback();
        }
      }, 900);
    } catch {
      if (language === 'en') playServerFallback();
      else onError?.();
    }
  } else if (language === 'en') {
    playServerFallback();
  } else {
    onError?.();
  }

  return () => {
    cancelled = true;
    window.speechSynthesis?.cancel();
    cleanupAudio();
  };
}
