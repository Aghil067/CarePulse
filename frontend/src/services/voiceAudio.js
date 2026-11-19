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

export function localVoice(text, language) {
  const synthesis = window.speechSynthesis;
  const voice = synthesis?.getVoices().find(item => item.localService && item.lang.toLowerCase().startsWith(language.toLowerCase()));
  if (!voice) return false;
  synthesis.cancel();
  const speech = new SpeechSynthesisUtterance(text);
  speech.voice = voice;
  speech.lang = voice.lang;
  synthesis.speak(speech);
  return true;
}
