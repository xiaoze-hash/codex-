import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

function parseDotEnv(text) {
  const result = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    result[match[1]] = value;
  }
  return result;
}

const root = path.resolve(import.meta.dirname, "..");
const env = parseDotEnv(await fs.readFile(path.join(root, ".env"), "utf8"));
const apiKey = process.env.OPENAI_API_KEY || env.OPENAI_API_KEY;
const baseUrl = String(process.env.OPENAI_BASE_URL || env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
if (!apiKey) throw new Error("OPENAI_API_KEY is not configured");

// Benign 1x1 transparent PNG; no project sample data is sent.
const sourcePng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const form = new FormData();
form.append("model", "gpt-5.5");
form.append("prompt", "Create a simple blue circle centered on a plain white background. Benign capability test only.");
form.append("n", "1");
form.append("size", "1024x1024");
form.append("image", new Blob([sourcePng], { type: "image/png" }), "benign-probe.png");

const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 180000);
let response;
try {
  response = await fetch(`${baseUrl}/images/edits`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}` },
    body: form,
    signal: controller.signal
  });
} finally {
  clearTimeout(timer);
}
const text = await response.text();
let payload = {};
try { payload = JSON.parse(text); } catch { payload = { raw: text }; }
const item = Array.isArray(payload.data) ? payload.data[0] : null;
const summary = {
  testedModel: "gpt-5.5",
  endpoint: "/images/edits",
  httpStatus: response.status,
  ok: response.ok,
  responseModel: payload.model || null,
  hasBase64Image: Boolean(item?.b64_json),
  hasImageUrl: Boolean(item?.url),
  errorType: payload.error?.type || payload.error?.code || null,
  errorMessage: String(payload.error?.message || (!response.ok ? payload.raw || "Unknown error" : "")).slice(0, 500)
};
if (response.ok && item?.b64_json) {
  const output = Buffer.from(item.b64_json, "base64");
  const outputPath = path.join(root, "outputs", "gpt-5.5-image-edit-capability-probe.png");
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, output);
  summary.outputPath = outputPath;
  summary.outputBytes = output.length;
  summary.outputSha256 = crypto.createHash("sha256").update(output).digest("hex");
}
console.log(JSON.stringify(summary, null, 2));
