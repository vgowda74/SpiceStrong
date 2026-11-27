"""Copy the user's exact product thumbnail pixels into standalone app assets."""
import argparse
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "assets/images/workouts/equipment"
# These inner rectangles exclude the other app's text, switches, and tile corners.
REFERENCES = {
    "barbell": (1, (39, 451, 134, 546)),
    "dumbbells": (1, (39, 920, 134, 1015)),
    "kettlebell": (1, (39, 1037, 134, 1132)),
    "bench": (9, (39, 471, 134, 566)),
    "pull-up-bar": (8, (39, 479, 134, 574)),
    "dip-bars": (8, (39, 714, 134, 809)),
    "squat-rack": (8, (39, 831, 134, 926)),
    "cable": (6, (39, 461, 134, 556)),
    "machine": (2, (39, 359, 134, 454)),
    "resistance-band": (3, (39, 693, 134, 788)),
    "stability-ball": (3, (39, 576, 134, 671)),
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("reference_folder", type=Path)
    arguments = parser.parse_args()
    DESTINATION.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for name, (number, rectangle) in REFERENCES.items():
        source = arguments.reference_folder / f"{number}-Pasted-Image-1.jpg"
        with Image.open(source) as screenshot:
            if screenshot.size != (588, 1280):
                raise ValueError("The supplied reference dimensions changed; recheck crop positions.")
            photo = screenshot.convert("RGB").crop(rectangle)
            photo.save(DESTINATION / f"{name}.png", optimize=True)
        manifest[name] = {"reference": source.name, "rectangle": rectangle, "pixels": [95, 95]}
    (DESTINATION / "references.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Saved {len(REFERENCES)} exact equipment thumbnails from the supplied references.")


if __name__ == "__main__":
    main()
