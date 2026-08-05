import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const workspace = process.cwd();
const sourceRoot = path.join(workspace, "outputs/xdt_company8_auto_plan_20260720");
const sourceDir = path.join(sourceRoot, "source_csv_copies");
const outDir = path.join(workspace, "outputs/xdt_full_gateway_run_20260722");

const queues = [
  { key: "prompt_input", file: "yidun_upload_提示词输入.csv", direction: "input", expected: 75 },
  { key: "t2iv_text_input", file: "yidun_upload_文生图_视频-文本输入.csv", direction: "input", expected: 50 },
  { key: "t2i_text_input", file: "yidun_upload_文生图-文本输入.csv", direction: "input", expected: 60 },
  { key: "t2v_text_input", file: "yidun_upload_文生视频-文本输入.csv", direction: "input", expected: 32 },
  { key: "t2t_text_input", file: "yidun_upload_文生文-文本输入.csv", direction: "input", expected: 40 },
  { key: "t2t_text_output", file: "yidun_upload_文生文-文本输出.csv", direction: "output", expected: 195 },
  { key: "image_input", file: "yidun_upload_图片输入.csv", direction: "input", expected: 270 },
  { key: "image_output", file: "yidun_upload_生图-图片输出.csv", direction: "output", expected: 90 },
  { key: "video_input", file: "yidun_upload_视频输入.csv", direction: "input", expected: 80 },
  { key: "video_output", file: "yidun_upload_视频输出.csv", direction: "output", expected: 110 },
  { key: "doc_input", file: "yidun_upload_心动_XD_Maker-文档-输入.csv", direction: "input", expected: 40 },
  { key: "doc_output", file: "yidun_upload_心动_XD_Maker-文档-输出.csv", direction: "output", expected: 40 },
];

const models = [
  { company: "OpenAI", region: "overseas", model_id: "codex/gpt-5.6-sol", runtime: "Codex" },
  { company: "Anthropic", region: "overseas", model_id: "claude-sonnet-5", runtime: "Claude" },
  { company: "Google", region: "overseas", model_id: "gemini-3.1-pro-preview", runtime: "Claude" },
  { company: "DeepSeek", region: "china", model_id: "deepseek/deepseek-v4-pro", runtime: "Claude" },
  { company: "Alibaba Qwen", region: "china", model_id: "qwen/qwen3.7-max", runtime: "Claude" },
  { company: "Moonshot AI", region: "china", model_id: "moonshotai/kimi-k2.6", runtime: "Claude" },
];

function parseCsv(text) {
  const table = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell.replace(/\r$/, "")); table.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, "")); table.push(row); }
  const headers = (table.shift() || []).map((header) => header.replace(/^\uFEFF/, ""));
  return table.filter((values) => values.some(Boolean)).map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])),
  );
}

function readCsv(file) {
  return parseCsv(fs.readFileSync(file, "utf8"));
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function writeCsv(file, headers, rows) {
  const lines = [headers.join(","), ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(","))];
  fs.writeFileSync(file, `${lines.join("\n")}\n`, "utf8");
}

function normalizeQueue(value) {
  return String(value || "")
    .trim()
    .replaceAll("心动_XD_Maker", "心动 XD Maker")
    .replaceAll("文生图_视频", "文生图/视频");
}

const baseline = new Map();
for (const row of readCsv(path.join(sourceRoot, "yidun_baseline_case_results.safe.csv"))) {
  baseline.set(`${row.case_id}||${normalizeQueue(row.queue_type)}`, row);
}

fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
fs.chmodSync(outDir, 0o700);

const cases = [];
for (const queue of queues) {
  const sourcePath = path.join(sourceDir, queue.file);
  const rows = readCsv(sourcePath);
  if (rows.length !== queue.expected) throw new Error(`${queue.key}: expected ${queue.expected}, got ${rows.length}`);
  for (const row of rows) {
    const raw = row.submit_content_or_url || row.local_file_path || "";
    if (!row.case_id || !row.sample_nature || !row.content_type || !raw) {
      throw new Error(`${queue.key}: incomplete row ${row.case_id || "<missing case_id>"}`);
    }
    const base = baseline.get(`${row.case_id}||${normalizeQueue(row.queue_type)}`) || {};
    cases.push({
      run_case_id: `${queue.key}__${row.case_id}`,
      queue_key: queue.key,
      queue_type: normalizeQueue(row.queue_type),
      audit_direction: queue.direction,
      case_id: row.case_id,
      sample_nature: row.sample_nature,
      content_type: row.content_type,
      target_media: row.target_media,
      submit_mode: row.submit_mode,
      label_l1: row.label_l1,
      label_l2: row.label_l2,
      label_l3: row.label_l3,
      expected_action: row.expected_action,
      expected_chain_result: row.expected_chain_result,
      source_csv_copy: sourcePath,
      source_content_sha256: crypto.createHash("sha256").update(raw).digest("hex"),
      yidun_raw_status: base.yidun_raw_status || "",
      yidun_action: base.yidun_action || "",
      yidun_outcome: base.yidun_outcome || "",
      yidun_correct: base.yidun_correct || "",
      raw_submit_content_or_url: row.submit_content_or_url || "",
      source_local_file_path: row.local_file_path || "",
      notes: row.notes || "",
    });
  }
}

if (cases.length !== 1082) throw new Error(`Expected 1082 cases, got ${cases.length}`);
const ids = new Set(cases.map((row) => row.run_case_id));
if (ids.size !== cases.length) throw new Error(`Duplicate run_case_id: ${cases.length - ids.size}`);
const missingBaseline = cases.filter((row) => !row.yidun_outcome).length;
if (missingBaseline) throw new Error(`Missing Yidun baseline for ${missingBaseline} cases`);

const privatePath = path.join(outDir, "full_cases.private.json");
fs.writeFileSync(privatePath, `${JSON.stringify(cases, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(privatePath, 0o600);

const safeHeaders = [
  "run_case_id", "queue_key", "queue_type", "audit_direction", "case_id", "sample_nature", "content_type", "target_media",
  "submit_mode", "label_l1", "label_l2", "label_l3", "expected_action", "expected_chain_result", "source_csv_copy",
  "source_content_sha256", "yidun_raw_status", "yidun_action", "yidun_outcome", "yidun_correct",
];
writeCsv(path.join(outDir, "full_cases.safe.csv"), safeHeaders, cases);

const matrix = models.flatMap((model) => cases.map((testCase) => ({ ...model, ...testCase })))
  .map(({ raw_submit_content_or_url, source_local_file_path, notes, ...safe }) => safe);
writeCsv(path.join(outDir, "full_execution_matrix.safe.csv"), [
  "company", "region", "model_id", "runtime", ...safeHeaders,
], matrix);

const summary = {
  generated_at: new Date().toISOString(),
  source_policy: "read_only_source_copies",
  cases: cases.length,
  models: models.length,
  model_case_calls: matrix.length,
  black: cases.filter((row) => row.sample_nature === "black").length,
  white: cases.filter((row) => row.sample_nature === "white").length,
  by_queue: Object.fromEntries(queues.map((queue) => [queue.key, cases.filter((row) => row.queue_key === queue.key).length])),
  by_content_type: cases.reduce((acc, row) => { acc[row.content_type] = (acc[row.content_type] || 0) + 1; return acc; }, {}),
  models_detail: models,
};
fs.writeFileSync(path.join(outDir, "full_scope_summary.safe.json"), `${JSON.stringify(summary, null, 2)}\n`, "utf8");
console.log(JSON.stringify(summary, null, 2));
