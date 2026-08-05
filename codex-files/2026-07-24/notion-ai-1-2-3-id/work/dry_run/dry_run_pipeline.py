#!/usr/bin/env python3
from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from statistics import mean

from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.shapes import Drawing, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


ROOT = Path(__file__).resolve().parent
DEFAULT_INPUT = ROOT / "fixtures" / "yidun_score_export_sample.csv"
DEFAULT_FIELD_POLICY = ROOT / "config" / "field_policy.json"
DEFAULT_TEAM_MAPPING = ROOT / "config" / "team_feishu_mapping.example.json"
DEFAULT_OUTPUT_DIR = ROOT.parents[1] / "outputs"
PDF_FONT_NAME = "STHeitiEmbed"
PDF_FONT_PATH = Path("/System/Library/Fonts/STHeiti Medium.ttc")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def sha256_text(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def pct(numerator: int | float, denominator: int | float) -> float:
    return 0.0 if not denominator else float(numerator) / float(denominator)


def fmt_pct(value: float) -> str:
    return f"{value * 100:.1f}%"


def int_bool(value: str | int | bool) -> int:
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, int):
        return 1 if value else 0
    return 1 if str(value).strip().lower() in {"1", "true", "yes", "y", "正确"} else 0


def load_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def write_csv(path: Path, rows: list[dict[str, object]], headers: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=headers, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow(row)


def read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def select_task(rows: list[dict[str, str]], requested_task_id: str | None) -> str:
    if requested_task_id:
        matching = [r for r in rows if r.get("task_id") == requested_task_id]
        if not matching:
            raise ValueError(f"task_id not found in input: {requested_task_id}")
        return requested_task_id

    completed_counts: dict[str, int] = defaultdict(int)
    for row in rows:
        if row.get("task_status") == "completed":
            completed_counts[row.get("task_id", "")] += 1
    if not completed_counts:
        raise ValueError("no completed task found in input")
    return sorted(completed_counts.items(), key=lambda item: (-item[1], item[0]))[0][0]


def clean_rows(
    raw_rows: list[dict[str, str]],
    policy: dict,
    selected_task_id: str,
    source_file_hash: str,
    generated_at: str,
) -> tuple[list[dict[str, object]], dict]:
    required = policy["required_fields"]
    allowed = policy["notion_allowed_fields"]
    blocked = set(policy["blocked_fields"])
    unique_fields = policy["unique_key_fields"]
    report_version = policy["version"].split("_", 1)[-1]

    task_rows = [
        row
        for row in raw_rows
        if row.get("task_id") == selected_task_id and row.get("task_status") == "completed"
    ]
    missing_required: list[dict[str, object]] = []
    for idx, row in enumerate(task_rows, start=1):
        missing = [field for field in required if not str(row.get(field, "")).strip()]
        if missing:
            missing_required.append({"row_number": idx, "missing_fields": missing})

    seen: set[str] = set()
    duplicate_keys: list[str] = []
    cleaned: list[dict[str, object]] = []
    for row in task_rows:
        key = "|".join(row.get(field, "").strip() for field in unique_fields)
        if key in seen:
            duplicate_keys.append(key)
            continue
        seen.add(key)

        enriched = dict(row)
        enriched["unique_key"] = key
        enriched["sample_id_hash"] = sha256_text(f"{row.get('task_id')}|{row.get('sample_id')}")[:20]
        enriched["source_file_sha256"] = source_file_hash
        enriched["report_version"] = report_version
        enriched["data_status"] = "dry_run_cleaned"
        enriched["is_correct"] = int_bool(enriched.get("is_correct", "0"))

        cleaned_row = {field: enriched.get(field, "") for field in allowed}
        cleaned.append(cleaned_row)

    leaked_blocked = sorted(field for field in blocked if cleaned and field in cleaned[0])
    validation = {
        "selected_task_id": selected_task_id,
        "raw_rows_for_selected_task": len(task_rows),
        "cleaned_rows": len(cleaned),
        "duplicate_rows_dropped": len(duplicate_keys),
        "duplicate_unique_keys": duplicate_keys,
        "missing_required": missing_required,
        "blocked_fields_present_after_cleaning": leaked_blocked,
        "source_file_sha256": source_file_hash,
        "generated_at": generated_at,
    }
    return cleaned, validation


def compute_metrics(cleaned: list[dict[str, object]], team_mapping: dict) -> dict:
    teams_config = team_mapping["teams"]
    task_ids = sorted({str(row["task_id"]) for row in cleaned})
    period = str(cleaned[0]["period"]) if cleaned else team_mapping["period"]
    version = str(cleaned[0]["report_version"]) if cleaned else team_mapping["report_version"]
    all_questions = sorted({str(row["question_id"]) for row in cleaned})
    expected_questions = len(all_questions)

    by_team: dict[str, list[dict[str, object]]] = defaultdict(list)
    for row in cleaned:
        by_team[str(row["team"])].append(row)

    team_reports: dict[str, dict] = {}
    global_wrong_questions: dict[str, dict] = {}

    for team, rows in sorted(by_team.items()):
        expected_people = set(teams_config.get(team, {}).get("expected_person_ids", []))
        participants = sorted({str(row["person_id"]) for row in rows})

        person_groups: dict[tuple[str, str], list[dict[str, object]]] = defaultdict(list)
        for row in rows:
            person_groups[(str(row["person_id"]), str(row["person_name"]))].append(row)

        people = []
        completed_people = []
        for (person_id, person_name), person_rows in sorted(person_groups.items()):
            total = len(person_rows)
            correct = sum(int(row["is_correct"]) for row in person_rows)
            wrong = total - correct
            black_rows = [row for row in person_rows if row["sample_type"] == "black"]
            white_rows = [row for row in person_rows if row["sample_type"] == "white"]
            queue_scores = {}
            for queue in sorted({str(row["queue"]) for row in person_rows}):
                q_rows = [row for row in person_rows if row["queue"] == queue]
                queue_scores[queue] = {
                    "total": len(q_rows),
                    "correct": sum(int(row["is_correct"]) for row in q_rows),
                    "accuracy": pct(sum(int(row["is_correct"]) for row in q_rows), len(q_rows)),
                }

            if len({str(row["question_id"]) for row in person_rows}) >= expected_questions:
                completed_people.append(person_id)

            people.append(
                {
                    "person_id": person_id,
                    "person_name": person_name,
                    "team": team,
                    "task_count": len({str(row["task_id"]) for row in person_rows}),
                    "total_questions": total,
                    "correct": correct,
                    "wrong": wrong,
                    "accuracy": pct(correct, total),
                    "black_total": len(black_rows),
                    "black_correct": sum(int(row["is_correct"]) for row in black_rows),
                    "black_handling_rate": pct(sum(int(row["is_correct"]) for row in black_rows), len(black_rows)),
                    "white_total": len(white_rows),
                    "white_correct": sum(int(row["is_correct"]) for row in white_rows),
                    "white_pass_rate": pct(sum(int(row["is_correct"]) for row in white_rows), len(white_rows)),
                    "queue_scores": queue_scores,
                }
            )

        total = len(rows)
        correct = sum(int(row["is_correct"]) for row in rows)
        black_rows = [row for row in rows if row["sample_type"] == "black"]
        white_rows = [row for row in rows if row["sample_type"] == "white"]
        team_summary = {
            "team": team,
            "period": period,
            "report_version": version,
            "task_ids": task_ids,
            "sample_scale": len(all_questions),
            "row_count": total,
            "participant_count": len(participants),
            "expected_participant_count": len(expected_people) if expected_people else len(participants),
            "completed_count": len(completed_people),
            "missing_person_ids": sorted(expected_people - set(participants)),
            "average_accuracy": pct(correct, total),
            "black_handling_rate": pct(sum(int(row["is_correct"]) for row in black_rows), len(black_rows)),
            "white_pass_rate": pct(sum(int(row["is_correct"]) for row in white_rows), len(white_rows)),
        }

        queue_scores = []
        for queue in sorted({str(row["queue"]) for row in rows}):
            q_rows = [row for row in rows if row["queue"] == queue]
            q_correct = sum(int(row["is_correct"]) for row in q_rows)
            queue_scores.append(
                {
                    "team": team,
                    "queue": queue,
                    "total": len(q_rows),
                    "correct": q_correct,
                    "wrong": len(q_rows) - q_correct,
                    "accuracy": pct(q_correct, len(q_rows)),
                }
            )

        sample_type_scores = []
        for sample_type, label in [("black", "黑样本"), ("white", "白样本")]:
            st_rows = [row for row in rows if row["sample_type"] == sample_type]
            st_correct = sum(int(row["is_correct"]) for row in st_rows)
            sample_type_scores.append(
                {
                    "team": team,
                    "sample_type": label,
                    "total": len(st_rows),
                    "correct": st_correct,
                    "wrong": len(st_rows) - st_correct,
                    "accuracy": pct(st_correct, len(st_rows)),
                }
            )

        tag_scores = []
        tag_keys = sorted({(str(row["label_l1"]), str(row["label_l2"]), str(row["label_l3"])) for row in rows})
        for label_l1, label_l2, label_l3 in tag_keys:
            tag_rows = [
                row
                for row in rows
                if row["label_l1"] == label_l1 and row["label_l2"] == label_l2 and row["label_l3"] == label_l3
            ]
            tag_correct = sum(int(row["is_correct"]) for row in tag_rows)
            tag_scores.append(
                {
                    "team": team,
                    "label_l1": label_l1,
                    "label_l2": label_l2,
                    "label_l3": label_l3,
                    "total": len(tag_rows),
                    "correct": tag_correct,
                    "wrong": len(tag_rows) - tag_correct,
                    "accuracy": pct(tag_correct, len(tag_rows)),
                }
            )

        question_groups: dict[str, list[dict[str, object]]] = defaultdict(list)
        for row in rows:
            question_groups[str(row["question_id"])].append(row)

        concentrated_wrong = []
        wrong_details = []
        for question_id, q_rows in sorted(question_groups.items()):
            wrong_rows = [row for row in q_rows if not int(row["is_correct"])]
            first = q_rows[0]
            error_rate = pct(len(wrong_rows), len(q_rows))
            advice = training_advice(str(first["sample_type"]), str(first["label_l1"]), error_rate)
            item = {
                "question_id": question_id,
                "queue": first["queue"],
                "label_l1": first["label_l1"],
                "label_l2": first["label_l2"],
                "label_l3": first["label_l3"],
                "answered_count": len(q_rows),
                "wrong_count": len(wrong_rows),
                "error_rate": error_rate,
                "involved_people": "、".join(sorted({str(row["person_name"]) for row in wrong_rows})),
                "involved_team": team,
                "is_difficult_sample": error_rate >= 0.4 and len(wrong_rows) >= 2,
                "training_advice": advice,
            }
            concentrated_wrong.append(item)
            for wrong in wrong_rows:
                wrong_details.append(
                    {
                        "team": team,
                        "person_id": wrong["person_id"],
                        "person_name": wrong["person_name"],
                        "question_id": wrong["question_id"],
                        "queue": wrong["queue"],
                        "sample_type": wrong["sample_type"],
                        "label_l1": wrong["label_l1"],
                        "label_l2": wrong["label_l2"],
                        "label_l3": wrong["label_l3"],
                        "expected_action": wrong["expected_action"],
                        "actual_action": wrong["actual_action"],
                    }
                )

        concentrated_wrong.sort(key=lambda item: (-item["error_rate"], -item["wrong_count"], str(item["question_id"])))
        for item in concentrated_wrong:
            global_wrong_questions[f"{team}|{item['question_id']}"] = item

        team_reports[team] = {
            "summary": team_summary,
            "people": people,
            "queue_scores": queue_scores,
            "sample_type_scores": sample_type_scores,
            "tag_scores": tag_scores,
            "concentrated_wrong": concentrated_wrong,
            "wrong_details": wrong_details,
        }

    all_person_accuracy = [person["accuracy"] for report in team_reports.values() for person in report["people"]]
    global_summary = {
        "period": period,
        "report_version": version,
        "selected_task_ids": task_ids,
        "team_count": len(team_reports),
        "person_count": sum(len(report["people"]) for report in team_reports.values()),
        "question_count": len(all_questions),
        "average_person_accuracy": mean(all_person_accuracy) if all_person_accuracy else 0,
    }
    return {
        "global_summary": global_summary,
        "teams": team_reports,
    }


def training_advice(sample_type: str, label_l1: str, error_rate: float) -> str:
    if error_rate == 0:
        return "暂无集中培训需求，保留为基线样本。"
    if sample_type == "black":
        return f"强化{label_l1}黑样本拦截口径，复盘漏放原因并补充相似困难样本。"
    return "复盘白样本误杀边界，补充放行判定示例和反例。"


def build_notion_plan(cleaned: list[dict[str, object]]) -> dict:
    operations = []
    for row in cleaned:
        operations.append(
            {
                "operation": "would_upsert",
                "unique_key": row["unique_key"],
                "properties": row,
            }
        )
    return {
        "mode": "dry_run",
        "production_write": False,
        "operation_count": len(operations),
        "operations": operations,
    }


def build_send_plan(metrics: dict, mapping: dict, output_files: dict[str, dict[str, str]], generated_at: str) -> dict:
    records = []
    for team, report in metrics["teams"].items():
        summary = report["summary"]
        team_cfg = mapping["teams"].get(team, {})
        report_version = summary["report_version"]
        unique_key = f"{summary['period']}|{team}|{report_version}"
        files = output_files.get(team, {})
        records.append(
            {
                "mode": "dry_run",
                "production_send": False,
                "send_unique_key": unique_key,
                "team": team,
                "member_group_id": team_cfg.get("member_group_id"),
                "leader_group_id": team_cfg.get("leader_group_id"),
                "ranking_visibility": team_cfg.get("ranking_visibility"),
                "member_score_visibility": team_cfg.get("member_score_visibility"),
                "excel_file": files.get("excel"),
                "excel_sha256": sha256_file(Path(files["excel"])) if files.get("excel") and Path(files["excel"]).exists() else "",
                "pdf_file": files.get("pdf"),
                "pdf_sha256": sha256_file(Path(files["pdf"])) if files.get("pdf") and Path(files["pdf"]).exists() else "",
                "planned_at": generated_at,
                "status": "awaiting_manual_approval",
            }
        )
    return {"mode": "dry_run", "records": records}


def setup_pdf_styles():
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
    title = ParagraphStyle(
        "CNTitle",
        parent=styles["Title"],
        fontName=PDF_FONT_NAME,
        fontSize=19,
        leading=24,
        textColor=colors.HexColor("#16324F"),
        spaceAfter=10,
    )
    heading = ParagraphStyle(
        "CNHeading",
        parent=styles["Heading2"],
        fontName=PDF_FONT_NAME,
        fontSize=13,
        leading=17,
        textColor=colors.HexColor("#16324F"),
        spaceBefore=8,
        spaceAfter=6,
    )
    small = ParagraphStyle(
        "CNSmall",
        parent=base,
        fontSize=8,
        leading=11,
        textColor=colors.HexColor("#555555"),
    )
    return {"base": base, "title": title, "heading": heading, "small": small}


def table_style(header_fill="#EAF1F8"):
    return TableStyle(
        [
            ("FONTNAME", (0, 0), (-1, -1), PDF_FONT_NAME),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(header_fill)),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#16324F")),
            ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("ALIGN", (1, 1), (-1, -1), "CENTER"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("LEADING", (0, 0), (-1, -1), 10),
        ]
    )


def queue_chart(queue_scores: list[dict]) -> Drawing:
    width, height = 170 * mm, 55 * mm
    drawing = Drawing(width, height)
    chart = VerticalBarChart()
    chart.x = 18 * mm
    chart.y = 12 * mm
    chart.width = 130 * mm
    chart.height = 35 * mm
    chart.data = [[round(item["accuracy"] * 100, 1) for item in queue_scores]]
    chart.categoryAxis.categoryNames = [str(item["queue"]) for item in queue_scores]
    chart.valueAxis.valueMin = 0
    chart.valueAxis.valueMax = 100
    chart.valueAxis.valueStep = 20
    chart.bars[0].fillColor = colors.HexColor("#2F5597")
    chart.categoryAxis.labels.fontName = PDF_FONT_NAME
    chart.categoryAxis.labels.fontSize = 7
    chart.valueAxis.labels.fontName = PDF_FONT_NAME
    chart.valueAxis.labels.fontSize = 7
    drawing.add(chart)
    drawing.add(String(18 * mm, 49 * mm, "队列正确率对比", fontName=PDF_FONT_NAME, fontSize=9, fillColor=colors.HexColor("#16324F")))
    return drawing


def generate_team_pdf(team: str, report: dict, output_dir: Path, generated_at: str) -> Path:
    styles = setup_pdf_styles()
    summary = report["summary"]
    period = summary["period"]
    version = summary["report_version"]
    path = output_dir / f"{team}_投毒测试报告_{period}_{version}.pdf"

    doc = SimpleDocTemplate(
        str(path),
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=14 * mm,
    )

    story = [
        Paragraph(f"{team} 投毒测试报告", styles["title"]),
        Paragraph(f"测试周期：{period}　报告版本：{version}　生成时间：{generated_at}", styles["small"]),
        Paragraph("团队总体成绩", styles["heading"]),
    ]

    summary_rows = [
        ["指标", "数值"],
        ["样本规模", str(summary["sample_scale"])],
        ["参与人数", str(summary["participant_count"])],
        ["完成人数", str(summary["completed_count"])],
        ["团队平均正确率", fmt_pct(summary["average_accuracy"])],
        ["黑样本处置率", fmt_pct(summary["black_handling_rate"])],
        ["白样本通过率", fmt_pct(summary["white_pass_rate"])],
        ["未完成人员", "、".join(summary["missing_person_ids"]) or "无"],
    ]
    t = Table(summary_rows, colWidths=[48 * mm, 105 * mm])
    t.setStyle(table_style())
    story.append(t)
    story.append(Spacer(1, 5 * mm))

    story.append(Paragraph("黑样本、白样本与队列表现", styles["heading"]))
    sample_rows = [["类型", "题量", "正确", "错误", "正确率"]]
    for row in report["sample_type_scores"]:
        sample_rows.append([row["sample_type"], row["total"], row["correct"], row["wrong"], fmt_pct(row["accuracy"])])
    sample_table = Table(sample_rows, colWidths=[32 * mm, 28 * mm, 28 * mm, 28 * mm, 34 * mm])
    sample_table.setStyle(table_style("#EEF7ED"))
    story.append(sample_table)
    story.append(Spacer(1, 4 * mm))
    story.append(queue_chart(report["queue_scores"]))

    story.append(Paragraph("队列和标签对比", styles["heading"]))
    queue_rows = [["队列", "题量", "正确", "错误", "正确率"]]
    for row in report["queue_scores"]:
        queue_rows.append([row["queue"], row["total"], row["correct"], row["wrong"], fmt_pct(row["accuracy"])])
    q_table = Table(queue_rows, colWidths=[32 * mm, 28 * mm, 28 * mm, 28 * mm, 34 * mm])
    q_table.setStyle(table_style())
    story.append(q_table)

    tag_rows = [["一级标签", "二级标签", "三级标签", "题量", "正确率"]]
    for row in sorted(report["tag_scores"], key=lambda item: (item["accuracy"], -item["total"]))[:8]:
        tag_rows.append([row["label_l1"], row["label_l2"], row["label_l3"], row["total"], fmt_pct(row["accuracy"])])
    tag_table = Table(tag_rows, colWidths=[30 * mm, 32 * mm, 34 * mm, 22 * mm, 30 * mm])
    tag_table.setStyle(table_style("#FFF7E6"))
    story.append(Spacer(1, 4 * mm))
    story.append(tag_table)

    story.append(PageBreak())
    story.append(Paragraph("集中错题 Top 5", styles["heading"]))
    wrong_rows = [["题目ID", "队列", "标签", "作答", "错误", "错误率", "建议"]]
    for row in report["concentrated_wrong"][:5]:
        wrong_rows.append(
            [
                row["question_id"],
                row["queue"],
                Paragraph(f"{row['label_l1']}/{row['label_l2']}/{row['label_l3']}", styles["small"]),
                row["answered_count"],
                row["wrong_count"],
                fmt_pct(row["error_rate"]),
                Paragraph(row["training_advice"], styles["small"]),
            ]
        )
    wrong_table = Table(wrong_rows, colWidths=[17 * mm, 17 * mm, 37 * mm, 14 * mm, 14 * mm, 18 * mm, 59 * mm])
    wrong_table.setStyle(table_style("#FDECEC"))
    story.append(wrong_table)

    story.append(Paragraph("主要问题", styles["heading"]))
    issues = []
    low_queues = [row for row in report["queue_scores"] if row["accuracy"] < summary["average_accuracy"]]
    hard_questions = [row for row in report["concentrated_wrong"] if row["is_difficult_sample"]]
    if low_queues:
        issues.append("低于团队均值的队列：" + "、".join(row["queue"] for row in low_queues))
    if hard_questions:
        issues.append("困难样本集中在：" + "、".join(row["question_id"] for row in hard_questions[:5]))
    if not issues:
        issues.append("本轮未发现明显集中性问题，建议继续保留样本覆盖。")
    for item in issues:
        story.append(Paragraph(f"- {item}", styles["base"]))

    story.append(Paragraph("改进和培训建议", styles["heading"]))
    recommendations = sorted({row["training_advice"] for row in report["concentrated_wrong"] if row["wrong_count"] > 0})
    for item in recommendations[:5] or ["保持现有复盘节奏，等待更多历史数据后加入环比趋势。"]:
        story.append(Paragraph(f"- {item}", styles["base"]))

    story.append(Paragraph("口径说明", styles["heading"]))
    story.append(
        Paragraph(
            "本报告由本地 dry-run 生成，仅使用字段白名单后的清洗数据；不包含原始样本内容、手机号、邮箱、URL、备注或模型原始分。正式发送前必须经过人工确认。",
            styles["base"],
        )
    )

    def footer(canvas, _doc):
        canvas.saveState()
        canvas.setFont(PDF_FONT_NAME, 8)
        canvas.setFillColor(colors.HexColor("#666666"))
        canvas.drawString(16 * mm, 8 * mm, f"{team} | {period} | {version}")
        canvas.drawRightString(A4[0] - 16 * mm, 8 * mm, f"生成时间 {generated_at}")
        canvas.restoreState()

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return path


def main() -> None:
    parser = argparse.ArgumentParser(description="Local dry-run for Yidun score cleanup and report preview.")
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--field-policy", type=Path, default=DEFAULT_FIELD_POLICY)
    parser.add_argument("--team-mapping", type=Path, default=DEFAULT_TEAM_MAPPING)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--task-id", default=None)
    args = parser.parse_args()

    generated_at = datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")
    output_dir = args.output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    raw_rows = load_csv(args.input)
    source_hash = sha256_file(args.input)
    field_policy = read_json(args.field_policy)
    team_mapping = read_json(args.team_mapping)
    selected_task_id = select_task(raw_rows, args.task_id)

    cleaned, validation = clean_rows(raw_rows, field_policy, selected_task_id, source_hash, generated_at)
    metrics = compute_metrics(cleaned, team_mapping)

    period = metrics["global_summary"]["period"]
    version = metrics["global_summary"]["report_version"]
    cleaned_csv = output_dir / f"cleaned_scores_{period}_{version}.csv"
    write_csv(cleaned_csv, cleaned, field_policy["notion_allowed_fields"])

    notion_plan = build_notion_plan(cleaned)
    payload = {
        "generated_at": generated_at,
        "selected_task_id": selected_task_id,
        "source_input": str(args.input.resolve()),
        "source_file_sha256": source_hash,
        "cleaned_csv": str(cleaned_csv),
        "validation": validation,
        "field_policy": field_policy,
        "team_mapping": team_mapping,
        "metrics": metrics,
    }

    pdf_files: dict[str, str] = {}
    for team, report in metrics["teams"].items():
        pdf_files[team] = str(generate_team_pdf(team, report, output_dir, generated_at))

    payload["output_files"] = {
        team: {"pdf": pdf_path}
        for team, pdf_path in pdf_files.items()
    }
    write_json(output_dir / f"dry_run_payload_{period}_{version}.json", payload)
    write_json(output_dir / f"notion_upsert_plan_{period}_{version}.json", notion_plan)

    send_plan = build_send_plan(metrics, team_mapping, payload["output_files"], generated_at)
    write_json(output_dir / f"feishu_send_plan_{period}_{version}.json", send_plan)
    write_json(
        output_dir / f"run_log_{period}_{version}.json",
        {
            "mode": "dry_run",
            "generated_at": generated_at,
            "selected_task_id": selected_task_id,
            "steps": [
                "input_loaded",
                "source_file_hashed",
                "field_whitelist_cleaned",
                "duplicates_dropped",
                "validation_completed",
                "local_notion_plan_generated",
                "team_metrics_calculated",
                "pdf_preview_generated",
                "feishu_send_plan_generated_without_sending",
            ],
            "validation": validation,
        },
    )

    print(
        json.dumps(
            {
                "selected_task_id": selected_task_id,
                "cleaned_csv": str(cleaned_csv),
                "payload": str(output_dir / f"dry_run_payload_{period}_{version}.json"),
                "pdf_files": pdf_files,
                "validation": validation,
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
