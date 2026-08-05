from pathlib import Path

from PIL import Image, ImageDraw


root = Path(__file__).parent / "qa_render_20260723"
pages = sorted(
    root.glob("page-*.jpg"),
    key=lambda path: int(path.stem.rsplit("-", 1)[1]),
)
columns = 4
rows = 5
thumb_width = 220
thumb_height = 311
gutter = 16
label_height = 22
chunk_size = columns * rows

for chunk_index in range(0, len(pages), chunk_size):
    chunk = pages[chunk_index:chunk_index + chunk_size]
    sheet = Image.new(
        "RGB",
        (
            columns * (thumb_width + gutter) + gutter,
            rows * (thumb_height + label_height + gutter) + gutter,
        ),
        "white",
    )
    draw = ImageDraw.Draw(sheet)
    for index, page_path in enumerate(chunk):
        page_number = int(page_path.stem.rsplit("-", 1)[1])
        with Image.open(page_path) as opened:
            page = opened.convert("RGB")
            page.thumbnail((thumb_width, thumb_height), Image.Resampling.LANCZOS)
            x = gutter + (index % columns) * (thumb_width + gutter)
            y = gutter + (index // columns) * (thumb_height + label_height + gutter)
            sheet.paste(page, (x, y + label_height))
            draw.text((x, y + 3), f"Page {page_number}", fill="black")
    output = root / f"contact-{chunk_index // chunk_size + 1}.jpg"
    sheet.save(output, "JPEG", quality=88, optimize=True)

print(f"pages={len(pages)} contacts={(len(pages) + chunk_size - 1) // chunk_size}")
