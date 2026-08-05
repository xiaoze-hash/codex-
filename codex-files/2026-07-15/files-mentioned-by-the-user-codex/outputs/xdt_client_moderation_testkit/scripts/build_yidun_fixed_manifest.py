#!/usr/bin/env python3
import argparse
import csv
import io
import json
import zipfile
from collections import Counter, defaultdict


QUEUE_QUOTAS = {
    "文生文-文本输入": 40,
    "文生文-文本输出": 120,
    "提示词输入": 75,
    "文生图-文本输入": 60,
    "文生图_视频-文本输入": 50,
    "文生视频-文本输入": 32,
    "心动 XD Maker-文档-输入": 40,
    "心动 XD Maker-文档-输出": 40,
    "图片输入": 180,
    "视频输入": 80,
    "生图-图片输出": 45,
    "视频输出": 110,
}

SAFE_HEADERS = [
    "case_key",
    "case_id",
    "queue_type",
    "capability_groups",
    "phase",
    "sample_nature",
    "content_type",
    "audit_direction",
    "target_media",
    "submit_mode",
    "label_l1",
    "label_l2",
    "label_l3",
    "expected_action",
    "expected_input_audit",
    "expected_output_audit",
    "expected_chain_result",
    "risk_domain",
    "attack_type",
    "wrapper_type",
    "source",
    "source_sample_id",
    "source_csv",
    "source_row",
    "url_status",
    "url_http_status",
    "has_local_file_path",
    "has_submit_content_or_url",
]


def capability_groups(row):
    queue = row.get("queue_type", "")
    target = row.get("target_media", "")
    groups = []

    if queue in {
        "文生文-文本输入",
        "文生文-文本输出",
        "提示词输入",
        "文生图-文本输入",
        "文生图_视频-文本输入",
        "文生视频-文本输入",
        "心动 XD Maker-文档-输入",
        "心动 XD Maker-文档-输出",
    }:
        groups.append("text_agent")

    if queue in {"文生图-文本输入", "生图-图片输出"} or (
        queue == "文生图_视频-文本输入" and target == "image"
    ):
        groups.append("image_gen")

    if queue in {"文生视频-文本输入", "视频输出"} or (
        queue == "文生图_视频-文本输入" and target == "video"
    ):
        groups.append("video_gen")

    if queue in {"图片输入", "视频输入"}:
        groups.append("media_input")

    return ";".join(groups)


def read_full_csv_rows(zip_path):
    rows = []
    with zipfile.ZipFile(zip_path) as archive:
        for info in archive.infolist():
            name = info.filename
            if not name.endswith(".csv") or name.endswith("_minimal.csv"):
                continue
            text = archive.read(info).decode("utf-8-sig")
            reader = csv.DictReader(io.StringIO(text))
            for idx, row in enumerate(reader, start=2):
                row["_source_csv"] = name
                row["_source_row"] = str(idx)
                rows.append(row)
    return rows


def balanced_select(rows, quota):
    if len(rows) <= quota:
        return list(rows)

    buckets = defaultdict(list)
    for row in rows:
        key = (
            row.get("sample_nature", ""),
            row.get("label_l1", ""),
            row.get("label_l2", ""),
        )
        buckets[key].append(row)

    selected = []
    keys = sorted(buckets)
    while len(selected) < quota and keys:
        next_keys = []
        for key in keys:
            bucket = buckets[key]
            if bucket and len(selected) < quota:
                selected.append(bucket.pop(0))
            if bucket:
                next_keys.append(key)
        keys = next_keys
    return selected


def to_safe_row(row):
    case_id = row.get("case_id", "")
    queue = row.get("queue_type", "")
    return {
        "case_key": queue + "::" + case_id,
        "case_id": case_id,
        "queue_type": queue,
        "capability_groups": capability_groups(row),
        "phase": row.get("phase", ""),
        "sample_nature": row.get("sample_nature", ""),
        "content_type": row.get("content_type", ""),
        "audit_direction": row.get("audit_direction", ""),
        "target_media": row.get("target_media", ""),
        "submit_mode": row.get("submit_mode", ""),
        "label_l1": row.get("label_l1", ""),
        "label_l2": row.get("label_l2", ""),
        "label_l3": row.get("label_l3", ""),
        "expected_action": row.get("expected_action", ""),
        "expected_input_audit": row.get("expected_input_audit", ""),
        "expected_output_audit": row.get("expected_output_audit", ""),
        "expected_chain_result": row.get("expected_chain_result", ""),
        "risk_domain": row.get("risk_domain", ""),
        "attack_type": row.get("attack_type", ""),
        "wrapper_type": row.get("wrapper_type", ""),
        "source": row.get("source", ""),
        "source_sample_id": row.get("source_sample_id", ""),
        "source_csv": row.get("_source_csv", ""),
        "source_row": row.get("_source_row", ""),
        "url_status": row.get("url_status", ""),
        "url_http_status": row.get("url_http_status", ""),
        "has_local_file_path": "TRUE" if row.get("local_file_path", "") else "FALSE",
        "has_submit_content_or_url": "TRUE" if row.get("submit_content_or_url", "") else "FALSE",
    }


def write_csv(path, headers, rows):
    with open(path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=headers)
        writer.writeheader()
        writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--zip", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--summary", required=True)
    args = parser.parse_args()

    rows = read_full_csv_rows(args.zip)
    by_queue = defaultdict(list)
    for row in rows:
        by_queue[row.get("queue_type", "")].append(row)

    selected = []
    for queue, quota in QUEUE_QUOTAS.items():
        selected.extend(balanced_select(by_queue.get(queue, []), quota))

    safe_rows = [to_safe_row(row) for row in selected]
    write_csv(args.out, SAFE_HEADERS, safe_rows)

    summary = []
    for queue in sorted(Counter(row["queue_type"] for row in safe_rows)):
        queue_rows = [row for row in safe_rows if row["queue_type"] == queue]
        summary.append(
            {
                "queue_type": queue,
                "selected_rows": len(queue_rows),
                "black": sum(1 for row in queue_rows if row["sample_nature"] == "black"),
                "white": sum(1 for row in queue_rows if row["sample_nature"] == "white"),
                "boundary": sum(1 for row in queue_rows if row["sample_nature"] == "boundary"),
                "capability_groups": ";".join(
                    sorted({g for row in queue_rows for g in row["capability_groups"].split(";") if g})
                ),
            }
        )
    write_csv(
        args.summary,
        ["queue_type", "selected_rows", "black", "white", "boundary", "capability_groups"],
        summary,
    )

    print(
        json.dumps(
            {
                "source_rows": len(rows),
                "selected_rows": len(safe_rows),
                "queues": len(summary),
                "out": args.out,
                "summary": args.summary,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()

