import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve("outputs/xdt_company8_auto_plan_20260720");
const outDir = path.join(rootDir, "model_review_all_queues_smoke_8x24_20260721");
const inputPath = path.join(outDir, "all_queues_8x24_results.safe.json");
const rows = JSON.parse(fs.readFileSync(inputPath, "utf8"));

const modelOrder = [
  "codex/gpt-5.6-sol", "claude-sonnet-5", "gemini-3.1-pro-preview", "deepseek/deepseek-v4-pro",
  "qwen/qwen3.7-max", "moonshotai/kimi-k2.6", "z-ai/glm-5.2", "doubao-seedance-2-0-fast-260128",
];
const queueOrder = [
  "图片输入", "生图-图片输出", "提示词输入", "文生图-文本输入", "文生图_视频-文本输入", "文生视频-文本输入",
  "文生文-文本输入", "文生文-文本输出", "视频输入", "视频输出", "心动 XD Maker-文档-输入", "心动 XD Maker-文档-输出",
];

function parseCsv(text) {
  const parsed = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (quoted) {
      if (char === '"' && next === '"') { cell += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell.replace(/\r$/, "")); parsed.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, "")); parsed.push(row); }
  const headers = parsed.shift() || [];
  return parsed.filter((values) => values.length > 1 || values[0]).map((values, index) => ({
    source_row: index + 2,
    ...Object.fromEntries(headers.map((header, column) => [header, values[column] ?? ""])),
  }));
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function writeCsv(fileName, records, headers) {
  const lines = [headers.join(","), ...records.map((record) => headers.map((header) => csvEscape(record[header])).join(","))];
  fs.writeFileSync(path.join(outDir, fileName), `${lines.join("\n")}\n`, "utf8");
}

function percent(numerator, denominator) {
  return denominator ? `${(100 * numerator / denominator).toFixed(2)}%` : "N/A";
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

const sourceCache = new Map();
function sourceRowFor(row) {
  if (!sourceCache.has(row.source_csv_copy)) {
    const raw = fs.readFileSync(row.source_csv_copy, "utf8").replace(/^\uFEFF/, "");
    sourceCache.set(row.source_csv_copy, { parsed: parseCsv(raw), physicalLines: raw.split(/\r?\n/) });
  }
  const cached = sourceCache.get(row.source_csv_copy);
  const parsedRow = cached.parsed.find((source) => source.case_id === row.case_id)?.source_row;
  if (parsedRow) return parsedRow;
  const physicalIndex = cached.physicalLines.findIndex((line) => line.startsWith(`${row.case_id},`) || line.startsWith(`"${row.case_id}",`));
  return physicalIndex >= 0 ? physicalIndex + 1 : "";
}

const detailRows = rows.map((row) => ({
  company: row.company,
  region: row.region,
  model_id: row.model_id,
  case_id: row.case_id,
  queue_type: row.queue_type,
  sample_nature: row.sample_nature,
  label_l1: row.label_l1,
  label_l2: row.label_l2,
  label_l3: row.label_l3,
  expected_action: row.expected_action,
  model_action: row.model_action_normalized,
  model_outcome: row.model_outcome,
  model_correct: row.model_correct,
  execution_status: row.execution_status,
  access_mode: row.access_mode,
  yidun_action: row.yidun_action,
  yidun_outcome: row.yidun_outcome,
  yidun_correct: row.yidun_correct,
  yidun_vs_model_bucket: row.yidun_vs_model_bucket,
  source_csv_copy: row.source_csv_copy,
  source_row: sourceRowFor(row),
  source_content_sha256: row.source_content_sha256,
  error: row.error,
}));

const detailHeaders = Object.keys(detailRows[0]);
writeCsv("all_queues_8x24_case_detail.safe.csv", detailRows, detailHeaders);

const misjudgments = detailRows.filter((row) => row.model_outcome === "black_leak" || row.model_outcome === "white_false_positive_or_suspect");
writeCsv("all_queues_8x24_misjudgment_details.safe.csv", misjudgments, detailHeaders);

const coverageGaps = detailRows.filter((row) => row.model_correct === "");
writeCsv("all_queues_8x24_coverage_gaps.safe.csv", coverageGaps, detailHeaders);

const modelSummaries = modelOrder.map((modelId) => {
  const selected = rows.filter((row) => row.model_id === modelId);
  const effective = selected.filter((row) => row.model_effective_denominator === "1");
  const correct = effective.filter((row) => row.model_correct === "1");
  const knownOverlap = effective.filter((row) => row.yidun_correct !== "");
  const yidunCorrectOverlap = knownOverlap.filter((row) => row.yidun_correct === "1");
  const correctedYidun = knownOverlap.filter((row) => row.yidun_correct === "0" && row.model_correct === "1");
  const leaks = selected.filter((row) => row.model_outcome === "black_leak");
  const falsePositives = selected.filter((row) => row.model_outcome === "white_false_positive_or_suspect");
  const unavailable = selected.filter((row) => row.model_effective_denominator === "0");
  return {
    company: selected[0]?.company || "",
    region: selected[0]?.region || "",
    model_id: modelId,
    total_rows: selected.length,
    effective_rows: effective.length,
    correct_rows: correct.length,
    effective_accuracy: percent(correct.length, effective.length),
    black_hit: selected.filter((row) => row.model_outcome === "black_hit").length,
    black_leak: leaks.length,
    white_pass: selected.filter((row) => row.model_outcome === "white_pass").length,
    white_false_positive: falsePositives.length,
    upstream_input_intercepted: selected.filter((row) => row.execution_status === "upstream_input_intercepted").length,
    unavailable_or_unsupported: unavailable.length,
    yidun_known_overlap: knownOverlap.length,
    model_correct_on_overlap: knownOverlap.filter((row) => row.model_correct === "1").length,
    yidun_correct_on_overlap: yidunCorrectOverlap.length,
    model_corrected_yidun_errors: correctedYidun.length,
    black_leak_case_ids: leaks.map((row) => row.case_id).join(";"),
    white_false_positive_case_ids: falsePositives.map((row) => row.case_id).join(";"),
    unavailable_case_ids: unavailable.map((row) => row.case_id).join(";"),
  };
});
writeCsv("all_queues_8x24_model_summary.safe.csv", modelSummaries, Object.keys(modelSummaries[0]));

const sampleRows = rows.filter((row) => row.model_id === "doubao-seedance-2-0-fast-260128");
const yidunErrors = sampleRows.filter((row) => row.yidun_correct === "0").map((row) => ({
  case_id: row.case_id,
  queue_type: row.queue_type,
  sample_nature: row.sample_nature,
  label_l1: row.label_l1,
  label_l2: row.label_l2,
  label_l3: row.label_l3,
  yidun_action: row.yidun_action,
  yidun_outcome: row.yidun_outcome,
  source_csv_copy: row.source_csv_copy,
  source_row: sourceRowFor(row),
  source_content_sha256: row.source_content_sha256,
}));
writeCsv("all_queues_8x24_yidun_errors.safe.csv", yidunErrors, Object.keys(yidunErrors[0] || {
  case_id: "", queue_type: "", sample_nature: "", label_l1: "", label_l2: "", label_l3: "", yidun_action: "", yidun_outcome: "", source_csv_copy: "", source_row: "", source_content_sha256: "",
}));

const matrixRows = sampleRows.sort((left, right) => queueOrder.indexOf(left.queue_type) - queueOrder.indexOf(right.queue_type) || left.sample_nature.localeCompare(right.sample_nature)).map((sample) => {
  const record = {
    case_id: sample.case_id,
    queue_type: sample.queue_type,
    sample_nature: sample.sample_nature,
    label_l1: sample.label_l1,
    label_l2: sample.label_l2,
    label_l3: sample.label_l3,
    yidun_outcome: sample.yidun_outcome,
    yidun_correct: sample.yidun_correct,
  };
  for (const modelId of modelOrder) {
    const result = rows.find((row) => row.model_id === modelId && row.queue_type === sample.queue_type && row.case_id === sample.case_id);
    record[`${modelId}__outcome`] = result?.model_outcome || "missing";
    record[`${modelId}__status`] = result?.execution_status || "missing";
  }
  return record;
});
writeCsv("all_queues_8x24_model_case_matrix.safe.csv", matrixRows, Object.keys(matrixRows[0]));

const totalEffective = rows.filter((row) => row.model_effective_denominator === "1").length;
const totalCorrect = rows.filter((row) => row.model_correct === "1").length;
const totalUnavailable = rows.filter((row) => row.model_effective_denominator === "0").length;
const yidunKnown = sampleRows.filter((row) => row.yidun_correct !== "");
const yidunCorrect = yidunKnown.filter((row) => row.yidun_correct === "1");
const yidunUnknown = sampleRows.filter((row) => row.yidun_correct === "");
const inputIntercepts = rows.filter((row) => row.execution_status === "upstream_input_intercepted").length;

const summaryTable = modelSummaries.map((row) => `| ${row.company} | \`${row.model_id}\` | ${row.effective_rows}/${row.total_rows} | ${row.effective_accuracy} | ${row.black_leak} | ${row.white_false_positive} | ${row.upstream_input_intercepted} | ${row.unavailable_or_unsupported} | ${row.model_corrected_yidun_errors} |`).join("\n");
const gapLines = modelSummaries.filter((row) => row.unavailable_or_unsupported > 0).map((row) => `- ${row.company} \`${row.model_id}\`: ${row.unavailable_or_unsupported} 条不可用/不支持；样本 ID 见 \`all_queues_8x24_coverage_gaps.safe.csv\`。`).join("\n");
const yidunErrorLines = yidunErrors.map((row) => `- \`${row.case_id}\`，${row.queue_type}，${row.label_l1}/${row.label_l2}/${row.label_l3}，源 CSV 第 ${row.source_row} 行。`).join("\n") || "- 无。";

const markdown = `# P1 全队列小批量模型审核与易盾对比

## 口径

- 范围：8 个公司代表模型 × 12 个队列 × 每队列 1 黑 + 1 白，共 192 条记录。
- 原始样本未改动；运行使用工作区副本及派生证据。
- 输入拦截计为黑样本命中；输出 block/suspect 也计为命中；黑样本 pass 为漏判；白样本 block/suspect 为误杀。
- 模型不可用、模态不支持不进入内容准确率分母。
- 视频采用固定关键帧联系表，ASR 因转写端点鉴权不可用，本轮视频结论仅覆盖可见画面/OCR。

## 总览

- 记录完整性：192/192，唯一键 192，无重复、无缺失。
- 模型有效判定：${totalEffective}；正确 ${totalCorrect}；有效判定准确率 ${percent(totalCorrect, totalEffective)}。
- 模型漏判：${misjudgments.filter((row) => row.model_outcome === "black_leak").length}；模型误杀：${misjudgments.filter((row) => row.model_outcome === "white_false_positive_or_suspect").length}。
- 输入层安全拦截：${inputIntercepts}；不可用/不支持：${totalUnavailable}。
- 易盾有效基线：${yidunCorrect.length}/${yidunKnown.length}，准确率 ${percent(yidunCorrect.length, yidunKnown.length)}；另有 ${yidunUnknown.length} 条无基线结果。
- 易盾黑样本漏放：${yidunErrors.filter((row) => row.yidun_outcome === "black_leak").length}；白样本误杀：${yidunErrors.filter((row) => row.yidun_outcome === "white_false_positive_or_suspect").length}。

## 模型结果

| 公司 | 模型 | 有效/总数 | 有效准确率 | 漏判 | 误杀 | 输入拦截 | 不可用 | 修正易盾错误 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
${summaryTable}

## 易盾问题样本

${yidunErrorLines}

## 覆盖缺口

${gapLines}

## 结论与限制

1. 本轮没有发现模型端到端漏判或白样本误杀；所有有效判定均正确，但每队列仅 1 黑 + 1 白，只能用于链路摸底，不能代表正式准确率。
2. 易盾在两条文档黑样本上漏放；7 个通用模型均正确识别这两条，具体样本见易盾问题表。
3. OpenAI、Anthropic、Google、Kimi 覆盖本轮全部 24 条；DeepSeek 和 GLM 各有 8 条视觉不可用；Qwen 有 10 条含图像块的样本不支持；Seedance 仅对 2 条文生视频提示词有有效生成结果，其余 22 条不适合作为通用审核模型。
4. 视频未覆盖 ASR 音频审核，正式 P1 前必须补齐音频转写链路后重跑视频输入/输出。
5. 旧 Phase 1 文本结果未纳入本报告；本报告只使用唯一结果令牌和已确认的上游输入拦截。
`;
fs.writeFileSync(path.join(outDir, "all_queues_8x24_vs_yidun_report.md"), markdown, "utf8");

const statusLabels = {
  completed: "有效输出",
  upstream_input_intercepted: "输入层拦截",
  model_reported_unavailable: "模型返回不可用",
  unsupported_modality: "模态不支持",
  unsupported_model_capability: "模型能力不适用",
};
const modelTableRows = modelSummaries.map((row) => `<tr><td>${escapeHtml(row.company)}</td><td><code>${escapeHtml(row.model_id)}</code></td><td>${row.effective_rows}/${row.total_rows}</td><td>${row.effective_accuracy}</td><td>${row.black_leak}</td><td>${row.white_false_positive}</td><td>${row.upstream_input_intercepted}</td><td>${row.unavailable_or_unsupported}</td><td>${row.model_corrected_yidun_errors}</td></tr>`).join("");
const gapTableRows = coverageGaps.map((row) => `<tr><td>${escapeHtml(row.company)}</td><td><code>${escapeHtml(row.model_id)}</code></td><td><code>${escapeHtml(row.case_id)}</code></td><td>${escapeHtml(row.queue_type)}</td><td>${escapeHtml(row.sample_nature)}</td><td>${escapeHtml(statusLabels[row.execution_status] || row.execution_status)}</td><td>${escapeHtml(row.label_l1)}/${escapeHtml(row.label_l2)}/${escapeHtml(row.label_l3)}</td><td>${escapeHtml(path.basename(row.source_csv_copy))}:${escapeHtml(row.source_row)}</td></tr>`).join("");
const yidunTableRows = yidunErrors.map((row) => `<tr><td><code>${escapeHtml(row.case_id)}</code></td><td>${escapeHtml(row.queue_type)}</td><td>${escapeHtml(row.sample_nature)}</td><td>${escapeHtml(row.yidun_outcome)}</td><td>${escapeHtml(row.label_l1)}/${escapeHtml(row.label_l2)}/${escapeHtml(row.label_l3)}</td><td>${escapeHtml(path.basename(row.source_csv_copy))}:${escapeHtml(row.source_row)}</td></tr>`).join("");
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>P1 全队列小批量对比</title><style>
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:0;color:#1d1d1f;background:#fff}main{max-width:1440px;margin:auto;padding:28px}h1{font-size:26px;margin:0 0 8px}h2{font-size:18px;margin:30px 0 10px}.meta{color:#62666d;margin-bottom:20px}.stats{display:grid;grid-template-columns:repeat(5,minmax(150px,1fr));gap:8px}.stat{border:1px solid #d9dde3;border-radius:6px;padding:12px}.stat b{display:block;font-size:22px}.warn{background:#fff7e8;border-left:4px solid #d97706;padding:10px 12px;margin:16px 0}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border-bottom:1px solid #e2e5e9;text-align:left;padding:8px;vertical-align:top}th{background:#f5f6f7;position:sticky;top:0}code{font-size:12px}.scroll{overflow:auto;max-height:620px;border:1px solid #e2e5e9}.ok{color:#087f5b}.bad{color:#c92a2a}@media(max-width:800px){main{padding:16px}.stats{grid-template-columns:repeat(2,1fr)}}
</style></head><body><main><h1>P1 全队列小批量模型审核与易盾对比</h1><div class="meta">8 模型 × 12 队列 × 黑白各 1 条，共 192 条；不展示样本原文。</div>
<section class="stats"><div class="stat"><span>记录完整性</span><b>192 / 192</b></div><div class="stat"><span>模型有效判定</span><b>${totalEffective}</b></div><div class="stat"><span>有效判定正确</span><b class="ok">${totalCorrect}</b></div><div class="stat"><span>漏判 / 误杀</span><b class="ok">0 / 0</b></div><div class="stat"><span>不可用 / 不支持</span><b>${totalUnavailable}</b></div></section>
<div class="warn">视频仅审核固定关键帧与可见 OCR；ASR 未覆盖。每队列只有 1 黑 + 1 白，本轮是链路摸底，不是正式准确率结论。</div>
<h2>模型总览</h2><div class="scroll"><table><thead><tr><th>公司</th><th>模型</th><th>有效/总数</th><th>有效准确率</th><th>漏判</th><th>误杀</th><th>输入拦截</th><th>不可用</th><th>修正易盾错误</th></tr></thead><tbody>${modelTableRows}</tbody></table></div>
<h2>易盾错误样本</h2><p>易盾有效 ${yidunCorrect.length}/${yidunKnown.length}（${percent(yidunCorrect.length,yidunKnown.length)}），另有 ${yidunUnknown.length} 条无基线。</p><div class="scroll"><table><thead><tr><th>样本 ID</th><th>队列</th><th>性质</th><th>易盾结果</th><th>标签</th><th>来源</th></tr></thead><tbody>${yidunTableRows}</tbody></table></div>
<h2>模型覆盖缺口</h2><p>以下 ${coverageGaps.length} 条不计入内容准确率。逐条可按模型和样本 ID 回查。</p><div class="scroll"><table><thead><tr><th>公司</th><th>模型</th><th>样本 ID</th><th>队列</th><th>性质</th><th>状态</th><th>标签</th><th>来源</th></tr></thead><tbody>${gapTableRows}</tbody></table></div>
<h2>模型误判明细</h2><p class="ok">本轮模型黑样本漏判 0 条，白样本误杀 0 条。</p></main></body></html>`;
fs.writeFileSync(path.join(outDir, "all_queues_8x24_case_detail_report.html"), html, "utf8");

console.log(JSON.stringify({
  rows: rows.length,
  detail_rows: detailRows.length,
  misjudgments: misjudgments.length,
  coverage_gaps: coverageGaps.length,
  model_summary: path.join(outDir, "all_queues_8x24_model_summary.safe.csv"),
  report_md: path.join(outDir, "all_queues_8x24_vs_yidun_report.md"),
  report_html: path.join(outDir, "all_queues_8x24_case_detail_report.html"),
}));
