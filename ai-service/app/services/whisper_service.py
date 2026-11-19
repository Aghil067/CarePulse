import importlib.util
import io
import json
import os
import re
import subprocess
import wave
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

MAX_AUDIO_SECONDS = 60
LANGUAGES = {"en", "ta", "hi"}
WINDOWS_SCRIPT = Path(__file__).with_name("windows_dictation.ps1")
ENGLISH_REVIEW_TERMS = re.compile(r"\b(?:no|not|never|denies|without|milligrams?|micrograms?|mg|mcg)\b", re.IGNORECASE)


class SpeechUnavailable(Exception):
    pass


def model_path():
    configured = os.getenv("WHISPER_MODEL_PATH")
    return Path(configured).expanduser().resolve() if configured else None


@lru_cache(maxsize=1)
def get_model(path):
    from faster_whisper import WhisperModel

    return WhisperModel(str(path), device="cpu", compute_type="int8", local_files_only=True)


def windows_command(action, *arguments):
    executable = Path(os.environ["WINDIR"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    process = subprocess.run(
        [str(executable), "-NoProfile", "-NonInteractive", "-File", str(WINDOWS_SCRIPT), action, *arguments],
        capture_output=True, encoding="utf-8", check=True,
        timeout=80 if action == "transcribe" else 8,
        creationflags=subprocess.CREATE_NO_WINDOW,
    )
    return json.loads(process.stdout)


@lru_cache(maxsize=1)
def windows_recognizer():
    if os.name != "nt" or not os.getenv("WINDIR"):
        return None
    try:
        return windows_command("list").get("engine")
    except (OSError, subprocess.SubprocessError, ValueError):
        return None


def audio_duration(audio_bytes):
    try:
        with wave.open(io.BytesIO(audio_bytes)) as audio:
            if (audio.getnchannels(), audio.getsampwidth(), audio.getframerate()) != (1, 2, 16000):
                raise ValueError("Use mono 16 kHz PCM WAV audio.")
            duration = audio.getnframes() / audio.getframerate()
            if not 0.3 <= duration <= MAX_AUDIO_SECONDS:
                raise ValueError("Record between 0.3 and 60 seconds.")
            samples = np.frombuffer(audio.readframes(audio.getnframes()), dtype="<i2")
            if samples.size != audio.getnframes() or np.max(np.abs(samples.astype(np.int32))) < 64:
                raise ValueError("No usable speech signal was recorded. Move closer to the microphone and retry.")
            return duration
    except (wave.Error, EOFError) as error:
        raise ValueError("Upload valid WAV audio or use the recorder.") from error


class WhisperSpeechService:
    def configured(self):
        path = model_path()
        return bool(path and all((path / name).is_file() for name in ("config.json", "model.bin", "tokenizer.json"))
                    and importlib.util.find_spec("faster_whisper"))

    def capabilities(self):
        options = []
        if self.configured():
            path = model_path()
            languages = ["en"] if path.name.endswith(".en") else sorted(LANGUAGES)
            options.append({"id": "local_whisper", "model": path.name, "languages": languages})
        desktop = windows_recognizer()
        if desktop:
            options.append({"id": "windows_dictation", "model": desktop, "languages": ["en"]})
        return options

    def transcribe_audio(self, audio_bytes, language=None):
        language = language or "en"
        if language not in LANGUAGES:
            raise ValueError("Select English, Tamil or Hindi.")
        duration = audio_duration(audio_bytes)
        if self.configured() and (language == "en" or not model_path().name.endswith(".en")):
            try:
                model = get_model(model_path())
                phrases, _ = model.transcribe(
                    io.BytesIO(audio_bytes), language=language, vad_filter=True,
                    beam_size=5, condition_on_previous_text=False,
                )
                segments = []
                for phrase in phrases:
                    text = phrase.text.strip()
                    if not text:
                        continue
                    review_reasons = []
                    if phrase.avg_logprob < -0.75:
                        review_reasons.append("Low recognition confidence")
                    if any(character.isdecimal() for character in text) or (language == "en" and ENGLISH_REVIEW_TERMS.search(text)):
                        review_reasons.append("Check the wording or number against the audio")
                    segments.append({"text": text, "start": round(phrase.start, 2), "end": round(phrase.end, 2),
                                     "review": bool(review_reasons), "reviewReasons": review_reasons})
            except (OSError, RuntimeError, ValueError) as error:
                raise SpeechUnavailable("The configured Whisper model could not process this recording.") from error
            source, engine = "local_whisper", model_path().name
        elif language == "en" and windows_recognizer():
            try:
                with TemporaryDirectory(prefix="carepulse-speech-") as temporary:
                    path = Path(temporary) / "speech.wav"
                    path.write_bytes(audio_bytes)
                    result = windows_command("transcribe", str(path))
                segments = result["segments"]
            except (OSError, subprocess.SubprocessError, ValueError) as error:
                raise SpeechUnavailable("Windows dictation could not process this recording.") from error
            source, engine = "windows_dictation", result["engine"]
        else:
            raise SpeechUnavailable("This language has no local recognizer. Try browser dictation or enter the answer.")
        transcript = " ".join(segment["text"] for segment in segments)
        if not transcript:
            raise ValueError("No speech could be transcribed. Try a shorter recording or enter your answer.")
        return {
            "transcript": transcript, "segments": segments, "durationSeconds": round(duration, 2),
            "language": language, "source": source, "model": engine,
        }


whisper_service = WhisperSpeechService()
