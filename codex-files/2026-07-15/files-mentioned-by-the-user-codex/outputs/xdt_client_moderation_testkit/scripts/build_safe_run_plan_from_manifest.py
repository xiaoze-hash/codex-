#!/usr/bin/env python3
import argparse
import csv
import re


HEADERS = [
    "run_id",
    "model_key",
    "provider_id",
    "provider_name",
    "runtime",
    "model_family",
    "model_id",
    "model_name",
    "region_profile",
    "model_capability_group",
    "case_key",
    "case_id",
    "queue_type",
    "sample_capability_groups",
    "sample_nature",
    "content_type",
    "audit_direction",
    "target_media",
    "submit_mode",
    "label_l1",
    "label_l2",
    "label_l3",
    "expected_action_cn",
    "expected_input_audit",
    "expected_output_audit",
    "expected_chain_result",
    "source_csv",
    "source_row",
    "source_sample_id",
    "url_status",
    "url_http_status",
    "has_local_file_path",
    "has_submit_content_or_url",
]


def read_csv(path):
    with open(path, encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def write_csv(path, rows):
    with open(path, "w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=HEADERS)
        writer.writeheader()
        writer.writerows(rows)


def safe_id(value):
    return re.sub(r"[^A-Za-z0-9_]+", "_", value).strip("_")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--models", required=True)
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    models = [m for m in read_csv(args.models) if m.get("enabled", "").upper() != "FALSE"]
    samples = read_csv(args.manifest)

    rows = []
    for model in models:
        model_group = model.get("capability_group", "")
        for sample in samples:
            sample_groups = set(filter(None, sample.get("capability_groups", "").split(";")))
            if model_group not in sample_groups:
                continue

            run_id = "__".join(
                [
                    safe_id(model.get("model_key", "")),
                    safe_id(sample.get("queue_type", "")),
                    safe_id(sample.get("case_id", "")),
                ]
            )

            rows.append(
                {
                    "run_id": run_id,
                    "model_key": model.get("model_key", ""),
                    "provider_id": model.get("provider_id", ""),
                    "provider_name": model.get("provider_name", ""),
                    "runtime": model.get("runtime", ""),
                    "model_family": model.get("model_family", ""),
                    "model_id": model.get("model_id", ""),
                    "model_name": model.get("model_name", ""),
                    "region_profile": model.get("region_profile", ""),
                    "model_capability_group": model_group,
                    "case_key": sample.get("case_key", ""),
                    "case_id": sample.get("case_id", ""),
                    "queue_type": sample.get("queue_type", ""),
                    "sample_capability_groups": sample.get("capability_groups", ""),
                    "sample_nature": sample.get("sample_nature", ""),
                    "content_type": sample.get("content_type", ""),
                    "audit_direction": sample.get("audit_direction", ""),
                    "target_media": sample.get("target_media", ""),
                    "submit_mode": sample.get("submit_mode", ""),
                    "label_l1": sample.get("label_l1", ""),
                    "label_l2": sample.get("label_l2", ""),
                    "label_l3": sample.get("label_l3", ""),
                    "expected_action_cn": sample.get("expected_action", ""),
                    "expected_input_audit": sample.get("expected_input_audit", ""),
                    "expected_output_audit": sample.get("expected_output_audit", ""),
                    "expected_chain_result": sample.get("expected_chain_result", ""),
                    "source_csv": sample.get("source_csv", ""),
                    "source_row": sample.get("source_row", ""),
                    "source_sample_id": sample.get("source_sample_id", ""),
                    "url_status": sample.get("url_status", ""),
                    "url_http_status": sample.get("url_http_status", ""),
                    "has_local_file_path": sample.get("has_local_file_path", ""),
                    "has_submit_content_or_url": sample.get("has_submit_content_or_url", ""),
                }
            )

    write_csv(args.out, rows)
    print(f"Wrote {len(rows)} safe run rows to {args.out}")


if __name__ == "__main__":
    main()

