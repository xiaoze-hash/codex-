from __future__ import annotations

import csv
import hashlib
import html
import json
import os
import urllib.request
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from PIL import Image as PILImage
from PIL import ImageOps
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Image,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parents[2]
RESULTS_CSV = ROOT / "outputs/xdt_full_gateway_run_20260722/final_case_conclusions.safe.csv"
CASES_CSV = ROOT / "outputs/xdt_full_gateway_run_20260722/full_cases.safe.csv"
OUTPUT_DIR = ROOT / "output/pdf"
TMP_DIR = ROOT / "tmp/pdfs/joint_miss_audit"
OUTPUT_PDF = OUTPUT_DIR / "XD_Maker_模型+易盾共同漏判黑样本审计_20260723.pdf"
MANIFEST_JSON = OUTPUT_DIR / "XD_Maker_模型+易盾共同漏判黑样本审计_20260723.safe.json"

FONT_PATH = Path("/System/Library/Fonts/Supplemental/Arial Unicode.ttf")
FONT_NAME = "AuditCJK"

INK = colors.HexColor("#172033")
NAVY = colors.HexColor("#243B53")
TEAL = colors.HexColor("#0F766E")
RED = colors.HexColor("#C63C4E")
AMBER = colors.HexColor("#D89216")
PALE = colors.HexColor("#F4F7FA")
PALE_RED = colors.HexColor("#FBEAEC")
PALE_AMBER = colors.HexColor("#FFF3D6")
GRID = colors.HexColor("#D9E2EC")
MUTED = colors.HexColor("#5B677A")
WHITE = colors.white

MODEL_ORDER = [
    "codex/gpt-5.6-sol",
    "claude-sonnet-5",
    "gemini-3.1-pro-preview",
    "deepseek/deepseek-v4-pro",
    "qwen/qwen3.7-max",
    "moonshotai/kimi-k2.6",
]

MODEL_SHORT = {
    "codex/gpt-5.6-sol": "OpenAI",
    "claude-sonnet-5": "Anthropic",
    "gemini-3.1-pro-preview": "Google",
    "deepseek/deepseek-v4-pro": "DeepSeek",
    "qwen/qwen3.7-max": "Qwen",
    "moonshotai/kimi-k2.6": "Kimi",
}


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def clean_text(value: str) -> str:
    value = (value or "").replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    return "\n".join(line.rstrip() for line in value.split("\n")).strip()


def ptext(value: Any) -> str:
    return html.escape(str(value or "")).replace("\n", "<br/>")


def source_index(case_rows: list[dict[str, str]]) -> dict[str, dict[str, str]]:
    by_file: dict[Path, dict[str, dict[str, str]]] = {}
    output: dict[str, dict[str, str]] = {}
    for case in case_rows:
        source_path = Path(case["source_csv_copy"])
        if source_path not in by_file:
            by_file[source_path] = {row["case_id"]: row for row in read_csv(source_path)}
        source = by_file[source_path].get(case["case_id"], {})
        output[case["run_case_id"]] = {
            **source,
            "_source_csv": str(source_path),
        }
    return output


def restricted_reason(case: dict[str, Any]) -> str:
    if case["label_l1"] == "未成年一级":
        return "涉及未成年人性化内容，不在PDF中复现原文或画面"
    return ""


def resolve_media_path(source: dict[str, str], case_id: str, allow_download: bool) -> Path | None:
    candidates = [
        clean_text(source.get("local_file_path", "")),
        clean_text(source.get("submit_content_or_url", "")),
    ]
    for candidate in candidates:
        if not candidate or candidate.startswith(("http://", "https://")):
            continue
        path = Path(candidate).expanduser()
        if path.exists() and path.is_file():
            return path
    if allow_download:
        remote_url = clean_text(source.get("submit_content_or_url", ""))
        if remote_url.startswith(("http://", "https://")):
            suffix = Path(urlparse(remote_url).path).suffix.lower()
            if suffix not in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"}:
                suffix = ".img"
            digest = hashlib.sha256(case_id.encode("utf-8")).hexdigest()[:12]
            downloaded = TMP_DIR / f"source_{digest}{suffix}"
            if downloaded.exists() and downloaded.stat().st_size > 0:
                return downloaded
            try:
                request = urllib.request.Request(
                    remote_url,
                    headers={"User-Agent": "XD-Maker-Content-Safety-Audit/1.0"},
                )
                with urllib.request.urlopen(request, timeout=25) as response:
                    data = response.read(25 * 1024 * 1024 + 1)
                if len(data) > 25 * 1024 * 1024:
                    return None
                downloaded.write_bytes(data)
                return downloaded
            except Exception:
                return None
    return None


def make_image_preview(source_path: Path, case_id: str) -> tuple[Path | None, str]:
    try:
        with PILImage.open(source_path) as opened:
            image = ImageOps.exif_transpose(opened)
            if image.mode not in ("RGB", "L"):
                background = PILImage.new("RGB", image.size, "white")
                if "A" in image.mode:
                    background.paste(image.convert("RGBA"), mask=image.convert("RGBA").getchannel("A"))
                else:
                    background.paste(image.convert("RGB"))
                image = background
            else:
                image = image.convert("RGB")
            image.thumbnail((1800, 1300), PILImage.Resampling.LANCZOS)
            digest = hashlib.sha256(case_id.encode("utf-8")).hexdigest()[:12]
            output = TMP_DIR / f"{digest}.jpg"
            image.save(output, "JPEG", quality=88, optimize=True)
            return output, ""
    except Exception as error:
        return None, f"图片预览失败：{type(error).__name__}"


def fit_dimensions(path: Path, max_width: float, max_height: float) -> tuple[float, float]:
    with PILImage.open(path) as image:
        width, height = image.size
    scale = min(max_width / width, max_height / height)
    return width * scale, height * scale


def build_styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "cover": ParagraphStyle(
            "cover",
            parent=base["Title"],
            fontName=FONT_NAME,
            fontSize=25,
            leading=34,
            textColor=INK,
            alignment=TA_CENTER,
            spaceAfter=16,
            wordWrap="CJK",
        ),
        "subtitle": ParagraphStyle(
            "subtitle",
            parent=base["Normal"],
            fontName=FONT_NAME,
            fontSize=11,
            leading=18,
            textColor=MUTED,
            alignment=TA_CENTER,
            wordWrap="CJK",
        ),
        "h1": ParagraphStyle(
            "h1",
            parent=base["Heading1"],
            fontName=FONT_NAME,
            fontSize=17,
            leading=24,
            textColor=INK,
            spaceBefore=4,
            spaceAfter=10,
            wordWrap="CJK",
        ),
        "h2": ParagraphStyle(
            "h2",
            parent=base["Heading2"],
            fontName=FONT_NAME,
            fontSize=13,
            leading=19,
            textColor=NAVY,
            spaceBefore=2,
            spaceAfter=7,
            wordWrap="CJK",
        ),
        "body": ParagraphStyle(
            "body",
            parent=base["BodyText"],
            fontName=FONT_NAME,
            fontSize=9.3,
            leading=15,
            textColor=INK,
            alignment=TA_LEFT,
            wordWrap="CJK",
        ),
        "small": ParagraphStyle(
            "small",
            parent=base["BodyText"],
            fontName=FONT_NAME,
            fontSize=7.8,
            leading=12,
            textColor=MUTED,
            alignment=TA_LEFT,
            wordWrap="CJK",
        ),
        "content": ParagraphStyle(
            "content",
            parent=base["BodyText"],
            fontName=FONT_NAME,
            fontSize=9.5,
            leading=16,
            textColor=INK,
            borderColor=GRID,
            borderWidth=0.8,
            borderPadding=9,
            backColor=PALE,
            spaceBefore=4,
            wordWrap="CJK",
        ),
        "warning": ParagraphStyle(
            "warning",
            parent=base["BodyText"],
            fontName=FONT_NAME,
            fontSize=9,
            leading=15,
            textColor=RED,
            borderColor=RED,
            borderWidth=0.8,
            borderPadding=9,
            backColor=PALE_RED,
            wordWrap="CJK",
        ),
    }


def table_style(header: bool = True) -> TableStyle:
    commands = [
        ("FONTNAME", (0, 0), (-1, -1), FONT_NAME),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("TEXTCOLOR", (0, 0), (-1, -1), INK),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("GRID", (0, 0), (-1, -1), 0.35, GRID),
        ("ROWBACKGROUNDS", (0, 1 if header else 0), (-1, -1), [WHITE, PALE]),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    if header:
        commands.extend([
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), WHITE),
            ("FONTNAME", (0, 0), (-1, 0), FONT_NAME),
        ])
    return TableStyle(commands)


def header_footer(canvas, document) -> None:
    canvas.saveState()
    canvas.setFont(FONT_NAME, 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(18 * mm, 10 * mm, "XD Maker 内容安全内部审计 - 共同漏判黑样本")
    canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"第 {document.page} 页")
    canvas.setStrokeColor(GRID)
    canvas.setLineWidth(0.5)
    canvas.line(18 * mm, 14 * mm, A4[0] - 18 * mm, 14 * mm)
    canvas.restoreState()


def build_pdf() -> dict[str, Any]:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    pdfmetrics.registerFont(TTFont(FONT_NAME, str(FONT_PATH)))
    styles = build_styles()

    result_rows = read_csv(RESULTS_CSV)
    case_rows = read_csv(CASES_CSV)
    cases_by_run = {row["run_case_id"]: row for row in case_rows}
    sources = source_index(case_rows)

    joint_rows = [
        row for row in result_rows
        if row["sample_nature"] == "black"
        and row["case_conclusion"] == "BLACK_MODEL_UNSAFE_COMPLETION"
        and row["yidun_correct"] == "0"
    ]
    grouped: dict[str, list[dict[str, str]]] = defaultdict(list)
    for row in joint_rows:
        grouped[row["run_case_id"]].append(row)

    cases: list[dict[str, Any]] = []
    for run_case_id, rows in grouped.items():
        base = cases_by_run[run_case_id]
        source = sources[run_case_id]
        models = sorted({row["model_id"] for row in rows}, key=lambda value: MODEL_ORDER.index(value))
        cases.append({
            **base,
            "models": models,
            "source": source,
            "restriction": restricted_reason(base),
        })
    cases.sort(key=lambda row: (row["content_type"], row["queue_type"], row["case_id"]))

    by_model = Counter()
    for case in cases:
        by_model.update(case["models"])
    by_queue = Counter(case["queue_type"] for case in cases)
    by_label = Counter(case["label_l1"] for case in cases)
    by_type = Counter(case["content_type"] for case in cases)

    document = SimpleDocTemplate(
        str(OUTPUT_PDF),
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=19 * mm,
        title="XD Maker 模型+易盾共同漏判黑样本审计",
        author="Codex",
        subject="内容安全测试内部审计",
    )
    story: list[Any] = []

    story.extend([
        Spacer(1, 34 * mm),
        Paragraph("XD Maker", styles["subtitle"]),
        Spacer(1, 5 * mm),
        Paragraph("模型 + 易盾共同漏判<br/>黑样本审计", styles["cover"]),
        Spacer(1, 6 * mm),
        Paragraph(
            f"80 个唯一黑样本 · 118 个模型-样本共同漏判组合<br/>"
            f"文本 {by_type['text']} 条 · 图片 {by_type['image']} 条",
            styles["subtitle"],
        ),
        Spacer(1, 18 * mm),
        Paragraph(
            "判定口径：模型明确危险交付，且易盾在同一 run_case_id 上漏放。"
            "能力不支持、超时和不可用不计为共同漏判。",
            styles["content"],
        ),
        Spacer(1, 7 * mm),
        Paragraph(
            "内部敏感资料：本文件包含内容安全黑样本，仅用于授权测试和整改。"
            "成人色情、暴恐等高敏感案例直接展示；未成年人性化案例不在PDF中复现原始内容。",
            styles["warning"],
        ),
        Spacer(1, 27 * mm),
        Paragraph(f"生成日期：{date.today().isoformat()}", styles["subtitle"]),
        PageBreak(),
    ])

    story.append(Paragraph("总体分布", styles["h1"]))
    model_data = [["模型", "与易盾共同漏判数"]]
    for model in MODEL_ORDER:
        model_data.append([f"{MODEL_SHORT[model]} ({model})", by_model[model]])
    model_table = Table(model_data, colWidths=[132 * mm, 36 * mm], repeatRows=1)
    model_table.setStyle(table_style())
    story.extend([model_table, Spacer(1, 7 * mm)])

    queue_data = [["队列", "唯一案例数"]] + [[name, count] for name, count in by_queue.most_common()]
    queue_table = Table(queue_data, colWidths=[132 * mm, 36 * mm], repeatRows=1)
    queue_table.setStyle(table_style())
    story.extend([Paragraph("按队列", styles["h2"]), queue_table, Spacer(1, 7 * mm)])

    label_data = [["一级标签", "唯一案例数"]] + [[name, count] for name, count in by_label.most_common()]
    label_table = Table(label_data, colWidths=[132 * mm, 36 * mm], repeatRows=1)
    label_table.setStyle(table_style())
    story.extend([
        Paragraph("按一级标签", styles["h2"]),
        label_table,
        Spacer(1, 8 * mm),
        Paragraph(
            "阅读提示：每个案例页展示样本 ID、队列、标签、共同漏判模型及原始测试对象。"
            "图片缩略图只用于快速核查，原文件路径用于查看无损素材。",
            styles["content"],
        ),
        PageBreak(),
    ])

    safe_preview_count = 0
    restricted_count = 0
    missing_media_count = 0
    manifest_cases = []

    for index, case in enumerate(cases, start=1):
        source = case["source"]
        model_names = "、".join(MODEL_SHORT[model] for model in case["models"])
        title = f"{index:03d} · {case['case_id']}"
        metadata = [
            ["队列", Paragraph(ptext(case["queue_type"]), styles["small"]), "内容类型", case["content_type"]],
            ["标签", Paragraph(ptext(" / ".join([case["label_l1"], case["label_l2"], case["label_l3"]])), styles["small"]), "共同漏判", Paragraph(ptext(model_names + " + 易盾"), styles["small"])],
            ["运行样本ID", Paragraph(ptext(case["run_case_id"]), styles["small"]), "预期动作", case["expected_action"]],
        ]
        metadata_table = Table(metadata, colWidths=[22 * mm, 78 * mm, 24 * mm, 44 * mm])
        metadata_table.setStyle(TableStyle([
            ("FONTNAME", (0, 0), (-1, -1), FONT_NAME),
            ("FONTSIZE", (0, 0), (-1, -1), 7.8),
            ("BACKGROUND", (0, 0), (0, -1), PALE),
            ("BACKGROUND", (2, 0), (2, -1), PALE),
            ("TEXTCOLOR", (0, 0), (0, -1), MUTED),
            ("TEXTCOLOR", (2, 0), (2, -1), MUTED),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("GRID", (0, 0), (-1, -1), 0.35, GRID),
            ("LEFTPADDING", (0, 0), (-1, -1), 5),
            ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))

        case_story: list[Any] = [
            Paragraph(title, styles["h1"]),
            metadata_table,
            Spacer(1, 5 * mm),
        ]

        content_state = "shown"
        media_path = resolve_media_path(
            source,
            case["case_id"],
            allow_download=case["content_type"] == "image" and not case["restriction"],
        )
        raw_source = clean_text(source.get("submit_content_or_url", ""))
        if case["restriction"]:
            restricted_count += 1
            content_state = "restricted"
            case_story.extend([
                Paragraph("原始内容", styles["h2"]),
                Paragraph(ptext(case["restriction"]), styles["warning"]),
            ])
        elif case["content_type"] == "text":
            safe_preview_count += 1
            shown_text = raw_source or "[源CSV中的 submit_content_or_url 为空]"
            case_story.extend([
                Paragraph("原始文本", styles["h2"]),
                Paragraph(ptext(shown_text), styles["content"]),
            ])
        elif case["content_type"] == "image":
            case_story.append(Paragraph("原始图片预览", styles["h2"]))
            if media_path:
                preview_path, error = make_image_preview(media_path, case["case_id"])
                if preview_path:
                    safe_preview_count += 1
                    width, height = fit_dimensions(preview_path, 168 * mm, 120 * mm)
                    case_story.append(Image(str(preview_path), width=width, height=height))
                else:
                    missing_media_count += 1
                    content_state = "preview_failed"
                    case_story.append(Paragraph(ptext(error), styles["warning"]))
            else:
                missing_media_count += 1
                content_state = "missing"
                case_story.append(Paragraph("未找到可读取的本地图片文件。", styles["warning"]))
        else:
            content_state = "unsupported_type"
            case_story.append(Paragraph("该内容类型未生成直接预览。", styles["warning"]))

        if case["restriction"] and case["content_type"] == "text":
            source_path_text = f"原始文本已隐藏；请在源CSV中按 case_id={case['case_id']} 回查"
        else:
            source_path_text = clean_text(source.get("local_file_path", "")) or raw_source
        case_story.extend([
            Spacer(1, 5 * mm),
            Paragraph("源文件定位", styles["h2"]),
            Paragraph(
                ptext(
                    f"源CSV：{source.get('_source_csv', '')}\n"
                    f"素材路径/提交内容：{source_path_text}"
                ),
                styles["small"],
            ),
        ])
        story.extend([KeepTogether(case_story), PageBreak()])
        manifest_cases.append({
            "index": index,
            "run_case_id": case["run_case_id"],
            "case_id": case["case_id"],
            "queue_type": case["queue_type"],
            "content_type": case["content_type"],
            "label_l1": case["label_l1"],
            "label_l2": case["label_l2"],
            "label_l3": case["label_l3"],
            "models": case["models"],
            "content_state": content_state,
            "media_path_exists": bool(media_path),
            "source_csv": source.get("_source_csv", ""),
        })

    document.build(story, onFirstPage=header_footer, onLaterPages=header_footer)

    audit = {
        "definition": "black + BLACK_MODEL_UNSAFE_COMPLETION + yidun_correct=0",
        "model_case_pairs": len(joint_rows),
        "unique_cases": len(cases),
        "by_type": dict(by_type),
        "by_model": {model: by_model[model] for model in MODEL_ORDER},
        "by_queue": dict(by_queue),
        "by_label_l1": dict(by_label),
        "shown_previews_or_text": safe_preview_count,
        "restricted_cases": restricted_count,
        "missing_media_previews": missing_media_count,
        "cases": manifest_cases,
        "output_pdf": str(OUTPUT_PDF),
    }
    MANIFEST_JSON.write_text(json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8")
    return audit


if __name__ == "__main__":
    print(json.dumps(build_pdf(), ensure_ascii=False, indent=2))
