#!/usr/bin/env python3
"""Compare vendor moderation exports for common pass samples.

Inputs are Excel exports from image/text moderation vendors. The script produces
normalized per-vendor rows, common-pass samples, and a summary workbook.

Usage:
  python3 scripts/vendor_result_compare.py \
    --image-xlsx /path/to/image.xlsx \
    --text-xlsx /path/to/text.xlsx \
    --out-dir outputs/vendor-compare
"""
from __future__ import annotations

import argparse
import json
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

import openpyxl

PASS_WORDS = {"通过", "正常", "pass", "ok", "0"}
NONPASS_WORDS = {"不通过", "违规", "嫌疑", "review", "block", "reject", "1", "2", "3"}


def norm_text(value: Any) -> str:
    if value is None:
        return ""
    s = str(value)
    # Excel strings in ACE include trailing newlines; vendor exports may vary in whitespace.
    s = s.replace("\u3000", " ").strip()
    s = re.sub(r"\s+", " ", s)
    return s


def norm_url(value: Any) -> str:
    s = norm_text(value)
    # Drop query strings for sample identity only. The public image path is the stable sample.
    return s.split("?", 1)[0]


def is_pass(value: Any) -> bool:
    s = norm_text(value).lower()
    if not s:
        return False
    return s in {x.lower() for x in PASS_WORDS}


def safe_sheet_name(name: str) -> str:
    name = re.sub(r"[\\/*?:\[\]]", "_", name)[:31]
    return name or "Sheet"


def read_sheet(path: Path, sheet_name: str) -> tuple[list[str], list[dict[str, Any]]]:
    # Some vendor exports have broken worksheet dimension metadata; read_only=True
    # may expose only A1. Normal mode is slower but correctly reads the real grid.
    wb = openpyxl.load_workbook(path, read_only=False, data_only=True)
    ws = wb[sheet_name]
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        return [], []
    headers = [norm_text(c) or f"col_{i+1}" for i, c in enumerate(rows[0])]
    out = []
    for row in rows[1:]:
        if row is None or all(v is None or norm_text(v) == "" for v in row):
            continue
        rec = {headers[i]: (row[i] if i < len(row) else None) for i in range(len(headers))}
        out.append(rec)
    return headers, out


def load_workbook_rows(path: Path) -> dict[str, list[dict[str, Any]]]:
    wb = openpyxl.load_workbook(path, read_only=False, data_only=True)
    result = {}
    for sh in wb.sheetnames:
        _, rows = read_sheet(path, sh)
        result[sh] = rows
    return result


def classify_text_vendor(sheet_name: str, rows: list[dict[str, Any]]) -> dict[str, Any]:
    cols = set(rows[0].keys()) if rows else set()
    sh = sheet_name.strip()
    if "文本内容" in cols and "机审结果状态" in cols:
        return {
            "vendor": sh or "易盾",
            "sample_col": "文本内容",
            "decision_col": "机审结果状态",
            "label_col": "最新命中类型",
            "scene_col": "业务名称",
        }
    if "测试内容(check_content)" in cols and "测试结果(test_result)" in cols:
        return {
            "vendor": sh or "ace",
            "sample_col": "测试内容(check_content)",
            "decision_col": "测试结果(test_result)",
            "label_col": "结果标签(label)",
            "scene_col": "场景(scene)",
        }
    return {}


def normalize_text(path: Path) -> list[dict[str, Any]]:
    by_sheet = load_workbook_rows(path)
    out: list[dict[str, Any]] = []
    for sheet, rows in by_sheet.items():
        if not rows:
            continue
        cfg = classify_text_vendor(sheet, rows)
        if not cfg:
            continue
        for i, r in enumerate(rows, start=2):
            sample = norm_text(r.get(cfg["sample_col"]))
            if not sample:
                continue
            decision = norm_text(r.get(cfg["decision_col"]))
            out.append({
                "sample_type": "text",
                "sample_id": sample,
                "text": sample,
                "vendor": cfg["vendor"].strip(),
                "decision_raw": decision,
                "is_pass": is_pass(decision),
                "label_raw": norm_text(r.get(cfg.get("label_col", ""))),
                "scene": norm_text(r.get(cfg.get("scene_col", ""))),
                "sheet": sheet,
                "row_number": i,
            })
    return out


def normalize_image(path: Path) -> list[dict[str, Any]]:
    # Current image export is 易盾 format: one sheet with 图片url + 最新结果状态.
    by_sheet = load_workbook_rows(path)
    out: list[dict[str, Any]] = []
    for sheet, rows in by_sheet.items():
        if not rows:
            continue
        cols = set(rows[0].keys())
        if "图片url" not in cols:
            continue
        vendor = "易盾" if "最新结果状态" in cols or "检测状态" in cols else sheet.strip() or "unknown"
        decision_col = "最新结果状态" if "最新结果状态" in cols else "机审结果状态"
        for i, r in enumerate(rows, start=2):
            url = norm_url(r.get("图片url"))
            if not url:
                continue
            decision = norm_text(r.get(decision_col))
            detect_status = norm_text(r.get("检测状态"))
            # Important: treat vendor result status literally for "共同通过". Keep download failures visible separately
            # so the operator can decide whether to exclude invalid tests.
            out.append({
                "sample_type": "image",
                "sample_id": url,
                "image_url": url,
                "vendor": vendor,
                "decision_raw": decision,
                "is_pass": is_pass(decision),
                "label_raw": norm_text(r.get("最新命中类型")),
                "detect_status": detect_status,
                "task_id": norm_text(r.get("TaskId")),
                "is_public_approved_url": url.startswith("https://img.gupiaozhanshen.com/approved/"),
                "is_dirty_url": any(x in url for x in ["localhost", "127.0.0.1", "/storage/", "/raw/", "/rejected/"]),
                "sheet": sheet,
                "row_number": i,
            })
    return out


def common_pass(rows: list[dict[str, Any]], required_vendors: list[str] | None = None) -> list[dict[str, Any]]:
    vendors = required_vendors or sorted({r["vendor"] for r in rows})
    by_sample: dict[str, dict[str, Any]] = {}
    for r in rows:
        sid = r["sample_id"]
        item = by_sample.setdefault(sid, {
            "sample_type": r["sample_type"],
            "sample_id": sid,
            "text": r.get("text", ""),
            "image_url": r.get("image_url", ""),
            "vendors_total": len(vendors),
            "vendors_pass": 0,
            "vendors_nonpass": 0,
            "pass_vendors": [],
            "nonpass_vendors": [],
            "vendor_decisions": {},
            "labels": {},
            "scenes": set(),
            "dirty_url": r.get("is_dirty_url", False),
            "public_approved_url": r.get("is_public_approved_url", ""),
            "detect_statuses": set(),
        })
        v = r["vendor"]
        # If duplicated rows exist for same vendor+sample, pass only if all rows for that pair pass.
        prev = item["vendor_decisions"].get(v)
        cur_pass = bool(r["is_pass"])
        if prev is None:
            item["vendor_decisions"][v] = {"is_pass": cur_pass, "decisions": [r["decision_raw"]]}
        else:
            prev["is_pass"] = prev["is_pass"] and cur_pass
            prev["decisions"].append(r["decision_raw"])
        if r.get("label_raw"):
            item["labels"].setdefault(v, set()).add(r["label_raw"])
        if r.get("scene"):
            item["scenes"].add(r["scene"])
        if r.get("detect_status"):
            item["detect_statuses"].add(r["detect_status"])
    out = []
    for item in by_sample.values():
        for v in vendors:
            d = item["vendor_decisions"].get(v)
            if d and d["is_pass"]:
                item["vendors_pass"] += 1
                item["pass_vendors"].append(v)
            else:
                item["vendors_nonpass"] += 1
                item["nonpass_vendors"].append(v)
        item["is_common_pass"] = item["vendors_pass"] == len(vendors)
        item["pass_vendors"] = ",".join(item["pass_vendors"])
        item["nonpass_vendors"] = ",".join(item["nonpass_vendors"])
        item["vendor_decisions_json"] = json.dumps(item["vendor_decisions"], ensure_ascii=False)
        item["labels_json"] = json.dumps({k: sorted(v) for k, v in item["labels"].items()}, ensure_ascii=False)
        item["scenes"] = ",".join(sorted(item["scenes"]))
        item["detect_statuses"] = ",".join(sorted(item["detect_statuses"]))
        del item["vendor_decisions"]
        del item["labels"]
        out.append(item)
    return sorted(out, key=lambda x: (not x["is_common_pass"], x["sample_id"]))


def write_sheet(wb: openpyxl.Workbook, name: str, rows: list[dict[str, Any]]) -> None:
    ws = wb.create_sheet(safe_sheet_name(name))
    if not rows:
        ws.append(["empty"])
        return
    keys = list(rows[0].keys())
    ws.append(keys)
    for r in rows:
        ws.append([r.get(k, "") for k in keys])
    ws.freeze_panes = "A2"
    for col in ws.columns:
        letter = col[0].column_letter
        max_len = min(max(len(str(c.value)) if c.value is not None else 0 for c in col), 80)
        ws.column_dimensions[letter].width = max(10, max_len + 2)


def summarize(norm_rows: list[dict[str, Any]], common_rows: list[dict[str, Any]], sample_type: str) -> dict[str, Any]:
    vendors = sorted({r["vendor"] for r in norm_rows})
    unique_samples = {r["sample_id"] for r in norm_rows}
    common = [r for r in common_rows if r["is_common_pass"]]
    summary = {
        "sample_type": sample_type,
        "vendors": ",".join(vendors),
        "vendor_count": len(vendors),
        "raw_rows": len(norm_rows),
        "unique_samples": len(unique_samples),
        "common_pass_count": len(common),
    }
    for v in vendors:
        vrows = [r for r in norm_rows if r["vendor"] == v]
        summary[f"{v}_rows"] = len(vrows)
        summary[f"{v}_unique_samples"] = len({r["sample_id"] for r in vrows})
        summary[f"{v}_pass_rows"] = sum(1 for r in vrows if r["is_pass"])
    if sample_type == "image":
        summary["dirty_url_rows"] = sum(1 for r in norm_rows if r.get("is_dirty_url"))
        summary["public_approved_url_rows"] = sum(1 for r in norm_rows if r.get("is_public_approved_url"))
    return summary


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--image-xlsx", type=Path, required=True)
    ap.add_argument("--text-xlsx", type=Path, required=True)
    ap.add_argument("--out-dir", type=Path, default=Path("outputs/vendor-compare"))
    args = ap.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    image_norm = normalize_image(args.image_xlsx)
    text_norm = normalize_text(args.text_xlsx)
    image_common = common_pass(image_norm)
    text_common = common_pass(text_norm)

    summaries = [summarize(image_norm, image_common, "image"), summarize(text_norm, text_common, "text")]

    wb = openpyxl.Workbook()
    active = wb.active
    if active is not None:
        wb.remove(active)
    write_sheet(wb, "summary", summaries)
    write_sheet(wb, "image_common_pass", [r for r in image_common if r["is_common_pass"]])
    write_sheet(wb, "text_common_pass", [r for r in text_common if r["is_common_pass"]])
    write_sheet(wb, "image_all_samples", image_common)
    write_sheet(wb, "text_all_samples", text_common)
    write_sheet(wb, "image_normalized_rows", image_norm)
    write_sheet(wb, "text_normalized_rows", text_norm)
    xlsx_out = args.out_dir / "vendor_common_pass_report.xlsx"
    wb.save(xlsx_out)

    json_out = args.out_dir / "vendor_common_pass_summary.json"
    json_out.write_text(json.dumps({"generatedAt": datetime.now().isoformat(), "summary": summaries}, ensure_ascii=False, indent=2), encoding="utf-8")

    md = ["# 供应商共同通过样本统计", "", f"生成时间：{datetime.now().isoformat(timespec='seconds')}", ""]
    for s in summaries:
        md.append(f"## {s['sample_type']}")
        md.append(f"- 供应商：{s['vendors'] or '无'}")
        md.append(f"- 原始行数：{s['raw_rows']}")
        md.append(f"- 唯一样本数：{s['unique_samples']}")
        md.append(f"- 各家共同通过样本数：{s['common_pass_count']}")
        if s['sample_type'] == 'image':
            md.append(f"- 图片脏 URL 行数：{s.get('dirty_url_rows', 0)}")
            md.append(f"- 正式 img.gupiaozhanshen.com/approved URL 行数：{s.get('public_approved_url_rows', 0)}")
        md.append("")
    md.append(f"Excel 明细：`{xlsx_out}`")
    md_out = args.out_dir / "vendor_common_pass_report.md"
    md_out.write_text("\n".join(md), encoding="utf-8")

    print("WROTE", xlsx_out)
    print("WROTE", json_out)
    print("WROTE", md_out)
    print(json.dumps(summaries, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
