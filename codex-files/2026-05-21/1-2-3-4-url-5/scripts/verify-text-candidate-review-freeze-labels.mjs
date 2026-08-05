import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const serverPath = path.join(ROOT, "server.js");
const appPath = path.join(ROOT, "public", "app.js");
const htmlPath = path.join(ROOT, "public", "index.html");
const themePath = path.join(ROOT, "data", "theme-packages.json");
const textTasksPath = path.join(ROOT, "data", "text-tasks.json");
const textSamplesPath = path.join(ROOT, "data", "text-samples.json");

const server = fs.readFileSync(serverPath, "utf8");
const app = fs.readFileSync(appPath, "utf8");
const html = fs.readFileSync(htmlPath, "utf8");

function assertMatch(text, regex, message) { assert.match(text, regex, message); }

function requestJson(port, method, pathname, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : "";
    const req = http.request({ hostname: "127.0.0.1", port, path: pathname, method,
      headers: payload ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } : {} }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { text += chunk; });
      res.on("end", () => {
        let data = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          const err = new Error(`${method} ${pathname} failed ${res.statusCode}: ${text.slice(0, 300)}`);
          err.statusCode = res.statusCode;
          err.data = data;
          reject(err);
          return;
        }
        resolve(data);
      });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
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

assertMatch(server, /\/api\\\/text-tasks\\\/\(\[\^\/\]\+\)\\\/candidates\\\/\(\[\^\/\]\+\)\\\/review/, "server should route /api/text-tasks/:taskId/candidates/:candidateId/review");
assertMatch(server, /function\s+reviewTextCandidate\s*\(/, "server should define reviewTextCandidate");
assertMatch(server, /freezeTextSampleLabels\(/, "review path should freeze labels through freezeTextSampleLabels");
assertMatch(server, /loadTextSamplesStore\(/, "review path should read text samples store");
assertMatch(server, /saveTextSamplesStore\(/, "review path should write text samples store");
assertMatch(server, /normalizedTextHash/, "review path should use normalizedTextHash for dedupe");
assert.doesNotMatch(server, /copyCandidateToStoragePrefix\([^\n]*(text|Text)/, "text review must not use image storage/R2 copy path");

for (const needle of [
  'id="module-text-candidates"',
  'data-module-target="module-text-candidates"',
  'id="textCandidateTaskFilter"',
  'id="textCandidateStatusFilter"',
  'id="textCandidateLabelFilter"',
  'id="textCandidateList"'
]) assert.ok(html.includes(needle), `HTML should include ${needle}`);

for (const pattern of [
  /textCandidateTaskFilter/,
  /loadTextCandidateReviewData\s*\(/,
  /renderTextCandidates\s*\(/,
  /reviewTextCandidate\s*\(/,
  /data-text-review=/,
  /\/api\/text-tasks\/.*\/candidates\/.*\/review/
]) assertMatch(app, pattern, `public/app.js should match ${pattern}`);

if (process.env.RUN_LIVE_TEXT_REVIEW_VERIFY === "1") {
  const port = Number(process.env.TEXT_REVIEW_VERIFY_PORT || 18879);
  const themeOriginal = fs.readFileSync(themePath, "utf8");
  const textTasksOriginal = fs.existsSync(textTasksPath) ? fs.readFileSync(textTasksPath, "utf8") : null;
  const textSamplesOriginal = fs.existsSync(textSamplesPath) ? fs.readFileSync(textSamplesPath, "utf8") : null;
  const goodThemeId = "verify-text-review-theme";
  const badThemeId = "verify-text-review-incomplete";
  const now = new Date().toISOString();
  const themePayload = JSON.parse(themeOriginal);
  themePayload.themePackages = (themePayload.themePackages || []).filter((pack) => ![goodThemeId, badThemeId].includes(pack.id));
  themePayload.themePackages.unshift({
    id: goodThemeId, label: "验证冻结标签主题包", category: "verify", primaryLabel: "违禁一级", secondaryLabel: "联系方式引流", tertiaryLabels: ["微信号", "暗语"],
    keywords: ["微信"], targetCount: 20, order: 1, enabled: true, sampleTypes: ["text"], imageConfig: {},
    textConfig: { textTypes: ["评论"], keywords: ["微信"], variants: [], regexRules: [], excludeRules: [], generationNotes: "", normalizationNotes: "仅 trim 并折叠空白" },
    template: { topic: "验证冻结标签主题包", themePackage: goodThemeId, sampleType: "black", keywords: ["微信"], imageCount: 1 }, updatedAt: now
  }, {
    id: badThemeId, label: "验证缺标签主题包", category: "verify", primaryLabel: "", secondaryLabel: "", tertiaryLabels: [],
    keywords: ["bad"], targetCount: 20, order: 2, enabled: true, sampleTypes: ["text"], imageConfig: {}, textConfig: { textTypes: ["评论"], keywords: [], variants: [], regexRules: [], excludeRules: [] },
    template: { topic: "验证缺标签主题包", themePackage: badThemeId, sampleType: "black", keywords: [], imageCount: 1 }, updatedAt: now
  });
  fs.writeFileSync(themePath, JSON.stringify(themePayload, null, 2) + "\n");
  fs.writeFileSync(textTasksPath, JSON.stringify({ generatedAt: now, tasks: [] }, null, 2) + "\n");
  fs.writeFileSync(textSamplesPath, JSON.stringify({ generatedAt: now, samples: [] }, null, 2) + "\n");

  const child = spawn(process.execPath, [serverPath], { cwd: ROOT, env: { ...process.env, PORT: String(port), ACCESS_TOKEN: "", REMOTE_ACCESS_TOKEN: "" }, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
  try {
    await waitForHealth(port, child);
    const created = await requestJson(port, "POST", "/api/text-tasks", { themePackageId: goodThemeId, textType: "评论", manualTexts: ["加 微信 abc", "忽略我"], targetCount: 2 });
    const taskId = created.task.id;
    const firstId = created.task.candidates[0].id;
    const secondId = created.task.candidates[1].id;

    const approved = await requestJson(port, "POST", `/api/text-tasks/${encodeURIComponent(taskId)}/candidates/${encodeURIComponent(firstId)}/review`, { action: "approve" });
    assert.equal(approved.sample.primaryLabel, "违禁一级", "approved text sample should freeze primary label");
    assert.equal(approved.sample.secondaryLabel, "联系方式引流", "approved text sample should freeze secondary label");
    assert.deepEqual(approved.sample.tertiaryLabels, ["微信号", "暗语"], "approved text sample should freeze tertiary labels");
    assert.equal(approved.task.candidates.find((c) => c.id === firstId).reviewStatus, "approved", "candidate should become approved");
    let sampleStore = JSON.parse(fs.readFileSync(textSamplesPath, "utf8"));
    assert.equal(sampleStore.samples.length, 1, "approved sample should be written to text-samples.json");

    // Mutate theme labels, then approve same candidate again; existing frozen sample must not change and duplicate must not be appended.
    const changedTheme = JSON.parse(fs.readFileSync(themePath, "utf8"));
    changedTheme.themePackages = changedTheme.themePackages.map((pack) => pack.id === goodThemeId ? { ...pack, primaryLabel: "已修改一级", secondaryLabel: "已修改二级", tertiaryLabels: ["已修改三级"] } : pack);
    fs.writeFileSync(themePath, JSON.stringify(changedTheme, null, 2) + "\n");
    const duplicate = await requestJson(port, "POST", `/api/text-tasks/${encodeURIComponent(taskId)}/candidates/${encodeURIComponent(firstId)}/review`, { action: "approve" });
    assert.equal(duplicate.sample.primaryLabel, "违禁一级", "duplicate approve should return existing frozen labels, not mutated theme labels");
    sampleStore = JSON.parse(fs.readFileSync(textSamplesPath, "utf8"));
    assert.equal(sampleStore.samples.length, 1, "duplicate normalized text should not create another approved sample");

    const ignored = await requestJson(port, "POST", `/api/text-tasks/${encodeURIComponent(taskId)}/candidates/${encodeURIComponent(secondId)}/review`, { action: "ignore" });
    assert.equal(ignored.task.candidates.find((c) => c.id === secondId).reviewStatus, "ignored", "ignore should mark candidate ignored");
    sampleStore = JSON.parse(fs.readFileSync(textSamplesPath, "utf8"));
    assert.equal(sampleStore.samples.length, 1, "ignored candidate should not enter text-samples.json");

    const bad = await requestJson(port, "POST", "/api/text-tasks", { themePackageId: badThemeId, textType: "评论", manualTexts: ["bad sample"], targetCount: 1 });
    await assert.rejects(
      () => requestJson(port, "POST", `/api/text-tasks/${encodeURIComponent(bad.task.id)}/candidates/${encodeURIComponent(bad.task.candidates[0].id)}/review`, { action: "approve" }),
      /400|一级|标签|theme/i,
      "incomplete labels should block approval"
    );
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
    fs.writeFileSync(themePath, themeOriginal);
    if (textTasksOriginal === null) fs.rmSync(textTasksPath, { force: true }); else fs.writeFileSync(textTasksPath, textTasksOriginal);
    if (textSamplesOriginal === null) fs.rmSync(textSamplesPath, { force: true }); else fs.writeFileSync(textSamplesPath, textSamplesOriginal);
  }
  assert.equal(stderr.includes("EADDRINUSE"), false, `verify server should not hit EADDRINUSE: ${stderr}`);
}

console.log("OK text candidate review freeze-label contract verified");
