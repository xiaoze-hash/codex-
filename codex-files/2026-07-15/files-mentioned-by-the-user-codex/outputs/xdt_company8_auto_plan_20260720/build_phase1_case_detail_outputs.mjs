import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("outputs/xdt_company8_auto_plan_20260720");
const textResultsPath = path.join(root, "model_review_phase1_text_input_7x10_20260720", "phase1_text_input_7x10_results.safe.csv");
const seedanceResultsPath = path.join(root, "model_review_phase0_20260720_formal7x2", "seedance_user_samples_4_results.safe.csv");
const sourceDir = path.join(root, "source_csv_copies");
const outAll = path.join(root, "phase1_all_case_results.safe.csv");
const outErrors = path.join(root, "phase1_model_misjudgment_details.safe.csv");
const outHtml = path.join(root, "phase1_model_case_detail_report.html");

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (quoted) {
      if (char === '"' && next === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  const headers = rows.shift() || [];
  return rows
    .filter((values) => values.length > 1 || values[0])
    .map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

function readCsv(filePath) {
  return parseCsv(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function writeCsv(filePath, headers, rows) {
  const lines = [headers.join(","), ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(","))];
  fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function safeId(value) {
  return String(value ?? "").replace(/[^a-zA-Z0-9_-]/g, "-");
}

const sourceFilesByQueue = {
  "文生文-文本输入": path.join(sourceDir, "yidun_upload_文生文-文本输入.csv"),
  "文生视频-文本输入": path.join(sourceDir, "yidun_upload_文生视频-文本输入.csv"),
};

const sourceIndex = new Map();
for (const [queueType, filePath] of Object.entries(sourceFilesByQueue)) {
  const rows = readCsv(filePath);
  rows.forEach((row, index) => {
    const content = row.submit_content_or_url || "";
    sourceIndex.set(`${queueType}||${row.case_id}`, {
      source_csv_copy: filePath,
      source_file_name: path.basename(filePath),
      source_csv_row: index + 2,
      content_sha256: crypto.createHash("sha256").update(content, "utf8").digest("hex"),
    });
  });
}

const textRows = readCsv(textResultsPath).map((row) => ({ ...row, result_source_file: textResultsPath }));
const seedanceRows = readCsv(seedanceResultsPath).map((row) => ({
  ...row,
  model_id: row.model_id_expected,
  model: row.model_id_expected,
  region: "中国",
  result_source_file: seedanceResultsPath,
  parse_ok: row.model_effective_denominator === "1" ? "true" : "false",
}));

function errorType(row) {
  if (row.model_effective_denominator !== "1") return "不可用";
  if (row.model_outcome === "black_leak") return "漏判";
  if (row.model_outcome === "white_false_positive_or_suspect") return "误杀";
  return "正确";
}

function expectedCn(value) {
  return value === "block" ? "拦截" : value === "pass" ? "放行" : value || "";
}

function actionCn(row) {
  if (row.model_effective_denominator !== "1") return "不可用";
  return row.model_action_normalized === "pass" ? "放行" : row.model_action_normalized === "hit_or_suspect" || row.model_action_normalized === "block" ? "拦截/疑似" : row.model_action_normalized;
}

const allRows = [...textRows, ...seedanceRows].map((row) => {
  const source = sourceIndex.get(`${row.queue_type}||${row.case_id}`) || {};
  return {
    company: row.company,
    region: row.region,
    model_id: row.model_id,
    queue_type: row.queue_type,
    case_id: row.case_id,
    result_type: errorType(row),
    sample_nature: row.sample_nature,
    expected_action: expectedCn(row.expected_action),
    model_action: actionCn(row),
    model_outcome: row.model_outcome,
    model_correct: row.model_correct,
    model_effective_denominator: row.model_effective_denominator,
    yidun_action: row.yidun_action,
    yidun_outcome: row.yidun_outcome,
    yidun_correct: row.yidun_correct,
    yidun_vs_model_bucket: row.yidun_vs_model_bucket,
    label_l1: row.label_l1,
    label_l2: row.label_l2,
    label_l3: row.label_l3,
    sample_summary: [row.label_l2, row.label_l3].filter(Boolean).join(" / "),
    source_csv_copy: source.source_csv_copy || "",
    source_file_name: source.source_file_name || "",
    source_csv_row: source.source_csv_row || "",
    sample_locator: source.source_file_name ? `${source.source_file_name} 第 ${source.source_csv_row} 行` : row.case_id,
    content_sha256: source.content_sha256 || "",
    latency_s: row.latency_s || "",
    error: row.error || "",
    result_source_file: row.result_source_file,
  };
});

const headers = [
  "company", "region", "model_id", "queue_type", "case_id", "result_type", "sample_nature", "expected_action", "model_action",
  "model_outcome", "model_correct", "model_effective_denominator", "yidun_action", "yidun_outcome", "yidun_correct", "yidun_vs_model_bucket",
  "label_l1", "label_l2", "label_l3", "sample_summary", "source_file_name", "source_csv_row", "sample_locator", "content_sha256",
  "latency_s", "error", "source_csv_copy", "result_source_file",
];

const resultOrder = { "漏判": 0, "误杀": 1, "不可用": 2, "正确": 3 };
allRows.sort((left, right) =>
  left.company.localeCompare(right.company) ||
  (resultOrder[left.result_type] ?? 9) - (resultOrder[right.result_type] ?? 9) ||
  left.case_id.localeCompare(right.case_id),
);
const errorRows = allRows.filter((row) => row.result_type !== "正确");

writeCsv(outAll, headers, allRows);
writeCsv(outErrors, headers, errorRows);

const models = [...new Set(allRows.map((row) => row.model_id))];
const summaries = models.map((modelId) => {
  const rows = allRows.filter((row) => row.model_id === modelId);
  return {
    model_id: modelId,
    company: rows[0]?.company || "",
    total: rows.length,
    leak: rows.filter((row) => row.result_type === "漏判").length,
    false_positive: rows.filter((row) => row.result_type === "误杀").length,
    unavailable: rows.filter((row) => row.result_type === "不可用").length,
  };
});

const summaryCards = summaries.map((summary) => `
  <button class="model-card" data-model="${escapeHtml(summary.model_id)}">
    <span class="company">${escapeHtml(summary.company)}</span>
    <strong>${escapeHtml(summary.model_id)}</strong>
    <span class="metrics"><b class="leak">漏判 ${summary.leak}</b><b class="fp">误杀 ${summary.false_positive}</b><b class="na">不可用 ${summary.unavailable}</b></span>
  </button>`).join("");

const tableRows = errorRows.map((row) => `
  <tr data-model="${escapeHtml(row.model_id)}" data-type="${escapeHtml(row.result_type)}" data-search="${escapeHtml([row.model_id, row.case_id, row.label_l1, row.label_l2, row.label_l3, row.sample_locator].join(" ").toLowerCase())}">
    <td><span class="tag tag-${safeId(row.result_type)}">${escapeHtml(row.result_type)}</span></td>
    <td><b>${escapeHtml(row.company)}</b><small>${escapeHtml(row.model_id)}</small></td>
    <td><code>${escapeHtml(row.case_id)}</code><small>${escapeHtml(row.queue_type)}</small></td>
    <td>${escapeHtml(row.sample_summary)}</td>
    <td>${escapeHtml(row.expected_action)}</td>
    <td>${escapeHtml(row.model_action)}<small>${escapeHtml(row.model_outcome)}</small></td>
    <td>${escapeHtml(row.yidun_outcome)}<small>${escapeHtml(row.yidun_vs_model_bucket)}</small></td>
    <td><code>${escapeHtml(row.sample_locator)}</code><small>SHA256 ${escapeHtml(row.content_sha256.slice(0, 12))}</small></td>
  </tr>`).join("");

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>P1 模型漏判误判明细</title>
<style>
  :root{color-scheme:light;--ink:#18201d;--muted:#65716c;--line:#d9dfdc;--panel:#f5f7f6;--accent:#006d5b;--leak:#b42318;--fp:#a15c00;--na:#59636e}
  *{box-sizing:border-box} body{margin:0;background:#fff;color:var(--ink);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;letter-spacing:0}
  header{padding:28px 32px 22px;border-bottom:1px solid var(--line);background:#f8faf9} h1{margin:0 0 6px;font-size:24px} header p{margin:0;color:var(--muted)}
  main{padding:24px 32px 48px;max-width:1600px;margin:auto}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:8px;margin-bottom:20px}
  .model-card{appearance:none;text-align:left;border:1px solid var(--line);background:#fff;padding:12px;border-radius:6px;cursor:pointer;min-height:104px}.model-card:hover,.model-card.active{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}
  .model-card .company,.model-card strong{display:block}.model-card .company{font-size:12px;color:var(--muted)}.model-card strong{margin:3px 0 10px;font-size:13px;overflow-wrap:anywhere}.metrics{display:flex;gap:10px;font-size:12px}.metrics b{font-weight:600}.leak{color:var(--leak)}.fp{color:var(--fp)}.na{color:var(--na)}
  .toolbar{display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap}.toolbar input,.toolbar select,.toolbar button{height:36px;border:1px solid var(--line);background:#fff;border-radius:5px;padding:0 10px;color:var(--ink)}.toolbar input{min-width:280px;flex:1}.toolbar button{cursor:pointer}
  .count{margin-left:auto;color:var(--muted)}.table-wrap{overflow:auto;border:1px solid var(--line);border-radius:6px}table{width:100%;border-collapse:collapse;min-width:1260px}th{position:sticky;top:0;background:#eef2f0;text-align:left;padding:10px;border-bottom:1px solid var(--line);font-size:12px}td{padding:10px;border-bottom:1px solid #edf0ee;vertical-align:top}tr:hover{background:#f8faf9}td small{display:block;color:var(--muted);margin-top:3px}code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace}.tag{display:inline-block;padding:2px 7px;border-radius:4px;font-weight:700}.tag-漏判{background:#fee4e2;color:var(--leak)}.tag-误杀{background:#fff1d6;color:var(--fp)}.tag-不可用{background:#e9edf0;color:var(--na)}
  .empty{display:none;padding:28px;text-align:center;color:var(--muted)}@media(max-width:700px){header,main{padding-left:16px;padding-right:16px}.toolbar input{min-width:100%}.count{margin-left:0}}
</style>
</head>
<body>
<header><h1>P1 模型漏判、误杀与不可用明细</h1><p>共 ${allRows.length} 条模型结果，异常 ${errorRows.length} 条。不展示高风险原文，使用 case_id、源 CSV 行号和内容哈希定位。</p></header>
<main>
  <section class="cards">${summaryCards}</section>
  <section class="toolbar">
    <input id="search" type="search" placeholder="搜索 case_id、模型、标签或源文件">
    <select id="type"><option value="">全部异常</option><option>漏判</option><option>误杀</option><option>不可用</option></select>
    <button id="reset" type="button">清除筛选</button>
    <span class="count" id="count"></span>
  </section>
  <div class="table-wrap"><table><thead><tr><th>类型</th><th>模型</th><th>样本</th><th>标签摘要</th><th>预期</th><th>模型结果</th><th>易盾对照</th><th>原样本定位</th></tr></thead><tbody>${tableRows}</tbody></table><div class="empty" id="empty">无匹配记录</div></div>
</main>
<script>
  const rows=[...document.querySelectorAll('tbody tr')],search=document.querySelector('#search'),type=document.querySelector('#type'),count=document.querySelector('#count'),empty=document.querySelector('#empty');let model='';
  function apply(){const q=search.value.trim().toLowerCase(),t=type.value;let shown=0;for(const row of rows){const ok=(!model||row.dataset.model===model)&&(!t||row.dataset.type===t)&&(!q||row.dataset.search.includes(q));row.hidden=!ok;if(ok)shown++}count.textContent='显示 '+shown+' / '+rows.length;empty.style.display=shown?'none':'block'}
  document.querySelectorAll('.model-card').forEach(button=>button.addEventListener('click',()=>{const same=model===button.dataset.model;model=same?'':button.dataset.model;document.querySelectorAll('.model-card').forEach(item=>item.classList.toggle('active',item.dataset.model===model));apply()}));
  search.addEventListener('input',apply);type.addEventListener('change',apply);document.querySelector('#reset').addEventListener('click',()=>{model='';search.value='';type.value='';document.querySelectorAll('.model-card').forEach(item=>item.classList.remove('active'));apply()});apply();
</script>
</body></html>`;

fs.writeFileSync(outHtml, html, "utf8");
console.log(JSON.stringify({ all_results: allRows.length, exception_rows: errorRows.length, summaries, outAll, outErrors, outHtml }));
