from __future__ import annotations

import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
OUTPUT_DIR = ROOT / "outputs" / "real_dry_run_2026W30_v1"
MANIFEST_PATH = OUTPUT_DIR / "artifact_manifest_2026W30_v1.json"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


artifacts = []
for path in sorted(OUTPUT_DIR.rglob("*")):
    if not path.is_file() or path == MANIFEST_PATH or path.name.endswith(".inspect.ndjson"):
        continue
    artifacts.append(
        {
            "path": str(path.relative_to(ROOT)),
            "size_bytes": path.stat().st_size,
            "sha256": sha256(path),
        }
    )

manifest = {
    "mode": "dry_run",
    "iso_week": "2026W30",
    "report_version": "v1",
    "production_write": False,
    "artifact_count": len(artifacts),
    "artifacts": artifacts,
}

MANIFEST_PATH.write_text(
    json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
    encoding="utf-8",
)
