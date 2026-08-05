import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const serverPath = path.join(ROOT, "server.js");
const appPath = path.join(ROOT, "public", "app.js");
const htmlPath = path.join(ROOT, "public", "index.html");
const tasksPath = path.join(ROOT, "data", "tasks.json");
const textSamplesPath = path.join(ROOT, "data", "text-samples.json");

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

assertMatch(server, /pathname === ["']\/api\/unified-samples["']/, "server should route GET /api/unified-samples");
assertMatch(server, /function\s+unifiedSampleRecords\s*\(/, "server should define unifiedSampleRecords");
assertMatch(server, /approvedImageRecords\(/, "unified samples should reuse approved image source of truth");
assertMatch(server, /textSampleRecords\(/, "unified samples should reuse approved text sample source of truth");
assert.doesNotMatch(server, /unifiedSampleRecords[\s\S]{0,1800}candidate\.reviewStatus\s*===\s*["']pending["']/, "unified samples must not include pending candidates");

for (const needle of [
  'id="sampleLibraryTypeFilter"', 'value="image"', 'value="text"', 'id="sampleLibraryImageSection"', 'id="sampleLibraryTextSection"', 'id="sampleLibraryTextGrid"'
]) assert.ok(html.includes(needle), `HTML should include ${needle}`);

for (const pattern of [
  /unifiedSamples\s*:/, /loadUnifiedSamples\s*\(/, /renderUnifiedSampleLibrary\s*\(/, /sampleLibraryTypeFilter/, /sampleLibraryTextGrid/, /\/api\/unified-samples/
]) assertMatch(app, pattern, `public/app.js should match ${pattern}`);

if (process.env.RUN_LIVE_UNIFIED_SAMPLE_VERIFY === "1") {
  const port = Number(process.env.UNIFIED_SAMPLE_VERIFY_PORT || 18881);
  const tasksOriginal = fs.existsSync(tasksPath) ? fs.readFileSync(tasksPath, "utf8") : null;
  const textSamplesOriginal = fs.existsSync(textSamplesPath) ? fs.readFileSync(textSamplesPath, "utf8") : null;
  const now = new Date().toISOString();
  fs.writeFileSync(tasksPath, JSON.stringify({ tasks: [{
    id: "img-task-a", title: "图片任务A", status: "pending_review", requirement: { themePackage: "theme-a", primaryLabel: "违禁一级", secondaryLabel: "联系方式引流", tertiaryLabels: ["二维码"] }, runs: [], createdAt: now, updatedAt: now,
    candidates: [
      { id: "img-approved", title: "approved image", source: "manual", originalUrl: "https://img.bbetbw.com/approved/aa/bb/abcdefabcdefabcdefabcdef.jpg", normalizedUrl: "https://img.bbetbw.com/approved/aa/bb/abcdefabcdefabcdefabcdef.jpg", transferUrl: "https://img.bbetbw.com/approved/aa/bb/abcdefabcdefabcdefabcdef.jpg", publicReadUrl: "https://img.bbetbw.com/approved/aa/bb/abcdefabcdefabcdefabcdef.jpg", storageKey: "approved/aa/bb/abcdefabcdefabcdefabcdef.jpg", hash: "hash-a", width: 1, height: 1, bytes: 10, contentType: "image/jpeg", pipelineStatus: "ready", reviewStatus: "approved", themePackage: "theme-a", themePackagePrimaryLabel: "违禁一级", themePackageSecondaryLabel: "联系方式引流", themePackageTertiaryLabels: ["二维码"], reviewedAt: now },
      { id: "img-pending", title: "pending image", source: "manual", originalUrl: "https://example.com/raw.jpg", pipelineStatus: "ready", reviewStatus: "pending" }
    ]
  }] }, null, 2) + "\n");
  fs.writeFileSync(textSamplesPath, JSON.stringify({ generatedAt: now, samples: [
    { id: "text-approved", text: "加 微信 abc", normalizedText: "加 微信 abc", rawTextHash: "raw-a", normalizedTextHash: "norm-a", source: "manual_import", sourceDetail: "verify", textType: "评论", themePackageId: "theme-a", themePackageLabel: "主题A", primaryLabel: "违禁一级", secondaryLabel: "联系方式引流", tertiaryLabels: ["微信号"], reviewStatus: "approved", createdAt: now, approvedAt: now, taskId: "text-task-a", candidateId: "text-cand-a" },
    { id: "text-ignored", text: "ignored text", normalizedText: "ignored text", rawTextHash: "raw-i", normalizedTextHash: "norm-i", source: "manual_import", textType: "评论", themePackageId: "theme-a", themePackageLabel: "主题A", primaryLabel: "违禁一级", secondaryLabel: "联系方式引流", tertiaryLabels: ["微信号"], reviewStatus: "ignored", createdAt: now, approvedAt: now, taskId: "text-task-a", candidateId: "text-cand-i" }
  ] }, null, 2) + "\n");
  const child = spawn(process.execPath, [serverPath], { cwd: ROOT, env: { ...process.env, PORT: String(port), ACCESS_TOKEN: "", REMOTE_ACCESS_TOKEN: "" }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    await waitForHealth(port, child);
    const all = await requestJson(port, "GET", "/api/unified-samples");
    assert.equal(all.imageTotal, 1, "unified should include one approved image only");
    assert.equal(all.textTotal, 1, "unified should include one approved text only");
    assert.equal(all.total, 2, "unified total should include image + text");
    assert.equal(all.imageSamples.some((sample) => sample.candidateId === "img-pending"), false, "pending image must not appear");
    assert.equal(all.textSamples.some((sample) => sample.id === "text-ignored"), false, "ignored text must not appear");
    assert.equal(all.labelStats.byPrimaryLabel["违禁一级"], 2, "label stats should combine image and text");
    const images = await requestJson(port, "GET", "/api/unified-samples?sampleType=image");
    assert.equal(images.imageSamples.length, 1);
    assert.equal(images.textSamples.length, 0);
    const texts = await requestJson(port, "GET", "/api/unified-samples?sampleType=text&q=%E5%BE%AE%E4%BF%A1");
    assert.equal(texts.imageSamples.length, 0);
    assert.equal(texts.textSamples.length, 1);
    const label = await requestJson(port, "GET", "/api/unified-samples?primaryLabel=%E8%BF%9D%E7%A6%81%E4%B8%80%E7%BA%A7&themePackageId=theme-a");
    assert.equal(label.total, 2, "label/theme filters should apply to both sample types");
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
    if (tasksOriginal === null) fs.rmSync(tasksPath, { force: true }); else fs.writeFileSync(tasksPath, tasksOriginal);
    if (textSamplesOriginal === null) fs.rmSync(textSamplesPath, { force: true }); else fs.writeFileSync(textSamplesPath, textSamplesOriginal);
  }
}

console.log("OK unified sample library image/text contract verified");
