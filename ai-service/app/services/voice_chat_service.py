import os
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

VOICE_ENGINE = "carepulse-voice-ai-v1"
TTS_SCRIPT = Path(__file__).with_name("windows_tts.ps1")

SYMPTOM_PATTERNS = {
    "Cough": r"\b(?:dry\s+cough|wet\s+cough|cough|coughing)\b",
    "Fever": r"\b(?:high\s+fever|mild\s+fever|fever|feverish|chills|temperature)\b",
    "Chest discomfort": r"\b(?:chest\s+(?:pain|tightness|discomfort|pressure|heaviness))\b",
    "Breathing difficulty": r"\b(?:shortness\s+of\s+breath|difficulty\s+breathing|trouble\s+breathing|breathless(?:ness)?|wheezing)\b",
    "Fatigue": r"\b(?:fatigue|tiredness|tired|exhausted|weakness|weak|lethargy)\b",
    "Headache": r"\b(?:headache|migraine|head\s+pain|throbbing\s+head)\b",
    "Skin concern": r"\b(?:rash|itching|itchy|hives|skin\s+lesion|lesion|blister|redness|wound|swelling)\b",
    "Sore throat": r"\b(?:sore\s+throat|throat\s+pain|scratchy\s+throat|pain\s+swallowing)\b",
    "Stomach upset": r"\b(?:stomach\s+(?:pain|ache|cramps)|abdominal\s+pain|nausea|vomiting|diarrhea|acidity)\b",
    "Dizziness": r"\b(?:dizzy|dizziness|lightheaded|vertigo|fainting)\b",
}

NEGATION_PREFIX = re.compile(
    r"(?:\b(?:no|not|never|denies|denied|without|neither|nor|free\s+of|absence\s+of)\b(?:\s+\w+){0,3}\s*)$",
    re.IGNORECASE,
)

DURATION_PATTERN = re.compile(
    r"\b(?:for\s+(?:about\s+)?\d+\s+(?:hours?|days?|weeks?|months?)|"
    r"for\s+(?:a\s+few|several|two|three|four|five|six|seven)\s+(?:hours?|days?|weeks?)|"
    r"since\s+(?:yesterday|last\s+night|monday|tuesday|wednesday|thursday|friday|saturday|sunday|this\s+morning|\d+\s+days?\s+ago))\b",
    re.IGNORECASE,
)

SEVERITY_PATTERN = re.compile(
    r"\b(?:mild|moderate|severe|intense|high|bad|terrible|worst|worsening|getting\s+worse|slight)\b",
    re.IGNORECASE,
)

SYMPTOM_GUIDANCE = {
    "Chest discomfort": {
        "urgency": "urgent",
        "summary": "Chest discomfort or tightness is always worth careful attention.",
        "red_flags": "If the chest discomfort feels crushing, spreads to your arm, jaw, or back, or comes with sweating, dizziness, or shortness of breath, seek emergency medical care immediately.",
        "self_care": "Rest calmly and avoid strenuous exertion while getting checked promptly.",
        "follow_up": "Does the chest discomfort get worse when you breathe deeply, press on your chest, or exert yourself?",
    },
    "Breathing difficulty": {
        "urgency": "urgent",
        "summary": "Breathing difficulty or wheezing needs prompt clinical evaluation.",
        "red_flags": "If you are struggling to speak in full sentences, your lips look bluish, or breathing is worsening rapidly, seek emergency care right away.",
        "self_care": "Sit upright in a comfortable position and avoid smoke or cold air triggers while arranging care.",
        "follow_up": "Did the shortness of breath start suddenly, or has it built up gradually with exertion or coughing?",
    },
    "Fever": {
        "urgency": "caution",
        "summary": "Fever usually means your immune system is responding to an infection or inflammation.",
        "red_flags": "Seek urgent medical care if your fever stays above 103 degrees Fahrenheit or 39.4 Celsius, lasts more than 3 days, or comes with confusion, stiff neck, or severe breathing trouble.",
        "self_care": "Stay well hydrated with water or oral rehydration fluids, rest, and wear light clothing.",
        "follow_up": "Have you measured your temperature, and are you noticing chills or body aches alongside it?",
    },
    "Cough": {
        "urgency": "normal",
        "summary": "A cough commonly follows a viral airway irritation, allergies, or post-nasal drip.",
        "red_flags": "Get checked promptly if you cough up blood, develop a high fever, or feel short of breath.",
        "self_care": "Warm fluids, steam inhalation, and staying hydrated can help soothe throat irritation.",
        "follow_up": "Is your cough mostly dry, or are you bringing up mucus?",
    },
    "Headache": {
        "urgency": "normal",
        "summary": "Headaches are often linked to tension, dehydration, poor sleep, sinus pressure, or migraines.",
        "red_flags": "Seek emergency care if a headache hits suddenly like a thunderclap, follows a head injury, or comes with fever, stiff neck, vision changes, or weakness.",
        "self_care": "Rest in a quiet, dimly lit room and drink water if you may be dehydrated.",
        "follow_up": "Where is the pain focused, and do light or sound make it worse?",
    },
    "Skin concern": {
        "urgency": "normal",
        "summary": "Skin rashes, lesions, or wounds can stem from irritation, allergies, infection, or sun exposure.",
        "red_flags": "Seek urgent attention if a rash spreads rapidly with fever, blisters, facial swelling, or spreading warmth and pus around a wound.",
        "self_care": "Keep the area clean and dry, avoid scratching, and consider uploading a clear photo in the Scan Workbench so its measurements are documented.",
        "follow_up": "When did you first notice the skin change, and is it spreading, itchy, or painful?",
    },
    "Fatigue": {
        "urgency": "normal",
        "summary": "Fatigue can come from poor sleep, viral recovery, dehydration, stress, or underlying deficiencies.",
        "red_flags": "See a doctor promptly if fatigue is sudden and severe or paired with chest pain, fainting, or unexplained weight loss.",
        "self_care": "Prioritize hydration, light balanced meals, and rest while tracking how long it persists.",
        "follow_up": "Did this tiredness start alongside another symptom like fever, or has it been building over weeks?",
    },
    "Sore throat": {
        "urgency": "normal",
        "summary": "A sore throat is frequently caused by viral irritation, dry air, or tonsil inflammation.",
        "red_flags": "Seek prompt care if you have trouble swallowing saliva, muffled voice, or severe one-sided throat swelling.",
        "self_care": "Warm salt-water gargles and warm tea or broth often ease throat discomfort.",
        "follow_up": "Do you also have fever, swollen glands, or cough?",
    },
    "Stomach upset": {
        "urgency": "caution",
        "summary": "Nausea, cramps, or upset stomach often relate to viral gastroenteritis, food irritation, or acidity.",
        "red_flags": "Get urgent care for severe localized abdominal pain, persistent vomiting where you cannot keep fluids down, blood in stool, or signs of dehydration.",
        "self_care": "Take small, frequent sips of water or oral rehydration solution and stick to bland foods once tolerated.",
        "follow_up": "Have you been able to keep fluids down, and did this start after a specific meal?",
    },
    "Dizziness": {
        "urgency": "caution",
        "summary": "Dizziness can be triggered by dehydration, low blood pressure on standing, inner-ear issues, or fatigue.",
        "red_flags": "Seek emergency help if dizziness comes with chest pain, slurred speech, facial droop, or limb weakness.",
        "self_care": "Sit or lie down right away when dizzy and stand up slowly after drinking water.",
        "follow_up": "Does the room feel like it is spinning, or do you feel faint when standing up?",
    },
}


def extract_turn_signals(text):
    positive = []
    negated = []
    for label, pattern in SYMPTOM_PATTERNS.items():
        for match in re.finditer(pattern, text, re.IGNORECASE):
            window = text[max(0, match.start() - 48):match.start()]
            if NEGATION_PREFIX.search(window):
                if label not in negated:
                    negated.append(label)
            else:
                if label not in positive:
                    positive.append(label)
    # Remove from positive if explicitly negated later in the same sentence
    positive = [item for item in positive if item not in negated]
    duration_match = DURATION_PATTERN.search(text)
    severity_match = SEVERITY_PATTERN.search(text)
    return {
        "positive": positive,
        "negated": negated,
        "duration": duration_match.group(0) if duration_match else None,
        "severity": severity_match.group(0).lower() if severity_match else None,
    }


def collect_session_state(history, current_text):
    positive = []
    negated = []
    duration = None
    severity = None
    user_turns = [item.get("text", "") for item in history if item.get("role") == "user"] + [current_text]
    for turn in user_turns:
        sig = extract_turn_signals(turn)
        for item in sig["positive"]:
            if item in negated:
                negated.remove(item)
            if item not in positive:
                positive.append(item)
        for item in sig["negated"]:
            if item in positive:
                positive.remove(item)
            if item not in negated:
                negated.append(item)
        if sig["duration"]:
            duration = sig["duration"]
        if sig["severity"]:
            severity = sig["severity"]
    return {
        "positiveSymptoms": positive,
        "negatedSymptoms": negated,
        "duration": duration,
        "severity": severity,
        "turnCount": len(user_turns),
    }


def synthesize_wav(text, gender="Female", rate=0):
    if os.name != "nt" or not os.getenv("WINDIR"):
        raise RuntimeError("Windows speech synthesis is unavailable on this host.")
    executable = Path(os.environ["WINDIR"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    clean_text = re.sub(r"[*_`#]+", "", text).strip()
    if not clean_text:
        raise ValueError("Enter text to synthesize.")
    if len(clean_text) > 1500:
        clean_text = clean_text[:1500]
    with TemporaryDirectory(prefix="carepulse-tts-") as temp_dir:
        txt_path = Path(temp_dir) / "input.txt"
        wav_path = Path(temp_dir) / "speech.wav"
        txt_path.write_text(clean_text, encoding="utf-8")
        subprocess.run(
            [
                str(executable),
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(TTS_SCRIPT),
                "-TextPath",
                str(txt_path),
                "-OutPath",
                str(wav_path),
                "-Gender",
                gender if gender in ("Female", "Male") else "Female",
                "-Rate",
                str(max(-4, min(4, int(rate)))),
            ],
            check=True,
            capture_output=True,
            timeout=25,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        return wav_path.read_bytes()


def format_profile_note(profile, symptoms):
    if not profile:
        return "", []
    grounding = []
    notes = []
    allergies = profile.get("allergies") or []
    conditions = profile.get("existingConditions") or []
    medications = profile.get("medications") or []
    if allergies:
        grounding.append({"label": "Profile allergies", "detail": ", ".join(allergies), "source": "profile"})
        notes.append(f"Keep your documented allergies in mind: {', '.join(allergies)}.")
    if conditions:
        grounding.append({"label": "Profile conditions", "detail": ", ".join(conditions), "source": "profile"})
        if any(s in ("Breathing difficulty", "Chest discomfort", "Cough") for s in symptoms):
            notes.append(f"Because your profile lists {', '.join(conditions)}, a clinician should review new respiratory or chest symptoms alongside your history.")
    if medications:
        grounding.append({"label": "Profile medications", "detail": ", ".join(medications), "source": "profile"})
    return " ".join(notes), grounding


def build_intake_draft(history, current_text, session):
    user_lines = [item.get("text", "").strip() for item in history if item.get("role") == "user" and item.get("text", "").strip()]
    if current_text.strip():
        user_lines.append(current_text.strip())
    transcript = "\n".join(user_lines)
    parts = []
    if session["positiveSymptoms"]:
        parts.append(f"Reported: {', '.join(session['positiveSymptoms'])}")
    if session["negatedSymptoms"]:
        parts.append(f"Denied: {', '.join(session['negatedSymptoms'])}")
    if session["duration"]:
        parts.append(f"Duration: {session['duration']}")
    if session["severity"]:
        parts.append(f"Severity: {session['severity']}")
    return {
        "summaryText": " | ".join(parts) if parts else "Conversational voice intake captured",
        "detectedSymptoms": session["positiveSymptoms"],
        "negatedSymptoms": session["negatedSymptoms"],
        "transcript": transcript,
    }


def respond_multilingual(language, intent_type, english_reply, session):
    if language == "ta":
        if intent_type == "greeting":
            return (
                "வணக்கம்! நான் கேர்பல்ஸ் குரல் உதவியாளர். உங்கள் அறிகுறிகள், சுயவிவரம் அல்லது பதிவுகள் பற்றி கேள்விகளைக் கேளுங்கள்.",
                "வணக்கம்! நான் கேர்பல்ஸ் குரல் உதவியாளர். உங்கள் அறிகுறிகள் அல்லது பதிவுகள் பற்றி கேளுங்கள்.",
            )
        if session["positiveSymptoms"]:
            joined = ", ".join(session["positiveSymptoms"])
            return (
                f"நீங்கள் குறிப்பிட்ட அறிகுறிகளைப் பதிவு செய்துள்ளேன்: {joined}. இது எப்போது தொடங்கியது மற்றும் எவ்வளவு தீவிரமாக உள்ளது என்பதைச் சொல்லுங்கள். அவசர அறிகுறிகள் இருந்தால் உடனடியாக மருத்துவரை அணுகவும்.",
                f"உங்கள் அறிகுறிகள் பதிவு செய்யப்பட்டன. இது எப்போது தொடங்கியது?",
            )
        return (
            "உங்கள் கேள்விக்கு நன்றி. நீங்கள் உணரும் அறிகுறிகள் அல்லது உங்கள் முந்தைய பரிசோதனை பதிவுகள் பற்றி என்னிடம் கேட்கலாம்.",
            "நீங்கள் உணரும் அறிகுறிகள் அல்லது உங்கள் பதிவுகள் பற்றி கேட்கலாம்.",
        )
    if language == "hi":
        if intent_type == "greeting":
            return (
                "नमस्ते! मैं केयरपल्स वॉइस एआई असिस्टेंट हूँ। आप मुझसे अपने लक्षणों, प्रोफ़ाइल या सेव किए गए रिकॉर्ड के बारे में कोई भी सवाल पूछ सकते हैं।",
                "नमस्ते! मैं केयरपल्स वॉइस एआई हूँ। अपने लक्षणों या रिकॉर्ड के बारे में पूछें।",
            )
        if session["positiveSymptoms"]:
            joined = ", ".join(session["positiveSymptoms"])
            return (
                f"मैंने आपके बताए लक्षण नोट कर लिए हैं: {joined}. यह कब शुरू हुआ और कितना गंभीर है, यह बताएं। अगर सीने में दर्द या सांस लेने में दिक्कत हो तो तुरंत डॉक्टर से संपर्क करें।",
                f"मैंने आपके लक्षण नोट कर लिए हैं। यह कब शुरू हुआ और कितना गंभीर है?",
            )
        return (
            "आपके सवाल के लिए धन्यवाद। आप मुझसे अपने लक्षणों, दवाइयों, प्रोफ़ाइल या पिछली रिपोर्ट के बारे में पूछ सकते हैं।",
            "आप अपने लक्षणों, प्रोफ़ाइल या पिछली रिपोर्ट के बारे में पूछ सकते हैं।",
        )
    return english_reply, english_reply


class VoiceChatService:
    def reply(self, payload, capabilities=None):
        message = (payload.get("message") or "").strip()
        if not message:
            raise ValueError("Say or type a question to talk with CarePulse Voice AI.")
        language = payload.get("language") or "en"
        history = payload.get("history") or []
        profile = payload.get("patientProfile") or {}
        consultations = payload.get("recentConsultations") or []
        capabilities = capabilities or {}

        lower = message.lower()
        turn_signals = extract_turn_signals(message)
        session = collect_session_state(history, message)
        grounding = []
        urgency = "normal"
        intent = "general_qa"
        suggestions = [
            "What red flags should I watch for?",
            "Summarize what I told you",
            "What is on my profile?",
        ]

        # 1. Greeting / identity
        if re.search(r"^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening)|namaste|vanakkam)\b", lower) and not turn_signals["positive"]:
            intent = "greeting"
            name = (profile.get("fullName") or "").split(" ")[0]
            greeting_name = f", {name}" if name else ""
            reply = (
                f"Hi{greeting_name}! I'm CarePulse Voice AI. You can ask me about symptoms you're experiencing, "
                "check your saved profile or recent scan records, or ask how CarePulse explains its outputs. "
                "What would you like to talk about today?"
            )
            suggestions = [
                "I have had a dry cough and fever for 3 days, no chest pain",
                "What did my latest scan show?",
                "How does CarePulse explain its answers?",
            ]
        elif re.search(r"\b(?:who\s+are\s+you|what\s+can\s+you\s+do|introduce\s+yourself|capabilities|help\s+me)\b", lower):
            intent = "capabilities"
            reply = (
                "I'm CarePulse, an explainable multimodal health intake assistant. I listen to your spoken questions, "
                "distinguish active symptoms from negated ones, check your verified profile and saved scan reports, "
                "highlight safety red flags, and keep every answer traceable back to its exact source."
            )
            grounding.append({"label": "Voice AI Engine", "detail": VOICE_ENGINE, "source": "system"})
            suggestions = [
                "What AI models are active right now?",
                "How does Evidence Replay work?",
                "I have a mild headache and fatigue",
            ]

        # 2. Architecture / Reviewer Q&A
        elif re.search(r"\b(?:explain\w*|evidence\s+replay|counterfactual|how\s+do(?:es)?\s+(?:you|carepulse)\s+work|provenance|traceable|architecture)\b", lower):
            intent = "architecture_qa"
            reply = (
                "CarePulse avoids black-box decisions. Every saved intake tags each extracted term to its exact character span in typed notes or reviewed voice transcripts. "
                "In Evidence Replay, you can toggle any modality off and rerun the engine to prove what changed. "
                "Uploaded scans are hashed with SHA-256 and measured with OpenCV pixel statistics."
            )
            grounding.append({"label": "Architecture", "detail": "Source-tagged spans + SHA-256 + Evidence Replay", "source": "system"})
            suggestions = [
                "Do you diagnose diseases?",
                "What AI models are active right now?",
                "Summarize my latest intake",
            ]
        elif re.search(r"\b(?:what\s+models|which\s+models|ai\s+models|whisper|yolo|running\s+right\s+now|speech\s+engines?)\b", lower):
            intent = "model_status"
            speech_engines = capabilities.get("speechEngines") or []
            speech_names = ", ".join(item.get("model", item.get("id", "")) for item in speech_engines) or "Browser speech recognition"
            detectors = capabilities.get("detectors") or {}
            active_yolo = [k for k, v in detectors.items() if v.get("configured")]
            yolo_text = f"YOLO checkpoints active for {', '.join(active_yolo)}" if active_yolo else "YOLO weights are optional and currently unconfigured, so OpenCV technical image measurements are active"
            reply = (
                f"Right now, CarePulse is running {VOICE_ENGINE} for conversational NLU, {capabilities.get('scanQuality', 'OpenCV')} for scan pixel measurements, "
                f"and {speech_names} for speech recognition. {yolo_text}."
            )
            grounding.append({"label": "Active Speech", "detail": speech_names, "source": "system"})
            grounding.append({"label": "Image Pipeline", "detail": "OpenCV + optional YOLO", "source": "system"})
            suggestions = [
                "How does Evidence Replay work?",
                "What is on my profile?",
                "I have a cough and fever for 2 days",
            ]
        elif re.search(r"\b(?:diagnos|are\s+you\s+a\s+doctor|replace\s+a\s+doctor|medical\s+advice)\b", lower):
            intent = "safety_stance"
            reply = (
                "No, I don't diagnose conditions or replace a doctor. My job is structured medical intake, safe symptom guidance, "
                "red-flag awareness, and preparing a clean, verifiable summary you can share with a qualified clinician."
            )
            grounding.append({"label": "Clinical Safety", "detail": "Decision-support & intake documentation only", "source": "system"})

        # 3. Profile Lookup Q&A
        elif re.search(r"\b(?:my\s+profile|allerg\w*|medications?|meds|existing\s+conditions?|blood\s+group|medical\s+history|what\s+do\s+you\s+know\s+about\s+me)\b", lower) and not turn_signals["positive"]:
            intent = "profile_lookup"
            if not profile or not (profile.get("age") or profile.get("existingConditions") or profile.get("allergies") or profile.get("medications") or profile.get("bloodGroup")):
                reply = (
                    "Your verified profile doesn't have medical details saved yet. You can add your age, blood group, allergies, "
                    "conditions, or medications under Your Profile, and I'll automatically check them during our conversations."
                )
            else:
                bits = []
                if profile.get("age") is not None:
                    bits.append(f"age {profile['age']}")
                if profile.get("bloodGroup"):
                    bits.append(f"blood group {profile['bloodGroup']}")
                if profile.get("existingConditions"):
                    bits.append(f"conditions: {', '.join(profile['existingConditions'])}")
                    grounding.append({"label": "Conditions", "detail": ", ".join(profile["existingConditions"]), "source": "profile"})
                if profile.get("allergies"):
                    bits.append(f"allergies: {', '.join(profile['allergies'])}")
                    grounding.append({"label": "Allergies", "detail": ", ".join(profile["allergies"]), "source": "profile"})
                if profile.get("medications"):
                    bits.append(f"medications: {', '.join(profile['medications'])}")
                    grounding.append({"label": "Medications", "detail": ", ".join(profile["medications"]), "source": "profile"})
                reply = f"From your saved profile, I see {'; '.join(bits)}."
                suggestions = [
                    "Summarize my latest intake",
                    "What did my latest scan show?",
                    "Can I take pain relievers with my profile?",
                ]

        # 4. Saved Records & Scan Q&A
        elif re.search(r"\b(?:latest\s+scans?|last\s+scans?|my\s+scans?|x-rays?|xrays?|skin\s+lesions?|wound\s+scans?|image\s+analysis)\b", lower) and not re.search(r"\bi\s+have\b", lower):
            intent = "scan_lookup"
            with_scan = next((c for c in consultations if c.get("imageAnalysis")), None)
            if not with_scan:
                reply = (
                    "You haven't attached a scan to any saved intake yet. Open the Scan Workbench to upload a JPEG or PNG image, "
                    "inspect its pixel measurements and SHA-256 fingerprint, and attach it to an intake."
                )
            else:
                scan = with_scan["imageAnalysis"]
                quality = scan.get("quality") or {}
                dims = f"{quality.get('width')} by {quality.get('height')} pixels"
                det_count = len(scan.get("detections") or [])
                if scan.get("scanStatus") == "inference_completed":
                    det_text = f"The configured detector returned {det_count} candidate detections."
                else:
                    det_text = "No YOLO detector weights were attached, so OpenCV captured verified technical measurements."
                reply = (
                    f"Your latest scanned intake is {with_scan.get('title', 'an image intake')} ({scan.get('supportedDomain')}). "
                    f"The image measures {dims} with edge variance {quality.get('laplacianVariance')}. {det_text}"
                )
                grounding.append({"label": "Latest Scan", "detail": f"{scan.get('supportedDomain')} · {dims}", "source": "uploaded_image"})
                suggestions = [
                    "Summarize my latest intake",
                    "How does Evidence Replay work?",
                    "What is on my profile?",
                ]
        elif re.search(r"\b(?:latest\s+intake|last\s+intake|last\s+consultation|my\s+records|recent\s+intake|how\s+many\s+intakes|summarize\s+my\s+records)\b", lower):
            intent = "record_summary"
            if not consultations:
                reply = (
                    "You don't have any saved intakes yet. After we finish talking here, you can click Save as Intake "
                    "to store this conversation as your first traceable record."
                )
            else:
                latest = consultations[0]
                terms = latest.get("extractedSymptoms") or []
                term_text = f"Matched terms: {', '.join(terms)}." if terms else "No English symptom keywords were matched."
                scan_text = f" It also includes a {latest['imageAnalysis'].get('supportedDomain')} scan." if latest.get("imageAnalysis") else ""
                reply = (
                    f"You have {len(consultations)} recent saved intake{'s' if len(consultations) != 1 else ''}. "
                    f"Your latest record is titled {latest.get('title', 'Symptom intake')}. {term_text}{scan_text}"
                )
                grounding.append({"label": "Latest Record", "detail": latest.get("title", "Intake"), "source": "record"})
                suggestions = [
                    "What did my latest scan show?",
                    "What is on my profile?",
                    "Summarize what I told you",
                ]

        # 5. Session summary / meta questions
        elif re.search(r"\b(?:summarize\s+(?:our|this|what\s+i)|what\s+did\s+i\s+(?:say|tell)|what\s+symptoms\s+did\s+you\s+note)\b", lower):
            intent = "session_summary"
            if not session["positiveSymptoms"] and not session["negatedSymptoms"]:
                reply = "So far we haven't logged specific symptoms in this chat. Tell me how you're feeling or ask a health question."
            else:
                parts = []
                if session["positiveSymptoms"]:
                    parts.append(f"you reported {', '.join(session['positiveSymptoms'])}")
                if session["negatedSymptoms"]:
                    parts.append(f"you specifically ruled out {', '.join(session['negatedSymptoms'])}")
                if session["duration"]:
                    parts.append(f"with duration {session['duration']}")
                if session["severity"]:
                    parts.append(f"and {session['severity']} severity")
                reply = f"Here is what I have tracked so far in this session: {'; '.join(parts)}. You can save this directly as a CarePulse intake anytime."
                grounding.append({"label": "Session Memory", "detail": f"{session['turnCount']} turns analyzed", "source": "voice_transcript"})

        elif re.search(r"\b(?:why\s+did\s+you\s+ask|why\s+that\s+question)\b", lower):
            intent = "reasoning_qa"
            reply = (
                "I ask focused follow-up questions—like duration, severity, and absent symptoms—because clinicians need timeline and red-flag context, "
                "and it lets CarePulse build a much clearer structured intake for you."
            )

        # 6. OTC Medication / Self-care / Should I see a doctor?
        elif re.search(r"\b(?:paracetamol|acetaminophen|ibuprofen|painkiller|medicine|medication|tablet|take\s+something|what\s+should\s+i\s+do|see\s+a\s+doctor|when\s+to\s+see)\b", lower) and not turn_signals["positive"]:
            intent = "care_guidance"
            active = session["positiveSymptoms"]
            allergy_note, prof_ground = format_profile_note(profile, active)
            grounding.extend(prof_ground)
            if active:
                top = active[0]
                guide = SYMPTOM_GUIDANCE.get(top, {})
                urgency = guide.get("urgency", "normal")
                reply = (
                    f"Based on the {', '.join(active)} you mentioned: {guide.get('self_care', 'Rest and stay hydrated.')} "
                    f"{guide.get('red_flags', '')} {allergy_note} "
                    "Before taking any over-the-counter medicine like paracetamol or ibuprofen, verify dosing with a pharmacist or doctor, especially around allergies or existing medications."
                ).strip()
            else:
                reply = (
                    f"I can share general guidance once you tell me what symptoms you're having. {allergy_note} "
                    "For any medication choice, always confirm with a pharmacist or clinician against your allergies and current prescriptions."
                ).strip()
            suggestions = [
                "Summarize what I told you",
                "What red flags should I watch for?",
            ]

        elif re.search(r"\b(?:red\s+flags?|emergenc(?:y|ies)|warning\s+signs?|serious|when\s+to\s+(?:worry|get\s+help|go\s+to\s+(?:hospital|er)))\b", lower):
            intent = "red_flag_qa"
            active = session["positiveSymptoms"] or turn_signals["positive"]
            if active:
                first_urgent = next((SYMPTOM_GUIDANCE[s] for s in active if s in SYMPTOM_GUIDANCE), None)
                urgency = first_urgent["urgency"] if first_urgent else "caution"
                reply = first_urgent["red_flags"] if first_urgent else (
                    "Seek urgent medical care for chest pain, trouble breathing, high persistent fever, confusion, or severe worsening pain."
                )
            else:
                urgency = "caution"
                reply = (
                    "General medical red flags include chest pain or pressure, difficulty breathing, sudden severe headache, "
                    "high fever lasting over 3 days, confusion, fainting, or inability to keep fluids down."
                )
            grounding.append({"label": "Safety Triage", "detail": "Red-flag screening", "source": "system"})

        # 7. Symptom & Follow-up Analysis (including multi-turn duration/severity updates!)
        elif turn_signals["positive"] or turn_signals["negated"] or ((turn_signals["duration"] or turn_signals["severity"]) and session["positiveSymptoms"]):
            active = turn_signals["positive"] or session["positiveSymptoms"]
            negated = session["negatedSymptoms"]
            primary = next((s for s in active if SYMPTOM_GUIDANCE.get(s, {}).get("urgency") == "urgent"), active[0] if active else None)

            if primary:
                guide = SYMPTOM_GUIDANCE[primary]
                urgency = guide["urgency"]
                intent = "red_flag_alert" if urgency == "urgent" else "symptom_guidance"

                ack_parts = []
                if turn_signals["positive"]:
                    ack_parts.append(f"I noted {', '.join(turn_signals['positive'])}")
                elif session["positiveSymptoms"]:
                    ack_parts.append(f"Got it—updating your {', '.join(session['positiveSymptoms'])}")
                if session["duration"]:
                    ack_parts.append(f"lasting {session['duration']}")
                if session["severity"]:
                    ack_parts.append(f"described as {session['severity']}")
                if negated:
                    ack_parts.append(f"with no {', '.join(negated)}")
                ack = ", ".join(ack_parts) + "."

                profile_note, prof_ground = format_profile_note(profile, active)
                grounding.extend(prof_ground)

                # Ask smart follow-up that doesn't repeat what user already gave
                if not session["duration"]:
                    follow_up = "When did these symptoms start?"
                elif primary == "Cough" and re.search(r"\b(?:dry|wet|mucus|phlegm)\b", lower):
                    follow_up = "Are you also having a sore throat, body aches, or any trouble catching your breath?"
                else:
                    follow_up = guide["follow_up"]

                reply = f"{ack} {guide['summary']} {guide['red_flags'] if urgency == 'urgent' else guide['self_care']} {profile_note} {follow_up}".strip()
                suggestions = [
                    "What red flags should I watch for?",
                    "What should I do for relief?",
                    "Summarize what I told you",
                ]
            else:
                intent = "negation_noted"
                reply = (
                    f"Good to know you don't have {', '.join(negated)}. Recording absent symptoms helps rule out warning signs. "
                    "Are there any other symptoms you are experiencing right now?"
                )

            for item in turn_signals["positive"]:
                grounding.append({"label": f"Symptom: {item}", "detail": "Detected in your message", "source": "voice_transcript"})
            for item in turn_signals["negated"]:
                grounding.append({"label": f"Negated: {item}", "detail": "Explicitly denied", "source": "voice_transcript"})
            if turn_signals["duration"]:
                grounding.append({"label": "Duration", "detail": turn_signals["duration"], "source": "voice_transcript"})
            if turn_signals["severity"]:
                grounding.append({"label": "Severity", "detail": turn_signals["severity"], "source": "voice_transcript"})

        elif re.search(r"\b(?:thank|thanks|bye|goodbye|that's\s+all|done)\b", lower):
            intent = "closing"
            reply = (
                "You're welcome! Whenever you're ready, click Save as Intake to store our conversation as a verified CarePulse record "
                "with full source traceability."
            )
            suggestions = ["Summarize what I told you", "What is on my profile?"]

        else:
            intent = "general_qa"
            reply = (
                "I heard your question. In CarePulse, I'm specialized in conversational symptom intake, checking your saved profile and scan records, "
                "and explaining how each summary is generated. Try telling me a symptom like 'I have a cough and fever for 3 days, no chest pain', "
                "or ask 'What did my latest scan show?'"
            )
            suggestions = [
                "I have a cough and fever for 3 days, no chest pain",
                "What did my latest scan show?",
                "How does CarePulse explain its answers?",
            ]

        final_reply, final_spoken = respond_multilingual(language, intent, reply, session)

        return {
            "success": True,
            "engine": VOICE_ENGINE,
            "reply": final_reply,
            "spokenReply": final_spoken,
            "intent": intent,
            "urgency": urgency,
            "detected": {
                "positiveSymptoms": session["positiveSymptoms"],
                "negatedSymptoms": session["negatedSymptoms"],
                "duration": session["duration"],
                "severity": session["severity"],
            },
            "grounding": grounding,
            "followUpSuggestions": suggestions[:3],
            "intakeDraft": build_intake_draft(history, message, session),
        }


voice_chat_service = VoiceChatService()
