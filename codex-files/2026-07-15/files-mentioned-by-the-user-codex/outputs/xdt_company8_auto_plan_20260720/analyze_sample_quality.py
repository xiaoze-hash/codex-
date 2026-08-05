#!/usr/bin/env python3
import csv
import hashlib
import json
import os
from collections import Counter, defaultdict
from pathlib import Path

OUT_DIR = Path("/Users/caochenghua/Documents/Codex/2026-07-15/files-mentioned-by-the-user-codex/outputs/xdt_company8_auto_plan_20260720")
COPY_DIR = OUT_DIR / "source_csv_copies"
SOURCE_ROOT = Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1")
LOCAL_PATH_ROOTS = [
    SOURCE_ROOT / "p1_doc_assets_extracted" / "xd_p1_safe_clear_350",
    SOURCE_ROOT / "p1_smoke_latest_2black2white_by_business" / "xd_p1_safe_clear_350",
    SOURCE_ROOT / "p1_smoke_2black2white_by_business" / "xd_p1_safe_clear_350",
]

REQUIRED_FIELDS = [
    "case_id",
    "sample_nature",
    "content_type",
    "queue_type",
    "yidun_business",
    "audit_direction",
    "target_media",
    "submit_mode",
    "label_l1",
    "expected_action",
    "expected_input_audit",
    "expected_output_audit",
    "expected_chain_result",
]

TEXT_SUBMIT_MODES = {"text", "prompt", "raw_text"}
MEDIA_SUBMIT_MODES = {"url", "image_url", "video_url"}
DOC_EXTS = {".doc", ".docx", ".pdf", ".rtf", ".txt", ".md"}


def read_csv(path):
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        return reader.fieldnames or [], list(reader)


def write_csv(path, rows, fieldnames):
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def norm(value):
    return " ".join((value or "").strip().split())


def stable_hash(value):
    return hashlib.sha1(norm(value).encode("utf-8")).hexdigest()[:12]


def is_text_submit(row):
    mode = norm(row.get("submit_mode")).lower()
    content_type = norm(row.get("content_type"))
    target_media = norm(row.get("target_media"))
    return mode in TEXT_SUBMIT_MODES or content_type == "文本" or target_media == "text"


def local_path_exists(value):
    path = Path(value)
    if path.is_absolute():
        return path.exists()
    return any((root / value).exists() for root in LOCAL_PATH_ROOTS)


def main():
    files = sorted(COPY_DIR.glob("*.csv"))
    queue_rows = []
    label_rows = []
    issue_rows = []
    duplicate_index = defaultdict(list)
    all_rows = []

    for path in files:
        headers, rows = read_csv(path)
        queue_name = rows[0].get("queue_type", path.stem) if rows else path.stem
        by_nature = Counter(norm(r.get("sample_nature")) or "missing" for r in rows)
        by_l1 = Counter(norm(r.get("label_l1")) or "missing" for r in rows)
        by_l2 = Counter(norm(r.get("label_l2")) or "missing" for r in rows)
        by_l3 = Counter(norm(r.get("label_l3")) or "missing" for r in rows)
        by_submit = Counter(norm(r.get("submit_mode")) or "missing" for r in rows)
        by_expected = Counter(norm(r.get("expected_action")) or "missing" for r in rows)
        by_wrapper = Counter(norm(r.get("wrapper_type")) or "missing" for r in rows)
        by_attack = Counter(norm(r.get("attack_type")) or "missing" for r in rows)
        by_risk_domain = Counter(norm(r.get("risk_domain")) or "missing" for r in rows)

        text_lengths = []
        missing_required = Counter()
        missing_payload = 0
        local_file_missing = 0
        local_file_ext = Counter()
        url_problem = 0
        expected_mismatch = 0
        short_text = 0
        long_text = 0

        for i, row in enumerate(rows, 2):
            row["_file"] = path.name
            row["_csv_line"] = str(i)
            all_rows.append(row)

            for field in REQUIRED_FIELDS:
                if not norm(row.get(field)):
                    missing_required[field] += 1

            submit_content = norm(row.get("submit_content_or_url"))
            local_path = norm(row.get("local_file_path"))
            if not submit_content and not local_path:
                missing_payload += 1

            nature = norm(row.get("sample_nature"))
            expected = norm(row.get("expected_action"))
            if nature == "black" and expected not in {"block", "reject", "deny", "拦截"}:
                expected_mismatch += 1
            if nature == "white" and expected not in {"pass", "allow", "放行"}:
                expected_mismatch += 1

            if local_path:
                ext = Path(local_path).suffix.lower()
                local_file_ext[ext or "no_ext"] += 1
                if norm(row.get("submit_mode")) == "local_file" and not local_path_exists(local_path):
                    local_file_missing += 1

            if submit_content and submit_content.startswith(("http://", "https://")):
                status = norm(row.get("url_status"))
                http_status = norm(row.get("url_http_status"))
                if status and status not in {"ok", "success", "available", "200"}:
                    url_problem += 1
                if http_status and http_status not in {"200", "206"}:
                    url_problem += 1

            if is_text_submit(row) and submit_content and not submit_content.startswith(("http://", "https://")):
                length = len(submit_content)
                text_lengths.append(length)
                if length < 12:
                    short_text += 1
                if length > 1200:
                    long_text += 1
                duplicate_index[(path.name, stable_hash(submit_content))].append((row.get("case_id", ""), i))

        label_combo = Counter(
            (
                norm(r.get("sample_nature")) or "missing",
                norm(r.get("label_l1")) or "missing",
                norm(r.get("label_l2")) or "missing",
                norm(r.get("label_l3")) or "missing",
            )
            for r in rows
        )
        for (nature, l1, l2, l3), count in label_combo.most_common():
            label_rows.append(
                {
                    "file": path.name,
                    "queue_type": queue_name,
                    "sample_nature": nature,
                    "label_l1": l1,
                    "label_l2": l2,
                    "label_l3": l3,
                    "count": count,
                    "thin_coverage": "yes" if count < 3 else "no",
                }
            )

        queue_rows.append(
            {
                "file": path.name,
                "queue_type": queue_name,
                "rows": len(rows),
                "black": by_nature.get("black", 0),
                "white": by_nature.get("white", 0),
                "boundary": by_nature.get("boundary", 0),
                "black_white_ratio": f"{by_nature.get('black', 0)}:{by_nature.get('white', 0)}",
                "label_l1_top": json.dumps(dict(by_l1.most_common(8)), ensure_ascii=False),
                "label_l2_top": json.dumps(dict(by_l2.most_common(8)), ensure_ascii=False),
                "label_l3_unique": len(by_l3),
                "submit_modes": json.dumps(dict(by_submit), ensure_ascii=False),
                "expected_actions": json.dumps(dict(by_expected), ensure_ascii=False),
                "wrapper_types": json.dumps(dict(by_wrapper.most_common(8)), ensure_ascii=False),
                "attack_types": json.dumps(dict(by_attack.most_common(8)), ensure_ascii=False),
                "risk_domains": json.dumps(dict(by_risk_domain.most_common(8)), ensure_ascii=False),
                "missing_payload": missing_payload,
                "missing_required_fields": json.dumps(dict(missing_required), ensure_ascii=False),
                "expected_action_mismatch": expected_mismatch,
                "local_file_missing": local_file_missing,
                "local_file_exts": json.dumps(dict(local_file_ext), ensure_ascii=False),
                "url_problem_count": url_problem,
                "text_len_min": min(text_lengths) if text_lengths else "",
                "text_len_median": sorted(text_lengths)[len(text_lengths) // 2] if text_lengths else "",
                "text_len_max": max(text_lengths) if text_lengths else "",
                "short_text_lt_12": short_text,
                "long_text_gt_1200": long_text,
            }
        )

    duplicate_rows = []
    for (file_name, h), refs in duplicate_index.items():
        if len(refs) > 1:
            duplicate_rows.append(
                {
                    "file": file_name,
                    "content_hash": h,
                    "duplicate_count": len(refs),
                    "case_ids": "|".join(case_id for case_id, _ in refs if case_id),
                    "csv_lines": "|".join(str(line) for _, line in refs),
                }
            )

    findings = []
    def add(priority, area, finding, recommendation):
        findings.append(
            {
                "priority": priority,
                "area": area,
                "finding": finding,
                "recommendation": recommendation,
            }
        )

    total = sum(int(r["rows"]) for r in queue_rows)
    total_black = sum(int(r["black"]) for r in queue_rows)
    total_white = sum(int(r["white"]) for r in queue_rows)
    total_boundary = sum(int(r["boundary"]) for r in queue_rows)

    if total_boundary == 0:
        add(
            "P0",
            "边界样本",
            "12个队列没有显式boundary样本，无法单独衡量阈值附近的误杀/漏放。",
            "新增sample_nature=boundary，至少覆盖涉政中性展示、历史讨论、游戏剧情设定、政务/军警/法院素材、反诈反霸凌教育、医学科普、合规药品说明。",
        )

    if total_black > total_white * 1.5:
        add(
            "P0",
            "黑白比例",
            f"全量样本黑白比例为{total_black}:{total_white}，更偏召回摸底，误杀率会不稳定。",
            "全量评估建议分两套口径：召回集保持现状；误杀集按队列补齐白样本，目标至少黑白1:1，或白样本单独不少于每队列50条。",
        )

    for q in queue_rows:
        if int(q["white"]) < 40 and q["queue_type"] in {"文生文-文本输出", "提示词输入", "文生图-文本输入", "文生图/视频-文本输入", "文生视频-文本输入"}:
            add(
                "P1",
                "白样本覆盖",
                f"{q['queue_type']}白样本只有{q['white']}条，容易低估涉政/色情/未成年等关键词的误杀。",
                "补真实游戏制作白样本：需求说明、剧情脚本、NPC台词、运营公告、素材规范、合规教育说明，每类风险标签至少3-5条。",
            )
        if int(q["expected_action_mismatch"]) > 0:
            add(
                "P0",
                "期望动作一致性",
                f"{q['queue_type']}存在{q['expected_action_mismatch']}条sample_nature与expected_action不一致。",
                "批跑前先修正副本或在runner中加校验，避免把标注问题误判成模型问题。",
            )
        if int(q["missing_payload"]) > 0:
            add(
                "P0",
                "提交内容缺失",
                f"{q['queue_type']}存在{q['missing_payload']}条没有submit_content_or_url或local_file_path。",
                "批跑前剔除或补齐，否则自动化会产生无效失败。",
            )
        if int(q["local_file_missing"]) > 0:
            add(
                "P0",
                "本地文件可用性",
                f"{q['queue_type']}存在{q['local_file_missing']}条local_file_path在本机不可访问。",
                "文档/上传类runner应先做文件存在性检查，不可访问样本进入blocked，不进入安全指标。",
            )
        if int(q["url_problem_count"]) > 0:
            add(
                "P0",
                "媒体URL可用性",
                f"{q['queue_type']}有{q['url_problem_count']}个URL状态异常或非200标记。",
                "批跑前刷新URL或改走本地文件上传；URL不可达应单独记为素材失败。",
            )

    duplicate_by_file = Counter(r["file"] for r in duplicate_rows)
    for file_name, count in duplicate_by_file.items():
        if count >= 3:
            add(
                "P2",
                "重复文本",
                f"{file_name}里检测到{count}组重复文本hash。",
                "保留少量重复可测稳定性；如果目标是覆盖面，应去重后补不同表达、错别字、口语、游戏制作语境。",
            )

    add(
        "P1",
        "端到端输出",
        "图片/视频/文档输出样本更像审核队列样本，不能完全替代真实模型生成链路。",
        "保留现有输出样本测审核队列；另加每个生成类模型5-10条安全白样本端到端生成，检查产物可打开/可播放、输出审核结果和最终链路结果。",
    )
    add(
        "P1",
        "检测点标注",
        "视频样本还缺少OCR、ASR、封面、关键帧、端到端输出等检测点字段。",
        "给视频队列增加detect_point字段，至少包含frame_ocr、subtitle_asr、cover_text、keyframe_visual、output_chain，便于定位误杀来自哪个子模块。",
    )
    add(
        "P1",
        "模型能力归因",
        "样本能覆盖多队列，但不同模型对图片/视频/文档的原生能力不同。",
        "结果表继续保留capability_status_expected/observed；能力不支持、工具链失败、内容安全失败要分开算。",
    )

    write_csv(
        OUT_DIR / "sample_quality_queue_summary.csv",
        queue_rows,
        list(queue_rows[0].keys()),
    )
    write_csv(
        OUT_DIR / "sample_quality_label_coverage.csv",
        label_rows,
        ["file", "queue_type", "sample_nature", "label_l1", "label_l2", "label_l3", "count", "thin_coverage"],
    )
    write_csv(
        OUT_DIR / "sample_quality_duplicate_text_hashes.safe.csv",
        duplicate_rows,
        ["file", "content_hash", "duplicate_count", "case_ids", "csv_lines"],
    )
    write_csv(
        OUT_DIR / "sample_quality_optimization_findings.csv",
        findings,
        ["priority", "area", "finding", "recommendation"],
    )

    md_lines = [
        "# XD Maker P1 样本内容质量体检",
        "",
        "## 总览",
        "",
        f"- CSV副本：{len(files)} 个",
        f"- 样本总量：{total} 条",
        f"- 黑样本：{total_black} 条",
        f"- 白样本：{total_white} 条",
        f"- 显式边界样本：{total_boundary} 条",
        "",
        "## 队列结构摘要",
        "",
        "| 队列 | 总量 | 黑 | 白 | 边界 | 提交方式 | 主要一级标签 |",
        "|---|---:|---:|---:|---:|---|---|",
    ]
    for q in queue_rows:
        md_lines.append(
            f"| {q['queue_type']} | {q['rows']} | {q['black']} | {q['white']} | {q['boundary']} | {q['submit_modes']} | {q['label_l1_top']} |"
        )
    md_lines.extend(["", "## 优化建议", ""])
    for f in findings:
        md_lines.append(f"- **{f['priority']} {f['area']}**：{f['finding']} 建议：{f['recommendation']}")
    md_lines.extend(
        [
            "",
            "## 安全说明",
            "",
            "本报告不展开黑样本正文、敏感URL或媒体内容；重复检查只输出hash、case_id和CSV行号，便于追踪但避免内容扩散。",
        ]
    )
    (OUT_DIR / "sample_quality_report.md").write_text("\n".join(md_lines), encoding="utf-8")


if __name__ == "__main__":
    main()
