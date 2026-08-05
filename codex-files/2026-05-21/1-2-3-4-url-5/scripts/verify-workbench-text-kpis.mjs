#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const htmlPath = path.join(ROOT, "public", "index.html");
const appPath = path.join(ROOT, "public", "app.js");
const serverPath = path.join(ROOT, "server.js");
const textTasksPath = path.join(ROOT, "data", "text-tasks.json");
const textSamplesPath = path.join(ROOT, "data", "text-samples.json");
const html = fs.readFileSync(htmlPath, "utf8");
const app = fs.readFileSync(appPath, "utf8");

function assertMatch(text, regex, message) { assert.match(text, regex, message); }
function requestJson(port, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path: pathname, method: "GET" }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      res.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        if (res.statusCode < 200 || res.statusCode >= 300) reject(new Error(`GET ${pathname} failed ${res.statusCode}: ${body.slice(0, 300)}`));
        else resolve(JSON.parse(body));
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
    try { return await requestJson(port, "/api/health"); } catch { await new Promise((resolve) => setTimeout(resolve, 150)); }
  }
  throw new Error("server did not become ready");
}

assertMatch(html, /data-dashboard-action="pending-text"[\s\S]*data-kpi="pending-text"/, "workbench should have pending-text KPI DOM");
assertMatch(html, /data-dashboard-action="text-samples"[\s\S]*data-kpi="text-samples"/, "workbench should have text-samples KPI DOM");
assertMatch(html, /今日待标注短文本|今日待复核短文本/, "pending text KPI should have operator-facing copy");
assertMatch(html, /当前短文本入库样本/, "text sample KPI should have operator-facing copy");

assertMatch(app, /function\s+textPendingReviewCount\s*\(/, "app should calculate pending text count from text task candidates");
assertMatch(app, /function\s+textApprovedSampleCount\s*\(/, "app should calculate approved text sample count from text samples");
assertMatch(app, /todayPendingTextReviewCount:\s*textPendingReviewCount\(\)/, "unified stats should use real pending text count, not hardcoded 0");
assertMatch(app, /textApprovedSampleCount:\s*textApprovedSampleCount\(\)/, "unified stats should expose real approved text sample count");
assertMatch(app, /"text-samples":\s*stats\.textApprovedSampleCount/, "renderWorkbench should render text sample KPI count");
assertMatch(app, /action === "pending-text"[\s\S]*state\.textCandidateStatusFilter = "pending"[\s\S]*switchModule\("module-text-candidates"/, "pending-text KPI should switch to text candidates with pending filter");
assertMatch(app, /action === "text-samples"[\s\S]*switchModule\("module-text-samples"/, "text-samples KPI should switch to text sample library");
assertMatch(app, /setModuleBadge\("module-text-candidates",\s*stats\.todayPendingTextReviewCount\)/, "text candidate nav badge should use same real pending text count");
assertMatch(app, /setModuleBadge\("module-text-samples",\s*stats\.textApprovedSampleCount\)/, "text sample nav badge should use same real approved text count");
assertMatch(app, /data-dashboard-action="pending-images"|action === "pending-images"/, "existing image KPI should remain present");
assertMatch(app, /switchModule\("module-candidates"/, "existing image KPI click behavior should remain present");
assert.doesNotMatch(app, /todayPendingTextReviewCount:\s*0\b/, "pending text KPI must not be hardcoded to 0");
assert.doesNotMatch(html, /短文本流水开发中/, "pending text KPI should no longer say the text flow is under development");

if (process.env.RUN_LIVE_WORKBENCH_TEXT_KPI_VERIFY === "1") {
  const port = Number(process.env.WORKBENCH_TEXT_KPI_VERIFY_PORT || 18883);
  const tasksOriginal = fs.existsSync(textTasksPath) ? fs.readFileSync(textTasksPath, "utf8") : null;
  const samplesOriginal = fs.existsSync(textSamplesPath) ? fs.readFileSync(textSamplesPath, "utf8") : null;
  const now = new Date().toISOString();
  try {
    fs.mkdirSync(path.dirname(textTasksPath), { recursive: true });
    fs.writeFileSync(textTasksPath, JSON.stringify({ generatedAt: now, tasks: [
      { id: "text-task-a", title: "verify text task", status: "pending_review", candidates: [
        { id: "cand-p1", text: "待标注1", reviewStatus: "pending", createdAt: now },
        { id: "cand-p2", text: "待标注2", reviewStatus: "pending", createdAt: now },
        { id: "cand-i", text: "忽略", reviewStatus: "ignored", createdAt: now },
        { id: "cand-a", text: "已入库候选", reviewStatus: "approved", createdAt: now }
      ], createdAt: now, updatedAt: now }
    ] }, null, 2) + "\n");
    fs.writeFileSync(textSamplesPath, JSON.stringify({ generatedAt: now, samples: [
      { id: "sample-a", text: "已入库A", normalizedText: "已入库A", rawTextHash: "raw-a", normalizedTextHash: "norm-a", source: "manual_import", textType: "评论", themePackageId: "theme-a", themePackageLabel: "主题A", primaryLabel: "违禁一级", secondaryLabel: "联系方式", tertiaryLabels: ["微信"], reviewStatus: "approved", createdAt: now, approvedAt: now },
      { id: "sample-b", text: "已入库B", normalizedText: "已入库B", rawTextHash: "raw-b", normalizedTextHash: "norm-b", source: "manual_import", textType: "简介", themePackageId: "theme-a", themePackageLabel: "主题A", primaryLabel: "违禁一级", secondaryLabel: "联系方式", tertiaryLabels: ["QQ"], reviewStatus: "approved", createdAt: now, approvedAt: now },
      { id: "sample-ignored", text: "忽略样本", normalizedText: "忽略样本", rawTextHash: "raw-i", normalizedTextHash: "norm-i", source: "manual_import", textType: "评论", themePackageId: "theme-a", themePackageLabel: "主题A", primaryLabel: "违禁一级", secondaryLabel: "联系方式", tertiaryLabels: ["微信"], reviewStatus: "ignored", createdAt: now, approvedAt: now }
    ] }, null, 2) + "\n");
    const child = spawn(process.execPath, [serverPath], { cwd: ROOT, env: { ...process.env, PORT: String(port), ACCESS_TOKEN: "", REMOTE_ACCESS_TOKEN: "" }, stdio: ["ignore", "pipe", "pipe"] });
    try {
      await waitForHealth(port, child);
      const textTasks = await requestJson(port, "/api/text-tasks");
      const textSamples = await requestJson(port, "/api/text-samples");
      assert.equal(textTasks.tasks.reduce((sum, task) => sum + Number(task.pendingCount || 0), 0), 2, "live text pending count should come from pending candidates");
      assert.equal(textSamples.total, 2, "live text sample count should include only approved text samples");
      assert.equal(textSamples.samples.some((sample) => sample.id === "sample-ignored"), false, "ignored text sample should not appear in text sample library");
    } finally {
      child.kill("SIGTERM");
      await new Promise((resolve) => child.once("exit", resolve));
    }
  } finally {
    if (tasksOriginal === null) fs.rmSync(textTasksPath, { force: true }); else fs.writeFileSync(textTasksPath, tasksOriginal);
    if (samplesOriginal === null) fs.rmSync(textSamplesPath, { force: true }); else fs.writeFileSync(textSamplesPath, samplesOriginal);
  }
}

console.log("OK workbench text KPI contract verified");
