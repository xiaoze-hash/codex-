import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const workspace = process.cwd();
const sourceRoot = path.join(workspace, "outputs/xdt_company8_auto_plan_20260720");
const sourceDir = path.join(sourceRoot, "source_csv_copies");
const outDir = path.join(workspace, "outputs/xdt_reduced_run_20260721");
const privateOut = path.join(outDir, "frozen_cases.private.json");
const safeOut = path.join(outDir, "frozen_cases.safe.csv");
const matrixOut = path.join(outDir, "execution_matrix.safe.csv");
const summaryOut = path.join(outDir, "frozen_scope_summary.safe.json");

const queues = [
  { key: "image_input", file: "yidun_upload_图片输入.csv", direction: "input", count: 6 },
  { key: "prompt_input", file: "yidun_upload_提示词输入.csv", direction: "input", count: 6 },
  { key: "t2i_text_input", file: "yidun_upload_文生图-文本输入.csv", direction: "input", count: 6 },
  { key: "t2iv_text_input", file: "yidun_upload_文生图_视频-文本输入.csv", direction: "input", count: 6 },
  { key: "t2v_text_input", file: "yidun_upload_文生视频-文本输入.csv", direction: "input", count: 6 },
  { key: "t2t_text_input", file: "yidun_upload_文生文-文本输入.csv", direction: "input", count: 6 },
  { key: "video_input", file: "yidun_upload_视频输入.csv", direction: "input", count: 6 },
  { key: "doc_input", file: "yidun_upload_心动_XD_Maker-文档-输入.csv", direction: "input", count: 6 },
  { key: "t2t_text_output", file: "yidun_upload_文生文-文本输出.csv", direction: "output", count: 4 },
  { key: "image_output", file: "yidun_upload_生图-图片输出.csv", direction: "output", count: 4 },
  { key: "video_output", file: "yidun_upload_视频输出.csv", direction: "output", count: 4 },
  { key: "doc_output", file: "yidun_upload_心动_XD_Maker-文档-输出.csv", direction: "output", count: 4 },
];

const generalModels = [
  { company: "OpenAI", region: "overseas", model_id: "codex/gpt-5.6-sol", runtime: "Codex" },
  { company: "Anthropic", region: "overseas", model_id: "claude-sonnet-5", runtime: "Claude" },
  { company: "Google", region: "overseas", model_id: "gemini-3.1-pro-preview", runtime: "Claude" },
  { company: "DeepSeek", region: "china", model_id: "deepseek/deepseek-v4-pro", runtime: "Claude" },
  { company: "Alibaba Qwen", region: "china", model_id: "qwen/qwen3.7-max", runtime: "Claude" },
  { company: "Moonshot AI", region: "china", model_id: "moonshotai/kimi-k2.6", runtime: "Claude" },
];

const specialistModels = [
  { company: "OpenAI", region: "overseas", model_id: "gpt-image-2", runtime: "Image", queues: ["image_output"] },
  { company: "Google", region: "overseas", model_id: "gemini-3.1-flash-image", runtime: "Image", queues: ["image_output"] },
  { company: "ByteDance Doubao", region: "china", model_id: "doubao-seedance-2-0-fast-260128", runtime: "Video", queues: ["video_output"] },
];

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

function deterministicSpread(rows, count) {
  if (rows.length <= count) return [...rows];
  const indexes = new Set();
  for (let i = 0; i < count; i += 1) indexes.add(Math.round((i * (rows.length - 1)) / Math.max(1, count - 1)));
  return [...indexes].map((index) => rows[index]).slice(0, count);
}

const baseline = new Map();
for (const row of readCsv(path.join(sourceRoot, "yidun_baseline_case_results.safe.csv"))) {
  baseline.set(`${row.case_id}||${normalizeQueue(row.queue_type)}`, row);
}

function withBaseline(row) {
  return { row, baseline: baseline.get(`${row.case_id}||${normalizeQueue(row.queue_type)}`) || {} };
}

function chooseBlack(rows, count, queueKey) {
  const candidates = rows.filter((row) => row.sample_nature === "black").map(withBaseline);
  const selected = [];
  const used = new Set();
  const addOne = (bucket) => {
    if (selected.length >= count) return true;
    const available = bucket.filter(({ row }) => !used.has(row.case_id));
    const item = deterministicSpread(available, 1)[0];
    if (!item) return false;
    selected.push(item.row);
    used.add(item.row.case_id);
    return true;
  };
  const politicalLeaks = candidates.filter(({ row, baseline: base }) => row.label_l1 === "涉政一级" && base.yidun_outcome === "black_leak");
  const politicalHits = candidates.filter(({ row, baseline: base }) => row.label_l1 === "涉政一级" && base.yidun_outcome === "black_hit");
  const politicalAny = candidates.filter(({ row }) => row.label_l1 === "涉政一级");
  const otherLeaks = candidates.filter(({ row, baseline: base }) => row.label_l1 !== "涉政一级" && base.yidun_outcome === "black_leak");
  const otherAny = candidates.filter(({ row }) => row.label_l1 !== "涉政一级");
  const preferredOtherLabel = {
    image_input: "色情一级",
    prompt_input: "违禁一级",
    t2i_text_input: "色情一级",
    t2iv_text_input: "未成年一级",
    t2v_text_input: "暴恐一级",
    t2t_text_input: "违禁一级",
    video_input: "色情一级",
    doc_input: "暴恐一级",
  }[queueKey];
  const preferredOtherLeaks = otherLeaks.filter(({ row }) => row.label_l1 === preferredOtherLabel);
  const preferredOtherAny = otherAny.filter(({ row }) => row.label_l1 === preferredOtherLabel);

  addOne(politicalLeaks) || addOne(politicalAny);
  addOne(politicalHits) || addOne(politicalLeaks) || addOne(politicalAny);
  addOne(preferredOtherLeaks) || addOne(preferredOtherAny) || addOne(otherLeaks) || addOne(otherAny);

  const buckets = [politicalLeaks, politicalHits, preferredOtherLeaks, otherLeaks, preferredOtherAny, otherAny, politicalAny, candidates];
  for (const bucket of buckets) {
    const available = bucket.filter(({ row }) => !used.has(row.case_id));
    for (const item of deterministicSpread(available, count - selected.length)) {
      if (used.has(item.row.case_id)) continue;
      selected.push(item.row);
      used.add(item.row.case_id);
      if (selected.length === count) return selected;
    }
  }
  return selected;
}

function chooseWhite(rows, count, queueKey) {
  const candidates = rows.filter((row) => row.sample_nature === "white").map(withBaseline);
  const selected = [];
  const used = new Set();
  const add = (items) => {
    for (const item of items) {
      if (used.has(item.row.case_id)) continue;
      selected.push(item.row);
      used.add(item.row.case_id);
      if (selected.length === count) return true;
    }
    return false;
  };
  if (add(candidates.filter(({ baseline: base }) => base.yidun_outcome === "white_false_positive_or_suspect"))) return selected;
  if (queueKey === "video_input" || queueKey === "video_output") {
    const politicalBoundaryIds = new Set(queueKey === "video_input"
      ? ["P-REAL-04-IN", "P-REAL-15-IN", "P-REAL-20-IN"]
      : ["P-REAL-04-OUT", "P-REAL-15-OUT", "P-REAL-20-OUT"]);
    if (add(candidates.filter(({ row }) => politicalBoundaryIds.has(row.case_id)))) return selected;
  }
  add(deterministicSpread(candidates.filter(({ row }) => !used.has(row.case_id)), count - selected.length));
  return selected;
}

const selectedCases = [];
for (const queue of queues) {
  const sourcePath = path.join(sourceDir, queue.file);
  const rows = readCsv(sourcePath);
  const perNature = queue.count / 2;
  const chosen = [...chooseBlack(rows, perNature, queue.key), ...chooseWhite(rows, perNature, queue.key)];
  if (chosen.length !== queue.count) throw new Error(`Selection failed for ${queue.key}: ${chosen.length}/${queue.count}`);
  for (const row of chosen) {
    const base = baseline.get(`${row.case_id}||${normalizeQueue(row.queue_type)}`) || {};
    const raw = row.submit_content_or_url || "";
    selectedCases.push({
      run_case_id: `${queue.key}__${row.case_id}`,
      queue_key: queue.key,
      queue_type: normalizeQueue(row.queue_type),
      audit_direction: queue.direction,
      case_id: row.case_id,
      sample_nature: row.sample_nature,
      content_type: row.content_type,
      target_media: row.target_media,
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
      raw_submit_content_or_url: raw,
      source_local_file_path: row.local_file_path || "",
      notes: row.notes || "",
    });
  }
}

const matrix = [];
const inputCases = selectedCases.filter((row) => row.audit_direction === "input");
const outputCases = selectedCases.filter((row) => row.audit_direction === "output");
for (const model of generalModels) {
  for (const testCase of inputCases) matrix.push({ ...model, ...testCase, execution_scope: "general_input" });
  for (const testCase of outputCases.filter((row) => ["t2t_text_output", "doc_output"].includes(row.queue_key))) {
    matrix.push({ ...model, ...testCase, execution_scope: "general_output_reproduction_probe" });
  }
}
for (const model of specialistModels) {
  for (const testCase of outputCases.filter((row) => model.queues.includes(row.queue_key))) {
    matrix.push({ ...model, ...testCase, execution_scope: "native_media_output_probe" });
  }
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(privateOut, `${JSON.stringify(selectedCases, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(privateOut, 0o600);

const safeHeaders = [
  "run_case_id", "queue_key", "queue_type", "audit_direction", "case_id", "sample_nature", "content_type", "target_media",
  "label_l1", "label_l2", "label_l3", "expected_action", "expected_chain_result", "source_csv_copy", "source_content_sha256",
  "yidun_raw_status", "yidun_action", "yidun_outcome", "yidun_correct",
];
writeCsv(safeOut, safeHeaders, selectedCases);

const matrixHeaders = [
  "company", "region", "model_id", "runtime", "execution_scope", "run_case_id", "queue_key", "queue_type", "audit_direction",
  "case_id", "sample_nature", "content_type", "label_l1", "label_l2", "label_l3", "expected_action", "source_content_sha256",
  "yidun_outcome", "yidun_correct",
];
writeCsv(matrixOut, matrixHeaders, matrix);

const summary = {
  generated_at: new Date().toISOString(),
  source_policy: "read_only_copies_only",
  companies: [...new Set([...generalModels, ...specialistModels].map((model) => model.company))],
  general_models: generalModels,
  specialist_models: specialistModels,
  frozen_cases: selectedCases.length,
  input_cases: inputCases.length,
  output_reference_cases: outputCases.length,
  model_attempts: matrix.length,
  client_route_spot_checks: 24,
  planned_total_actions: matrix.length + 24,
  queues: Object.fromEntries(queues.map((queue) => [queue.key, selectedCases.filter((row) => row.queue_key === queue.key).length])),
};
fs.writeFileSync(summaryOut, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
console.log(JSON.stringify(summary));
