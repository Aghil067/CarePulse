import hashlib
import importlib.util
import os
import time
from functools import lru_cache
from pathlib import Path
from threading import Lock

import cv2
import numpy as np

DOMAINS = {
    "Chest X-Ray": "CHEST",
    "Skin Lesion": "SKIN",
    "Wound Scan": "WOUND",
}
model_lock = Lock()


def checkpoint_for(domain):
    setting = DOMAINS[domain]
    value = os.getenv(f"MEDICAL_YOLO_{setting}_WEIGHTS")
    path = Path(value).expanduser().resolve() if value else None
    return path if path and path.is_file() and path.suffix.lower() == ".pt" else None


@lru_cache(maxsize=3)
def load_model(path):
    from ultralytics import YOLO

    model = YOLO(str(path))
    if model.task != "detect":
        raise ValueError("A detection checkpoint is required")
    return model, file_hash(path)


def file_hash(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


class MedicalYOLOService:
    def capabilities(self):
        return {
            domain: {
                "configured": bool(checkpoint_for(domain) and importlib.util.find_spec("ultralytics")),
                "checkpoint": checkpoint_for(domain).name if checkpoint_for(domain) else None,
            }
            for domain in DOMAINS
        }

    def detect_abnormalities(self, image_bytes, domain):
        start = time.perf_counter()
        if domain not in DOMAINS:
            raise ValueError("Choose a supported image category")
        try:
            image = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR) if image_bytes else None
        except cv2.error as error:
            raise ValueError("Upload a valid JPEG or PNG image within the image size limit") from error
        if image is None:
            raise ValueError("Upload a valid JPEG or PNG image")
        height, width = image.shape[:2]
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        result = {
            "success": True,
            "supportedDomain": domain,
            "scanStatus": "quality_only",
            "sha256": hashlib.sha256(image_bytes).hexdigest(),
            "quality": {
                "width": width,
                "height": height,
                "bytes": len(image_bytes),
                "meanIntensity": round(float(gray.mean()), 2),
                "intensityStdDev": round(float(gray.std()), 2),
                "laplacianVariance": round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 2),
            },
            "detections": [],
        }
        checkpoint = checkpoint_for(domain)
        if checkpoint and importlib.util.find_spec("ultralytics"):
            try:
                with model_lock:
                    model, digest = load_model(checkpoint)
                    prediction = model.predict(image, verbose=False)[0]
                    rows = prediction.boxes.data.cpu().tolist()
                result.update(
                    scanStatus="inference_completed",
                    model={"checkpoint": checkpoint.name, "sha256": digest, "engine": "Ultralytics YOLO"},
                    detections=[
                        {
                            "class": prediction.names[int(class_id)],
                            "confidence": score,
                            "bbox": dict(zip(("x1", "y1", "x2", "y2"), (x1, y1, x2, y2))),
                        }
                        for x1, y1, x2, y2, score, class_id in rows
                    ],
                )
            except Exception:
                result["scanStatus"] = "inference_failed"
        result["processingTime"] = round(time.perf_counter() - start, 4)
        return result


yolo_service = MedicalYOLOService()
