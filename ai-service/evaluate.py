"""Evaluate a local detector checkpoint on the explicitly supplied test split."""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import yaml

from dataset_prep import validate_dataset
from app.services.yolo_service import file_hash


def evaluate(args):
    config, root, counts = validate_dataset(args.config)
    checkpoint = Path(args.weights).resolve(strict=True)
    from ultralytics import YOLO

    model = YOLO(str(checkpoint))
    if model.task != "detect":
        raise ValueError("Evaluation requires a detection checkpoint")
    config["path"] = str(root)
    with TemporaryDirectory() as directory:
        resolved = Path(directory) / "dataset.yaml"
        resolved.write_text(yaml.safe_dump(config), encoding="utf-8")
        metrics = model.val(data=str(resolved), split="test", device=args.device, imgsz=args.img, plots=False)
    output = {
        "split": "test",
        "testImages": counts["test"],
        "checkpoint": checkpoint.name,
        "sha256": file_hash(checkpoint),
        "precision": float(metrics.box.mp),
        "recall": float(metrics.box.mr),
        "mAP50": float(metrics.box.map50),
        "mAP50_95": float(metrics.box.map),
    }
    print(json.dumps(output, indent=2, allow_nan=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True)
    parser.add_argument("--weights", required=True)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--img", type=int, default=512)
    evaluate(parser.parse_args())
