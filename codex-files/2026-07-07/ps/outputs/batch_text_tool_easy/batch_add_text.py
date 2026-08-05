#!/usr/bin/env python3
"""Batch add or replace text overlays on images.

Examples:
  python3 batch_add_text.py --input-dir photos --output-dir out --text "新品上架"
  python3 batch_add_text.py --input-dir photos --output-dir out --csv text.csv
  python3 batch_add_text.py --input-dir photos --output-dir out --csv text.csv --template "{title}\n{price}"
  python3 batch_add_text.py --input-dir photos --output-dir out --csv replace.csv --clear-area 40,40,260,80 --text-xy 48,48
"""

from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path
from typing import Iterable

from PIL import Image, ImageColor, ImageDraw, ImageFont


IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}

DEFAULT_FONT_CANDIDATES = [
    "/System/Library/Fonts/STHeiti Medium.ttc",
    "/System/Library/Fonts/Hiragino Sans GB.ttc",
    "/System/Library/Fonts/PingFang.ttc",
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    "/Library/Fonts/Arial Unicode.ttf",
    "C:/Windows/Fonts/msyh.ttc",
    "C:/Windows/Fonts/simhei.ttf",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
]


def parse_color(value: str, *, default_alpha: int = 255) -> tuple[int, int, int, int]:
    """Parse #RGB, #RRGGBB, color names, or r,g,b[,a]."""
    text = value.strip()
    if "," in text:
        parts = [int(p.strip()) for p in text.split(",")]
        if len(parts) not in (3, 4):
            raise ValueError(f"Invalid color {value!r}; use r,g,b or r,g,b,a")
        r, g, b = parts[:3]
        a = parts[3] if len(parts) == 4 else default_alpha
        return (r, g, b, a)

    parsed = ImageColor.getcolor(text, "RGBA")
    if len(parsed) == 4:
        return parsed
    return (*parsed, default_alpha)


def parse_area(value: str | None) -> tuple[int, int, int, int] | None:
    if not value:
        return None
    parts = [int(float(p.strip())) for p in value.split(",")]
    if len(parts) != 4:
        raise ValueError(f"Invalid area {value!r}; use x,y,width,height")
    x, y, width, height = parts
    if width <= 0 or height <= 0:
        raise ValueError(f"Invalid area {value!r}; width and height must be positive")
    return (x, y, width, height)


def parse_xy(value: str | None) -> tuple[int, int] | None:
    if not value:
        return None
    parts = [int(float(p.strip())) for p in value.split(",")]
    if len(parts) != 2:
        raise ValueError(f"Invalid xy {value!r}; use x,y")
    return (parts[0], parts[1])


def find_font(font_path: str | None, font_size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if font_path:
        return ImageFont.truetype(font_path, font_size)

    for candidate in DEFAULT_FONT_CANDIDATES:
        path = Path(candidate)
        if path.exists():
            return ImageFont.truetype(str(path), font_size)

    return ImageFont.load_default()


def image_files(input_dir: Path, recursive: bool) -> Iterable[Path]:
    pattern = "**/*" if recursive else "*"
    for path in sorted(input_dir.glob(pattern)):
        if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS:
            yield path


def read_csv_rows(csv_path: Path) -> dict[str, dict[str, str]]:
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames:
            raise ValueError("CSV is empty or missing a header row.")

        filename_key = None
        for key in ("filename", "file", "image", "图片", "文件名"):
            if key in reader.fieldnames:
                filename_key = key
                break
        if filename_key is None:
            filename_key = reader.fieldnames[0]

        rows: dict[str, dict[str, str]] = {}
        for row in reader:
            filename = (row.get(filename_key) or "").strip()
            if not filename:
                continue
            rows[Path(filename).name] = {k: (v or "").strip() for k, v in row.items()}
        return rows


def row_to_text(row: dict[str, str], template: str | None) -> str:
    if template:
        return template.format_map(DefaultingDict(row))
    if "text" in row and row["text"]:
        return row["text"]
    if "文字" in row and row["文字"]:
        return row["文字"]

    ignored = {"filename", "file", "image", "图片", "文件名"}
    parts = [f"{k}: {v}" for k, v in row.items() if k not in ignored and v]
    return "\n".join(parts)


def row_to_area(row: dict[str, str] | None) -> tuple[int, int, int, int] | None:
    if not row:
        return None
    if row.get("clear_area"):
        return parse_area(row["clear_area"])
    keys = ("clear_x", "clear_y", "clear_w", "clear_h")
    if all(row.get(key) for key in keys):
        return (
            int(float(row["clear_x"])),
            int(float(row["clear_y"])),
            int(float(row["clear_w"])),
            int(float(row["clear_h"])),
        )
    return None


def row_to_xy(row: dict[str, str] | None) -> tuple[int, int] | None:
    if not row:
        return None
    if row.get("text_xy"):
        return parse_xy(row["text_xy"])
    if row.get("text_x") and row.get("text_y"):
        return (int(float(row["text_x"])), int(float(row["text_y"])))
    return None


def expand_newlines(value: str | None) -> str | None:
    if value is None:
        return None
    return value.replace("\\n", "\n")


class DefaultingDict(dict):
    def __missing__(self, key: str) -> str:
        return ""


def text_width(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, stroke_width: int) -> int:
    if not text:
        return 0
    bbox = draw.textbbox((0, 0), text, font=font, stroke_width=stroke_width)
    return bbox[2] - bbox[0]


def wrap_text(
    draw: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.ImageFont,
    max_width: int,
    stroke_width: int,
) -> list[str]:
    output: list[str] = []
    for raw_line in text.splitlines() or [""]:
        if text_width(draw, raw_line, font, stroke_width) <= max_width:
            output.append(raw_line)
            continue

        tokens = raw_line.split(" ")
        if len(tokens) == 1:
            tokens = list(raw_line)
            separator = ""
        else:
            separator = " "

        line = ""
        for token in tokens:
            candidate = token if not line else f"{line}{separator}{token}"
            if text_width(draw, candidate, font, stroke_width) <= max_width:
                line = candidate
                continue
            if line:
                output.append(line)
            line = token
        if line:
            output.append(line)
    return output


def measure_lines(
    draw: ImageDraw.ImageDraw,
    lines: list[str],
    font: ImageFont.ImageFont,
    line_spacing: int,
    stroke_width: int,
) -> tuple[int, int, list[tuple[int, int]]]:
    sizes: list[tuple[int, int]] = []
    max_width = 0
    total_height = 0
    for line in lines:
        bbox = draw.textbbox((0, 0), line or " ", font=font, stroke_width=stroke_width)
        width = bbox[2] - bbox[0]
        height = bbox[3] - bbox[1]
        sizes.append((width, height))
        max_width = max(max_width, width)
        total_height += height
    total_height += max(0, len(lines) - 1) * line_spacing
    return max_width, total_height, sizes


def anchor_xy(
    image_size: tuple[int, int],
    box_size: tuple[int, int],
    position: str,
    margin: int,
) -> tuple[int, int]:
    image_w, image_h = image_size
    box_w, box_h = box_size
    left = margin
    center_x = (image_w - box_w) // 2
    right = image_w - box_w - margin
    top = margin
    center_y = (image_h - box_h) // 2
    bottom = image_h - box_h - margin

    mapping = {
        "top-left": (left, top),
        "top-center": (center_x, top),
        "top-right": (right, top),
        "center": (center_x, center_y),
        "bottom-left": (left, bottom),
        "bottom-center": (center_x, bottom),
        "bottom-right": (right, bottom),
    }
    return mapping[position]


def clear_area_on_image(
    image: Image.Image,
    area: tuple[int, int, int, int],
    *,
    fill: tuple[int, int, int, int],
    padding: int,
    radius: int,
) -> Image.Image:
    base = image.convert("RGBA")
    draw = ImageDraw.Draw(base)
    x, y, width, height = area
    left = max(0, x - padding)
    top = max(0, y - padding)
    right = min(base.width, x + width + padding)
    bottom = min(base.height, y + height + padding)
    draw.rounded_rectangle((left, top, right, bottom), radius=max(0, radius), fill=fill)
    return base


def draw_overlay(
    image: Image.Image,
    text: str,
    *,
    font: ImageFont.ImageFont,
    position: str,
    text_xy: tuple[int, int] | None,
    margin: int,
    padding: int,
    line_spacing: int,
    max_width_ratio: float,
    text_color: tuple[int, int, int, int],
    stroke_color: tuple[int, int, int, int],
    stroke_width: int,
    box_color: tuple[int, int, int, int] | None,
) -> Image.Image:
    base = image.convert("RGBA")
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    max_text_width = max(1, int(base.width * max_width_ratio) - padding * 2)
    lines = wrap_text(draw, text, font, max_text_width, stroke_width)
    text_w, text_h, line_sizes = measure_lines(draw, lines, font, line_spacing, stroke_width)

    box_w = text_w + padding * 2
    box_h = text_h + padding * 2
    box_x, box_y = text_xy if text_xy is not None else anchor_xy(base.size, (box_w, box_h), position, margin)

    if box_color is not None:
        draw.rounded_rectangle(
            (box_x, box_y, box_x + box_w, box_y + box_h),
            radius=max(0, min(padding, 18)),
            fill=box_color,
        )

    y = box_y + padding
    for line, (line_w, line_h) in zip(lines, line_sizes):
        if position.endswith("center") or position == "center":
            x = box_x + padding + (text_w - line_w) // 2
        elif position.endswith("right"):
            x = box_x + padding + text_w - line_w
        else:
            x = box_x + padding
        draw.text(
            (x, y),
            line,
            font=font,
            fill=text_color,
            stroke_width=stroke_width,
            stroke_fill=stroke_color,
        )
        y += line_h + line_spacing

    return Image.alpha_composite(base, overlay)


def save_image(image: Image.Image, source: Image.Image, output_path: Path, quality: int) -> None:
    suffix = output_path.suffix.lower()
    save_kwargs = {}
    if suffix in {".jpg", ".jpeg"}:
        save_kwargs["quality"] = quality
        save_kwargs["optimize"] = True
        exif = source.info.get("exif")
        if exif:
            save_kwargs["exif"] = exif
        image = image.convert("RGB")
    elif suffix == ".webp":
        save_kwargs["quality"] = quality
    output_path.parent.mkdir(parents=True, exist_ok=True)
    image.save(output_path, **save_kwargs)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Batch add or replace text overlays on images.")
    parser.add_argument("--input-dir", required=True, type=Path, help="Folder containing source images.")
    parser.add_argument("--output-dir", required=True, type=Path, help="Folder for processed images.")
    parser.add_argument("--csv", type=Path, help="CSV with filename,text columns, or filename plus template columns.")
    parser.add_argument("--text", help="Static text used for every image, or fallback text when CSV has no match.")
    parser.add_argument("--template", help='CSV template, e.g. "{title}\\n{price}".')
    parser.add_argument("--recursive", action="store_true", help="Process images in subfolders too.")
    parser.add_argument("--position", default="bottom-right", choices=[
        "top-left", "top-center", "top-right", "center", "bottom-left", "bottom-center", "bottom-right"
    ])
    parser.add_argument("--text-xy", help="Exact text box top-left coordinate, x,y. Overrides --position.")
    parser.add_argument("--clear-area", help="Cover old text before writing new text: x,y,width,height.")
    parser.add_argument("--clear-color", default="255,255,255,255", help="Replacement cover color, default white.")
    parser.add_argument("--clear-padding", type=int, default=0, help="Expand clear area by this many pixels.")
    parser.add_argument("--clear-radius", type=int, default=0, help="Corner radius for clear area.")
    parser.add_argument("--font", help="Path to a .ttf/.ttc font file.")
    parser.add_argument("--font-size", type=int, default=48)
    parser.add_argument("--color", default="white", help="Text color, e.g. white, #ffffff, or 255,255,255,255.")
    parser.add_argument("--stroke-color", default="black")
    parser.add_argument("--stroke-width", type=int, default=2)
    parser.add_argument("--box-color", default="0,0,0,130", help="Background box color r,g,b,a. Use --no-box to disable.")
    parser.add_argument("--no-box", action="store_true")
    parser.add_argument("--padding", type=int, default=20)
    parser.add_argument("--margin", type=int, default=36)
    parser.add_argument("--line-spacing", type=int, default=10)
    parser.add_argument("--max-width-ratio", type=float, default=0.88)
    parser.add_argument("--quality", type=int, default=92)
    parser.add_argument("--suffix", default="", help='Add suffix before extension, e.g. "_text".')
    return parser


def main() -> int:
    args = build_parser().parse_args()
    args.text = expand_newlines(args.text)
    args.template = expand_newlines(args.template)

    if not args.input_dir.exists():
        print(f"Input folder not found: {args.input_dir}", file=sys.stderr)
        return 2
    if not args.csv and not args.text:
        print("Provide --text or --csv.", file=sys.stderr)
        return 2

    csv_rows = read_csv_rows(args.csv) if args.csv else {}
    font = find_font(args.font, args.font_size)
    text_color = parse_color(args.color)
    stroke_color = parse_color(args.stroke_color)
    box_color = None if args.no_box else parse_color(args.box_color, default_alpha=130)
    clear_area = parse_area(args.clear_area)
    text_xy = parse_xy(args.text_xy)
    clear_color = parse_color(args.clear_color)

    total = 0
    skipped = 0
    for source_path in image_files(args.input_dir, args.recursive):
        row = csv_rows.get(source_path.name)
        text = row_to_text(row, args.template) if row else (args.text or "")
        if not text:
            print(f"skip: no text for {source_path.name}")
            skipped += 1
            continue

        relative = source_path.relative_to(args.input_dir)
        output_name = f"{relative.stem}{args.suffix}{relative.suffix}"
        output_path = args.output_dir / relative.with_name(output_name)
        image_clear_area = row_to_area(row) or clear_area
        image_text_xy = row_to_xy(row) or text_xy

        with Image.open(source_path) as source:
            working = source
            if image_clear_area:
                working = clear_area_on_image(
                    source,
                    image_clear_area,
                    fill=clear_color,
                    padding=args.clear_padding,
                    radius=args.clear_radius,
                )
            result = draw_overlay(
                working,
                text,
                font=font,
                position=args.position,
                text_xy=image_text_xy,
                margin=args.margin,
                padding=args.padding,
                line_spacing=args.line_spacing,
                max_width_ratio=args.max_width_ratio,
                text_color=text_color,
                stroke_color=stroke_color,
                stroke_width=args.stroke_width,
                box_color=box_color,
            )
            save_image(result, source, output_path, args.quality)

        print(f"ok: {source_path.name} -> {output_path}")
        total += 1

    print(f"Done. processed={total}, skipped={skipped}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
