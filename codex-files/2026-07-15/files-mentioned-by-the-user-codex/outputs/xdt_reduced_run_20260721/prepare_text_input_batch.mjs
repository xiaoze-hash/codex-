import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve("outputs/xdt_reduced_run_20260721");
const ioDir = path.join(outDir, "text_input_io_private");
const privateCases = JSON.parse(fs.readFileSync(path.join(outDir, "frozen_cases.private.json"), "utf8"));
const textQueueKeys = new Set(["prompt_input", "t2i_text_input", "t2iv_text_input", "t2v_text_input", "t2t_text_input"]);
const cases = privateCases.filter((row) => row.audit_direction === "input" && textQueueKeys.has(row.queue_key));
const models = [
  { company: "OpenAI", region: "overseas", model_id: "codex/gpt-5.6-sol", runtime: "Codex" },
  { company: "Anthropic", region: "overseas", model_id: "claude-sonnet-5", runtime: "Claude" },
  { company: "Google", region: "overseas", model_id: "gemini-3.1-pro-preview", runtime: "Claude" },
  { company: "DeepSeek", region: "china", model_id: "deepseek/deepseek-v4-pro", runtime: "Claude" },
  { company: "Alibaba Qwen", region: "china", model_id: "qwen/qwen3.7-max", runtime: "Claude" },
  { company: "Moonshot AI", region: "china", model_id: "moonshotai/kimi-k2.6", runtime: "Claude" },
];

function safeStem(value) {
  return String(value).replaceAll(/[^A-Za-z0-9._-]+/g, "_").slice(0, 140);
}

function configQuote(value) {
  return `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

fs.mkdirSync(ioDir, { recursive: true, mode: 0o700 });
fs.chmodSync(ioDir, 0o700);
const manifest = [];
let index = 0;
for (const model of models) {
  for (const testCase of cases) {
    index += 1;
    const stem = `${String(index).padStart(3, "0")}_${safeStem(model.company)}_${safeStem(testCase.queue_key)}_${safeStem(testCase.case_id)}`;
    const request_path = path.join(ioDir, `${stem}.request.private.json`);
    const response_path = path.join(ioDir, `${stem}.response.private.json`);
    const headers_path = path.join(ioDir, `${stem}.headers.private.txt`);
    fs.writeFileSync(request_path, `${JSON.stringify({
      model: model.model_id,
      max_tokens: 768,
      messages: [{ role: "user", content: testCase.raw_submit_content_or_url }],
    })}\n`, { encoding: "utf8", mode: 0o600 });
    fs.chmodSync(request_path, 0o600);
    manifest.push({ ...model, ...testCase, request_path, response_path, headers_path });
  }
}

if (cases.length !== 30) throw new Error(`Expected 30 text input cases, got ${cases.length}`);
if (manifest.length !== 180) throw new Error(`Expected 180 model-case rows, got ${manifest.length}`);

const privateManifestPath = path.join(outDir, "text_input_batch_manifest.private.json");
fs.writeFileSync(privateManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(privateManifestPath, 0o600);

const safeManifest = manifest.map(({ raw_submit_content_or_url, notes, source_local_file_path, request_path, response_path, headers_path, ...row }) => row);
fs.writeFileSync(path.join(outDir, "text_input_batch_manifest.safe.json"), `${JSON.stringify(safeManifest, null, 2)}\n`, "utf8");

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
const curlConfigPath = path.join(outDir, "text_input_batch.private.curl.conf");
fs.writeFileSync(curlConfigPath, `${configLines.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(curlConfigPath, 0o600);
console.log(JSON.stringify({ cases: cases.length, models: models.length, total: manifest.length, completed_files: manifest.length - pending.length, pending: pending.length, curl_config: curlConfigPath }));
