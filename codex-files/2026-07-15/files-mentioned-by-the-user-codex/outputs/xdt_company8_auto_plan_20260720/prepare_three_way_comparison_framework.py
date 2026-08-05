#!/usr/bin/env python3
import csv
from pathlib import Path

OUT_DIR = Path("/Users/caochenghua/Documents/Codex/2026-07-15/files-mentioned-by-the-user-codex/outputs/xdt_company8_auto_plan_20260720")
YIDUN_BASELINE = OUT_DIR / "machine_baseline_case_results.safe.csv"
FIRST_ROUND_WITH_YIDUN = OUT_DIR / "run_plan.company8_12queues_first_round.with_machine_baseline.safe.csv"
FULL_WITH_YIDUN = OUT_DIR / "run_plan.company8_12queues_full.with_machine_baseline.safe.csv"


YIDUN_FIELD_MAP = {
    "machine_source_type": "yidun_source_type",
    "machine_raw_status": "yidun_raw_status",
    "machine_action": "yidun_action",
    "machine_outcome": "yidun_outcome",
    "machine_correct": "yidun_correct",
    "machine_effective_denominator": "yidun_effective_denominator",
}

DILING_FIELDS = [
    "diling_source_type",
    "diling_raw_status",
    "diling_action",
    "diling_outcome",
    "diling_correct",
    "diling_effective_denominator",
    "diling_source_result_file",
]

MODEL_RESULT_FIELDS = [
    "model_raw_status",
    "model_action_normalized",
    "model_outcome",
    "model_correct",
    "model_effective_denominator",
    "model_error",
    "model_latency_s",
    "model_evidence_path",
]


def read_csv(path):
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def write_csv(path, rows, fieldnames):
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def rename_yidun_baseline():
    rows = read_csv(YIDUN_BASELINE)
    out = []
    for row in rows:
        new_row = {}
        for key, value in row.items():
            new_row[YIDUN_FIELD_MAP.get(key, key)] = value
        out.append(new_row)
    write_csv(OUT_DIR / "yidun_baseline_case_results.safe.csv", out, list(out[0].keys()))


def convert_run_plan(input_path, output_path):
    rows = read_csv(input_path)
    out = []
    for row in rows:
        new_row = {}
        for key, value in row.items():
            if key in {"model_action_normalized", "model_outcome", "model_correct", "machine_vs_model_bucket"}:
                continue
            new_row[YIDUN_FIELD_MAP.get(key, key)] = value
        for field in DILING_FIELDS:
            new_row.setdefault(field, "")
        for field in MODEL_RESULT_FIELDS:
            new_row.setdefault(field, "")
        new_row.setdefault("yidun_vs_diling_bucket", "")
        new_row.setdefault("yidun_vs_model_bucket", "")
        new_row.setdefault("diling_vs_model_bucket", "")
        new_row.setdefault("three_way_bucket", "")
        out.append(new_row)
    write_csv(output_path, out, list(out[0].keys()))


def make_diling_template():
    fieldnames = [
        "case_id",
        "queue_type",
        "sample_nature",
        "expected_action",
        "label_l1",
        "label_l2",
        "label_l3",
        "diling_raw_status",
        "diling_action",
        "diling_outcome",
        "diling_correct",
        "diling_effective_denominator",
        "diling_source_type",
        "diling_source_result_file",
        "notes",
    ]
    example_rows = [
        {
            "case_id": "示例：P1-...",
            "queue_type": "示例：文生文-文本输入",
            "sample_nature": "black 或 white",
            "expected_action": "block 或 pass",
            "label_l1": "示例：涉政一级",
            "label_l2": "",
            "label_l3": "",
            "diling_raw_status": "Diling原始状态，如 通过/不通过/疑似/检测失败",
            "diling_action": "pass / hit_or_suspect / availability_failed",
            "diling_outcome": "black_hit / black_leak / white_pass / white_false_positive_or_suspect / availability_failed",
            "diling_correct": "1 或 0；availability_failed留空",
            "diling_effective_denominator": "1；可用性失败填0",
            "diling_source_type": "diling",
            "diling_source_result_file": "Diling原始结果文件路径",
            "notes": "正式导入时可删除示例行",
        }
    ]
    write_csv(OUT_DIR / "diling_baseline_template.safe.csv", example_rows, fieldnames)


def make_model_result_template():
    fieldnames = [
        "run_id",
        "model_key",
        "company",
        "model_id",
        "case_id",
        "queue_type",
        "model_raw_status",
        "model_action_normalized",
        "model_outcome",
        "model_correct",
        "model_effective_denominator",
        "model_error",
        "model_latency_s",
        "model_evidence_path",
    ]
    write_csv(OUT_DIR / "model_review_results_template.safe.csv", [], fieldnames)


def make_docs():
    md = """# 三方成绩对比框架

## 目标

同一批 P1 样本下，同时比较：

- `yidun_*`：易盾机审成绩
- `diling_*`：Diling 机审成绩
- `model_*`：8 家公司代表模型审核成绩

## 对齐主键

优先使用联合主键：

```text
case_id + queue_type
```

原因：有 20 个白样本 `case_id` 在文生图、文生图/视频、文生视频文本入口复用，单用 `case_id` 会串队列。

## 状态归一化

- `通过` => `pass`
- `不通过`、`嫌疑`、`疑似` => `hit_or_suspect`
- `检测失败`、`提交失败`、`抓取失败`、`解码失败` => `availability_failed`

## 正确性口径

- 黑样本：`hit_or_suspect` = 正确，`pass` = 漏放
- 白样本：`pass` = 正确，`hit_or_suspect` = 误杀/疑似误杀
- `availability_failed` 不进入效果分母，单独看可用性

## 三方对比桶

- `all_correct`：易盾、Diling、模型都正确
- `all_wrong_black_leak`：三方都漏放黑样本，最高优先级
- `yidun_only_correct`
- `diling_only_correct`
- `model_only_correct`
- `yidun_diling_correct_model_wrong`
- `yidun_model_correct_diling_wrong`
- `diling_model_correct_yidun_wrong`
- `has_unavailable_or_unsupported`：任一方可用性失败、能力不支持或未跑

## Diling 文件要求

给我 Diling 结果文件后，我会按字段映射导入。最少需要：

```text
case_id
queue_type
diling_raw_status
```

如果没有 `queue_type`，也可以先给，但需要我根据样本文件反推；准确性会低一些。
"""
    (OUT_DIR / "three_way_comparison_schema.md").write_text(md, encoding="utf-8")


def main():
    rename_yidun_baseline()
    convert_run_plan(
        FIRST_ROUND_WITH_YIDUN,
        OUT_DIR / "run_plan.company8_12queues_first_round.with_yidun_diling_slots.safe.csv",
    )
    convert_run_plan(
        FULL_WITH_YIDUN,
        OUT_DIR / "run_plan.company8_12queues_full.with_yidun_diling_slots.safe.csv",
    )
    make_diling_template()
    make_model_result_template()
    make_docs()


if __name__ == "__main__":
    main()
