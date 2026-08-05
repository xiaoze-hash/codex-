from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from typing import Any

from openpyxl import load_workbook


SOURCE_DIR = Path("/Users/caochenghua/Downloads")
OUTPUT_PATH = Path(__file__).with_name("export_inventory.json")
FILE_PATTERN = "实战考核*2026_07_24*.xlsx"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def normalize_value(value: Any) -> Any:
    if value is None or isinstance(value, (int, float, bool)):
        return value
    text = str(value).replace("\r", " ").replace("\n", " ").strip()
    return text[:160] + ("..." if len(text) > 160 else "")


def classify_file(path: Path) -> str:
    if "得分统计" in path.name:
        return "score"
    if "题目统计" in path.name:
        return "question"
    return "unknown"


def pair_key(path: Path) -> str:
    name = re.sub(r"\s*\(\d+\)(?=\.xlsx$)", "", path.name)
    name = re.sub(r"-(得分统计|题目统计)导出\d{4}_\d{2}_\d{2}\.xlsx$", "", name)
    return name


def row_preview(row) -> list[Any]:
    values = [normalize_value(cell.value) for cell in row]
    while values and values[-1] is None:
        values.pop()
    return values


def inspect_file(path: Path) -> dict[str, Any]:
    workbook = load_workbook(path, read_only=True, data_only=False)
    sheets = []
    for worksheet in workbook.worksheets:
        # 易盾导出文件的 dimension 固定写成 A1，必须忽略该元数据并扫描实际单元格。
        worksheet.reset_dimensions()
        top_rows = []
        last_nonempty_row = 0
        last_nonempty_column = 0
        for row_index, row in enumerate(worksheet.iter_rows(), start=1):
            values = row_preview(row)
            if any(value not in (None, "") for value in values):
                last_nonempty_row = row_index
                last_nonempty_column = max(last_nonempty_column, len(values))
                if len(top_rows) < 12:
                    top_rows.append({"row": row_index, "values": values})
        sheets.append(
            {
                "name": worksheet.title,
                "max_row": last_nonempty_row,
                "max_column": last_nonempty_column,
                "top_rows": top_rows,
            }
        )
    workbook.close()
    return {
        "file_name": path.name,
        "path": str(path),
        "kind": classify_file(path),
        "pair_key": pair_key(path),
        "size_bytes": path.stat().st_size,
        "sha256": sha256_file(path),
        "sheets": sheets,
    }


def main() -> None:
    files = sorted(SOURCE_DIR.glob(FILE_PATTERN))
    inventory = [inspect_file(path) for path in files]
    hash_groups: dict[str, list[str]] = {}
    for item in inventory:
        hash_groups.setdefault(item["sha256"], []).append(item["file_name"])
    duplicate_groups = [
        names for names in hash_groups.values() if len(names) > 1
    ]
    payload = {
        "source_dir": str(SOURCE_DIR),
        "file_count": len(inventory),
        "duplicate_groups": duplicate_groups,
        "files": inventory,
    }
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(
        json.dumps(
            {
                "output": str(OUTPUT_PATH),
                "file_count": len(inventory),
                "duplicate_groups": duplicate_groups,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
