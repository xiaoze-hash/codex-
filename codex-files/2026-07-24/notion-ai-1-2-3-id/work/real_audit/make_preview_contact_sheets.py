from __future__ import annotations

from collections import defaultdict
from pathlib import Path

from PIL import Image, ImageOps


ROOT = Path(__file__).resolve().parent
SOURCE_DIR = ROOT / "previews" / "2026W30_v1"
OUTPUT_DIR = ROOT / "contact_sheets"


def main() -> None:
    groups: dict[str, list[Path]] = defaultdict(list)
    for path in sorted(SOURCE_DIR.glob("*.png")):
        group = path.name.split("_", 1)[0]
        groups[group].append(path)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for group, paths in groups.items():
        tiles = []
        for path in paths:
            image = Image.open(path).convert("RGB")
            image = image.crop((0, 0, image.width, min(image.height, 620)))
            image.thumbnail((900, 620))
            tiles.append(ImageOps.expand(image, border=2, fill="#AAB7C4"))

        tile_width = max(tile.width for tile in tiles)
        tile_height = max(tile.height for tile in tiles)
        columns = 2
        rows = (len(tiles) + columns - 1) // columns
        canvas = Image.new(
            "RGB",
            (
                columns * tile_width + (columns + 1) * 20,
                rows * tile_height + (rows + 1) * 20,
            ),
            "white",
        )
        for index, tile in enumerate(tiles):
            x = 20 + (index % columns) * tile_width
            y = 20 + (index // columns) * tile_height
            canvas.paste(tile, (x, y))
        canvas.save(OUTPUT_DIR / f"{group}.png")
        print(OUTPUT_DIR / f"{group}.png")


if __name__ == "__main__":
    main()
