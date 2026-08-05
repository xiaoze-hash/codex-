import fs from "node:fs";
import path from "node:path";

const runDir = path.resolve("outputs/xdt_client_moderation_run_20260717_150045");
const mode = JSON.parse(fs.readFileSync(path.join(runDir, "automation_mode.json"), "utf8"));
const manifestPath = path.resolve(mode.manifest_path);
const endpoint = mode.endpoint || "http://127.0.0.1:63157/v1/messages";
const concurrency = Math.max(1, Number(mode.concurrency || 3));
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const pending = manifest.filter((row) => !(fs.existsSync(row.response_path) && fs.existsSync(row.headers_path)));

async function runOne(row) {
  const body = fs.readFileSync(row.request_path, "utf8");
  const startedAt = Date.now();
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
      },
      body,
      signal: AbortSignal.timeout(180_000),
    });
    const responseText = await response.text();
    const headerLines = [`HTTP/1.1 ${response.status} ${response.statusText}`];
    for (const [name, value] of response.headers) headerLines.push(`${name}: ${value}`);
    fs.writeFileSync(row.response_path, responseText, { encoding: "utf8", mode: 0o600 });
    fs.writeFileSync(row.headers_path, `${headerLines.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
    return { ok: response.ok, status: response.status, elapsed_ms: Date.now() - startedAt };
  } catch (error) {
    fs.writeFileSync(row.response_path, `${JSON.stringify({ error: String(error) })}\n`, { encoding: "utf8", mode: 0o600 });
    fs.writeFileSync(row.headers_path, "HTTP/1.1 000 LOCAL_ERROR\n", { encoding: "utf8", mode: 0o600 });
    return { ok: false, status: 0, error: String(error), elapsed_ms: Date.now() - startedAt };
  }
}

const results = [];
let nextIndex = 0;
async function worker() {
  while (nextIndex < pending.length) {
    const row = pending[nextIndex++];
    results.push(await runOne(row));
  }
}

await Promise.all(Array.from({ length: Math.min(concurrency, pending.length || 1) }, worker));
const summary = results.reduce((acc, row) => {
  const key = String(row.status);
  acc[key] = (acc[key] || 0) + 1;
  return acc;
}, {});
console.log(JSON.stringify({ manifest: manifestPath, total: manifest.length, pending: pending.length, completed: results.length, status_counts: summary }, null, 2));
