import base64
import hashlib
import importlib.util
import math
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


def encode_preview(bgr_image, max_dim=480):
    h, w = bgr_image.shape[:2]
    scale = min(1.0, max_dim / max(w, h))
    resized = cv2.resize(bgr_image, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA) if scale < 1.0 else bgr_image
    ok, buf = cv2.imencode(".jpg", resized, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
    if not ok:
        return None
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def build_scan_visuals(image, gray):
    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
    enhanced_gray = clahe.apply(gray)
    clahe_bgr = cv2.cvtColor(enhanced_gray, cv2.COLOR_GRAY2BGR)

    edges = cv2.Laplacian(cv2.GaussianBlur(gray, (3, 3), 0), cv2.CV_16S, ksize=3)
    abs_edges = cv2.convertScaleAbs(edges)
    edges_bgr = cv2.applyColorMap(abs_edges, cv2.COLORMAP_OCEAN)

    luminance_bgr = cv2.applyColorMap(enhanced_gray, cv2.COLORMAP_VIRIDIS)

    hist_vals = cv2.calcHist([gray], [0], None, [16], [0, 256]).flatten()
    total_pixels = max(1, int(gray.size))
    histogram = [
        {"range": f"{i * 16}-{i * 16 + 15}", "pct": round(float(val) * 100.0 / total_pixels, 2)}
        for i, val in enumerate(hist_vals)
    ]

    mean_val = float(gray.mean())
    std_val = float(gray.std())
    lap_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    sharpness = "Sharp" if lap_var >= 140 else "Moderate" if lap_var >= 45 else "Soft / Low edge detail"
    exposure = "Underexposed / Dark" if mean_val < 55 else "Overexposed / Bright" if mean_val > 205 else "Balanced exposure"
    contrast = "High dynamic range" if std_val >= 55 else "Moderate contrast" if std_val >= 28 else "Low contrast"

    b, g, r = cv2.split(image)
    chroma_diff = float(np.mean(np.abs(b.astype(np.int16) - r.astype(np.int16))))
    color_mode = "Grayscale / Monochrome" if chroma_diff < 3.5 else "Color RGB"

    h, w = image.shape[:2]
    divisor = math.gcd(w, h) or 1
    assessment = {
        "sharpnessLabel": sharpness,
        "exposureLabel": exposure,
        "contrastLabel": contrast,
        "colorMode": color_mode,
        "aspectRatio": f"{w // divisor}:{h // divisor}",
    }
    previews = {
        "clahe": encode_preview(clahe_bgr),
        "edges": encode_preview(edges_bgr),
        "luminanceMap": encode_preview(luminance_bgr),
    }
    return assessment, histogram, previews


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
        assessment, histogram, previews = build_scan_visuals(image, gray)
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
            "assessment": assessment,
            "histogram": histogram,
            "previews": previews,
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
