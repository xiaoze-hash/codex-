import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "multi-source-matrix-"));
const appRoot = path.join(tempDir, "app");
const dataDir = path.join(appRoot, "data");
const port = 24700 + Math.floor(Math.random() * 1000);
const r2Base = "https://img.bbetbw.com";

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson(pathname) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`);
  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text}`);
  return payload;
}

function candidate(overrides) {
  const id = overrides.id;
  const reviewStatus = overrides.reviewStatus || "pending";
  const ready = overrides.pipelineStatus || "ready";
  const exportable = reviewStatus === "approved" && ready === "ready";
  return {
    id,
    title: overrides.title || id,
    source: overrides.source || "web",
    provider: overrides.provider || `${overrides.source || "web"}-provider`,
    sourcePage: `https://example.com/page/${id}`,
    originalUrl: `https://example.com/original/${id}.jpg`,
    normalizedUrl: `https://example.com/original/${id}.jpg`,
    pipelineStatus: ready,
    reviewStatus,
    hash: overrides.hash || `hash-${id}`,
    rawStorageKey: `raw/${id}.jpg`,
    storageKey: exportable ? `approved/2026/06/${id}.jpg` : `raw/${id}.jpg`,
    storageProvider: "r2",
    accessMode: exportable ? "public" : "internal",
    transferUrl: exportable ? `${r2Base}/approved/2026/06/${id}.jpg` : null,
    readUrl: exportable ? `${r2Base}/approved/2026/06/${id}.jpg` : null,
    publicReadUrl: exportable ? `${r2Base}/approved/2026/06/${id}.jpg` : null,
    contentType: "image/jpeg",
    bytes: 1200,
    width: 1000,
    height: 1200,
    category: overrides.category || "adult_ads",
    themePackage: overrides.themePackage || "adult-ads",
    sampleType: "black",
    validSample: exportable,
    validReason: exportable ? "approved 黑样本，字段齐全，可导出" : "待标注或不可导出",
    urlStatus: exportable ? (overrides.urlStatus || "ok") : "unchecked",
    urlHttpStatus: exportable ? (overrides.urlHttpStatus || 200) : ""
  };
}

function task(id, title, candidates, requirement = {}) {
  return {
    id,
    title,
    status: "done",
    requirement: {
      topic: title,
      themePackage: "adult-ads",
      sampleType: "black",
      sources: [...new Set(candidates.map((item) => item.source))],
      ...requirement
    },
    candidates,
    runs: [{ id: `run_${id}`, rawCount: candidates.length, readyCount: candidates.filter((item) => item.pipelineStatus === "ready").length, failedCount: candidates.filter((item) => item.pipelineStatus === "failed").length, finishedAt: new Date().toISOString() }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

let server;
try {
  await mkdir(appRoot, { recursive: true });
  await copyFile(path.join(root, "server.js"), path.join(appRoot, "server.js"));
  await mkdir(path.join(appRoot, "public"), { recursive: true });
  await copyFile(path.join(root, "public", "index.html"), path.join(appRoot, "public", "index.html"));
  await copyFile(path.join(root, "public", "app.js"), path.join(appRoot, "public", "app.js"));
  await copyFile(path.join(root, "public", "styles.css"), path.join(appRoot, "public", "styles.css"));
  await mkdir(dataDir, { recursive: true });

  server = spawn(process.execPath, ["server.js"], {
    cwd: appRoot,
    env: {
      ...process.env,
      PORT: String(port),
      STORAGE_PROVIDER: "r2",
      R2_PUBLIC_BASE_URL: r2Base,
      R2_ACCOUNT_ID: "dummy",
      R2_ACCESS_KEY_ID: "dummy",
      R2_SECRET_ACCESS_KEY: "dummy",
      R2_BUCKET: "dummy",
      PUBLIC_READ_BASE_URL: r2Base,
      PUBLIC_BASE_URL: `http://127.0.0.1:${port}`,
      ACCESS_TOKEN: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`server exited early with code ${server.exitCode}`);
    try {
      const health = await requestJson("/api/health");
      if (health.ok) {
        ready = true;
        break;
      }
    } catch {
      await wait(100);
    }
  }
  assert.equal(ready, true, "server should become ready");

  const storePath = path.join(dataDir, "tasks.json");
  const store = JSON.parse(await readFile(storePath, "utf8"));
  store.tasks = [
    task("task_matrix_a", "成人广告样本 A", [
      candidate({ id: "web_approved_1", source: "web", provider: "duckduckgo-images", reviewStatus: "approved", themePackage: "adult-ads", urlStatus: "ok" }),
      candidate({ id: "web_pending_1", source: "web", provider: "duckduckgo-images", reviewStatus: "pending", themePackage: "adult-ads" }),
      candidate({ id: "telegram_approved_1", source: "telegram", provider: "telegram-public-channel", reviewStatus: "approved", themePackage: "adult-ads", urlStatus: "failed", urlHttpStatus: 404 }),
      candidate({ id: "telegram_failed_1", source: "telegram", provider: "telegram-public-channel", pipelineStatus: "failed", reviewStatus: "pending", themePackage: "adult-ads" })
    ]),
    task("task_matrix_b", "赌博样本 B", [
      candidate({ id: "reddit_approved_1", source: "reddit", provider: "reddit-public", reviewStatus: "approved", themePackage: "gambling", category: "gambling", urlStatus: "ok" }),
      candidate({ id: "reddit_ignored_1", source: "reddit", provider: "reddit-public", reviewStatus: "ignored", themePackage: "gambling", category: "gambling" }),
      candidate({ id: "bing_ready_1", source: "web", provider: "bing-images", reviewStatus: "approved", themePackage: "gambling", category: "gambling", urlStatus: "ok" })
    ], { themePackage: "gambling" })
  ];
  await writeFile(storePath, `${JSON.stringify(store, null, 2)}\n`);

  const globalMatrix = await requestJson("/api/source-matrix");
  assert.equal(globalMatrix.total.candidateCount, 7, "global matrix should count all candidates");
  assert.equal(globalMatrix.total.approvedCount, 4, "global matrix should count approved candidates");
  assert.equal(globalMatrix.total.exportableCount, 4, "global matrix should count exportable candidates");
  assert.equal(globalMatrix.total.accessibleCount, 3, "global matrix should count accessible exportable candidates");
  assert.ok(Array.isArray(globalMatrix.sources), "matrix should expose source rows");
  assert.ok(Array.isArray(globalMatrix.providers), "matrix should expose provider rows");
  assert.ok(Array.isArray(globalMatrix.themePackages), "matrix should expose theme-package rows");
  assert.ok(globalMatrix.metrics.includes("candidateCount"), "matrix should advertise metric keys");

  const web = globalMatrix.sources.find((item) => item.source === "web");
  assert.equal(web.label, "全网抓取", "source rows should include display label");
  assert.equal(web.candidateCount, 3);
  assert.equal(web.approvedCount, 2);
  assert.equal(web.exportableCount, 2);
  assert.equal(web.accessibleCount, 2);
  assert.equal(web.readyCount, 3);
  assert.equal(web.failedCount, 0);
  assert.equal(web.pendingCount, 1);
  assert.equal(web.ignoredCount, 0);
  assert.equal(web.passRate, 2 / 3);
  assert.equal(web.exportableRate, 2 / 3);
  assert.equal(web.accessibleRate, 1);
  assert.ok(web.providers.includes("bing-images"));
  assert.ok(web.providers.includes("duckduckgo-images"));

  const telegram = globalMatrix.sources.find((item) => item.source === "telegram");
  assert.equal(telegram.candidateCount, 2);
  assert.equal(telegram.approvedCount, 1);
  assert.equal(telegram.exportableCount, 1);
  assert.equal(telegram.accessibleCount, 0);
  assert.equal(telegram.failedCount, 1);
  assert.equal(telegram.accessibleRate, 0);

  const duck = globalMatrix.providers.find((item) => item.provider === "duckduckgo-images");
  assert.equal(duck.source, "web");
  assert.equal(duck.candidateCount, 2);
  assert.equal(duck.approvedCount, 1);

  const taskScoped = await requestJson("/api/source-matrix?taskId=task_matrix_a");
  assert.equal(taskScoped.total.candidateCount, 4);
  assert.equal(taskScoped.sources.length, 2);
  assert.ok(taskScoped.sources.every((row) => ["web", "telegram"].includes(row.source)), "task filter should exclude other sources");

  const themeScoped = await requestJson("/api/source-matrix?themePackage=gambling");
  assert.equal(themeScoped.total.candidateCount, 3);
  assert.deepEqual(themeScoped.themePackages.map((row) => row.themePackage), ["gambling"]);

  const app = await readFile(path.join(root, "public", "app.js"), "utf8");
  const html = await readFile(path.join(root, "public", "index.html"), "utf8");
  assert.match(html, /sourceMatrixBody/, "UI should include source matrix body element");
  assert.match(html, /多源采集矩阵/, "UI should include source matrix title");
  assert.match(app, /loadSourceMatrix/, "UI should load the source matrix API");
  assert.match(app, /renderSourceMatrix/, "UI should render the source matrix");
  assert.match(app, /\/api\/source-matrix/, "UI should call /api/source-matrix");

  console.log("multi-source matrix API/UI contracts OK");
} finally {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => server.once("exit", resolve));
  }
  await rm(tempDir, { recursive: true, force: true });
}
