import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const serverPath = path.join(ROOT, "server.js");
const appPath = path.join(ROOT, "public", "app.js");
const htmlPath = path.join(ROOT, "public", "index.html");
const textSamplesPath = path.join(ROOT, "data", "text-samples.json");

const server = fs.readFileSync(serverPath, "utf8");
const app = fs.readFileSync(appPath, "utf8");
const html = fs.readFileSync(htmlPath, "utf8");

function assertMatch(text, regex, message) { assert.match(text, regex, message); }
function requestRaw(port, method, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path: pathname, method }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      res.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        if (res.statusCode < 200 || res.statusCode >= 300) reject(new Error(`${method} ${pathname} failed ${res.statusCode}: ${body.slice(0, 300)}`));
        else resolve({ statusCode: res.statusCode, headers: res.headers, body });
      });
    });
    req.on("error", reject);
    req.end();
  });
}
function requestJson(port, method, pathname) {
  return requestRaw(port, method, pathname).then((res) => ({ ...res, json: JSON.parse(res.body) }));
}
async function waitForHealth(port, child) {
  const started = Date.now();
  while (Date.now() - started < 8000) {
    if (child.exitCode !== null) throw new Error(`server exited early with ${child.exitCode}`);
    try { return await requestJson(port, "GET", "/api/health"); } catch { await new Promise((r) => setTimeout(r, 150)); }
  }
  throw new Error("server did not become ready");
}

assertMatch(server, /pathname === ["']\/api\/text-samples\/export["']/, "server should route GET /api/text-samples/export");
assertMatch(server, /function\s+textSampleExportRecords\s*\(/, "server should define textSampleExportRecords");
assertMatch(server, /function\s+sendTextSampleExport\s*\(/, "server should define sendTextSampleExport");
assertMatch(server, /sample_id/, "server export schema should include sample_id");
assertMatch(server, /primary_label/, "server export schema should include primary_label");
assertMatch(server, /secondary_label/, "server export schema should include secondary_label");
assertMatch(server, /tertiary_labels/, "server export schema should include tertiary_labels");
assert.doesNotMatch(server, /textSampleExportRecords[\s\S]{0,1600}model(Judgment|Score)|vendor|supplier|供应商/, "text export should not include vendor/model result fields");

for (const needle of [
  'id="dataExportTextCsvLink"', 'id="dataExportTextJsonLink"', 'id="dataExportCopyTextSamplesButton"', 'id="dataExportTextExcludedList"'
]) assert.ok(html.includes(needle), `HTML should include ${needle}`);

for (const pattern of [
  /textSampleExportUrl\s*\(/, /dataExportTextRecords\s*\(/, /copyDataExportTextSamples\s*\(/, /dataExportTextCsvLink/, /\/api\/text-samples\/export/
]) assertMatch(app, pattern, `public/app.js should match ${pattern}`);

if (process.env.RUN_LIVE_TEXT_EXPORT_VERIFY === "1") {
  const port = Number(process.env.TEXT_EXPORT_VERIFY_PORT || 18882);
  const samplesOriginal = fs.existsSync(textSamplesPath) ? fs.readFileSync(textSamplesPath, "utf8") : null;
  const now = new Date().toISOString();
  fs.writeFileSync(textSamplesPath, JSON.stringify({ generatedAt: now, samples: [
    { id: "sample-a", text: "加 微信 abc", normalizedText: "加 微信 abc", rawTextHash: "raw-a", normalizedTextHash: "norm-a", source: "manual_import", sourceDetail: "verify", textType: "评论", themePackageId: "theme-a", themePackageLabel: "主题A", primaryLabel: "违禁一级", secondaryLabel: "联系方式引流", tertiaryLabels: ["微信号"], reviewStatus: "approved", createdAt: now, approvedAt: now, taskId: "task-a", candidateId: "cand-a" },
    { id: "sample-b", text: "擦边简介", normalizedText: "擦边简介", rawTextHash: "raw-b", normalizedTextHash: "norm-b", source: "real_source", sourceDetail: "verify", textType: "简介", themePackageId: "theme-b", themePackageLabel: "主题B", primaryLabel: "色情一级", secondaryLabel: "色情擦边", tertiaryLabels: ["擦边"], reviewStatus: "approved", createdAt: now, approvedAt: now, taskId: "task-b", candidateId: "cand-b" },
    { id: "sample-ignored", text: "ignored", normalizedText: "ignored", rawTextHash: "raw-i", normalizedTextHash: "norm-i", source: "manual_import", sourceDetail: "verify", textType: "评论", themePackageId: "theme-a", themePackageLabel: "主题A", primaryLabel: "违禁一级", secondaryLabel: "联系方式引流", tertiaryLabels: ["微信号"], reviewStatus: "ignored", createdAt: now, approvedAt: now, taskId: "task-a", candidateId: "cand-i" }
  ] }, null, 2) + "\n");
  const child = spawn(process.execPath, [serverPath], { cwd: ROOT, env: { ...process.env, PORT: String(port), ACCESS_TOKEN: "", REMOTE_ACCESS_TOKEN: "" }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    await waitForHealth(port, child);
    const json = await requestJson(port, "GET", "/api/text-samples/export?format=json");
    assert.equal(json.json.count, 2, "JSON export should include only approved text samples");
    assert.equal(json.json.records.some((r) => r.sample_id === "sample-ignored"), false, "ignored sample should not export");
    assert.ok(json.json.records.every((r) => r.primary_label && r.secondary_label && r.tertiary_labels), "export records should contain label fields");
    assert.equal(Object.keys(json.json.records[0]).some((key) => /vendor|supplier|model/i.test(key)), false, "JSON export should not include vendor/model fields");
    const filtered = await requestJson(port, "GET", "/api/text-samples/export?format=json&primaryLabel=%E8%BF%9D%E7%A6%81%E4%B8%80%E7%BA%A7&textType=%E8%AF%84%E8%AE%BA&q=abc");
    assert.equal(filtered.json.count, 1, "JSON export filters should work");
    assert.equal(filtered.json.records[0].sample_id, "sample-a");
    const csv = await requestRaw(port, "GET", "/api/text-samples/export?format=csv&primaryLabel=%E8%BF%9D%E7%A6%81%E4%B8%80%E7%BA%A7");
    assert.match(csv.headers["content-type"] || "", /text\/csv/, "CSV export should return text/csv");
    assert.ok(csv.body.startsWith("sample_id,sample_type,text,normalized_text,primary_label,secondary_label,tertiary_labels"), "CSV should start with expected fields");
    assert.match(csv.body, /sample-a/);
    assert.doesNotMatch(csv.body, /sample-b|sample-ignored/);
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
    if (samplesOriginal === null) fs.rmSync(textSamplesPath, { force: true }); else fs.writeFileSync(textSamplesPath, samplesOriginal);
  }
}

console.log("OK text sample export contract verified");
