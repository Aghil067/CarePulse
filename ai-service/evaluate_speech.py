"""Measure transcription error on consented audio paired with human references."""

import argparse
import json
import time
import unicodedata
from collections import defaultdict
from pathlib import Path

from app.services.whisper_service import LANGUAGES, SpeechUnavailable, audio_duration, model_path, whisper_service


def normalized(text):
    text = unicodedata.normalize("NFC", text).casefold()
    return " ".join("".join(" " if unicodedata.category(c).startswith("P") else c for c in text).split())


def edit_distance(reference, hypothesis):
    previous = list(range(len(hypothesis) + 1))
    for i, expected in enumerate(reference, 1):
        current = [i]
        for j, actual in enumerate(hypothesis, 1):
            current.append(min(current[-1] + 1, previous[j] + 1, previous[j - 1] + (expected != actual)))
        previous = current
    return previous[-1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="UTF-8 JSON array with audio, language, reference and optional condition")
    args = parser.parse_args()
    if not whisper_service.configured():
        parser.error("Configure a local Whisper model first. See README.md.")
    rows = json.loads(args.manifest.read_text(encoding="utf-8-sig"))
    if not isinstance(rows, list) or not rows:
        parser.error("Provide a nonempty array of held-out recordings.")

    groups = defaultdict(lambda: dict(clips=0, wordEdits=0, referenceWords=0, characterEdits=0, referenceCharacters=0,
                                     audioSeconds=0, elapsedSeconds=0, noTranscript=0))
    for index, row in enumerate(rows, 1):
        try:
            reference = normalized(row["reference"])
            language = row["language"]
            condition = row.get("condition", "unspecified")
            if not reference or language not in LANGUAGES or not isinstance(condition, str):
                raise ValueError("Supply a reference, en/ta/hi and a string condition.")
            audio = (args.manifest.parent / row["audio"]).read_bytes()
            started = time.perf_counter()
            result = whisper_service.transcribe_audio(audio, language)
            if result["source"] != "local_whisper":
                raise ValueError("This recording did not run through Whisper.")
        except (AttributeError, KeyError, TypeError, OSError, SpeechUnavailable) as error:
            parser.error(f"Recording {index}: {error}")
        except ValueError as error:
            if not str(error).startswith("No speech could be transcribed"):
                parser.error(f"Recording {index}: {error}")
            result = {"transcript": "", "durationSeconds": round(audio_duration(audio), 2)}

        elapsed = time.perf_counter() - started
        hypothesis = normalized(result["transcript"])
        reference_words, hypothesis_words = reference.split(), hypothesis.split()
        reference_chars, hypothesis_chars = reference.replace(" ", ""), hypothesis.replace(" ", "")
        bucket = groups[(language, condition)]
        bucket["clips"] += 1
        bucket["wordEdits"] += edit_distance(reference_words, hypothesis_words)
        bucket["referenceWords"] += len(reference_words)
        bucket["characterEdits"] += edit_distance(reference_chars, hypothesis_chars)
        bucket["referenceCharacters"] += len(reference_chars)
        bucket["audioSeconds"] += result["durationSeconds"]
        bucket["elapsedSeconds"] += elapsed
        bucket["noTranscript"] += not hypothesis

    print(json.dumps({"model": model_path().name, "results": [
        dict(language=language, condition=condition, **values,
             wordErrorRate=round(values["wordEdits"] / values["referenceWords"], 4),
             characterErrorRate=round(values["characterEdits"] / values["referenceCharacters"], 4),
             realTimeFactor=round(values["elapsedSeconds"] / values["audioSeconds"], 4))
        for (language, condition), values in sorted(groups.items())
    ]}, indent=2))


if __name__ == "__main__":
    main()
