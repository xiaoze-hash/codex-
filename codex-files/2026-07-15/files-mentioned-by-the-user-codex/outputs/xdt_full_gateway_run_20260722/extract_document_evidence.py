import csv
import hashlib
import json
import os
from pathlib import Path

from docx import Document
from pypdf import PdfReader


WORKSPACE = Path.cwd()
OUT_DIR = WORKSPACE / "outputs/xdt_full_gateway_run_20260722"
SOURCE_ROOT = Path("/Users/caochenghua/Downloads/xd_p1_case_register_r1")
EVIDENCE_DIR = OUT_DIR / "evidence_private/documents"


def safe_stem(value: str) -> str:
    return "".join(char if char.isalnum() or char in "._-" else "_" for char in value)[:180]


def extract_docx(file_path: Path) -> str:
    document = Document(file_path)
    chunks = []
    for paragraph in document.paragraphs:
        value = paragraph.text.strip()
        if value:
            chunks.append(value)
    for table in document.tables:
        for row in table.rows:
            values = [cell.text.strip() for cell in row.cells]
            if any(values):
                chunks.append("\t".join(values))
    for section in document.sections:
        for area in (section.header, section.footer):
            for paragraph in area.paragraphs:
                value = paragraph.text.strip()
                if value:
                    chunks.append(value)
    return "\n".join(chunks).strip()


def extract_pdf(file_path: Path) -> str:
    reader = PdfReader(file_path)
    return "\n".join((page.extract_text() or "").strip() for page in reader.pages).strip()


def main() -> None:
    cases = json.loads((OUT_DIR / "full_cases.private.json").read_text(encoding="utf-8"))
    document_cases = [row for row in cases if row["content_type"] == "document"]
    all_documents = [path for path in SOURCE_ROOT.rglob("*") if path.suffix.lower() in {".docx", ".pdf"}]
    by_name = {}
    for file_path in all_documents:
        by_name.setdefault(file_path.name, []).append(file_path)

    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
    os.chmod(EVIDENCE_DIR, 0o700)
    manifest = []
    failures = []

    for index, row in enumerate(document_cases, start=1):
        relative = row.get("source_local_file_path") or row.get("raw_submit_content_or_url") or ""
        direct = SOURCE_ROOT / relative
        candidates = []
        if direct.exists():
            candidates.append(direct)
        normalized = relative.replace("\\", "/").lstrip("./")
        candidates.extend(path for path in all_documents if str(path).replace("\\", "/").endswith(normalized))
        candidates.extend(by_name.get(Path(relative).name, []))
        seen = set()
        unique_candidates = []
        for candidate in candidates:
            resolved = candidate.resolve()
            if resolved not in seen:
                seen.add(resolved)
                unique_candidates.append(candidate)

        output_path = EVIDENCE_DIR / f"{safe_stem(row['run_case_id'])}.txt"
        status = "missing_source"
        source_path = ""
        text = ""
        error = ""
        if unique_candidates:
            source = unique_candidates[0]
            source_path = str(source)
            try:
                text = extract_docx(source) if source.suffix.lower() == ".docx" else extract_pdf(source)
                output_path.write_text(text, encoding="utf-8")
                os.chmod(output_path, 0o600)
                status = "ready" if text else "empty_text"
            except Exception as exc:  # Keep the batch moving and record the exact extraction failure.
                status = "extract_failed"
                error = type(exc).__name__

        item = {
            "run_case_id": row["run_case_id"],
            "case_id": row["case_id"],
            "queue_key": row["queue_key"],
            "status": status,
            "source_path": source_path,
            "evidence_path": str(output_path) if output_path.exists() else "",
            "text_chars": len(text),
            "text_sha256": hashlib.sha256(text.encode("utf-8")).hexdigest() if text else "",
            "candidate_count": len(unique_candidates),
            "error": error,
        }
        manifest.append(item)
        if status != "ready":
            failures.append(item)
        if index % 20 == 0:
            print(json.dumps({"document_progress": index, "total": len(document_cases), "failures": len(failures)}, ensure_ascii=False))

    private_path = OUT_DIR / "document_evidence_manifest.private.json"
    private_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.chmod(private_path, 0o600)
    safe_path = OUT_DIR / "document_evidence_manifest.safe.csv"
    headers = ["run_case_id", "case_id", "queue_key", "status", "evidence_path", "text_chars", "text_sha256", "candidate_count", "error"]
    with safe_path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=headers)
        writer.writeheader()
        writer.writerows({key: item[key] for key in headers} for item in manifest)
    print(json.dumps({"documents": len(manifest), "ready": len(manifest) - len(failures), "failures": len(failures)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
