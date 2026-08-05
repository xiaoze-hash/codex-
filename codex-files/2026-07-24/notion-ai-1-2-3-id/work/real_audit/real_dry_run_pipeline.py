#!/usr/bin/env python3
from __future__ import annotations

import csv
import hashlib
import html
import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from statistics import fmean
from typing import Any

from openpyxl import load_workbook
from reportlab.graphics.charts.barcharts import HorizontalBarChart, VerticalBarChart
from reportlab.graphics.shapes import Drawing, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parent
INVENTORY_PATH = ROOT / "export_inventory.json"
NOTION_SCHEMA_PATH = ROOT / "notion_schema_audit.json"
OUTPUT_DIR = ROOT.parents[1] / "outputs" / "real_dry_run_2026W30_v1"
PDF_DIR = OUTPUT_DIR / "pdf"
PERIOD = "2026.07.17-07.24"
ISO_WEEK = "2026W30"
REPORT_VERSION = "v1"
PDF_FONT_NAME = "STHeitiEmbed"
PDF_FONT_PATH = Path("/System/Library/Fonts/STHeiti Medium.ttc")


SCORE_HEADERS = [
    "unique_key",
    "task_key_local",
    "task_id",
    "period",
    "iso_week",
    "notion_group",
    "queue",
    "person_id",
    "person_name",
    "team",
    "progress",
    "progress_completed",
    "progress_total",
    "is_completed",
    "security_correct",
    "security_wrong",
    "security_rate",
    "label_correct",
    "label_wrong",
    "label_rate",
    "overall_correct",
    "overall_wrong",
    "overall_rate",
    "question_set",
    "source_file_sha256",
    "data_batch",
    "report_version",
    "data_status",
]

WRONG_HEADERS = [
    "unique_key",
    "task_key_local",
    "task_id",
    "period",
    "iso_week",
    "notion_group",
    "queue",
    "question_id",
    "safe_question_title",
    "question_content_sha256",
    "sample_type",
    "correct_result",
    "correct_category",
    "correct_label",
    "label_l1",
    "label_l2",
    "label_l3",
    "correct_rate",
    "answered_count",
    "wrong_count_for_question",
    "person_id",
    "person_name",
    "actual_result",
    "actual_category",
    "actual_label",
    "error_type",
    "source_file_sha256",
    "data_batch",
    "report_version",
    "data_status",
]


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def sha256_text(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def read_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def write_csv(
    path: Path,
    rows: list[dict[str, Any]],
    headers: list[str],
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=headers,
            extrasaction="ignore",
        )
        writer.writeheader()
        writer.writerows(rows)


def normalize_text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).replace("\r", "\n").strip()


def as_int(value: Any) -> int:
    if value in (None, ""):
        return 0
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, (int, float)):
        return int(value)
    match = re.search(r"-?\d+", normalize_text(value))
    return int(match.group()) if match else 0


def as_rate(value: Any) -> float | None:
    if value in (None, ""):
        return None
    if isinstance(value, (int, float)):
        number = float(value)
        return number / 100 if number > 1 else number
    text = normalize_text(value)
    match = re.search(r"(-?\d+(?:\.\d+)?)\s*%", text)
    if match:
        return float(match.group(1)) / 100
    try:
        number = float(text)
    except ValueError:
        return None
    return number / 100 if number > 1 else number


def parse_rate_detail(value: Any) -> tuple[float | None, int | None, int | None]:
    rate = as_rate(value)
    text = normalize_text(value)
    match = re.search(r"\((\d+)\s*/\s*(\d+)\)", text)
    if not match:
        return rate, None, None
    return rate, int(match.group(1)), int(match.group(2))


def parse_progress(value: Any) -> tuple[int, int]:
    text = normalize_text(value)
    match = re.fullmatch(r"\s*(\d+)\s*/\s*(\d+)\s*", text)
    if not match:
        return 0, 0
    return int(match.group(1)), int(match.group(2))


def split_people(value: Any) -> list[str]:
    text = normalize_text(value)
    if not text:
        return []
    return [
        item.strip()
        for item in re.split(r"[\n,，、;；]+", text)
        if item.strip()
    ]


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


def canonical_inventory(inventory: dict[str, Any]) -> list[dict[str, Any]]:
    ignored = set()
    for group in inventory["duplicate_groups"]:
        ordered = sorted(
            group,
            key=lambda name: (
                bool(re.search(r"\s*\(\d+\)(?=\.xlsx$)", name)),
                name,
            ),
        )
        ignored.update(ordered[1:])
    return [
        item
        for item in inventory["files"]
        if item["file_name"] not in ignored
    ]


def classify_pair(pair_key: str) -> dict[str, str]:
    if "国内初审-融媒体短文本" in pair_key:
        return {"notion_group": "易盾人审", "queue": "融媒体短文本"}
    if "国内初审-融媒体-" in pair_key:
        return {"notion_group": "易盾人审", "queue": "融媒体"}
    if "国内初审-图片" in pair_key:
        return {"notion_group": "易盾人审", "queue": "图片"}
    if "国内初审-昵称" in pair_key:
        return {"notion_group": "易盾人审", "queue": "昵称"}
    if "存量-图片" in pair_key:
        return {"notion_group": "存量人审", "queue": "图片"}
    if "实战考核io-" in pair_key:
        return {"notion_group": "IO人审", "queue": "图片"}
    if "实战考核海外小镇" in pair_key:
        return {"notion_group": "海外小镇人审", "queue": "图片"}
    if "实战考核小镇" in pair_key:
        return {"notion_group": "小镇人审", "queue": "图片"}
    raise ValueError(f"无法识别任务映射: {pair_key}")


def task_name(pair_key: str) -> str:
    return pair_key.removeprefix("实战考核")


def label_levels(label: str) -> tuple[str, str, str]:
    first = re.split(r"[、，,;；]", label)[0].strip()
    parts = [part.strip() for part in first.split("/") if part.strip()]
    if len(parts) >= 3:
        return tuple(parts[-3:])  # type: ignore[return-value]
    padded = (parts + ["", "", ""])[:3]
    return padded[0], padded[1], padded[2]


def sample_type(correct_result: str) -> str:
    compact = correct_result.replace(" ", "")
    if compact in {"通过", "放行", "正常"}:
        return "white"
    return "black"


def standard_score_row(
    source: dict[str, Any],
    config: dict[str, str],
    task_key: str,
    pair_key: str,
    source_hash: str,
) -> dict[str, Any]:
    completed, total = parse_progress(source.get("考核进度"))
    if "安全审核正确量" in source:
        security_correct = as_int(source.get("安全审核正确量"))
        security_wrong = as_int(source.get("安全审核错误量"))
        security_rate = as_rate(source.get("安全审核正确率"))
        label_correct = as_int(source.get("标签审核正确量"))
        label_wrong = as_int(source.get("标签审核错误量"))
        label_rate = as_rate(source.get("标签审核正确率"))
        overall_correct = as_int(source.get("综合审核正确量"))
        overall_wrong = as_int(source.get("综合审核错误量"))
        overall_rate = as_rate(source.get("综合审核正确率"))
    else:
        security_correct = as_int(source.get("审核正确量"))
        security_wrong = as_int(source.get("审核错误量"))
        security_rate = as_rate(source.get("正确率"))
        label_correct = 0
        label_wrong = as_int(source.get("标签错误数"))
        label_rate = None
        overall_correct = security_correct
        overall_wrong = security_wrong
        overall_rate = security_rate
    person_id = normalize_text(source.get("人员账号"))
    return {
        "unique_key": f"{task_key}|{person_id}",
        "task_key_local": task_key,
        "task_id": "",
        "period": PERIOD,
        "iso_week": ISO_WEEK,
        "notion_group": config["notion_group"],
        "queue": config["queue"],
        "person_id": person_id,
        "person_name": normalize_text(source.get("考试人员")),
        "team": normalize_text(source.get("角色名称")),
        "progress": normalize_text(source.get("考核进度")),
        "progress_completed": completed,
        "progress_total": total,
        "is_completed": bool(total and completed == total),
        "security_correct": security_correct,
        "security_wrong": security_wrong,
        "security_rate": security_rate,
        "label_correct": label_correct,
        "label_wrong": label_wrong,
        "label_rate": label_rate,
        "overall_correct": overall_correct,
        "overall_wrong": overall_wrong,
        "overall_rate": overall_rate,
        "question_set": task_name(pair_key),
        "source_file_sha256": source_hash,
        "data_batch": f"{ISO_WEEK}|{config['notion_group']}|{config['queue']}",
        "report_version": REPORT_VERSION,
        "data_status": "dry_run_cleaned",
    }


def notion_score_properties(
    record: dict[str, Any],
    schema: dict[str, Any],
) -> dict[str, Any]:
    headers = schema["headers"]
    date_field = "日期" if "日期" in headers and "测试日期" not in headers else "测试日期"
    properties = {
        date_field: record["period"],
        "队列": record["queue"],
        "考试人员": record["person_name"],
        "角色名称": record["team"],
        "考核进度": record["progress"],
        "使用题集": record["question_set"],
    }
    source_map = {
        "安全审核正确量": "security_correct",
        "安全审核错误量": "security_wrong",
        "安全审核正确率": "security_rate",
        "标签审核正确量": "label_correct",
        "标签审核错误量": "label_wrong",
        "标签审核正确率": "label_rate",
        "综合审核正确量": "overall_correct",
        "综合审核错误量": "overall_wrong",
        "综合审核正确率": "overall_rate",
        "审核正确量": "overall_correct",
        "审核错误量": "overall_wrong",
        "安全正确率": "overall_rate",
        "审核正确率": "overall_rate",
    }
    for target, source_key in source_map.items():
        if target in headers:
            properties[target] = record[source_key]
    return properties


def notion_wrong_properties(
    record: dict[str, Any],
    schema: dict[str, Any],
) -> dict[str, Any]:
    headers = schema["headers"]
    candidates = {
        "测试日期": record["period"],
        "队列": record["queue"],
        "题目内容": record["safe_question_title"],
        "题目ID": record["question_id"],
        "正确结果": record["correct_result"],
        "正确标签": record["correct_label"],
        "正确率": record["correct_rate"],
        "错题人": record["person_name"],
        "审核结果": record["actual_result"],
        "标签结果": record["actual_label"],
        "错误类型": record["error_type"],
    }
    return {key: value for key, value in candidates.items() if key in headers}


def pct(numerator: int | float, denominator: int | float) -> float:
    return 0.0 if not denominator else float(numerator) / float(denominator)


def fmt_pct(value: float | None) -> str:
    return "不可完整计算" if value is None else f"{value * 100:.1f}%"


def training_advice(sample_kind: str, label_l1: str, error_rate: float) -> str:
    if sample_kind == "black":
        return f"复盘{label_l1 or '违规'}样本漏判和标签边界，补充相似困难样本。"
    return "复盘白样本误杀边界，补充放行正例和易混淆反例。"


def wrong_label_path(row: dict[str, Any]) -> str:
    parts = [
        row.get("label_l1", ""),
        row.get("label_l2", ""),
        row.get("label_l3", ""),
    ]
    return "/".join(part for part in parts if part) or "未提供标签"


def distribution_rows(
    rows: list[dict[str, Any]],
    key_fn,
) -> list[dict[str, Any]]:
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        grouped[key_fn(row)].append(row)
    total = len(rows)
    result = []
    for category, items in grouped.items():
        result.append(
            {
                "category": category,
                "wrong_records": len(items),
                "question_count": len(
                    {
                        (item["task_key_local"], item["question_id"])
                        for item in items
                    }
                ),
                "person_count": len({item["person_id"] for item in items}),
                "share": pct(len(items), total),
            }
        )
    return sorted(
        result,
        key=lambda item: (
            -item["wrong_records"],
            -item["question_count"],
            item["category"],
        ),
    )


def build_wrong_distribution(
    rows: list[dict[str, Any]],
    concentrated_wrong: list[dict[str, Any]],
) -> dict[str, Any]:
    people_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        people_groups[row["person_id"]].append(row)
    by_person = []
    for person_id, items in people_groups.items():
        by_person.append(
            {
                "person_id": person_id,
                "person_name": items[0]["person_name"],
                "wrong_records": len(items),
                "question_count": len(
                    {
                        (item["task_key_local"], item["question_id"])
                        for item in items
                    }
                ),
                "queue_count": len({item["queue"] for item in items}),
                "share": pct(len(items), len(rows)),
            }
        )
    by_person.sort(
        key=lambda item: (
            -item["wrong_records"],
            -item["question_count"],
            item["person_name"],
        )
    )
    return {
        "summary": {
            "wrong_record_count": len(rows),
            "question_count": len(
                {(row["task_key_local"], row["question_id"]) for row in rows}
            ),
            "person_count": len({row["person_id"] for row in rows}),
            "concentrated_question_count": len(concentrated_wrong),
            "difficult_question_count": sum(
                row["is_difficult_sample"] for row in concentrated_wrong
            ),
        },
        "by_queue": distribution_rows(rows, lambda row: row["queue"]),
        "by_sample_type": distribution_rows(
            rows,
            lambda row: "黑样本" if row["sample_type"] == "black" else "白样本",
        ),
        "by_label": distribution_rows(rows, wrong_label_path),
        "by_error_type": distribution_rows(
            rows,
            lambda row: row["error_type"] or "未提供错误类型",
        ),
        "by_person": by_person,
    }


def build_reports(
    score_rows: list[dict[str, Any]],
    wrong_rows: list[dict[str, Any]],
    question_catalog: list[dict[str, Any]],
) -> dict[str, Any]:
    scores_by_group: dict[str, list[dict[str, Any]]] = defaultdict(list)
    wrong_by_group: dict[str, list[dict[str, Any]]] = defaultdict(list)
    questions_by_group: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in score_rows:
        scores_by_group[row["notion_group"]].append(row)
    for row in wrong_rows:
        wrong_by_group[row["notion_group"]].append(row)
    for row in question_catalog:
        questions_by_group[row["notion_group"]].append(row)

    reports: dict[str, Any] = {}
    for group, group_scores in sorted(scores_by_group.items()):
        group_wrong = wrong_by_group.get(group, [])
        group_questions = questions_by_group.get(group, [])
        person_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for row in group_scores:
            person_groups[row["person_id"]].append(row)

        people = []
        for person_id, rows in sorted(
            person_groups.items(),
            key=lambda item: item[1][0]["person_name"],
        ):
            total_correct = sum(row["overall_correct"] for row in rows)
            total_wrong = sum(row["overall_wrong"] for row in rows)
            queue_scores = {}
            for row in rows:
                denominator = row["overall_correct"] + row["overall_wrong"]
                queue_scores[row["queue"]] = {
                    "total": denominator,
                    "correct": row["overall_correct"],
                    "accuracy": pct(row["overall_correct"], denominator),
                }
            people.append(
                {
                    "person_id": person_id,
                    "person_name": rows[0]["person_name"],
                    "team": rows[0]["team"],
                    "task_count": len(rows),
                    "total_questions": sum(row["progress_completed"] for row in rows),
                    "correct": total_correct,
                    "wrong": total_wrong,
                    "accuracy": pct(total_correct, total_correct + total_wrong),
                    "black_handling_rate": None,
                    "white_pass_rate": None,
                    "black_white_status": "题库为随机抽样，导出不含个人正确题明细",
                    "wrong_count": sum(
                        1
                        for wrong in group_wrong
                        if wrong["person_id"] == person_id
                    ),
                    "queue_scores": queue_scores,
                    "all_assignments_completed": all(
                        row["is_completed"] for row in rows
                    ),
                }
            )

        queue_scores = []
        for queue in sorted({row["queue"] for row in group_scores}):
            rows = [row for row in group_scores if row["queue"] == queue]
            correct = sum(row["overall_correct"] for row in rows)
            wrong = sum(row["overall_wrong"] for row in rows)
            queue_scores.append(
                {
                    "team": group,
                    "queue": queue,
                    "total": correct + wrong,
                    "correct": correct,
                    "wrong": wrong,
                    "accuracy": pct(correct, correct + wrong),
                }
            )

        sample_type_scores = []
        for kind, label in [("black", "黑样本"), ("white", "白样本")]:
            rows = [
                row
                for row in group_questions
                if row["sample_type"] == kind
                and row["answered_count"] is not None
                and row["correct_count"] is not None
            ]
            total = sum(row["answered_count"] for row in rows)
            correct = sum(row["correct_count"] for row in rows)
            sample_type_scores.append(
                {
                    "team": group,
                    "sample_type": label,
                    "question_count": len(rows),
                    "total": total,
                    "correct": correct,
                    "wrong": total - correct,
                    "accuracy": pct(correct, total),
                }
            )

        tag_groups: dict[tuple[str, str, str], list[dict[str, Any]]] = defaultdict(list)
        for row in group_questions:
            tag_groups[
                (row["label_l1"], row["label_l2"], row["label_l3"])
            ].append(row)
        tag_scores = []
        for labels, rows in tag_groups.items():
            valid = [
                row
                for row in rows
                if row["answered_count"] is not None
                and row["correct_count"] is not None
            ]
            total = sum(row["answered_count"] for row in valid)
            correct = sum(row["correct_count"] for row in valid)
            tag_scores.append(
                {
                    "team": group,
                    "label_l1": labels[0],
                    "label_l2": labels[1],
                    "label_l3": labels[2],
                    "question_count": len(rows),
                    "total": total,
                    "correct": correct,
                    "wrong": total - correct,
                    "accuracy": pct(correct, total),
                }
            )

        question_wrong_groups: dict[tuple[str, str, str], list[dict[str, Any]]] = defaultdict(list)
        for row in group_wrong:
            question_wrong_groups[
                (row["task_key_local"], row["queue"], row["question_id"])
            ].append(row)
        question_lookup = {
            (row["task_key_local"], row["queue"], row["question_id"]): row
            for row in group_questions
        }
        concentrated_wrong = []
        for key, rows in question_wrong_groups.items():
            question = question_lookup.get(key, rows[0])
            answered = question.get("answered_count") or len(rows)
            error_rate = (
                1 - question["correct_rate"]
                if question.get("correct_rate") is not None
                else pct(len(rows), answered)
            )
            normalized_error_rate = max(0.0, min(1.0, error_rate))
            concentrated_wrong.append(
                {
                    "question_id": key[2],
                    "queue": key[1],
                    "label_l1": question.get("label_l1", ""),
                    "label_l2": question.get("label_l2", ""),
                    "label_l3": question.get("label_l3", ""),
                    "answered_count": answered,
                    "wrong_count": len(rows),
                    "error_rate": normalized_error_rate,
                    "involved_people": "、".join(
                        sorted({row["person_name"] for row in rows})
                    ),
                    "involved_team": group,
                    "is_concentrated_wrong": (
                        len(rows) >= 2 or normalized_error_rate >= 0.4
                    ),
                    "is_difficult_sample": error_rate >= 0.4 and len(rows) >= 2,
                    "training_advice": training_advice(
                        question.get("sample_type", "black"),
                        question.get("label_l1", ""),
                        error_rate,
                    ),
                }
            )
        concentrated_wrong.sort(
            key=lambda item: (
                -item["error_rate"],
                -item["wrong_count"],
                item["queue"],
                item["question_id"],
            )
        )
        question_wrong_summary = concentrated_wrong
        concentrated_wrong = [
            row for row in question_wrong_summary if row["is_concentrated_wrong"]
        ]
        wrong_distribution = build_wrong_distribution(
            group_wrong,
            concentrated_wrong,
        )

        correct = sum(row["overall_correct"] for row in group_scores)
        wrong = sum(row["overall_wrong"] for row in group_scores)
        black = next(
            row for row in sample_type_scores if row["sample_type"] == "黑样本"
        )
        white = next(
            row for row in sample_type_scores if row["sample_type"] == "白样本"
        )
        reports[group] = {
            "summary": {
                "team": group,
                "team_roles": sorted({row["team"] for row in group_scores}),
                "period": ISO_WEEK,
                "source_period": PERIOD,
                "report_version": REPORT_VERSION,
                "task_ids": sorted({row["task_key_local"] for row in group_scores}),
                "sample_scale": len(group_questions),
                "row_count": correct + wrong,
                "participant_count": len(person_groups),
                "assignment_count": len(group_scores),
                "completed_assignment_count": sum(
                    row["is_completed"] for row in group_scores
                ),
                "completed_count": sum(
                    person["all_assignments_completed"] for person in people
                ),
                "missing_person_ids": [],
                "roster_validation_status": "缺少花名册，无法判断未参与人员",
                "average_accuracy": pct(correct, correct + wrong),
                "black_handling_rate": black["accuracy"],
                "white_pass_rate": white["accuracy"],
                "person_black_white_status": "不可完整计算：随机抽题导出不含个人正确题明细",
            },
            "people": people,
            "queue_scores": queue_scores,
            "sample_type_scores": sample_type_scores,
            "tag_scores": sorted(
                tag_scores,
                key=lambda item: (
                    item["accuracy"],
                    -item["total"],
                    item["label_l1"],
                ),
            ),
            "wrong_distribution": wrong_distribution,
            "question_wrong_summary": question_wrong_summary,
            "concentrated_wrong": concentrated_wrong,
            "wrong_details": group_wrong,
        }

    all_people = {
        (row["notion_group"], row["person_id"]) for row in score_rows
    }
    return {
        "global_summary": {
            "period": ISO_WEEK,
            "source_period": PERIOD,
            "report_version": REPORT_VERSION,
            "group_count": len(reports),
            "person_scope_count": len(all_people),
            "score_record_count": len(score_rows),
            "wrong_record_count": len(wrong_rows),
            "question_count": len(question_catalog),
        },
        "teams": reports,
    }


def setup_pdf_styles() -> dict[str, ParagraphStyle]:
    if PDF_FONT_NAME not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont(PDF_FONT_NAME, str(PDF_FONT_PATH)))
    styles = getSampleStyleSheet()
    base = ParagraphStyle(
        "CN",
        parent=styles["BodyText"],
        fontName=PDF_FONT_NAME,
        fontSize=9,
        leading=13,
        spaceAfter=4,
    )
    return {
        "base": base,
        "title": ParagraphStyle(
            "CNTitle",
            parent=styles["Title"],
            fontName=PDF_FONT_NAME,
            fontSize=18,
            leading=23,
            textColor=colors.HexColor("#16324F"),
            spaceAfter=9,
        ),
        "heading": ParagraphStyle(
            "CNHeading",
            parent=styles["Heading2"],
            fontName=PDF_FONT_NAME,
            fontSize=12,
            leading=16,
            textColor=colors.HexColor("#16324F"),
            spaceBefore=7,
            spaceAfter=5,
        ),
        "small": ParagraphStyle(
            "CNSmall",
            parent=base,
            fontSize=8,
            leading=10,
            textColor=colors.HexColor("#555555"),
        ),
    }


def table_style(header_fill: str = "#EAF1F8") -> TableStyle:
    return TableStyle(
        [
            ("FONTNAME", (0, 0), (-1, -1), PDF_FONT_NAME),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(header_fill)),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#16324F")),
            ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")),
            (
                "ROWBACKGROUNDS",
                (0, 1),
                (-1, -1),
                [colors.white, colors.HexColor("#F8FAFC")],
            ),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("ALIGN", (1, 1), (-1, -1), "CENTER"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("LEADING", (0, 0), (-1, -1), 10),
        ]
    )


def queue_chart(queue_scores: list[dict[str, Any]]) -> Drawing:
    drawing = Drawing(170 * mm, 54 * mm)
    chart = VerticalBarChart()
    chart.x = 18 * mm
    chart.y = 12 * mm
    chart.width = 130 * mm
    chart.height = 34 * mm
    chart.data = [[round(row["accuracy"] * 100, 1) for row in queue_scores]]
    chart.categoryAxis.categoryNames = [row["queue"] for row in queue_scores]
    chart.valueAxis.valueMin = 0
    chart.valueAxis.valueMax = 100
    chart.valueAxis.valueStep = 20
    chart.bars[0].fillColor = colors.HexColor("#2F5597")
    chart.categoryAxis.labels.fontName = PDF_FONT_NAME
    chart.categoryAxis.labels.fontSize = 7
    chart.valueAxis.labels.fontName = PDF_FONT_NAME
    chart.valueAxis.labels.fontSize = 7
    drawing.add(chart)
    drawing.add(
        String(
            18 * mm,
            48 * mm,
            "队列综合正确率对比",
            fontName=PDF_FONT_NAME,
            fontSize=9,
            fillColor=colors.HexColor("#16324F"),
        )
    )
    return drawing


def wrong_distribution_chart(
    rows: list[dict[str, Any]],
    title: str,
    label_key: str,
    limit: int = 8,
) -> Drawing:
    drawing = Drawing(170 * mm, 58 * mm)
    chart_rows = list(reversed(rows[:limit]))
    chart = HorizontalBarChart()
    chart.x = 46 * mm
    chart.y = 8 * mm
    chart.width = 106 * mm
    chart.height = 42 * mm
    chart.data = [[row["wrong_records"] for row in chart_rows]]
    chart.categoryAxis.categoryNames = [
        str(row[label_key])[:16] for row in chart_rows
    ]
    chart.valueAxis.valueMin = 0
    chart.bars[0].fillColor = colors.HexColor("#C0504D")
    chart.categoryAxis.labels.fontName = PDF_FONT_NAME
    chart.categoryAxis.labels.fontSize = 7
    chart.valueAxis.labels.fontName = PDF_FONT_NAME
    chart.valueAxis.labels.fontSize = 7
    drawing.add(chart)
    drawing.add(
        String(
            8 * mm,
            52 * mm,
            title,
            fontName=PDF_FONT_NAME,
            fontSize=9,
            fillColor=colors.HexColor("#16324F"),
        )
    )
    return drawing


def generate_pdf(
    group: str,
    report: dict[str, Any],
    generated_at: str,
) -> Path:
    styles = setup_pdf_styles()
    summary = report["summary"]
    path = PDF_DIR / f"{group}_投毒测试报告_{ISO_WEEK}_{REPORT_VERSION}.pdf"
    doc = SimpleDocTemplate(
        str(path),
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=14 * mm,
    )
    story: list[Any] = [
        Paragraph(f"{html.escape(group)} 投毒测试报告", styles["title"]),
        Paragraph(
            f"测试周期：{PERIOD}　版本：{REPORT_VERSION}　生成时间：{generated_at}",
            styles["small"],
        ),
        Paragraph("总体成绩", styles["heading"]),
    ]
    summary_rows = [
        ["指标", "数值"],
        ["题库规模", summary["sample_scale"]],
        ["参与人数", summary["participant_count"]],
        ["任务分配数", summary["assignment_count"]],
        ["完成任务数", summary["completed_assignment_count"]],
        ["综合正确率", fmt_pct(summary["average_accuracy"])],
        ["黑样本处置率", fmt_pct(summary["black_handling_rate"])],
        ["白样本通过率", fmt_pct(summary["white_pass_rate"])],
    ]
    table = Table(summary_rows, colWidths=[52 * mm, 101 * mm])
    table.setStyle(table_style())
    story.extend([table, Spacer(1, 4 * mm)])

    story.append(Paragraph("黑白样本和队列表现", styles["heading"]))
    sample_rows = [["类型", "题目数", "作答量", "正确", "错误", "正确率"]]
    for row in report["sample_type_scores"]:
        sample_rows.append(
            [
                row["sample_type"],
                row["question_count"],
                row["total"],
                row["correct"],
                row["wrong"],
                fmt_pct(row["accuracy"]),
            ]
        )
    sample_table = Table(
        sample_rows,
        colWidths=[28 * mm, 22 * mm, 24 * mm, 24 * mm, 24 * mm, 30 * mm],
    )
    sample_table.setStyle(table_style("#EEF7ED"))
    story.extend([sample_table, Spacer(1, 3 * mm), queue_chart(report["queue_scores"])])

    queue_rows = [["队列", "作答量", "正确", "错误", "综合正确率"]]
    for row in report["queue_scores"]:
        queue_rows.append(
            [
                row["queue"],
                row["total"],
                row["correct"],
                row["wrong"],
                fmt_pct(row["accuracy"]),
            ]
        )
    queue_table = Table(
        queue_rows,
        colWidths=[36 * mm, 28 * mm, 28 * mm, 28 * mm, 34 * mm],
    )
    queue_table.setStyle(table_style())
    story.append(queue_table)

    story.append(PageBreak())
    story.append(Paragraph("错题分布", styles["heading"]))
    distribution = report["wrong_distribution"]
    distribution_summary = distribution["summary"]
    wrong_summary_rows = [
        ["指标", "数量"],
        ["错题记录数", distribution_summary["wrong_record_count"]],
        ["涉及题目数", distribution_summary["question_count"]],
        ["涉及人员数", distribution_summary["person_count"]],
        ["集中错题数", distribution_summary["concentrated_question_count"]],
        ["困难样本数", distribution_summary["difficult_question_count"]],
    ]
    wrong_summary_table = Table(
        wrong_summary_rows,
        colWidths=[52 * mm, 101 * mm],
    )
    wrong_summary_table.setStyle(table_style("#FDECEC"))
    story.append(wrong_summary_table)

    queue_distribution_rows = [
        ["队列", "错题记录", "涉及题目", "涉及人员", "占比"]
    ]
    for row in distribution["by_queue"]:
        queue_distribution_rows.append(
            [
                row["category"],
                row["wrong_records"],
                row["question_count"],
                row["person_count"],
                fmt_pct(row["share"]),
            ]
        )
    queue_distribution_table = Table(
        queue_distribution_rows,
        colWidths=[40 * mm, 28 * mm, 28 * mm, 28 * mm, 29 * mm],
    )
    queue_distribution_table.setStyle(table_style())
    story.extend(
        [
            Spacer(1, 3 * mm),
            queue_distribution_table,
            Spacer(1, 3 * mm),
            wrong_distribution_chart(
                distribution["by_label"],
                "错题标签 Top 8（按错题记录数）",
                "category",
            ),
            wrong_distribution_chart(
                distribution["by_person"],
                "人员错题 Top 8（按错题记录数）",
                "person_name",
            ),
        ]
    )

    story.append(PageBreak())
    story.append(Paragraph("集中错题 Top 5", styles["heading"]))
    wrong_table_rows: list[list[Any]] = [
        ["题目ID", "队列", "三级标签", "作答", "错误", "错误率", "培训建议"]
    ]
    for row in report["concentrated_wrong"][:5]:
        wrong_table_rows.append(
            [
                row["question_id"],
                row["queue"],
                Paragraph(html.escape(row["label_l3"] or "-"), styles["small"]),
                row["answered_count"],
                row["wrong_count"],
                fmt_pct(row["error_rate"]),
                Paragraph(html.escape(row["training_advice"]), styles["small"]),
            ]
        )
    wrong_table = Table(
        wrong_table_rows,
        colWidths=[
            18 * mm,
            20 * mm,
            35 * mm,
            14 * mm,
            14 * mm,
            18 * mm,
            57 * mm,
        ],
    )
    wrong_table.setStyle(table_style("#FDECEC"))
    story.append(wrong_table)

    story.append(Paragraph("主要问题与建议", styles["heading"]))
    incomplete = (
        summary["assignment_count"] - summary["completed_assignment_count"]
    )
    issues = [
        f"存在 {incomplete} 个未完成任务分配。"
        if incomplete
        else "本轮任务分配均已完成。",
        summary["person_black_white_status"],
        summary["roster_validation_status"],
    ]
    for item in issues:
        story.append(Paragraph(f"- {html.escape(item)}", styles["base"]))
    recommendations = {
        row["training_advice"]
        for row in report["concentrated_wrong"][:10]
        if row["wrong_count"]
    }
    for item in list(sorted(recommendations))[:5]:
        story.append(Paragraph(f"- {html.escape(item)}", styles["base"]))

    story.append(Paragraph("安全与口径说明", styles["heading"]))
    story.append(
        Paragraph(
            "本报告为本地 dry-run，仅使用字段白名单后的数据。题目内容和媒体 URL 未写入报告，题目以题目ID识别。个人黑白样本分项无法完整计算，因为导出文件只列出错题人员，不列出个人正确题明细。正式发送前必须人工确认。",
            styles["base"],
        )
    )

    def footer(canvas, _doc):
        canvas.saveState()
        canvas.setFont(PDF_FONT_NAME, 8)
        canvas.setFillColor(colors.HexColor("#666666"))
        canvas.drawString(16 * mm, 8 * mm, f"{group} | {ISO_WEEK} | {REPORT_VERSION}")
        canvas.drawRightString(
            A4[0] - 16 * mm,
            8 * mm,
            f"生成时间 {generated_at}",
        )
        canvas.restoreState()

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return path


def main() -> None:
    generated_at = datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    PDF_DIR.mkdir(parents=True, exist_ok=True)
    inventory = read_json(INVENTORY_PATH)
    notion_schema = read_json(NOTION_SCHEMA_PATH)
    files = canonical_inventory(inventory)
    pairs: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    for item in files:
        pairs[item["pair_key"]][item["kind"]] = item

    score_rows: list[dict[str, Any]] = []
    wrong_rows: list[dict[str, Any]] = []
    question_catalog: list[dict[str, Any]] = []
    pair_validations = []
    score_operations = []
    wrong_operations = []
    all_score_keys: set[str] = set()
    all_wrong_keys: set[str] = set()
    duplicate_score_keys = []
    duplicate_wrong_keys = []

    for pair_key, pair in sorted(pairs.items()):
        if set(pair) != {"score", "question"}:
            raise ValueError(f"任务文件不完整: {pair_key} -> {sorted(pair)}")
        config = classify_pair(pair_key)
        task_key = sha256_text(pair_key)[:16]
        score_item = pair["score"]
        question_item = pair["question"]
        _, source_scores = read_records(Path(score_item["path"]))
        _, source_questions = read_records(Path(question_item["path"]))
        person_sources = [
            row
            for row in source_scores
            if normalize_text(row.get("考试人员"))
            and normalize_text(row.get("人员账号"))
            and normalize_text(row.get("角色名称"))
        ]
        person_name_to_ids: dict[str, set[str]] = defaultdict(set)
        for source in person_sources:
            person_name_to_ids[normalize_text(source["考试人员"])].add(
                normalize_text(source["人员账号"])
            )

        pair_scores = []
        for source in person_sources:
            record = standard_score_row(
                source,
                config,
                task_key,
                pair_key,
                score_item["sha256"],
            )
            if record["unique_key"] in all_score_keys:
                duplicate_score_keys.append(record["unique_key"])
                continue
            all_score_keys.add(record["unique_key"])
            score_rows.append(record)
            pair_scores.append(record)
            target_schema = notion_schema["groups"][config["notion_group"]][
                "score_database"
            ]
            score_operations.append(
                {
                    "operation": "would_upsert_after_schema_approval",
                    "production_write": False,
                    "target_database": target_schema["name"],
                    "target_page_id": target_schema["page_id"],
                    "unique_key": record["unique_key"],
                    "existing_properties": notion_score_properties(
                        record,
                        target_schema,
                    ),
                    "proposed_properties": {
                        "人员账号": record["person_id"],
                        "唯一键": record["unique_key"],
                        "源文件SHA256": record["source_file_sha256"],
                        "数据批次": record["data_batch"],
                        "报告版本": record["report_version"],
                        "数据状态": record["data_status"],
                    },
                }
            )

        question_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for source in source_questions:
            question_groups[normalize_text(source.get("题目ID"))].append(source)

        pair_unmatched_people = []
        pair_missing_question_ids = 0
        pair_raw_url_rows = 0
        pair_wrong_rows = 0
        for question_id, question_rows in question_groups.items():
            if not question_id:
                pair_missing_question_ids += len(question_rows)
                continue
            first = question_rows[0]
            raw_content = normalize_text(first.get("题目内容"))
            if "http://" in raw_content or "https://" in raw_content:
                pair_raw_url_rows += 1
            correct_rate, correct_count, answered_count = parse_rate_detail(
                first.get("正确率")
            )
            correct_label = normalize_text(first.get("正确标签"))
            label_l1, label_l2, label_l3 = label_levels(correct_label)
            question_entry = {
                "task_key_local": task_key,
                "notion_group": config["notion_group"],
                "queue": config["queue"],
                "question_id": question_id,
                "question_content_sha256": sha256_text(raw_content),
                "sample_type": sample_type(
                    normalize_text(first.get("正确结果"))
                ),
                "correct_result": normalize_text(first.get("正确结果")),
                "correct_category": normalize_text(first.get("正确分类")),
                "correct_label": correct_label,
                "label_l1": label_l1,
                "label_l2": label_l2,
                "label_l3": label_l3,
                "correct_rate": correct_rate,
                "correct_count": correct_count,
                "answered_count": answered_count,
            }
            question_catalog.append(question_entry)
            wrong_people_for_question = []
            for source in question_rows:
                people = split_people(source.get("错题人"))
                for person_name in people:
                    pair_wrong_rows += 1
                    wrong_people_for_question.append(person_name)
                    ids = person_name_to_ids.get(person_name, set())
                    person_id = next(iter(ids)) if len(ids) == 1 else ""
                    if not person_id:
                        pair_unmatched_people.append(
                            {
                                "question_id": question_id,
                                "person_name_sha256": sha256_text(person_name)[:16],
                                "match_candidates": len(ids),
                            }
                        )
                    person_key = person_id or f"name-{sha256_text(person_name)[:16]}"
                    unique_key = f"{task_key}|{person_key}|{question_id}"
                    record = {
                        "unique_key": unique_key,
                        "task_key_local": task_key,
                        "task_id": "",
                        "period": PERIOD,
                        "iso_week": ISO_WEEK,
                        "notion_group": config["notion_group"],
                        "queue": config["queue"],
                        "question_id": question_id,
                        "safe_question_title": f"{config['queue']}-{question_id}",
                        "question_content_sha256": question_entry[
                            "question_content_sha256"
                        ],
                        "sample_type": question_entry["sample_type"],
                        "correct_result": question_entry["correct_result"],
                        "correct_category": question_entry["correct_category"],
                        "correct_label": question_entry["correct_label"],
                        "label_l1": label_l1,
                        "label_l2": label_l2,
                        "label_l3": label_l3,
                        "correct_rate": correct_rate,
                        "correct_rate_display": normalize_text(source.get("正确率")),
                        "answered_count": answered_count,
                        "wrong_count_for_question": len(
                            [
                                name
                                for row in question_rows
                                for name in split_people(row.get("错题人"))
                            ]
                        ),
                        "person_id": person_id,
                        "person_name": person_name,
                        "actual_result": normalize_text(source.get("审核结果")),
                        "actual_category": normalize_text(source.get("审核分类")),
                        "actual_label": normalize_text(source.get("标签结果")),
                        "error_type": normalize_text(source.get("错误类型")),
                        "source_file_sha256": question_item["sha256"],
                        "data_batch": f"{ISO_WEEK}|{config['notion_group']}|{config['queue']}",
                        "report_version": REPORT_VERSION,
                        "data_status": "dry_run_cleaned",
                    }
                    if unique_key in all_wrong_keys:
                        duplicate_wrong_keys.append(unique_key)
                        continue
                    all_wrong_keys.add(unique_key)
                    wrong_rows.append(record)
                    target_schema = notion_schema["groups"][
                        config["notion_group"]
                    ]["wrong_database"]
                    wrong_operations.append(
                        {
                            "operation": "would_upsert_after_schema_approval",
                            "production_write": False,
                            "target_database": target_schema["name"],
                            "target_page_id": target_schema["page_id"],
                            "unique_key": unique_key,
                            "existing_properties": notion_wrong_properties(
                                record,
                                target_schema,
                            ),
                            "proposed_properties": {
                                "人员账号": person_id,
                                "唯一键": unique_key,
                                "题目内容SHA256": record[
                                    "question_content_sha256"
                                ],
                                "源文件SHA256": record[
                                    "source_file_sha256"
                                ],
                                "数据批次": record["data_batch"],
                                "报告版本": record["report_version"],
                                "数据状态": record["data_status"],
                            },
                        }
                    )

        pair_validations.append(
            {
                "pair_key": pair_key,
                "task_key_local": task_key,
                "task_id_status": "源文件缺失，生产下载器必须补录",
                "notion_group": config["notion_group"],
                "queue": config["queue"],
                "score_source_sha256": score_item["sha256"],
                "question_source_sha256": question_item["sha256"],
                "person_count": len(pair_scores),
                "completed_person_count": sum(
                    row["is_completed"] for row in pair_scores
                ),
                "question_pool_count": len(
                    [qid for qid in question_groups if qid]
                ),
                "wrong_record_count": pair_wrong_rows,
                "unmatched_wrong_people_count": len(pair_unmatched_people),
                "unmatched_wrong_people": pair_unmatched_people,
                "missing_question_id_rows": pair_missing_question_ids,
                "questions_containing_raw_url": pair_raw_url_rows,
            }
        )

    score_csv = OUTPUT_DIR / f"cleaned_score_records_{ISO_WEEK}_{REPORT_VERSION}.csv"
    wrong_csv = OUTPUT_DIR / f"cleaned_wrong_records_{ISO_WEEK}_{REPORT_VERSION}.csv"
    write_csv(score_csv, score_rows, SCORE_HEADERS)
    write_csv(wrong_csv, wrong_rows, WRONG_HEADERS)

    metrics = build_reports(score_rows, wrong_rows, question_catalog)
    output_files: dict[str, dict[str, str]] = {}
    for group, report in metrics["teams"].items():
        pdf_path = generate_pdf(group, report, generated_at)
        output_files[group] = {"pdf": str(pdf_path)}

    validation = {
        "mode": "dry_run",
        "production_write": False,
        "source_file_count": inventory["file_count"],
        "logical_file_count": len(files),
        "pair_count": len(pairs),
        "ignored_exact_duplicate_groups": inventory["duplicate_groups"],
        "score_record_count": len(score_rows),
        "wrong_record_count": len(wrong_rows),
        "question_catalog_count": len(question_catalog),
        "duplicate_score_unique_keys": duplicate_score_keys,
        "duplicate_wrong_unique_keys": duplicate_wrong_keys,
        "blocked_fields_in_cleaned_score_headers": sorted(
            set(SCORE_HEADERS) & {"题目内容", "content_url", "snapshot_url"}
        ),
        "blocked_fields_in_cleaned_wrong_headers": sorted(
            set(WRONG_HEADERS) & {"题目内容", "content_url", "snapshot_url"}
        ),
        "person_black_white_limitation": "随机题库只导出错题人员，无法还原个人正确题集合；仅计算团队黑白样本指标。",
        "roster_limitation": "未提供本期应参与花名册，无法识别完全未参与人员。",
        "schema_change_required": True,
        "required_new_notion_fields": notion_schema[
            "recommended_new_fields"
        ],
        "pairs": pair_validations,
    }
    payload = {
        "generated_at": generated_at,
        "mode": "dry_run",
        "period": PERIOD,
        "iso_week": ISO_WEEK,
        "report_version": REPORT_VERSION,
        "source_inventory": str(INVENTORY_PATH),
        "notion_schema_audit": str(NOTION_SCHEMA_PATH),
        "cleaned_score_csv": str(score_csv),
        "cleaned_wrong_csv": str(wrong_csv),
        "validation": validation,
        "metrics": metrics,
        "output_files": output_files,
    }
    payload_path = OUTPUT_DIR / f"real_dry_run_payload_{ISO_WEEK}_{REPORT_VERSION}.json"
    write_json(payload_path, payload)
    write_json(
        OUTPUT_DIR / f"notion_score_upsert_plan_{ISO_WEEK}_{REPORT_VERSION}.json",
        {
            "mode": "dry_run",
            "production_write": False,
            "schema_change_required": True,
            "operation_count": len(score_operations),
            "operations": score_operations,
        },
    )
    write_json(
        OUTPUT_DIR / f"notion_wrong_upsert_plan_{ISO_WEEK}_{REPORT_VERSION}.json",
        {
            "mode": "dry_run",
            "production_write": False,
            "schema_change_required": True,
            "operation_count": len(wrong_operations),
            "operations": wrong_operations,
        },
    )
    write_json(
        OUTPUT_DIR / f"batch_validation_{ISO_WEEK}_{REPORT_VERSION}.json",
        validation,
    )
    write_json(
        OUTPUT_DIR / f"run_log_{ISO_WEEK}_{REPORT_VERSION}.json",
        {
            "mode": "dry_run",
            "generated_at": generated_at,
            "steps": [
                "17_source_files_discovered",
                "1_exact_duplicate_ignored",
                "8_task_pairs_validated",
                "source_files_hashed",
                "score_records_cleaned",
                "wrong_records_cleaned_without_raw_content",
                "notion_mapping_applied_locally",
                "notion_upsert_plans_generated_without_writing",
                "team_metrics_calculated",
                "wrong_distribution_calculated",
                "concentrated_wrong_questions_identified",
                "pdf_previews_generated",
            ],
            "production_write": False,
            "production_send": False,
        },
    )
    print(
        json.dumps(
            {
                "output_dir": str(OUTPUT_DIR),
                "payload": str(payload_path),
                "score_records": len(score_rows),
                "wrong_records": len(wrong_rows),
                "questions": len(question_catalog),
                "groups": sorted(metrics["teams"]),
                "duplicate_wrong_keys": len(duplicate_wrong_keys),
                "unmatched_wrong_people": sum(
                    pair["unmatched_wrong_people_count"]
                    for pair in pair_validations
                ),
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
