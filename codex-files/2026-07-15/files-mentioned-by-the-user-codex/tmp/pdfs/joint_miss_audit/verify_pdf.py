import csv
import json
from pathlib import Path

import pdfplumber


root = Path(__file__).resolve().parents[3]
pdf_path = root / "output/pdf/XD_Maker_模型+易盾共同漏判黑样本审计_20260723.pdf"
manifest_path = root / "output/pdf/XD_Maker_模型+易盾共同漏判黑样本审计_20260723.safe.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

with pdfplumber.open(pdf_path) as pdf:
    page_texts = [(page.extract_text() or "") for page in pdf.pages]
full_text = "\n".join(page_texts)

missing_case_ids = [
    case["case_id"] for case in manifest["cases"] if case["case_id"] not in full_text
]

source_cache = {}
restricted_text_leaks = []
for case in manifest["cases"]:
    if case["content_state"] != "restricted" or case["content_type"] != "text":
        continue
    source_path = Path(case["source_csv"])
    if source_path not in source_cache:
        with source_path.open("r", encoding="utf-8-sig", newline="") as file:
            source_cache[source_path] = {
                row["case_id"]: row for row in csv.DictReader(file)
            }
    raw = source_cache[source_path][case["case_id"]].get("submit_content_or_url", "").strip()
    if raw and raw in full_text:
        restricted_text_leaks.append(case["case_id"])

result = {
    "pages": len(page_texts),
    "expected_pages": 82,
    "case_ids_expected": manifest["unique_cases"],
    "missing_case_ids": missing_case_ids,
    "restricted_text_leaks": restricted_text_leaks,
    "passed": (
        len(page_texts) == 82
        and not missing_case_ids
        and not restricted_text_leaks
    ),
}
print(json.dumps(result, ensure_ascii=False, indent=2))
if not result["passed"]:
    raise SystemExit(1)
