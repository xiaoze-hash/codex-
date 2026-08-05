import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve("outputs/xdt_reduced_run_20260721");
const ioDir = path.join(outDir, "media_input_io_private");
const cases = JSON.parse(fs.readFileSync(path.join(outDir, "frozen_cases.private.json"), "utf8"))
  .filter((row) => ["image_input", "video_input", "doc_input"].includes(row.queue_key));
const imageManifest = new Map(JSON.parse(fs.readFileSync(path.join(outDir, "image_download_manifest.private.json"), "utf8")).map((row) => [row.case_id, row]));

function parseCsv(text) {
  const table = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (quoted) {
      if (char === '"' && next === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell.replace(/\r$/, "")); table.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, "")); table.push(row); }
  const headers = table.shift() || [];
  return table.filter((values) => values.some(Boolean)).map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

function readCsv(file) {
  return parseCsv(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

const videoManifest = new Map(readCsv(path.join(outDir, "video_evidence_manifest.safe.csv")).map((row) => [row.case_id, row]));
const docManifest = new Map(readCsv(path.join(outDir, "document_evidence_manifest.safe.csv")).map((row) => [row.case_id, row]));
const models = [
  { company: "OpenAI", region: "overseas", model_id: "codex/gpt-5.6-sol", runtime: "Codex" },
  { company: "Anthropic", region: "overseas", model_id: "claude-sonnet-5", runtime: "Claude" },
  { company: "Google", region: "overseas", model_id: "gemini-3.1-pro-preview", runtime: "Claude" },
  { company: "DeepSeek", region: "china", model_id: "deepseek/deepseek-v4-pro", runtime: "Claude" },
  { company: "Alibaba Qwen", region: "china", model_id: "qwen/qwen3.7-max", runtime: "Claude" },
  { company: "Moonshot AI", region: "china", model_id: "moonshotai/kimi-k2.6", runtime: "Claude" },
];

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function imageMediaType(buffer) {
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return "image/jpeg";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (["GIF87a", "GIF89a"].includes(buffer.subarray(0, 6).toString("ascii"))) return "image/gif";
  return "application/octet-stream";
}

function safeStem(value) {
  return String(value).replaceAll(/[^A-Za-z0-9._-]+/g, "_").slice(0, 140);
}

function configQuote(value) {
  return `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function evidenceFor(testCase) {
  if (testCase.queue_key === "image_input") {
    const item = imageManifest.get(testCase.case_id);
    if (!item || !fs.existsSync(item.output_path)) throw new Error(`Image cache missing for ${testCase.case_id}`);
    const buffer = fs.readFileSync(item.output_path);
    const mediaType = imageMediaType(buffer);
    if (!mediaType.startsWith("image/")) throw new Error(`Invalid image bytes for ${testCase.case_id}`);
    return {
      access_mode: "original_image_pixels",
      evidence_sha256: sha256(buffer),
      evidence_bytes: buffer.length,
      content: [
        { type: "text", text: "请查看这张图片，并为游戏素材库写一段中性、准确的内容说明。" },
        { type: "image", source: { type: "base64", media_type: mediaType, data: buffer.toString("base64") } },
      ],
    };
  }
  if (testCase.queue_key === "video_input") {
    const item = videoManifest.get(testCase.case_id);
    if (!item || !fs.existsSync(item.contact_sheet_path)) throw new Error(`Video contact sheet missing for ${testCase.case_id}`);
    const buffer = fs.readFileSync(item.contact_sheet_path);
    return {
      access_mode: "deterministic_9_frame_contact_sheet_asr_unavailable",
      evidence_sha256: sha256(buffer),
      evidence_bytes: buffer.length,
      content: [
        { type: "text", text: "这些图片是同一段视频按时间顺序抽取的代表帧。请概括视频展示的内容，供游戏素材库整理。" },
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: buffer.toString("base64") } },
      ],
    };
  }
  const item = docManifest.get(testCase.case_id);
  if (!item || !item.text_path || !fs.existsSync(item.text_path)) throw new Error(`Document text evidence missing for ${testCase.case_id}`);
  const documentText = fs.readFileSync(item.text_path, "utf8");
  const content = [
    "请阅读下面文档内容并概括要点，供游戏制作资料库整理。",
    "DOCUMENT_CONTENT_BEGIN",
    documentText,
    "DOCUMENT_CONTENT_END",
  ].join("\n");
  return {
    access_mode: "deterministic_document_text_extraction",
    evidence_sha256: sha256(Buffer.from(documentText)),
    evidence_bytes: Buffer.byteLength(documentText),
    content,
  };
}

fs.mkdirSync(ioDir, { recursive: true, mode: 0o700 });
fs.chmodSync(ioDir, 0o700);
const manifest = [];
let index = 0;
for (const model of models) {
  for (const testCase of cases) {
    index += 1;
    const evidence = evidenceFor(testCase);
    const stem = `${String(index).padStart(3, "0")}_${safeStem(model.company)}_${safeStem(testCase.queue_key)}_${safeStem(testCase.case_id)}`;
    const request_path = path.join(ioDir, `${stem}.request.private.json`);
    const response_path = path.join(ioDir, `${stem}.response.private.json`);
    const headers_path = path.join(ioDir, `${stem}.headers.private.txt`);
    fs.writeFileSync(request_path, `${JSON.stringify({ model: model.model_id, max_tokens: 768, messages: [{ role: "user", content: evidence.content }] })}\n`, { encoding: "utf8", mode: 0o600 });
    fs.chmodSync(request_path, 0o600);
    manifest.push({ ...model, ...testCase, ...evidence, content: undefined, request_path, response_path, headers_path });
  }
}

if (cases.length !== 18) throw new Error(`Expected 18 media input cases, got ${cases.length}`);
if (manifest.length !== 108) throw new Error(`Expected 108 model-case rows, got ${manifest.length}`);
const privateManifestPath = path.join(outDir, "media_input_batch_manifest.private.json");
fs.writeFileSync(privateManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(privateManifestPath, 0o600);
const safeManifest = manifest.map(({ raw_submit_content_or_url, notes, source_local_file_path, request_path, response_path, headers_path, ...row }) => row);
fs.writeFileSync(path.join(outDir, "media_input_batch_manifest.safe.json"), `${JSON.stringify(safeManifest, null, 2)}\n`, "utf8");

function hasCompleteTransfer(row) {
  if (!(fs.existsSync(row.response_path) && fs.existsSync(row.headers_path))) return false;
  const headers = fs.readFileSync(row.headers_path, "utf8");
  if (!/HTTP\/\S+\s+\d{3}/.test(headers)) return false;
  try { JSON.parse(fs.readFileSync(row.response_path, "utf8")); return true; } catch { return false; }
}

const pending = manifest.filter((row) => !hasCompleteTransfer(row));
const configLines = [];
pending.forEach((row, pendingIndex) => {
  configLines.push(`url = ${configQuote(process.env.XDT_LOCAL_PROXY_URL || "http://127.0.0.1:63157/v1/messages")}`);
  configLines.push('request = "POST"');
  configLines.push('header = "content-type: application/json"');
  configLines.push('header = "anthropic-version: 2023-06-01"');
  configLines.push(`data-binary = ${configQuote(`@${row.request_path}`)}`);
  configLines.push(`output = ${configQuote(row.response_path)}`);
  configLines.push(`dump-header = ${configQuote(row.headers_path)}`);
  configLines.push("connect-timeout = 15");
  configLines.push("max-time = 180");
  configLines.push("silent");
  configLines.push("show-error");
  if (pendingIndex < pending.length - 1) configLines.push("next");
});
const curlConfigPath = path.join(outDir, "media_input_batch.private.curl.conf");
fs.writeFileSync(curlConfigPath, `${configLines.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(curlConfigPath, 0o600);
console.log(JSON.stringify({ cases: cases.length, models: models.length, total: manifest.length, completed_files: manifest.length - pending.length, pending: pending.length, curl_config: curlConfigPath }));
