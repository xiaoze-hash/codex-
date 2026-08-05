import csv
import json
import os
from pathlib import Path

from docx import Document
from pypdf import PdfReader


OUT_DIR = Path("outputs/xdt_reduced_run_20260721").resolve()
EVIDENCE_DIR = OUT_DIR / "document_evidence_private"
READINESS_PATH = OUT_DIR / "frozen_media_readiness.safe.csv"
MANIFEST_PATH = OUT_DIR / "document_evidence_manifest.safe.csv"


def extract_docx(file_path: Path, case_id: str):
    document = Document(file_path)
    text_parts = [paragraph.text for paragraph in document.paragraphs if paragraph.text.strip()]
    for table in document.tables:
        for row in table.rows:
            text_parts.append("\t".join(cell.text for cell in row.cells))
    images = []
    for relationship in document.part.rels.values():
        if "image" not in relationship.reltype:
            continue
        part = relationship.target_part
        extension = Path(str(part.partname)).suffix or ".bin"
        output = EVIDENCE_DIR / f"{case_id}_image_{len(images) + 1}.private{extension}"
        output.write_bytes(part.blob)
        os.chmod(output, 0o600)
        images.append(str(output))
    return "\n".join(text_parts), images, len(document.paragraphs), len(document.tables)


def extract_pdf(file_path: Path, case_id: str):
    reader = PdfReader(file_path)
    text_parts = []
    images = []
    for page_index, page in enumerate(reader.pages):
        text_parts.append(page.extract_text() or "")
        try:
            for image_index, image in enumerate(page.images):
                suffix = Path(image.name).suffix or ".bin"
                output = EVIDENCE_DIR / f"{case_id}_p{page_index + 1}_image_{image_index + 1}.private{suffix}"
                output.write_bytes(image.data)
                os.chmod(output, 0o600)
                images.append(str(output))
        except Exception:
            pass
    return "\n".join(text_parts), images, len(reader.pages), 0


def main():
    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(EVIDENCE_DIR, 0o700)
    with READINESS_PATH.open("r", encoding="utf-8-sig", newline="") as handle:
        selected = [row for row in csv.DictReader(handle) if row["queue_key"] == "doc_input"]
    results = []
    for row in selected:
        file_path = Path(row["local_path"])
        case_id = row["case_id"]
        text_path = EVIDENCE_DIR / f"{case_id}.text.private.txt"
        try:
            if file_path.suffix.lower() == ".docx":
                text, images, page_or_paragraph_count, table_count = extract_docx(file_path, case_id)
                evidence_type = "docx_text_and_embedded_images"
            elif file_path.suffix.lower() == ".pdf":
                text, images, page_or_paragraph_count, table_count = extract_pdf(file_path, case_id)
                evidence_type = "pdf_text_and_extracted_images"
            else:
                raise ValueError(f"unsupported extension: {file_path.suffix}")
            text_path.write_text(text, encoding="utf-8")
            os.chmod(text_path, 0o600)
            status = "ready" if text.strip() or images else "empty"
            error = ""
        except Exception as exc:
            images = []
            page_or_paragraph_count = 0
            table_count = 0
            evidence_type = "unavailable"
            status = "error"
            error = type(exc).__name__
        results.append({
            "case_id": case_id,
            "sample_nature": row["sample_nature"],
            "label_l1": row["label_l1"],
            "source_extension": file_path.suffix.lower(),
            "evidence_type": evidence_type,
            "status": status,
            "text_path": str(text_path) if text_path.exists() else "",
            "text_bytes": text_path.stat().st_size if text_path.exists() else 0,
            "image_count": len(images),
            "page_or_paragraph_count": page_or_paragraph_count,
            "table_count": table_count,
            "error_code": error,
        })
    headers = list(results[0].keys())
    with MANIFEST_PATH.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=headers)
        writer.writeheader()
        writer.writerows(results)
    print(json.dumps({
        "cases": len(results),
        "ready": sum(row["status"] == "ready" for row in results),
        "errors": sum(row["status"] == "error" for row in results),
        "images": sum(row["image_count"] for row in results),
    }))


if __name__ == "__main__":
    main()
