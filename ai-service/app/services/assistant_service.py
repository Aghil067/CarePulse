import re


RULESET = "carepulse-intake-v1"
KEYWORDS = {
    "Cough": r"\b(?:cough|coughing)\b",
    "Fever": r"\b(?:fever|feverish|chills)\b",
    "Chest discomfort": r"\bchest (?:pain|tightness|discomfort)\b",
    "Breathing difficulty": r"\b(?:shortness of breath|difficulty breathing|breathlessness)\b",
    "Fatigue": r"\b(?:fatigue|tiredness|tired)\b",
    "Headache": r"\b(?:headache|migraine)\b",
    "Skin concern": r"\b(?:rash|itching|skin lesion)\b",
}


class MultimodalAssistantService:
    def process_consultation(self, payload):
        text = (payload.get("symptomsText") or "").strip()
        transcript = (payload.get("speechTranscript") or "").strip()
        profile = payload.get("patientProfile") or {}
        scan = payload.get("imageAnalysis") or {}
        if not (text or transcript or scan):
            raise ValueError("Enter notes, provide a transcript, or upload an image")

        sources = {"typed_notes": text, "voice_transcript": transcript}
        matches = [
            {"label": label, "source": source, "excerpt": match.group(), "start": match.start(), "end": match.end()}
            for source, value in sources.items()
            for label, pattern in KEYWORDS.items()
            if (match := re.search(pattern, value, re.IGNORECASE))
        ]
        profile_fields = [
            key for key in ("age", "gender", "existingConditions", "allergies", "medications")
            if profile.get(key) not in (None, "", [])
        ]
        findings = []
        if text:
            findings.append("Typed notes included.")
        if transcript:
            findings.append("Reviewed transcript included.")
        if scan.get("scanStatus") == "inference_completed":
            count = len(scan.get("detections", []))
            findings.append(f"Image inference returned {count} candidate detections.")
        elif scan:
            findings.append("Technical image measurements included. Image inference was unavailable.")
        if matches:
            findings.append(f"English keyword matches: {', '.join(dict.fromkeys(item['label'] for item in matches))}.")
        return {
            "success": True,
            "engine": RULESET,
            "findingsSummary": " ".join(findings),
            "extractedSymptoms": list(dict.fromkeys(item["label"] for item in matches)),
            "explanation": {
                "method": "Literal English keyword matching and input inventory",
                "matches": matches,
                "profileFields": profile_fields,
                "usedInputs": [source for source, value in sources.items() if value] + (["uploaded_image"] if scan else []),
            },
            "disclaimer": "Keyword matches may include negated or historical mentions. This is a record summary and does not assess clinical urgency.",
        }


assistant_service = MultimodalAssistantService()
