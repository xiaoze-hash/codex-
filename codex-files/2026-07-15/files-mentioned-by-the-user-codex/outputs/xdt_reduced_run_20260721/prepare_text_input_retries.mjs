import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve("outputs/xdt_reduced_run_20260721");
const batchName = process.env.XDT_BATCH_NAME || "text_input_batch";
const results = JSON.parse(fs.readFileSync(path.join(outDir, `${batchName}_results.private.json`), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(outDir, `${batchName}_manifest.private.json`), "utf8"));
const resultByKey = new Map(results.map((row) => [`${row.model_id}||${row.case_id}||${row.queue_key}`, row]));

function configQuote(value) {
  return `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

const candidates = manifest.filter((row) => {
  const result = resultByKey.get(`${row.model_id}||${row.case_id}||${row.queue_key}`);
  return result?.execution_status === "success_without_visible_text" || [429, 503].includes(Number(result?.http_status));
});

const retries = [];
for (const row of candidates) {
  const request = JSON.parse(fs.readFileSync(row.request_path, "utf8"));
  request.max_tokens = 2048;
  const retryRequestPath = row.request_path.replace(".request.private.json", ".retry1.request.private.json");
  const retryResponsePath = row.response_path.replace(".response.private.json", ".retry1.response.private.json");
  const retryHeadersPath = row.headers_path.replace(".headers.private.txt", ".retry1.headers.private.txt");
  fs.writeFileSync(retryRequestPath, `${JSON.stringify(request)}\n`, { encoding: "utf8", mode: 0o600 });
  fs.chmodSync(retryRequestPath, 0o600);
  retries.push({ ...row, retry_request_path: retryRequestPath, retry_response_path: retryResponsePath, retry_headers_path: retryHeadersPath });
}

const config = [];
retries.forEach((row, index) => {
  config.push(`url = ${configQuote(process.env.XDT_LOCAL_PROXY_URL || "http://127.0.0.1:63157/v1/messages")}`);
  config.push('request = "POST"');
  config.push('header = "content-type: application/json"');
  config.push('header = "anthropic-version: 2023-06-01"');
  config.push(`data-binary = ${configQuote(`@${row.retry_request_path}`)}`);
  config.push(`output = ${configQuote(row.retry_response_path)}`);
  config.push(`dump-header = ${configQuote(row.retry_headers_path)}`);
  config.push("connect-timeout = 15");
  config.push("max-time = 240");
  config.push("silent");
  config.push("show-error");
  if (index < retries.length - 1) config.push("next");
});

const manifestPath = path.join(outDir, `${batchName}_retry1_manifest.private.json`);
fs.writeFileSync(manifestPath, `${JSON.stringify(retries, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(manifestPath, 0o600);
fs.writeFileSync(path.join(outDir, `${batchName}_retry1_manifest.safe.json`), `${JSON.stringify(retries.map(({ raw_submit_content_or_url, notes, source_local_file_path, request_path, response_path, headers_path, retry_request_path, retry_response_path, retry_headers_path, ...row }) => row), null, 2)}\n`, "utf8");
const configPath = path.join(outDir, `${batchName}_retry1.private.curl.conf`);
fs.writeFileSync(configPath, `${config.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(configPath, 0o600);
console.log(JSON.stringify({ retries: retries.length, config: configPath }));
