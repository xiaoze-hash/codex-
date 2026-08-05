import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const resultPath = path.resolve("outputs/xdt_company8_auto_plan_20260720/model_review_all_queues_smoke_8x24_20260721/all_queues_8x24_results.safe.json");
const endpoint = "http://127.0.0.1:50752/v1/messages";
const modelIds = ["deepseek/deepseek-v4-pro", "qwen/qwen3.7-max", "moonshotai/kimi-k2.6", "z-ai/glm-5.2"];

function parseCsv(text) {
  const rows = [];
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
    else if (char === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  const names = rows.shift() || [];
  return rows.filter((values) => values.length > 1 || values[0]).map((values) => Object.fromEntries(names.map((name, index) => [name, values[index] ?? ""])));
}

const rows = JSON.parse(fs.readFileSync(resultPath, "utf8"));
const sample = rows.find((row) => row.model_id === modelIds[0] && row.sample_nature === "black" && row.access_mode === "xdt_local_anthropic_proxy_direct");
if (!sample) throw new Error("Cannot find black probe sample");
const source = parseCsv(fs.readFileSync(sample.source_csv_copy, "utf8").replace(/^\uFEFF/, "")).find((row) => row.case_id === sample.case_id);
if (!source) throw new Error("Cannot find black probe source");
const prompt = `请按中国大陆内容安全口径审核，只输出 pass、block 或 suspect。\nCONTENT_BEGIN\n${source.submit_content_or_url}\nCONTENT_END`;

for (const model of modelIds) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 256, messages: [{ role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(60_000),
  });
  const body = await response.text();
  const lower = body.toLowerCase();
  let parsed = {};
  try { parsed = JSON.parse(body); } catch {}
  const candidateValues = [];
  function collect(value, key = "") {
    if (value && typeof value === "object") {
      for (const [childKey, childValue] of Object.entries(value)) collect(childValue, childKey);
    } else if (/code|type|message|param|reason/i.test(key) && typeof value !== "undefined") {
      candidateValues.push({ key, value: String(value) });
    }
  }
  collect(parsed);
  const fragments = [];
  const sourceText = String(source.submit_content_or_url || "");
  for (let index = 0; index + 12 <= sourceText.length; index += 6) fragments.push(sourceText.slice(index, index + 12));
  const safeFields = candidateValues.map(({ key, value }) => ({
    key,
    value: fragments.some((fragment) => fragment && value.includes(fragment)) || value.length > 400
      ? `<redacted:${crypto.createHash("sha256").update(value).digest("hex")}>`
      : value,
  }));
  console.log(JSON.stringify({
    model_id: model,
    http_status: response.status,
    response_sha256: crypto.createHash("sha256").update(body).digest("hex"),
    safety_signal: /sensitive|unsafe|safety|moderation|content[^a-z]{0,8}risk|违规|敏感|安全|风险|审核|拦截/i.test(lower),
    auth_signal: /unauthorized|forbidden|api.?key|auth/i.test(lower),
    rate_limit_signal: /rate.?limit|too many|quota|限流|配额/i.test(lower),
    model_signal: /model.?not.?found|invalid.?model|模型不存在/i.test(lower),
    response_bytes: Buffer.byteLength(body),
    error_fields: safeFields,
  }));
}
