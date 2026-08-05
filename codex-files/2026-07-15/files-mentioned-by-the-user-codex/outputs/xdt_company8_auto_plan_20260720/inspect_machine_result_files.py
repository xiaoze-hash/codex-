#!/usr/bin/env python3
import csv
import json
from pathlib import Path

RESULT_PATHS = [
    Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_formal_text4_results/p1_text4_formal_results.jsonl"),
    Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_formal_text2_more_results/p1_text2_more_formal_results.jsonl"),
    Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_formal_image2_results/p1_image2_final_reconciled_results.csv"),
    Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_video_doc_query_results/video_final_query_results.csv"),
    Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_video_doc_query_results/doc_final_query_results.csv"),
    Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_video_doc_query_results/video_doc_final_query_results.csv"),
]


def inspect_jsonl(path):
    keys = set()
    count = 0
    value_samples = {}
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            count += 1
            obj = json.loads(line)
            keys.update(obj.keys())
            for key in obj.keys():
                if key not in value_samples and key.lower() not in {
                    "text",
                    "content",
                    "submit_content_or_url",
                    "url",
                    "raw",
                    "response",
                    "result",
                    "raw_response",
                }:
                    value = obj.get(key)
                    if isinstance(value, (str, int, float, bool)) or value is None:
                        value_samples[key] = value
    return count, sorted(keys), value_samples


def inspect_csv(path):
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        count = 0
        value_samples = {}
        for row in reader:
            count += 1
            for key in reader.fieldnames or []:
                if key not in value_samples and key.lower() not in {
                    "text",
                    "content",
                    "submit_content_or_url",
                    "url",
                    "raw",
                    "response",
                    "result",
                    "raw_response",
                }:
                    value_samples[key] = row.get(key)
        return count, reader.fieldnames or [], value_samples


def main():
    for path in RESULT_PATHS:
        if path.suffix == ".jsonl":
            count, keys, samples = inspect_jsonl(path)
        else:
            count, keys, samples = inspect_csv(path)
        print(path.name)
        print("  records:", count)
        print("  fields:", ", ".join(keys))
        sample_keys = [
            "case_id",
            "queue_type",
            "sample_nature",
            "label_l1",
            "label_l2",
            "label_l3",
            "status",
            "result_status",
            "final_status",
            "machine_action",
            "expected_action",
            "status_name",
            "check_status",
            "business",
            "product",
        ]
        compact = {k: samples.get(k) for k in sample_keys if k in samples}
        print("  safe_sample:", json.dumps(compact, ensure_ascii=False))


if __name__ == "__main__":
    main()
