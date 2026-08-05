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
const textTasksPath = path.join(ROOT, "data", "text-tasks.json");

const server = fs.readFileSync(serverPath, "utf8");
const app = fs.readFileSync(appPath, "utf8");
const html = fs.readFileSync(htmlPath, "utf8");

function assertMatch(text, regex, message) { assert.match(text, regex, message); }
function requestJson(port, method, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path: pathname, method }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { text += chunk; });
      res.on("end", () => {
        let data = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
        if (res.statusCode < 200 || res.statusCode >= 300) reject(new Error(`${method} ${pathname} failed ${res.statusCode}: ${text.slice(0, 300)}`));
        else resolve(data);
      });
    });
    req.on("error", reject);
    req.end();
  });
}
async function waitForHealth(port, child) {
  const started = Date.now();
  while (Date.now() - started < 8000) {
    if (child.exitCode !== null) throw new Error(`server exited early with ${child.exitCode}`);
    try { return await requestJson(port, "GET", "/api/health"); } catch { await new Promise((r) => setTimeout(r, 150)); }
  }
  throw new Error("server did not become ready");
}

assertMatch(server, /pathname === ["']\/api\/text-samples["']/, "server should route GET /api/text-samples");
assertMatch(server, /function\s+textSampleRecords\s*\(/, "server should define textSampleRecords");
assertMatch(server, /function\s+textSampleStats\s*\(/, "server should define textSampleStats");
assertMatch(server, /loadTextSamplesStore\(/, "text sample API should read text-samples store");
const textSampleRecordsBody = server.match(/function\s+textSampleRecords\s*\([^)]*\)\s*{([\s\S]*?)\n}\n\nfunction\s+textSampleStats/)?.[1] || "";
assert.doesNotMatch(textSampleRecordsBody, /loadTextTasksStore\(/, "text sample library must not derive official samples from text-tasks candidates");

for (const needle of [
  'id="module-text-samples"', 'data-module-target="module-text-samples"', 'id="textSampleSearchInput"', 'id="textSamplePrimaryFilter"', 'id="textSampleSecondaryFilter"', 'id="textSampleTertiaryFilter"', 'id="textSampleTypeFilter"', 'id="textSampleThemeFilter"', 'id="textSampleSourceFilter"', 'id="textSampleList"'
]) assert.ok(html.includes(needle), `HTML should include ${needle}`);

for (const pattern of [
  /textSamples\s*:/, /loadTextSamples\s*\(/, /renderTextSampleLibrary\s*\(/, /filteredTextSamples\s*\(/, /copyTextSampleText\s*\(/, /\/api\/text-samples/
]) assertMatch(app, pattern, `public/app.js should match ${pattern}`);

if (process.env.RUN_LIVE_TEXT_SAMPLE_VERIFY === "1") {
  const port = Number(process.env.TEXT_SAMPLE_VERIFY_PORT || 18880);
  const samplesOriginal = fs.existsSync(textSamplesPath) ? fs.readFileSync(textSamplesPath, "utf8") : null;
  const tasksOriginal = fs.existsSync(textTasksPath) ? fs.readFileSync(textTasksPath, "utf8") : null;
  const now = new Date().toISOString();
  fs.writeFileSync(textSamplesPath, JSON.stringify({ generatedAt: now, samples: [
    { id: "sample-a", text: "加 微信 abc", normalizedText: "加 微信 abc", rawTextHash: "raw-a", normalizedTextHash: "norm-a", source: "manual_import", sourceDetail: "verify", textType: "评论", themePackageId: "theme-a", themePackageLabel: "主题A", primaryLabel: "违禁一级", secondaryLabel: "联系方式引流", tertiaryLabels: ["微信号"], reviewStatus: "approved", createdAt: now, approvedAt: now, taskId: "task-a", candidateId: "cand-a" },
    { id: "sample-b", text: "正常文本", normalizedText: "正常文本", rawTextHash: "raw-b", normalizedTextHash: "norm-b", source: "real_source", sourceDetail: "verify", textType: "简介", themePackageId: "theme-b", themePackageLabel: "主题B", primaryLabel: "色情一级", secondaryLabel: "色情擦边", tertiaryLabels: ["擦边"], reviewStatus: "approved", createdAt: now, approvedAt: now, taskId: "task-b", candidateId: "cand-b" }
  ] }, null, 2) + "\n");
  fs.writeFileSync(textTasksPath, JSON.stringify({ generatedAt: now, tasks: [{ id: "pending-task", candidates: [{ id: "pending-c", text: "pending must not leak", reviewStatus: "pending" }] }] }, null, 2) + "\n");
  const child = spawn(process.execPath, [serverPath], { cwd: ROOT, env: { ...process.env, PORT: String(port), ACCESS_TOKEN: "", REMOTE_ACCESS_TOKEN: "" }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    await waitForHealth(port, child);
    const all = await requestJson(port, "GET", "/api/text-samples");
    assert.equal(all.total, 2, "GET /api/text-samples should read official text-samples only");
    assert.equal(all.filtered, 2, "unfiltered count should be 2");
    assert.ok(all.samples.every((sample) => sample.reviewStatus === "approved"), "only approved text samples should return");
    assert.equal(all.samples.some((sample) => /pending/.test(sample.text)), false, "pending text-task candidates must not appear");
    assert.equal(all.stats.byPrimaryLabel["违禁一级"], 1, "stats byPrimaryLabel should count samples");
    const filtered = await requestJson(port, "GET", "/api/text-samples?primaryLabel=%E8%BF%9D%E7%A6%81%E4%B8%80%E7%BA%A7&textType=%E8%AF%84%E8%AE%BA&q=abc");
    assert.equal(filtered.filtered, 1, "filters should narrow samples");
    assert.equal(filtered.samples[0].id, "sample-a", "filtered sample should be sample-a");
    const tertiary = await requestJson(port, "GET", "/api/text-samples?tertiaryLabel=%E6%93%A6%E8%BE%B9");
    assert.equal(tertiary.filtered, 1, "tertiaryLabel filter should work");
    assert.equal(tertiary.samples[0].id, "sample-b");
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
    if (samplesOriginal === null) fs.rmSync(textSamplesPath, { force: true }); else fs.writeFileSync(textSamplesPath, samplesOriginal);
    if (tasksOriginal === null) fs.rmSync(textTasksPath, { force: true }); else fs.writeFileSync(textTasksPath, tasksOriginal);
  }
}

console.log("OK text sample library contract verified");
