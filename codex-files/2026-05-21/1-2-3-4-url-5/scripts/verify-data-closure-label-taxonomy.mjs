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
const tasksPath = path.join(ROOT, "data", "tasks.json");
const statePath = path.join(ROOT, "data", "state.json");
const textSamplesPath = path.join(ROOT, "data", "text-samples.json");

const html = fs.readFileSync(htmlPath, "utf8");
const app = fs.readFileSync(appPath, "utf8");
const server = fs.readFileSync(serverPath, "utf8");

function assertMatch(text, regex, message) { assert.match(text, regex, message); }
function requestJson(port, method, pathname, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({
      hostname: "127.0.0.1",
      port,
      path: pathname,
      method,
      headers: payload ? { "content-type": "application/json", "content-length": payload.length } : {}
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        if (res.statusCode < 200 || res.statusCode >= 300) reject(new Error(`${method} ${pathname} failed ${res.statusCode}: ${text.slice(0, 300)}`));
        else resolve(JSON.parse(text));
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

// Source contract: label taxonomy must be a real minimal module, not disabled placeholder.
assertMatch(html, /href="#module-label-taxonomy"[^>]*data-module-target="module-label-taxonomy"[\s\S]*标签体系/, "left nav should link to a real 标签体系 module");
assertMatch(html, /id="module-label-taxonomy"[\s\S]*一级标签[\s\S]*二级标签[\s\S]*三级标签[\s\S]*样本数[\s\S]*绑定主题包/, "label taxonomy module should show primary/secondary/tertiary/sample count/bound packages");
assertMatch(html, /id="labelTaxonomySummary"/, "label taxonomy should have summary hook");
assertMatch(html, /id="labelTaxonomyList"/, "label taxonomy should have list hook");
assertMatch(app, /labelTaxonomySummary:\s*document\.querySelector\("#labelTaxonomySummary"\)/, "app should bind label taxonomy summary");
assertMatch(app, /function\s+labelTaxonomyRows\s*\(/, "app should derive label taxonomy rows from real packages/samples");
assertMatch(app, /function\s+renderLabelTaxonomy\s*\(/, "app should render minimal label taxonomy page");
assertMatch(app, /setModuleBadge\("module-label-taxonomy"/, "label taxonomy nav badge should be data-driven");

// Source contract: unified library must support primary/secondary/tertiary filtering, not one generic label only.
for (const id of ["sampleLibraryPrimaryFilter", "sampleLibrarySecondaryFilter", "sampleLibraryTertiaryFilter"]) {
  assert.ok(html.includes(`id="${id}"`), `unified sample library should include ${id}`);
  assert.ok(app.includes(`${id}: document.querySelector("#${id}")`), `app should bind ${id}`);
}
assertMatch(app, /sampleLibraryPrimaryFilter/, "app should render primary label filter");
assertMatch(app, /sampleLibrarySecondaryFilter/, "app should render secondary label filter");
assertMatch(app, /sampleLibraryTertiaryFilter/, "app should render tertiary label filter");
assertMatch(app, /params\.set\("primaryLabel"/, "unified sample API query should include primaryLabel");
assertMatch(app, /params\.set\("secondaryLabel"/, "unified sample API query should include secondaryLabel");
assertMatch(app, /params\.set\("tertiaryLabel"/, "unified sample API query should include tertiaryLabel");

// Source contract: core APIs and export gates stay approved-only/exportable-only.
assertMatch(server, /pathname === "\/api\/unified-samples"/, "server should expose unified samples API");
assertMatch(server, /pathname === "\/api\/image-assets"/, "server should expose image assets API");
assertMatch(server, /pathname === "\/api\/url-precheck"/, "server should expose URL precheck API");
assertMatch(server, /const exportableRecords = records\.filter\(\(record\) => record\.exportable === true\)/, "image formal export should filter exportable records only");
assertMatch(server, /approvedImageRecords\(store, req\)/, "image exports/library should use approved image records");
assertMatch(server, /textSampleRecords\(samplesStore, requestUrl\)/, "text exports/library should use text-samples formal records");

if (process.env.RUN_LIVE_DATA_CLOSURE_VERIFY === "1") {
  const port = Number(process.env.DATA_CLOSURE_VERIFY_PORT || 18884);
  const originals = new Map();
  for (const p of [tasksPath, statePath, textSamplesPath]) originals.set(p, fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null);
  const now = new Date().toISOString();
  const approvedKey = "approved/manual-uploads/2026-07-13/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png";
  const badRawUrl = "http://localhost:8787/raw/not-exportable.png";
  try {
    fs.mkdirSync(path.dirname(tasksPath), { recursive: true });
    fs.writeFileSync(tasksPath, JSON.stringify({ generatedAt: now, tasks: [
      {
        id: "task_loop_image", title: "闭环图片候选验收", status: "done", requirement: { themePackage: "loop-theme", themePackagePrimaryLabel: "闭环一级", themePackageSecondaryLabel: "闭环二级", themePackageTertiaryLabels: ["闭环三级"] },
        candidates: [
          { id: "img_loop_ok", title: "approved image", source: "direct_upload", provider: "fixture", pipelineStatus: "ready", reviewStatus: "approved", accessMode: "public", storageProvider: "r2", storageKey: approvedKey, hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", contentType: "image/png", bytes: 123, width: 10, height: 10, themePackagePrimaryLabel: "闭环一级", themePackageSecondaryLabel: "闭环二级", themePackageTertiaryLabels: ["闭环三级"], reviewedAt: now, poisonDetectionStatus: "queued" },
          { id: "img_loop_pending", title: "pending image", source: "direct_upload", pipelineStatus: "ready", reviewStatus: "pending", accessMode: "public", storageProvider: "r2", storageKey: "approved/manual-uploads/2026-07-13/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png", themePackagePrimaryLabel: "闭环一级", themePackageSecondaryLabel: "闭环二级", themePackageTertiaryLabels: ["闭环三级"] },
          { id: "img_loop_rejected", title: "rejected image", source: "direct_upload", pipelineStatus: "ready", reviewStatus: "rejected", accessMode: "rejected", originalUrl: badRawUrl, storageKey: "raw/not-exportable.png", themePackagePrimaryLabel: "闭环一级", themePackageSecondaryLabel: "闭环二级", themePackageTertiaryLabels: ["闭环三级"] }
        ],
        runs: [], createdAt: now, updatedAt: now
      }
    ] }, null, 2) + "\n");
    fs.writeFileSync(statePath, JSON.stringify({ generatedAt: now, imageHostUploads: [
      { id: "image_host_loop", originalName: "loop.png", storageProvider: "r2", storageKey: approvedKey, url: `https://img.bbetbw.com/${approvedKey}`, publicReadUrl: `https://img.bbetbw.com/${approvedKey}`, contentType: "image/png", bytes: 123, createdAt: now, review_result: "不通过", primary_label: "闭环一级", secondary_label: "闭环二级", tertiary_labels: "闭环三级" },
      { id: "image_host_bad", originalName: "raw.png", storageProvider: "local", storageKey: "raw/not-exportable.png", url: badRawUrl, publicReadUrl: badRawUrl, contentType: "image/png", bytes: 123, createdAt: now }
    ], uploads: [] }, null, 2) + "\n");
    fs.writeFileSync(textSamplesPath, JSON.stringify({ generatedAt: now, samples: [
      { id: "text_loop_ok", text: "闭环短文本 approved", normalizedText: "闭环短文本 approved", rawTextHash: "raw-loop", normalizedTextHash: "norm-loop", source: "manual_import", sourceDetail: "fixture", textType: "评论", themePackageId: "loop-text-theme", themePackageLabel: "闭环文本主题", primaryLabel: "闭环一级", secondaryLabel: "闭环二级", tertiaryLabels: ["闭环三级"], reviewStatus: "approved", createdAt: now, approvedAt: now, taskId: "text_task_loop", candidateId: "text_candidate_loop" },
      { id: "text_loop_ignored", text: "ignored text", normalizedText: "ignored text", rawTextHash: "raw-ignored", normalizedTextHash: "norm-ignored", source: "manual_import", textType: "评论", themePackageId: "loop-text-theme", themePackageLabel: "闭环文本主题", primaryLabel: "闭环一级", secondaryLabel: "闭环二级", tertiaryLabels: ["闭环三级"], reviewStatus: "ignored", createdAt: now, approvedAt: now }
    ] }, null, 2) + "\n");

    const child = spawn(process.execPath, [serverPath], { cwd: ROOT, env: { ...process.env, PORT: String(port), ACCESS_TOKEN: "", REMOTE_ACCESS_TOKEN: "" }, stdio: ["ignore", "pipe", "pipe"] });
    try {
      await waitForHealth(port, child);
      const unified = await requestJson(port, "GET", "/api/unified-samples?primaryLabel=%E9%97%AD%E7%8E%AF%E4%B8%80%E7%BA%A7&secondaryLabel=%E9%97%AD%E7%8E%AF%E4%BA%8C%E7%BA%A7&tertiaryLabel=%E9%97%AD%E7%8E%AF%E4%B8%89%E7%BA%A7");
      assert.equal(unified.imageTotal, 1, "unified library should include one approved image fixture");
      assert.equal(unified.textTotal, 1, "unified library should include one approved text fixture");
      assert.equal(unified.imageSamples.some((item) => item.candidateId === "img_loop_pending" || item.candidateId === "img_loop_rejected"), false, "pending/rejected image candidates should not enter unified library");
      assert.equal(unified.textSamples.some((item) => item.id === "text_loop_ignored"), false, "ignored text samples should not enter unified library");

      const assets = await requestJson(port, "GET", "/api/image-assets");
      assert.ok(assets.assets.some((item) => item.id === "image_host_loop" && item.assetStatus === "approved"), "local image upload fixture should appear in image assets as approved URL");
      assert.ok(assets.assets.some((item) => item.id === "image_host_bad" && item.exportable === false), "raw/localhost asset should be visible but not exportable");

      const exportJson = await requestJson(port, "GET", "/api/poison-test-urls?format=json");
      assert.equal(exportJson.count, 1, "formal image export should include only exportable approved image");
      assert.equal(exportJson.records[0].candidate_id, "img_loop_ok");
      assert.equal(exportJson.records.some((item) => item.candidate_id === "img_loop_pending" || item.candidate_id === "img_loop_rejected"), false, "pending/rejected image candidates should not export");
      assert.equal(exportJson.records.every((item) => item.exportable === true), true, "formal image export payload should be exportable-only");

      const textExport = await requestJson(port, "GET", "/api/text-samples/export?format=json&primaryLabel=%E9%97%AD%E7%8E%AF%E4%B8%80%E7%BA%A7");
      assert.equal(textExport.count, 1, "text export should include only approved formal text sample");
      assert.equal(textExport.records[0].sample_id, "text_loop_ok");
      assert.equal(textExport.records.some((item) => item.sample_id === "text_loop_ignored"), false, "ignored text should not export");

      const precheck = await requestJson(port, "POST", "/api/url-precheck", { urls: [badRawUrl] });
      assert.equal(precheck.results[0].exportable, false, "URL precheck failure should mark URL non-exportable");
    } finally {
      child.kill("SIGTERM");
      await new Promise((resolve) => child.once("exit", resolve));
    }
  } finally {
    for (const [p, content] of originals.entries()) {
      if (content === null) fs.rmSync(p, { force: true });
      else fs.writeFileSync(p, content);
    }
  }
}

console.log("OK data closure and label taxonomy contract verified");
