from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from statistics import fmean
from typing import Any

from openpyxl import load_workbook


INVENTORY_PATH = Path(__file__).with_name("export_inventory.json")
OUTPUT_PATH = Path(__file__).with_name("export_profile.json")


def normalize_text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).replace("\r", "\n").strip()


def read_records(path: Path) -> tuple[list[str], list[dict[str, Any]]]:
    workbook = load_workbook(path, read_only=True, data_only=True)
    worksheet = workbook.worksheets[0]
    worksheet.reset_dimensions()
    rows = worksheet.iter_rows(values_only=True)
    headers = [normalize_text(value) for value in next(rows)]
    records = []
    for row in rows:
        values = list(row[: len(headers)])
        if not any(value not in (None, "") for value in values):
            continue
        records.append(dict(zip(headers, values)))
    workbook.close()
    return headers, records


def as_float(value: Any) -> float | None:
    if value in (None, ""):
        return None
    if isinstance(value, (int, float)):
        number = float(value)
    else:
        text = normalize_text(value).replace("%", "")
        try:
            number = float(text)
        except ValueError:
            return None
        if "%" in normalize_text(value):
            number /= 100
    if number > 1:
        number /= 100
    return number


def split_people(value: Any) -> list[str]:
    text = normalize_text(value)
    if not text:
        return []
    return [
        part.strip()
        for part in re.split(r"[\n,，、;；]+", text)
        if part.strip()
    ]


def rate_summary(records: list[dict[str, Any]], field: str) -> dict[str, Any] | None:
    values = [as_float(record.get(field)) for record in records]
    numbers = [value for value in values if value is not None]
    if not numbers:
        return None
    return {
        "count": len(numbers),
        "min": min(numbers),
        "max": max(numbers),
        "mean": fmean(numbers),
    }


def score_profile(headers: list[str], records: list[dict[str, Any]]) -> dict[str, Any]:
    person_records = [
        record
        for record in records
        if normalize_text(record.get("考试人员"))
        and normalize_text(record.get("人员账号"))
        and normalize_text(record.get("角色名称"))
    ]
    summary_records = [
        record for record in records if record not in person_records
    ]
    accounts = [
        normalize_text(record.get("人员账号")) for record in person_records
    ]
    roles = Counter(
        normalize_text(record.get("角色名称"))
        for record in person_records
        if normalize_text(record.get("角色名称"))
    )
    progress = Counter(
        normalize_text(record.get("考核进度")) or "(空)"
        for record in person_records
    )
    completed_people = 0
    for record in person_records:
        match = re.fullmatch(
            r"\s*(\d+)\s*/\s*(\d+)\s*",
            normalize_text(record.get("考核进度")),
        )
        if match and match.group(1) == match.group(2):
            completed_people += 1
    rate_fields = [header for header in headers if "正确率" in header]
    return {
        "headers": headers,
        "raw_rows": len(records),
        "people_rows": len(person_records),
        "summary_rows": len(summary_records),
        "completed_people": completed_people,
        "unique_accounts": len({account for account in accounts if account}),
        "duplicate_account_rows": len(accounts)
        - len({account for account in accounts if account}),
        "role_counts": dict(sorted(roles.items())),
        "progress_counts": dict(sorted(progress.items())),
        "rate_summary": {
            field: summary
            for field in rate_fields
            if (summary := rate_summary(person_records, field)) is not None
        },
    }


def question_profile(headers: list[str], records: list[dict[str, Any]]) -> dict[str, Any]:
    question_ids = [
        normalize_text(record.get("题目ID"))
        for record in records
        if normalize_text(record.get("题目ID"))
    ]
    wrong_people_counts = [
        len(split_people(record.get("错题人"))) for record in records
    ]
    error_types = Counter(
        normalize_text(record.get("错误类型")) or "(空)"
        for record in records
    )
    return {
        "headers": headers,
        "question_rows": len(records),
        "unique_question_ids": len(set(question_ids)),
        "duplicate_question_id_rows": len(question_ids) - len(set(question_ids)),
        "correct_rate_summary": rate_summary(records, "正确率"),
        "questions_with_wrong_people": sum(
            count > 0 for count in wrong_people_counts
        ),
        "max_wrong_people_in_cell": max(wrong_people_counts, default=0),
        "error_type_counts": dict(sorted(error_types.items())),
        "contains_raw_question_content": "题目内容" in headers,
    }


def main() -> None:
    inventory = json.loads(INVENTORY_PATH.read_text(encoding="utf-8"))
    duplicate_names = set()
    for group in inventory["duplicate_groups"]:
        ordered = sorted(
            group,
            key=lambda name: (
                bool(re.search(r"\s*\(\d+\)(?=\.xlsx$)", name)),
                name,
            ),
        )
        duplicate_names.update(ordered[1:])
    profiles = []
    pair_index: dict[str, dict[str, list[str]]] = defaultdict(
        lambda: {"score": [], "question": []}
    )
    for item in inventory["files"]:
        if item["file_name"] in duplicate_names:
            continue
        headers, records = read_records(Path(item["path"]))
        profile = {
            "file_name": item["file_name"],
            "path": item["path"],
            "sha256": item["sha256"],
            "pair_key": item["pair_key"],
            "kind": item["kind"],
            "profile": (
                score_profile(headers, records)
                if item["kind"] == "score"
                else question_profile(headers, records)
            ),
        }
        profiles.append(profile)
        pair_index[item["pair_key"]][item["kind"]].append(item["file_name"])
    payload = {
        "logical_file_count": len(profiles),
        "ignored_exact_duplicates": sorted(duplicate_names),
        "pair_count": len(pair_index),
        "pairs": [
            {"pair_key": key, **value}
            for key, value in sorted(pair_index.items())
        ],
        "files": profiles,
    }
    OUTPUT_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(
        json.dumps(
            {
                "output": str(OUTPUT_PATH),
                "logical_file_count": len(profiles),
                "pair_count": len(pair_index),
                "ignored_exact_duplicates": sorted(duplicate_names),
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
