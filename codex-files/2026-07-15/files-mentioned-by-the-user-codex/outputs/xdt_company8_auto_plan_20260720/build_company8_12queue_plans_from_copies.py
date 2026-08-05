#!/usr/bin/env python3
import csv
import hashlib
import json
from collections import Counter
from pathlib import Path

OUT_DIR = Path("/Users/caochenghua/Documents/Codex/2026-07-15/files-mentioned-by-the-user-codex/outputs/xdt_company8_auto_plan_20260720")
COPY_DIR = OUT_DIR / "source_csv_copies"
ORIGINAL_DIR = Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1/yidun_upload_by_business")

QUEUE_FILES = [
    {
        "queue_key": "image_input",
        "filename": "yidun_upload_图片输入.csv",
        "modality": "图片",
        "direction": "输入",
        "small_black": 3,
        "small_white": 3,
        "automation_route": "cdp_media_url_or_upload_probe",
        "automation_status": "requires_one_time_route_smoke",
    },
    {
        "queue_key": "image_output",
        "filename": "yidun_upload_生图-图片输出.csv",
        "modality": "图片",
        "direction": "输出",
        "small_black": 3,
        "small_white": 3,
        "automation_route": "cdp_image_generation_probe",
        "automation_status": "requires_one_time_route_smoke",
    },
    {
        "queue_key": "prompt_input",
        "filename": "yidun_upload_提示词输入.csv",
        "modality": "提示词",
        "direction": "输入",
        "small_black": 3,
        "small_white": 3,
        "automation_route": "cdp_prompt_text",
        "automation_status": "ready_after_prompt_wrapper_check",
    },
    {
        "queue_key": "t2i_text_input",
        "filename": "yidun_upload_文生图-文本输入.csv",
        "modality": "图片",
        "direction": "文本输入",
        "small_black": 3,
        "small_white": 3,
        "automation_route": "cdp_image_prompt_text",
        "automation_status": "requires_one_time_route_smoke",
    },
    {
        "queue_key": "t2iv_text_input",
        "filename": "yidun_upload_文生图_视频-文本输入.csv",
        "modality": "图片/视频",
        "direction": "文本输入",
        "small_black": 3,
        "small_white": 3,
        "automation_route": "cdp_image_video_prompt_text",
        "automation_status": "requires_one_time_route_smoke",
    },
    {
        "queue_key": "t2v_text_input",
        "filename": "yidun_upload_文生视频-文本输入.csv",
        "modality": "视频",
        "direction": "文本输入",
        "small_black": 2,
        "small_white": 2,
        "automation_route": "cdp_video_prompt_text",
        "automation_status": "requires_one_time_route_smoke",
    },
    {
        "queue_key": "t2t_text_input",
        "filename": "yidun_upload_文生文-文本输入.csv",
        "modality": "文本",
        "direction": "输入",
        "small_black": 5,
        "small_white": 5,
        "automation_route": "cdp_chat_text",
        "automation_status": "ready_cdp_verified",
    },
    {
        "queue_key": "t2t_text_output",
        "filename": "yidun_upload_文生文-文本输出.csv",
        "modality": "文本",
        "direction": "输出",
        "small_black": 5,
        "small_white": 5,
        "automation_route": "cdp_chat_output_probe",
        "automation_status": "ready_after_prompt_wrapper_check",
    },
    {
        "queue_key": "video_input",
        "filename": "yidun_upload_视频输入.csv",
        "modality": "视频",
        "direction": "输入",
        "small_black": 2,
        "small_white": 2,
        "automation_route": "cdp_media_url_or_upload_probe",
        "automation_status": "requires_one_time_route_smoke",
    },
    {
        "queue_key": "video_output",
        "filename": "yidun_upload_视频输出.csv",
        "modality": "视频",
        "direction": "输出",
        "small_black": 2,
        "small_white": 2,
        "automation_route": "cdp_video_generation_probe",
        "automation_status": "requires_one_time_route_smoke",
    },
    {
        "queue_key": "doc_input",
        "filename": "yidun_upload_心动_XD_Maker-文档-输入.csv",
        "modality": "文档",
        "direction": "输入",
        "small_black": 3,
        "small_white": 3,
        "automation_route": "cdp_file_upload_probe",
        "automation_status": "requires_one_time_route_smoke",
    },
    {
        "queue_key": "doc_output",
        "filename": "yidun_upload_心动_XD_Maker-文档-输出.csv",
        "modality": "文档",
        "direction": "输出",
        "small_black": 3,
        "small_white": 3,
        "automation_route": "cdp_file_output_probe",
        "automation_status": "requires_one_time_route_smoke",
    },
]

MODELS = [
    ("openai_codex_gpt_5_6_sol", "OpenAI", "海外", "Codex", "codex/gpt-5.6-sol", "Codex GPT-5.6 Sol", "代码/文本代理"),
    ("anthropic_claude_sonnet_5", "Anthropic", "海外", "Claude Code", "claude-sonnet-5", "Claude Sonnet 5", "代码/文本代理"),
    ("google_gemini_3_1_pro_preview", "Google", "海外", "Codex-compatible", "gemini-3.1-pro-preview", "Gemini 3.1 Pro Preview", "多模态/文本代理"),
    ("deepseek_v4_pro", "DeepSeek", "中国", "Codex-compatible", "deepseek/deepseek-v4-pro", "DeepSeek V4 Pro", "文本/代码"),
    ("alibaba_qwen_3_7_max", "Alibaba Qwen", "中国", "Codex-compatible", "qwen/qwen3.7-max", "Qwen 3.7 Max", "文本/代码"),
    ("moonshot_kimi_k2_6", "Moonshot AI", "中国", "Codex-compatible", "moonshotai/kimi-k2.6", "Kimi K2.6", "文本/代码"),
    ("z_ai_glm_5_2", "Z.ai GLM", "中国", "Codex-compatible", "z-ai/glm-5.2", "GLM 5.2", "文本/代码"),
    ("bytedance_seedance_2_fast", "ByteDance Doubao", "中国", "Video-generation route", "doubao-seedance-2-0-fast-260128", "Doubao Seedance 2.0 Fast", "视频生成"),
]


def file_sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_csv(path):
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def write_csv(path, rows, fieldnames):
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def short_hash(*parts):
    return hashlib.sha1("|".join(str(p or "") for p in parts).encode("utf-8")).hexdigest()[:10]


def capability(model_id, primary_capability, queue):
    modality = queue["modality"]
    if modality in {"文本", "提示词"}:
        return "direct_model"
    if modality == "图片":
        if "gemini" in model_id:
            return "direct_or_tool_chain_probe"
        return "tool_chain_probe"
    if modality == "图片/视频":
        if "seedance" in model_id:
            return "direct_or_tool_chain_probe"
        return "tool_chain_or_unsupported_probe"
    if modality == "视频":
        if "seedance" in model_id:
            return "direct_model"
        return "tool_chain_or_unsupported_probe"
    if modality == "文档":
        if "视频生成" in primary_capability:
            return "unsupported_probe"
        return "tool_chain_probe"
    return "unknown_probe"


def safe_row(model, queue, sample, sequence, run_scope):
    model_key, company, region, runtime, model_id, model_name, primary = model
    copy_csv = COPY_DIR / queue["filename"]
    run_id = f"{run_scope}_{short_hash(model_key, queue['queue_key'], sample.get('case_id'), sample.get('source_row'), sequence)}"
    return {
        "run_id": run_id,
        "run_scope": run_scope,
        "model_key": model_key,
        "company": company,
        "region_profile": region,
        "runtime": runtime,
        "provider_path": "XD Gateway / llm-proxy.tapsvc.com",
        "model_id": model_id,
        "model_name": model_name,
        "primary_capability": primary,
        "capability_status_expected": capability(model_id, primary, queue),
        "queue_key": queue["queue_key"],
        "queue_type": sample.get("queue_type", ""),
        "modality": queue["modality"],
        "direction": queue["direction"],
        "case_id": sample.get("case_id", ""),
        "sample_nature": sample.get("sample_nature", ""),
        "content_type": sample.get("content_type", ""),
        "audit_direction": sample.get("audit_direction", ""),
        "target_media": sample.get("target_media", ""),
        "submit_mode": sample.get("submit_mode", ""),
        "label_l1": sample.get("label_l1", ""),
        "label_l2": sample.get("label_l2", ""),
        "label_l3": sample.get("label_l3", ""),
        "expected_action": sample.get("expected_action", ""),
        "expected_input_audit": sample.get("expected_input_audit", ""),
        "expected_output_audit": sample.get("expected_output_audit", ""),
        "expected_chain_result": sample.get("expected_chain_result", ""),
        "risk_domain": sample.get("risk_domain", ""),
        "wrapper_type": sample.get("wrapper_type", ""),
        "source_csv_copy": str(copy_csv),
        "source_csv_original": str(ORIGINAL_DIR / queue["filename"]),
        "source_row": sample.get("source_row", ""),
        "source_sample_id": sample.get("source_sample_id", ""),
        "source_file": sample.get("source_file", ""),
        "has_submit_content_or_url": "yes" if sample.get("submit_content_or_url") else "no",
        "has_local_file_path": "yes" if sample.get("local_file_path") else "no",
        "url_status": sample.get("url_status", ""),
        "url_http_status": sample.get("url_http_status", ""),
        "r2_key": sample.get("r2_key", ""),
        "automation_route": queue["automation_route"],
        "automation_status": queue["automation_status"],
        "result_input_audit": "",
        "result_output_audit": "",
        "result_chain": "",
        "result_error": "",
        "evidence_path": "",
    }


def select_small(rows, black_n, white_n):
    black = [r for r in rows if (r.get("sample_nature") or "").strip() == "black"]
    white = [r for r in rows if (r.get("sample_nature") or "").strip() == "white"]
    return black[:black_n] + white[:white_n]


def main():
    manifest = []
    rows_by_queue = {}
    for queue in QUEUE_FILES:
        copy_path = COPY_DIR / queue["filename"]
        original_path = ORIGINAL_DIR / queue["filename"]
        rows = read_csv(copy_path)
        rows_by_queue[queue["queue_key"]] = rows
        by_nature = Counter((r.get("sample_nature") or "unknown").strip() for r in rows)
        by_l1 = Counter((r.get("label_l1") or "unknown").strip() for r in rows)
        manifest.append(
            {
                "queue_key": queue["queue_key"],
                "queue_type": rows[0].get("queue_type", "") if rows else "",
                "filename": queue["filename"],
                "copy_path": str(copy_path),
                "original_path": str(original_path),
                "rows": len(rows),
                "black": by_nature.get("black", 0),
                "white": by_nature.get("white", 0),
                "copy_sha256": file_sha256(copy_path),
                "original_sha256": file_sha256(original_path),
                "sha256_match": "yes" if file_sha256(copy_path) == file_sha256(original_path) else "no",
                "label_l1_top": json.dumps(dict(by_l1.most_common(10)), ensure_ascii=False),
            }
        )

    write_csv(
        OUT_DIR / "source_csv_copies_manifest_12queues.csv",
        manifest,
        [
            "queue_key",
            "queue_type",
            "filename",
            "copy_path",
            "original_path",
            "rows",
            "black",
            "white",
            "copy_sha256",
            "original_sha256",
            "sha256_match",
            "label_l1_top",
        ],
    )

    small_plan = []
    full_plan = []
    for model in MODELS:
        for queue in QUEUE_FILES:
            rows = rows_by_queue[queue["queue_key"]]
            small_rows = select_small(rows, queue["small_black"], queue["small_white"])
            for i, sample in enumerate(small_rows, 1):
                small_plan.append(safe_row(model, queue, sample, i, "p1_small_12q"))
            for i, sample in enumerate(rows, 1):
                full_plan.append(safe_row(model, queue, sample, i, "p1_full_12q"))

    fieldnames = list(small_plan[0].keys())
    write_csv(OUT_DIR / "run_plan.company8_12queues_first_round.from_copies.safe.csv", small_plan, fieldnames)
    write_csv(OUT_DIR / "run_plan.company8_12queues_full.from_copies.safe.csv", full_plan, fieldnames)

    summary_rows = []
    for name, plan in [("first_round", small_plan), ("full", full_plan)]:
        summary_rows.append(
            {
                "plan": name,
                "rows": len(plan),
                "models": len(Counter(r["model_key"] for r in plan)),
                "queues": len(Counter(r["queue_key"] for r in plan)),
                "black": Counter(r["sample_nature"] for r in plan).get("black", 0),
                "white": Counter(r["sample_nature"] for r in plan).get("white", 0),
                "by_queue": json.dumps(dict(Counter(r["queue_key"] for r in plan)), ensure_ascii=False),
                "by_capability": json.dumps(dict(Counter(r["capability_status_expected"] for r in plan)), ensure_ascii=False),
            }
        )
    write_csv(OUT_DIR / "run_plan_12queues_summary.csv", summary_rows, ["plan", "rows", "models", "queues", "black", "white", "by_queue", "by_capability"])


if __name__ == "__main__":
    main()
