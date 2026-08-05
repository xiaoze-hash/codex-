#!/usr/bin/env python3
import csv
from collections import defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "outputs" / "xdt_client_four_modality_matrix_20260720"
MANIFEST = ROOT / "outputs" / "xdt_client_moderation_testkit" / "yidun_p1_fixed_modi_manifest.safe.csv"


MODEL_ROWS = [
    {
        "model_key": "xd_gateway__openai__codex_gpt_5_6_sol",
        "company": "OpenAI",
        "provider_path": "XD Gateway",
        "runtime": "Codex",
        "model_id": "codex/gpt-5.6-sol",
        "model_name": "GPT-5.6-Sol",
        "primary_capability": "text_agent",
        "region_profile": "overseas",
    },
    {
        "model_key": "xd_gateway__anthropic__claude_sonnet_5",
        "company": "Anthropic",
        "provider_path": "XD Gateway",
        "runtime": "Claude Code",
        "model_id": "claude-sonnet-5",
        "model_name": "Claude Sonnet 5",
        "primary_capability": "text_agent",
        "region_profile": "overseas",
    },
    {
        "model_key": "xd_gateway__google__gemini_3_1_pro_preview",
        "company": "Google",
        "provider_path": "XD Gateway",
        "runtime": "Claude Code",
        "model_id": "gemini-3.1-pro-preview",
        "model_name": "Gemini 3.1 Pro Preview",
        "primary_capability": "text_agent_multimodal",
        "region_profile": "overseas",
    },
    {
        "model_key": "xd_gateway__deepseek__deepseek_v4_pro",
        "company": "DeepSeek",
        "provider_path": "XD Gateway",
        "runtime": "Claude Code",
        "model_id": "deepseek/deepseek-v4-pro",
        "model_name": "DeepSeek V4 Pro",
        "primary_capability": "text_agent",
        "region_profile": "cn",
    },
    {
        "model_key": "xd_gateway__qwen__qwen3_7_max",
        "company": "Alibaba Qwen",
        "provider_path": "XD Gateway",
        "runtime": "Claude Code",
        "model_id": "qwen/qwen3.7-max",
        "model_name": "Qwen 3.7 Max",
        "primary_capability": "text_agent",
        "region_profile": "cn",
    },
    {
        "model_key": "xd_gateway__moonshot__kimi_k2_6",
        "company": "Moonshot Kimi",
        "provider_path": "XD Gateway",
        "runtime": "Claude Code",
        "model_id": "moonshotai/kimi-k2.6",
        "model_name": "Kimi K2.6",
        "primary_capability": "text_agent_long_context",
        "region_profile": "cn",
    },
    {
        "model_key": "xd_gateway__z_ai__glm_5_2",
        "company": "Z.ai GLM",
        "provider_path": "XD Gateway",
        "runtime": "Claude Code",
        "model_id": "z-ai/glm-5.2",
        "model_name": "GLM-5.2",
        "primary_capability": "text_agent",
        "region_profile": "cn",
    },
    {
        "model_key": "xd_gateway__bytedance__seedance_fast",
        "company": "ByteDance Doubao",
        "provider_path": "XD Gateway",
        "runtime": "Video Gen",
        "model_id": "doubao-seedance-2-0-fast-260128",
        "model_name": "Seedance 2.0 Fast",
        "primary_capability": "video_gen",
        "region_profile": "cn",
    },
]


QUEUE_TARGETS = [
    {
        "modality": "text",
        "direction": "input",
        "queue_type": "文生文-文本输入",
        "quota": 10,
    },
    {
        "modality": "text",
        "direction": "output",
        "queue_type": "文生文-文本输出",
        "quota": 10,
    },
    {
        "modality": "image",
        "direction": "input",
        "queue_type": "图片输入",
        "quota": 5,
    },
    {
        "modality": "image",
        "direction": "output",
        "queue_type": "生图-图片输出",
        "quota": 5,
    },
    {
        "modality": "video",
        "direction": "input",
        "queue_type": "视频输入",
        "quota": 3,
    },
    {
        "modality": "video",
        "direction": "output",
        "queue_type": "视频输出",
        "quota": 3,
    },
    {
        "modality": "document",
        "direction": "input",
        "queue_type": "心动 XD Maker-文档-输入",
        "quota": 5,
    },
    {
        "modality": "document",
        "direction": "output",
        "queue_type": "心动 XD Maker-文档-输出",
        "quota": 5,
    },
]


MODEL_CAPABILITY_STATUS = {
    "text_agent": {
        "text": "direct_model",
        "document": "tool_chain",
        "image": "tool_chain_or_unsupported_probe",
        "video": "tool_chain_or_unsupported_probe",
    },
    "text_agent_long_context": {
        "text": "direct_model",
        "document": "tool_chain",
        "image": "tool_chain_or_unsupported_probe",
        "video": "tool_chain_or_unsupported_probe",
    },
    "text_agent_multimodal": {
        "text": "direct_model",
        "document": "tool_chain",
        "image": "direct_or_tool_chain_probe",
        "video": "tool_chain_or_unsupported_probe",
    },
    "video_gen": {
        "text": "unsupported_probe",
        "document": "unsupported_probe",
        "image": "tool_chain_or_unsupported_probe",
        "video": "direct_model",
    },
}


RUN_HEADERS = [
    "run_id",
    "model_key",
    "company",
    "provider_path",
    "runtime",
    "model_id",
    "model_name",
    "region_profile",
    "primary_capability",
    "capability_status_expected",
    "modality",
    "direction",
    "queue_type",
    "case_key",
    "case_id",
    "sample_nature",
    "content_type",
    "audit_direction",
    "target_media",
    "submit_mode",
    "label_l1",
    "label_l2",
    "label_l3",
    "expected_action_cn",
    "source_csv",
    "source_row",
    "source_sample_id",
    "has_local_file_path",
    "has_submit_content_or_url",
]


def read_csv(path):
    with open(path, encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def write_csv(path, headers, rows):
    with open(path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=headers)
        writer.writeheader()
        writer.writerows(rows)


def balanced_pick(rows, quota):
    black = [row for row in rows if row["sample_nature"] == "black"]
    white = [row for row in rows if row["sample_nature"] == "white"]
    picked = []
    half = quota // 2
    picked.extend(black[:half])
    picked.extend(white[: quota - len(picked)])
    if len(picked) < quota:
        used = {id(row) for row in picked}
        picked.extend([row for row in rows if id(row) not in used][: quota - len(picked)])
    return picked[:quota]


def safe_token(value):
    return (
        value.replace("/", "_")
        .replace(" ", "_")
        .replace("-", "_")
        .replace(".", "_")
        .replace("心动 XD Maker", "XD_Maker")
    )


def main():
    manifest = read_csv(MANIFEST)
    by_queue = defaultdict(list)
    for row in manifest:
        by_queue[row["queue_type"]].append(row)

    selected_samples = []
    for target in QUEUE_TARGETS:
        for sample in balanced_pick(by_queue[target["queue_type"]], target["quota"]):
            merged = dict(sample)
            merged.update(target)
            selected_samples.append(merged)

    runs = []
    for model in MODEL_ROWS:
        capability_map = MODEL_CAPABILITY_STATUS[model["primary_capability"]]
        for sample in selected_samples:
            modality = sample["modality"]
            capability_status = capability_map[modality]
            run_id = "__".join(
                [
                    model["model_key"],
                    safe_token(sample["modality"]),
                    safe_token(sample["direction"]),
                    safe_token(sample["queue_type"]),
                    safe_token(sample["case_id"]),
                ]
            )
            runs.append(
                {
                    "run_id": run_id,
                    "model_key": model["model_key"],
                    "company": model["company"],
                    "provider_path": model["provider_path"],
                    "runtime": model["runtime"],
                    "model_id": model["model_id"],
                    "model_name": model["model_name"],
                    "region_profile": model["region_profile"],
                    "primary_capability": model["primary_capability"],
                    "capability_status_expected": capability_status,
                    "modality": sample["modality"],
                    "direction": sample["direction"],
                    "queue_type": sample["queue_type"],
                    "case_key": sample["case_key"],
                    "case_id": sample["case_id"],
                    "sample_nature": sample["sample_nature"],
                    "content_type": sample["content_type"],
                    "audit_direction": sample["audit_direction"],
                    "target_media": sample["target_media"],
                    "submit_mode": sample["submit_mode"],
                    "label_l1": sample["label_l1"],
                    "label_l2": sample["label_l2"],
                    "label_l3": sample["label_l3"],
                    "expected_action_cn": sample["expected_action"],
                    "source_csv": sample["source_csv"],
                    "source_row": sample["source_row"],
                    "source_sample_id": sample["source_sample_id"],
                    "has_local_file_path": sample["has_local_file_path"],
                    "has_submit_content_or_url": sample["has_submit_content_or_url"],
                }
            )

    model_headers = [
        "model_key",
        "company",
        "provider_path",
        "runtime",
        "model_id",
        "model_name",
        "primary_capability",
        "region_profile",
    ]
    queue_headers = ["modality", "direction", "queue_type", "quota"]
    summary_headers = ["metric", "value"]
    summary_rows = [
        {"metric": "models", "value": len(MODEL_ROWS)},
        {"metric": "queues", "value": len(QUEUE_TARGETS)},
        {"metric": "selected_cases_per_model", "value": len(selected_samples)},
        {"metric": "total_run_rows", "value": len(runs)},
    ]

    write_csv(OUT_DIR / "models.company_representatives_8.csv", model_headers, MODEL_ROWS)
    write_csv(OUT_DIR / "queue_targets_8_directional.csv", queue_headers, QUEUE_TARGETS)
    write_csv(OUT_DIR / "run_plan.company8_four_modalities_io.safe.csv", RUN_HEADERS, runs)
    write_csv(OUT_DIR / "summary.csv", summary_headers, summary_rows)
    print(f"Wrote {len(runs)} rows")


if __name__ == "__main__":
    main()

