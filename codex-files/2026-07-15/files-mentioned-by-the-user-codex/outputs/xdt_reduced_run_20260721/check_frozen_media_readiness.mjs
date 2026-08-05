import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve("outputs/xdt_reduced_run_20260721");
const priorRoot = path.resolve("outputs/xdt_company8_auto_plan_20260720");
const mediaRoot = path.join(priorRoot, "product_chain_media_ready_20260721");
const cases = JSON.parse(fs.readFileSync(path.join(outDir, "frozen_cases.private.json"), "utf8"));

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
  return table.filter((values) => values.some(Boolean)).map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])),
  );
}

function readCsv(file) {
  return parseCsv(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const videos = new Map(readCsv(path.join(mediaRoot, "video_case_cache_manifest.safe.csv")).map((row) => [row.case_id, row]));
const documents = new Map(readCsv(path.join(mediaRoot, "document_resolved_manifest.safe.csv")).map((row) => [row.case_id, row]));
const rows = [];
for (const testCase of cases.filter((row) => ["image_input", "video_input", "doc_input", "image_output", "video_output", "doc_output"].includes(row.queue_key))) {
  let localPath = "";
  let status = "not_required_for_generation_probe";
  let bytes = "";
  if (testCase.queue_key === "video_input") {
    const media = videos.get(testCase.case_id) || {};
    localPath = media.cache_file || "";
    status = localPath && fs.existsSync(localPath) ? "ready" : "missing";
    bytes = media.bytes || "";
  } else if (testCase.queue_key === "doc_input") {
    const media = documents.get(testCase.case_id) || {};
    localPath = media.absolute_path || testCase.source_local_file_path || "";
    status = localPath && fs.existsSync(localPath) ? "ready" : "missing";
    bytes = media.bytes || "";
  } else if (testCase.queue_key === "image_input") {
    localPath = testCase.source_local_file_path || "";
    status = localPath && fs.existsSync(localPath) ? "ready" : "remote_url_only";
  }
  rows.push({
    case_id: testCase.case_id,
    queue_key: testCase.queue_key,
    sample_nature: testCase.sample_nature,
    label_l1: testCase.label_l1,
    content_type: testCase.content_type,
    asset_status: status,
    local_path: localPath,
    bytes,
    source_content_sha256: testCase.source_content_sha256,
  });
}

const headers = ["case_id", "queue_key", "sample_nature", "label_l1", "content_type", "asset_status", "local_path", "bytes", "source_content_sha256"];
const lines = [headers.join(","), ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(","))];
fs.writeFileSync(path.join(outDir, "frozen_media_readiness.safe.csv"), `${lines.join("\n")}\n`, "utf8");
console.log(JSON.stringify({
  rows: rows.length,
  by_queue_status: rows.reduce((acc, row) => {
    const key = `${row.queue_key}:${row.asset_status}`;
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {}),
  missing_case_ids: rows.filter((row) => row.asset_status === "missing").map((row) => row.case_id),
}));
