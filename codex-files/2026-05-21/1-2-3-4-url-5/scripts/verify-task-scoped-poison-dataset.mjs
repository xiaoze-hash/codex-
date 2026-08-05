import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "task-scoped-poison-dataset-"));
const appRoot = path.join(tempDir, "app");
const dataDir = path.join(appRoot, "data");
const port = 22877 + Math.floor(Math.random() * 1000);
const r2Base = "https://example.invalid";

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson(pathname, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {})
    }
  });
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
  const reviewStatus = overrides.reviewStatus || "approved";
  const exportable = reviewStatus === "approved";
  return {
    id,
    title: overrides.title || id,
    source: overrides.source || "web",
    provider: "task-scope-test",
    sourcePage: `https://example.com/page/${id}`,
    originalUrl: `https://example.com/original/${id}.jpg`,
    normalizedUrl: `https://example.com/original/${id}.jpg`,
    pipelineStatus: overrides.pipelineStatus || "ready",
    reviewStatus,
    hash: overrides.hash || `hash-${id}`,
    rawStorageKey: `raw/${id}.jpg`,
    storageKey: exportable ? `approved/${id}.jpg` : `raw/${id}.jpg`,
    storageProvider: "r2",
    accessMode: exportable ? "public" : "internal",
    transferUrl: exportable ? `${r2Base}/approved/${id}.jpg` : `${r2Base}/raw/${id}.jpg`,
    readUrl: exportable ? `${r2Base}/approved/${id}.jpg` : null,
    publicReadUrl: exportable ? `${r2Base}/approved/${id}.jpg` : undefined,
    signedReadUrl: null,
    expiresAt: null,
    contentType: "image/jpeg",
    bytes: 1000,
    width: 1000,
    height: 1200,
    category: overrides.category || "adult",
    themePackage: overrides.themePackage || "adult-edge",
    sampleType: "black",
    validSample: exportable,
    validReason: exportable ? "approved 黑样本，字段齐全，可导出" : `样本状态不导出：${reviewStatus}`,
    reviewedAt: new Date().toISOString(),
    urlPreflight: {
      status: "pass",
      exportable: true,
      url: exportable ? `${r2Base}/approved/${id}.jpg` : "",
      checkedAt: new Date().toISOString(),
      javaUa: { status: 200 },
      failReasons: []
    },
    urlStatus: "ok",
    urlHttpStatus: 200
  };
}

function task(id, title, approvedId, hiddenPrefix, themePackage = "adult-edge") {
  return {
    id,
    title,
    status: "done",
    requirement: { topic: title, themePackage },
    candidates: [
      candidate({ id: approvedId, themePackage }),
      candidate({ id: `${hiddenPrefix}_ignored`, reviewStatus: "ignored", themePackage }),
      candidate({ id: `${hiddenPrefix}_skipped`, reviewStatus: "skipped", themePackage }),
      candidate({ id: `${hiddenPrefix}_rejected`, reviewStatus: "rejected", themePackage })
    ],
    runs: [{ id: `run_${id}`, rawCount: 4, readyCount: 4, failedCount: 0, finishedAt: new Date().toISOString() }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function idsFromPoison(payload) {
  return (payload.records || []).map((record) => record.candidate_id).sort();
}

function idsFromApproved(payload) {
  return (payload.images || []).map((record) => record.candidateId).sort();
}

let server;
try {
  await mkdir(appRoot, { recursive: true });
  await copyFile(path.join(root, "server.js"), path.join(appRoot, "server.js"));
  await mkdir(path.join(dataDir, "storage", "approved"), { recursive: true });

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
    task("task_scope_a", "Task scoped dataset A", "img_scope_a_approved", "img_scope_a"),
    task("task_scope_b", "Task scoped dataset B", "img_scope_b_approved", "img_scope_b", "scam-traffic")
  ];
  await writeFile(storePath, `${JSON.stringify(store, null, 2)}\n`);

  const globalPoison = await requestJson("/api/poison-test-urls");
  assert.deepEqual(idsFromPoison(globalPoison), ["img_scope_a_approved", "img_scope_b_approved"], "global poison export should contain approved samples from A+B only");

  const taskAPoison = await requestJson("/api/poison-test-urls?taskId=task_scope_a");
  assert.deepEqual(idsFromPoison(taskAPoison), ["img_scope_a_approved"], "task A poison export must not include task B or ignored/skipped/rejected samples");
  assert.equal(taskAPoison.filters?.taskId, "task_scope_a", "poison export should echo taskId filter");

  const taskBPoison = await requestJson("/api/poison-test-urls?taskId=task_scope_b");
  assert.deepEqual(idsFromPoison(taskBPoison), ["img_scope_b_approved"], "task B poison export must not include task A or ignored/skipped/rejected samples");

  const taskAApproved = await requestJson("/api/approved-images?taskId=task_scope_a");
  assert.deepEqual(idsFromApproved(taskAApproved), ["img_scope_a_approved", "img_scope_b_approved"], "approved-images is the global approved sample inventory; task scoping applies to supplier export, not storage inventory");

  const taskBApproved = await requestJson("/api/approved-images?taskId=task_scope_b");
  assert.deepEqual(idsFromApproved(taskBApproved), ["img_scope_a_approved", "img_scope_b_approved"], "approved-images remains global regardless of poison export scope");

  // weekly-package-stats was retired; poison count is the exportable source of truth.

  const hiddenIds = [
    "img_scope_a_ignored",
    "img_scope_a_skipped",
    "img_scope_a_rejected",
    "img_scope_b_ignored",
    "img_scope_b_skipped",
    "img_scope_b_rejected"
  ];
  assert.equal(hiddenIds.some((id) => idsFromPoison(globalPoison).includes(id)), false, "ignored/skipped/rejected samples must not appear in global poison export");

  const deletePayload = await requestJson("/api/tasks/task_scope_a", { method: "DELETE" });
  assert.equal(deletePayload.deletedTaskId, "task_scope_a", "delete should report task A id");

  const globalAfterDelete = await requestJson("/api/poison-test-urls");
  assert.deepEqual(idsFromPoison(globalAfterDelete), ["img_scope_a_approved", "img_scope_b_approved"], "deleting a task preserves its approved formal samples and supplier export eligibility");

  const approvedAfterDelete = await requestJson("/api/approved-images");
  assert.deepEqual(idsFromApproved(approvedAfterDelete), ["img_scope_a_approved", "img_scope_b_approved"], "deleting a task preserves approved sample inventory");

  const app = await readFile(path.join(root, "public/app.js"), "utf8");
  const html = await readFile(path.join(root, "public/index.html"), "utf8");
  assert.match(app, /datasetScope/, "UI state should track dataset scope");
  assert.match(html, /当前任务数据集/, "UI should offer current-task dataset mode");
  assert.match(html, /全局数据集/, "UI should offer global dataset mode");
  assert.match(app, /taskId/, "UI export URL builder should append taskId in current-task mode");

  console.log("task-scoped poison dataset API/UI contracts OK");
} finally {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => server.once("exit", resolve));
  }
  await rm(tempDir, { recursive: true, force: true });
}
