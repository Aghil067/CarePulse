from typing import Any

from fastapi import FastAPI, File, Form, HTTPException
from pydantic import BaseModel

from app.services.assistant_service import RULESET, assistant_service
from app.services.whisper_service import SpeechUnavailable, whisper_service
from app.services.yolo_service import yolo_service

app = FastAPI(title="CarePulse Processing API", version="2.0.0")


@app.get("/")
@app.get("/health")
def health_check():
    return {
        "status": "online",
        "modules": {
            "scanQuality": "OpenCV",
            "detectors": yolo_service.capabilities(),
            "localWhisperConfigured": whisper_service.configured(),
            "speechEngines": whisper_service.capabilities(),
            "summary": RULESET,
        },
    }


@app.post("/analyze-image")
def analyze_image(file: bytes = File(...), domain: str = Form("Chest X-Ray")):
    try:
        return yolo_service.detect_abnormalities(file, domain)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@app.post("/speech-to-text")
def speech_to_text(file: bytes = File(...), language: str | None = Form(None)):
    try:
        return whisper_service.transcribe_audio(file, language)
    except SpeechUnavailable as error:
        raise HTTPException(503, str(error)) from error
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


class Intake(BaseModel):
    patientProfile: dict[str, Any] | None = None
    symptomsText: str = ""
    speechTranscript: str = ""
    imageAnalysis: dict[str, Any] | None = None


@app.post("/multimodal-assistant")
def summarize(payload: Intake):
    try:
        return assistant_service.process_consultation(dict(payload))
    except ValueError as error:
        raise HTTPException(422, str(error)) from error

