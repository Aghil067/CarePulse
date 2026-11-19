"""Validate the integrity of explicit, pre-split YOLO data."""

import argparse
import hashlib
from pathlib import Path

import yaml

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}


def validate_dataset(config_path):
    config = Path(config_path).resolve(strict=True)
    settings = yaml.safe_load(config.read_text(encoding="utf-8-sig"))
    if not isinstance(settings, dict) or "path" not in settings or not settings.get("names"):
        raise ValueError("Specify a dataset root and class names in the YAML")
    root = (config.parent / settings["path"]).resolve(strict=True)
    seen = {}
    counts = {}
    for split in ("train", "val", "test"):
        images = (root / settings[split]).resolve(strict=True)
        if images.name != "images" or not images.is_dir():
            raise ValueError(f"{split} must point to an images directory")
        items = sorted(path for path in images.rglob("*") if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS)
        if not items:
            raise ValueError(f"{split} has no JPEG or PNG images")
        counts[split] = len(items)
        for image in items:
            label = images.parent / "labels" / image.relative_to(images).with_suffix(".txt")
            if not label.is_file():
                raise ValueError(f"Missing annotation for {image.name} in {split}. Use an empty label for a verified negative.")
            digest = hashlib.sha256(image.read_bytes()).hexdigest()
            if digest in seen:
                raise ValueError(f"Duplicate image bytes in dataset: {image.name} matches {seen[digest]}")
            seen[digest] = f"{split}/{image.name}"
    return settings, root, counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True)
    args = parser.parse_args()
    _, _, counts = validate_dataset(args.config)
    print(counts)
