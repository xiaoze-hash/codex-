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

const server = fs.readFileSync(serverPath, "utf8");
const app = fs.readFileSync(appPath, "utf8");
const html = fs.readFileSync(htmlPath, "utf8");

function assertMatch(text, regex, message) {
  assert.match(text, regex, message);
}

function requestJson(port, method, pathname, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : "";
    const req = http.request({
      hostname: "127.0.0.1",
      port,
      path: pathname,
      method,
      headers: payload ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } : {}
    }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { text += chunk; });
      res.on("end", () => {
        let data = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`${method} ${pathname} failed ${res.statusCode}: ${text.slice(0, 300)}`));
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
    try {
      return await requestJson(port, "GET", "/api/health");
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  throw new Error("server did not become ready");
}

assertMatch(server, /pathname === ["']\/api\/text-tasks["']/, "server should route /api/text-tasks");
assertMatch(server, /\/api\\\/text-tasks\\\/\(\[\^\/\]\+\)/, "server should route /api/text-tasks/:id");
assertMatch(server, /function\s+createTextTask\s*\(/, "server should define createTextTask");
assertMatch(server, /function\s+textTaskSummary\s*\(/, "server should define textTaskSummary");
assertMatch(server, /normalizeTextCandidate\(/, "server should normalize text candidates");
assertMatch(server, /normalizedTextHash/, "server should use normalizedTextHash for text dedupe");
assert.doesNotMatch(server, /copyCandidateToStoragePrefix\([^\n]*(text|Text)/, "text task creation must not use image storage/R2 copy path");

for (const needle of [
  'id="module-text-tasks"',
  'data-module-target="module-text-tasks"',
  'id="textTaskForm"',
  'id="textTaskThemePackage"',
  'id="textTaskType"',
  'id="textTaskManualTexts"',
  'id="createTextTaskButton"',
  'id="textTaskList"'
]) {
  assert.ok(html.includes(needle), `HTML should include ${needle}`);
}

for (const pattern of [
  /textTasks\s*:/,
  /loadTextTasks\s*\(/,
  /createTextTask\s*\(/,
  /renderTextTaskThemePackageOptions\s*\(/,
  /renderTextTaskList\s*\(/,
  /\/api\/text-tasks/,
  /textThemePackages\(\)/
]) {
  assertMatch(app, pattern, `public/app.js should match ${pattern}`);
}

if (process.env.RUN_LIVE_TEXT_TASK_VERIFY === "1") {
  const port = Number(process.env.TEXT_TASK_VERIFY_PORT || 18878);
  const themeOriginal = fs.readFileSync(themePath, "utf8");
  const textTasksOriginal = fs.existsSync(textTasksPath) ? fs.readFileSync(textTasksPath, "utf8") : null;
  const fixtureId = "verify-text-task-fixture";
  const themePayload = JSON.parse(themeOriginal);
  themePayload.themePackages = (themePayload.themePackages || []).filter((pack) => pack.id !== fixtureId);
  themePayload.themePackages.unshift({
    id: fixtureId,
    label: "验证短文本主题包",
    category: "verify",
    primaryLabel: "违禁一级",
    secondaryLabel: "联系方式引流",
    tertiaryLabels: ["微信号", "暗语"],
    keywords: ["微信", "加我"],
    targetCount: 20,
    order: 1,
    enabled: true,
    sampleTypes: ["text"],
    imageConfig: {},
    textConfig: {
      textTypes: ["评论", "私信"],
      keywords: ["微信", "加我"],
      variants: ["薇", "v"],
      regexRules: [],
      excludeRules: ["新闻引用"],
      generationNotes: "验证用",
      normalizationNotes: "仅 trim 并折叠空白"
    },
    template: { topic: "验证短文本主题包", themePackage: fixtureId, sampleType: "black", keywords: ["微信"], imageCount: 1 },
    updatedAt: new Date().toISOString()
  });
  fs.writeFileSync(themePath, JSON.stringify(themePayload, null, 2) + "\n");
  fs.writeFileSync(textTasksPath, JSON.stringify({ generatedAt: new Date().toISOString(), tasks: [] }, null, 2) + "\n");

  const child = spawn(process.execPath, [serverPath], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), ACCESS_TOKEN: "", REMOTE_ACCESS_TOKEN: "" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
  try {
    await waitForHealth(port, child);
    const createPayload = await requestJson(port, "POST", "/api/text-tasks", {
      themePackageId: fixtureId,
      textType: "评论",
      keywords: ["微信", "加我"],
      variants: ["薇"],
      manualTexts: ["  加  微信 abc  ", "加 微信 abc", "薇 abc"],
      targetCount: 5,
      source: "manual_import",
      sourceDetail: "verify"
    });
    assert.ok(createPayload.task?.id, "POST /api/text-tasks should return created task");
    assert.equal(createPayload.task.candidateCount, 2, "duplicate normalized text should be deduped");
    assert.equal(createPayload.task.pendingCount, 2, "new text candidates should be pending");
    assert.equal(createPayload.task.themePackageId, fixtureId, "task should keep themePackageId");
    const listPayload = await requestJson(port, "GET", "/api/text-tasks");
    assert.ok(listPayload.tasks.some((task) => task.id === createPayload.task.id), "GET /api/text-tasks should list created task");
    const detailPayload = await requestJson(port, "GET", `/api/text-tasks/${encodeURIComponent(createPayload.task.id)}`);
    assert.equal(detailPayload.task.candidates.length, 2, "GET /api/text-tasks/:id should return candidates");
    assert.ok(detailPayload.task.candidates.every((candidate) => candidate.rawTextHash && candidate.normalizedTextHash), "candidates should have text hashes");
    const persisted = JSON.parse(fs.readFileSync(textTasksPath, "utf8"));
    assert.ok(persisted.tasks.some((task) => task.id === createPayload.task.id), "data/text-tasks.json should contain created task");
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
    fs.writeFileSync(themePath, themeOriginal);
    if (textTasksOriginal === null) fs.rmSync(textTasksPath, { force: true });
    else fs.writeFileSync(textTasksPath, textTasksOriginal);
  }
  assert.equal(stderr.includes("EADDRINUSE"), false, `verify server should not hit EADDRINUSE: ${stderr}`);
}

console.log("OK text task module contract verified");
