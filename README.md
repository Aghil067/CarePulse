# CarePulse

CarePulse is an explainable multimodal intake project. It connects a React interface, an Express API and a FastAPI processing service. Each saved intake can include typed observations, a reviewed transcript and an uploaded image.

## Run on Windows

Prerequisites are Node.js 20.19+ or 22.12+, Python 3.10+ and PowerShell 7.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix backend ci
python -m pip install -r ai-service/requirements.txt
.\start_all.bat
```

Open http://127.0.0.1:5173, create an account and open **Processing status** to see what is available. The launcher uses a direct frontend build and Vite Preview. For regular development you can use `npm run dev` from the frontend directory on a machine that allows the Vite Node process to start esbuild.

The Express API listens on port 5000 and FastAPI on 8000. Both bind to loopback. The default store is local JSON in `backend/data`. You can set `CAREPULSE_DATA_DIR` to an absolute local directory for an isolated presentation workspace. Setting `MONGODB_URI` makes MongoDB required for accounts, profiles and consultations. Uploaded image bytes and scan evidence metadata stay on the local disk. If `JWT_SECRET` is unset, the backend creates a new secret on each startup and you sign in again after a restart.

## Walkthrough

1. Create an account. Save any profile fields you want to include in future records. Unconfirmed legacy profile values and older consultation output are excluded from the verified workspace.
2. Open **Scan workbench** and choose a JPEG/PNG you can use in your presentation. Inspect image dimensions, intensity statistics and the SHA-256 fingerprint. Bring the upload directly into an intake.
3. Add your own observations and optionally dictate or enter a transcript. Review it before saving. Browser dictation support and permissions vary, and your browser provider may receive the audio.
4. Open the saved intake to see source-tagged keyword matches, the original inputs, image evidence and user-entered review notes. Keyword matches reflect literal English words, including negated or historical mentions, and serve as an intake index.
5. Save a second intake and compare the records. Matching fingerprints indicate identical uploaded bytes. The PDF contains the intake content. The evidence JSON contains processing metadata and excludes user text, profile data, timestamps, account IDs and image bytes.

6. On a saved intake, open **Ask this intake** to query the recorded symptom terms, the scan output or the input coverage. Each answer links to the source in the record. Questions and answers use deterministic record lookups. The optional read-aloud button uses an on-device browser voice.

## Hosted demo

The root Dockerfile builds the React app and serves it through Express on the host's `PORT`. FastAPI listens on loopback inside the same container. Run `docker build -t carepulse .` followed by `docker run --rm -p 10000:10000 carepulse`, then open `http://localhost:10000`. The `/healthz` endpoint checks Express and the Python service together.

The hosted demo starts with an empty, temporary record store. Use fictional examples for public presentations. The free instance can sleep and its local files can be lost on restart. Whisper and medical detection weights are optional and are excluded from the demo image. Scan measurements and transcript review remain available.

## Optional model inference

Install `ultralytics` and supply a trusted local detection checkpoint trained for the selected category. Configure the matching environment variable before starting FastAPI.

| Category | Variable |
| --- | --- |
| Chest X-Ray | `MEDICAL_YOLO_CHEST_WEIGHTS` |
| Skin Lesion | `MEDICAL_YOLO_SKIN_WEIGHTS` |
| Wound Scan | `MEDICAL_YOLO_WOUND_WEIGHTS` |

The workbench displays the model's actual candidate boxes and scores after successful inference. Technical image measurements remain available without weights. Scan findings, Grad-CAM maps and clinical risk estimates require separate implementation or validation before they can be presented as such.

For English, Tamil and Hindi local speech recognition, download the multilingual Faster Whisper Small checkpoint from Systran on a machine with access to PyPI and Hugging Face. From the project root:

```powershell
python -m pip install faster-whisper==1.2.1
hf download Systran/faster-whisper-small --local-dir ai-service/models/whisper-small
.\start_all.bat
```

For an existing local checkpoint, set `WHISPER_MODEL_PATH` to the absolute model folder, which should contain `config.json`, `model.bin` and `tokenizer.json`. The status page checks configuration. The voice assistant shows whether inference actually returned words and flags uncertain phrases, numerals, and selected English negations and dose units for human review. You can replay at the phrase timestamp, edit the answer, and confirm the exact text that will be saved. Browser dictation and manual transcript review are available independently. Browser dictation may send microphone audio to the browser provider.

### Measure voice accuracy before presenting

Create a UTF-8 JSON manifest containing an array of objects with `audio` (relative path to a 16 kHz mono 16-bit PCM WAV clip, up to 60 seconds), `language` (`en`, `ta` or `hi`), `reference` (a human transcript), and optional `condition` (for example, `quiet` or `background noise`). Use consented speakers and keep the evaluation clips separate from any clips used to tune the system. The script processes the actual recordings using the same voice service as the website. It reports word and character error rates by language and condition, plus the real-time factor including model startup. An empty recognition counts as missed words and characters. Character error is calculated over normalized Unicode code points with spaces removed.

```powershell
$env:WHISPER_MODEL_PATH = (Resolve-Path ai-service/models/whisper-small).Path
python ai-service/evaluate_speech.py path/to/voice-evaluation.json
```

The speech checkpoint is pretrained. Custom fine-tuning, experimental LLM medical guidance, trained medical imaging checkpoints and Grad-CAM require separate data, implementation or validation. Present measured results from your own held-out test runs.

## Training and held-out evaluation

Supply a YOLO dataset YAML with `path`, `train`, `val`, `test` and `names`. Each split must point to its own `images` directory with a sibling `labels` directory. Prepare the splits by patient and use de-identified images with permission. The dataset checker verifies file presence and catches byte-identical duplicates. Patient-level disjointness still needs to be established from the dataset metadata.

```powershell
cd ai-service
python dataset_prep.py --config path/to/dataset.yaml
python train.py --config path/to/dataset.yaml --epochs 25
python evaluate.py --config path/to/dataset.yaml --weights path/to/best.pt
```

Evaluation prints real test-split precision, recall and mAP alongside the checkpoint fingerprint. The old sample dataset and its metrics are excluded from the presentation release. The running intake summary is rule-based and the project is a research prototype for documenting and reviewing evidence.
