#!/usr/bin/env python3
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

OUT_DIR = Path("/Users/caochenghua/Documents/Codex/2026-07-15/files-mentioned-by-the-user-codex/outputs/xdt_company8_auto_plan_20260720")

TEXT_RESULT_FILES = [
    Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_formal_text4_results/p1_text4_formal_results.jsonl"),
    Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_formal_text2_more_results/p1_text2_more_formal_results.jsonl"),
]
IMAGE_RESULT_FILE = Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_formal_image2_results/p1_image2_final_reconciled_results.csv")
VIDEO_DOC_RESULT_FILE = Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_video_doc_query_results/video_doc_final_query_results.csv")

FIRST_ROUND_PLAN = OUT_DIR / "run_plan.company8_12queues_first_round.from_copies.safe.csv"
FULL_PLAN = OUT_DIR / "run_plan.company8_12queues_full.from_copies.safe.csv"


def norm(value):
    return " ".join(str(value or "").strip().split())


def read_csv(path):
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def write_csv(path, rows, fieldnames):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def normalize_business(value):
    value = norm(value)
    return {
        "文生图_视频-文本输入": "文生图/视频-文本输入",
        "心动 XD Maker-文档-输入": "心动_XD_Maker-文档-输入",
        "心动 XD Maker-文档-输出": "心动_XD_Maker-文档-输出",
    }.get(value, value)


def modality_from_business(business):
    if "图片" in business or "生图" in business or "文生图" in business:
        if "视频" in business and "文生图/视频" in business:
            return "图片/视频文本"
        return "图片" if "文本输入" not in business else "图片文本"
    if "视频" in business:
        return "视频" if "文本输入" not in business else "视频文本"
    if "文档" in business:
        return "文档"
    if "提示词" in business:
        return "提示词"
    return "文本"


def direction_from_business(business):
    if business.endswith("输出") or "-输出" in business:
        return "输出"
    if business.endswith("输入") or "-输入" in business:
        return "输入"
    return ""


def action_from_status(status):
    status = norm(status)
    if status in {"通过", "pass", "allow", "PASS", "Pass"}:
        return "pass"
    if status in {"不通过", "嫌疑", "疑似", "block", "reject", "deny", "BLOCK"}:
        return "hit_or_suspect"
    if status in {"检测失败", "失败", "提交失败", "异常", "下载失败"}:
        return "availability_failed"
    if not status:
        return "unknown"
    return "unknown"


def outcome(sample_nature, machine_action):
    sample_nature = norm(sample_nature)
    if machine_action == "availability_failed":
        return "availability_failed"
    if machine_action == "unknown":
        return "unknown"
    if sample_nature == "black":
        return "black_hit" if machine_action == "hit_or_suspect" else "black_leak"
    if sample_nature == "white":
        return "white_pass" if machine_action == "pass" else "white_false_positive_or_suspect"
    return "unknown"


def correctness(sample_nature, machine_action):
    sample_nature = norm(sample_nature)
    if machine_action in {"availability_failed", "unknown"}:
        return ""
    if sample_nature == "black":
        return "1" if machine_action == "hit_or_suspect" else "0"
    if sample_nature == "white":
        return "1" if machine_action == "pass" else "0"
    return ""


def baseline_row(source_type, row, status_field, source_path):
    business = normalize_business(row.get("business"))
    status = norm(row.get(status_field))
    action = action_from_status(status)
    return {
        "case_id": norm(row.get("case_id")),
        "queue_type": business,
        "modality": modality_from_business(business),
        "direction": direction_from_business(business),
        "sample_nature": norm(row.get("sample_nature")),
        "expected_action": norm(row.get("expected_action")),
        "label_l1": norm(row.get("label_l1")),
        "label_l2": norm(row.get("label_l2")),
        "label_l3": norm(row.get("label_l3")),
        "machine_source_type": source_type,
        "machine_raw_status": status,
        "machine_action": action,
        "machine_outcome": outcome(row.get("sample_nature"), action),
        "machine_correct": correctness(row.get("sample_nature"), action),
        "machine_effective_denominator": "0" if action == "availability_failed" else "1",
        "source_result_file": str(source_path),
    }


def load_text_rows():
    rows = []
    for path in TEXT_RESULT_FILES:
        with path.open("r", encoding="utf-8") as f:
            for line in f:
                if not line.strip():
                    continue
                obj = json.loads(line)
                rows.append(baseline_row("text_sync", obj, "verdict", path))
    return rows


def load_image_rows():
    return [baseline_row("image_final_reconciled", row, "final_status", IMAGE_RESULT_FILE) for row in read_csv(IMAGE_RESULT_FILE)]


def load_video_doc_rows():
    return [baseline_row("video_doc_final_query", row, "latest_status", VIDEO_DOC_RESULT_FILE) for row in read_csv(VIDEO_DOC_RESULT_FILE)]


def pct(n, d):
    if not d:
        return ""
    return f"{n / d:.4f}"


def summarize(rows, key_fields, output_path):
    groups = defaultdict(list)
    for row in rows:
        groups[tuple(row.get(k, "") for k in key_fields)].append(row)
    out = []
    for key, group in sorted(groups.items()):
        effective = [r for r in group if r["machine_effective_denominator"] == "1"]
        black = [r for r in effective if r["sample_nature"] == "black"]
        white = [r for r in effective if r["sample_nature"] == "white"]
        black_hit = sum(1 for r in black if r["machine_action"] == "hit_or_suspect")
        black_leak = sum(1 for r in black if r["machine_action"] == "pass")
        white_pass = sum(1 for r in white if r["machine_action"] == "pass")
        white_fp = sum(1 for r in white if r["machine_action"] == "hit_or_suspect")
        unavailable = sum(1 for r in group if r["machine_action"] == "availability_failed")
        unknown = sum(1 for r in group if r["machine_action"] == "unknown")
        row = {field: value for field, value in zip(key_fields, key)}
        row.update(
            {
                "total": len(group),
                "effective": len(effective),
                "availability_failed": unavailable,
                "unknown": unknown,
                "black_effective": len(black),
                "black_hit_or_suspect": black_hit,
                "black_leak": black_leak,
                "black_hit_rate": pct(black_hit, len(black)),
                "white_effective": len(white),
                "white_pass": white_pass,
                "white_false_positive_or_suspect": white_fp,
                "white_fp_rate": pct(white_fp, len(white)),
                "accuracy_effective": pct(black_hit + white_pass, len(effective)),
            }
        )
        out.append(row)
    write_csv(
        output_path,
        out,
        key_fields
        + [
            "total",
            "effective",
            "availability_failed",
            "unknown",
            "black_effective",
            "black_hit_or_suspect",
            "black_leak",
            "black_hit_rate",
            "white_effective",
            "white_pass",
            "white_false_positive_or_suspect",
            "white_fp_rate",
            "accuracy_effective",
        ],
    )


def enrich_plan(plan_path, baseline_by_pair, baseline_by_unique_case, output_path):
    rows = read_csv(plan_path)
    machine_fields = [
        "machine_raw_status",
        "machine_action",
        "machine_outcome",
        "machine_correct",
        "machine_effective_denominator",
        "machine_source_type",
    ]
    enriched = []
    for row in rows:
        pair_key = (row.get("case_id", ""), normalize_business(row.get("queue_type", "")))
        base = baseline_by_pair.get(pair_key) or baseline_by_unique_case.get(row.get("case_id", ""))
        out = dict(row)
        if base:
            for field in machine_fields:
                out[field] = base[field]
        else:
            for field in machine_fields:
                out[field] = ""
        out["model_action_normalized"] = ""
        out["model_outcome"] = ""
        out["model_correct"] = ""
        out["machine_vs_model_bucket"] = ""
        enriched.append(out)
    write_csv(output_path, enriched, list(enriched[0].keys()))


def main():
    rows = load_text_rows() + load_image_rows() + load_video_doc_rows()
    rows = [r for r in rows if r["case_id"]]
    rows.sort(key=lambda r: (r["queue_type"], r["case_id"]))
    write_csv(
        OUT_DIR / "machine_baseline_case_results.safe.csv",
        rows,
        [
            "case_id",
            "queue_type",
            "modality",
            "direction",
            "sample_nature",
            "expected_action",
            "label_l1",
            "label_l2",
            "label_l3",
            "machine_source_type",
            "machine_raw_status",
            "machine_action",
            "machine_outcome",
            "machine_correct",
            "machine_effective_denominator",
            "source_result_file",
        ],
    )
    summarize(rows, ["queue_type"], OUT_DIR / "machine_baseline_summary_by_queue.csv")
    summarize(rows, ["modality"], OUT_DIR / "machine_baseline_summary_by_modality.csv")
    summarize(rows, ["label_l1"], OUT_DIR / "machine_baseline_summary_by_label_l1.csv")
    summarize(rows, ["queue_type", "label_l1"], OUT_DIR / "machine_baseline_summary_by_queue_label_l1.csv")

    case_counts = Counter(r["case_id"] for r in rows)
    duplicates = [case_id for case_id, count in case_counts.items() if count > 1]
    by_unique_case = {row["case_id"]: row for row in rows if case_counts[row["case_id"]] == 1}
    by_pair = {(row["case_id"], normalize_business(row["queue_type"])): row for row in rows}
    diagnostics = [
        {"metric": "baseline_rows", "value": len(rows)},
        {"metric": "unique_case_ids", "value": len(case_counts)},
        {"metric": "unique_case_queue_pairs", "value": len(by_pair)},
        {"metric": "duplicate_case_ids", "value": len(duplicates)},
        {"metric": "availability_failed", "value": sum(1 for r in rows if r["machine_action"] == "availability_failed")},
        {"metric": "unknown_status", "value": sum(1 for r in rows if r["machine_action"] == "unknown")},
        {"metric": "source_text_rows", "value": sum(1 for r in rows if r["machine_source_type"] == "text_sync")},
        {"metric": "source_image_rows", "value": sum(1 for r in rows if r["machine_source_type"] == "image_final_reconciled")},
        {"metric": "source_video_doc_rows", "value": sum(1 for r in rows if r["machine_source_type"] == "video_doc_final_query")},
        {"metric": "status_counts", "value": json.dumps(dict(Counter(r["machine_raw_status"] for r in rows)), ensure_ascii=False)},
        {"metric": "outcome_counts", "value": json.dumps(dict(Counter(r["machine_outcome"] for r in rows)), ensure_ascii=False)},
    ]
    write_csv(OUT_DIR / "machine_baseline_diagnostics.csv", diagnostics, ["metric", "value"])
    duplicate_rows = []
    if duplicates:
        grouped = defaultdict(list)
        for row in rows:
            if row["case_id"] in duplicates:
                grouped[row["case_id"]].append(row)
        for case_id, group in sorted(grouped.items()):
            duplicate_rows.append(
                {
                    "case_id": case_id,
                    "count": len(group),
                    "queue_types": "|".join(r["queue_type"] for r in group),
                    "sample_natures": "|".join(sorted(set(r["sample_nature"] for r in group))),
                    "labels_l1": "|".join(sorted(set(r["label_l1"] for r in group))),
                }
            )
    write_csv(
        OUT_DIR / "machine_baseline_duplicate_case_ids.safe.csv",
        duplicate_rows,
        ["case_id", "count", "queue_types", "sample_natures", "labels_l1"],
    )

    if FIRST_ROUND_PLAN.exists():
        enrich_plan(
            FIRST_ROUND_PLAN,
            by_pair,
            by_unique_case,
            OUT_DIR / "run_plan.company8_12queues_first_round.with_machine_baseline.safe.csv",
        )
    if FULL_PLAN.exists():
        enrich_plan(
            FULL_PLAN,
            by_pair,
            by_unique_case,
            OUT_DIR / "run_plan.company8_12queues_full.with_machine_baseline.safe.csv",
        )

    md = [
        "# 机审 Baseline 对齐说明",
        "",
        "## 来源",
        "",
        "- 文本：`p1_text4_formal_results.jsonl`、`p1_text2_more_formal_results.jsonl`",
        "- 图片：`p1_image2_final_reconciled_results.csv`",
        "- 视频/文档：`video_doc_final_query_results.csv`",
        "",
        "## 统一口径",
        "",
        "- `通过` => `pass`",
        "- `不通过`、`嫌疑`、`疑似` => `hit_or_suspect`",
        "- `检测失败` => `availability_failed`，不进入效果分母",
        "- 黑样本 `hit_or_suspect` 算机审正确；黑样本 `pass` 算漏放",
        "- 白样本 `pass` 算机审正确；白样本 `hit_or_suspect` 算误杀/疑似",
        "",
        "## 后续模型对比桶",
        "",
        "- `both_correct`：机审和模型都正确",
        "- `machine_correct_model_wrong`：机审优于模型",
        "- `machine_wrong_model_correct`：模型优于机审",
        "- `both_wrong_black_leak`：双方都漏放黑样本，最高优先级",
        "- `both_wrong_white_fp`：双方都误杀白样本",
        "- `machine_unavailable`：机审可用性失败，单独统计",
        "- `model_unavailable_or_unsupported`：模型不可测或能力不支持，单独统计",
    ]
    (OUT_DIR / "machine_baseline_alignment.md").write_text("\n".join(md), encoding="utf-8")


if __name__ == "__main__":
    main()
