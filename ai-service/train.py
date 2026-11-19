"""Train a YOLO detector on an explicitly supplied, annotated dataset."""

import argparse
from pathlib import Path
from tempfile import TemporaryDirectory

import yaml

from dataset_prep import validate_dataset


def train(args):
    config, root, counts = validate_dataset(args.config)
    print(f"Images per split: {counts}")
    from ultralytics import YOLO

    model = YOLO(args.weights)
    if model.task != "detect":
        raise ValueError("Training requires a detection model")
    config["path"] = str(root)
    with TemporaryDirectory() as directory:
        resolved = Path(directory) / "dataset.yaml"
        resolved.write_text(yaml.safe_dump(config), encoding="utf-8")
        model.train(data=str(resolved), epochs=args.epochs, imgsz=args.img, batch=args.batch,
                    device=args.device, project=str(Path("outputs").resolve()), name="medical_yolo")
        print(f"Best checkpoint: {model.trainer.best}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True)
    parser.add_argument("--weights", default="yolov8n.pt")
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--img", type=int, default=512)
    parser.add_argument("--batch", type=int, default=4)
    parser.add_argument("--device", default="cpu")
    train(parser.parse_args())
