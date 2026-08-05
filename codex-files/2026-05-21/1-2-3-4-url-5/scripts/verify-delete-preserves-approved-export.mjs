#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "delete-preserves-approved-export-"));
const appRoot = path.join(tempDir, "app");
const dataDir = path.join(appRoot, "data");
const port = 23877 + Math.floor(Math.random() * 1000);
const publicBase = `http://127.0.0.1:${port}`;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson(pathname, options = {}) {
  const response = await fetch(`${publicBase}${pathname}`, {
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

function approvedCandidate(id) {
  return {
    id,
    title: id,
    source: "manual",
    sourcePage: `https://example.test/page/${id}`,
    originalUrl: `https://example.test/raw/${id}.jpg`,
    normalizedUrl: `https://example.test/raw/${id}.jpg`,
    pipelineStatus: "ready",
    reviewStatus: "approved",
    hash: `hash-${id}`,
    rawStorageKey: `raw/${id}.jpg`,
    storageKey: `approved/${id}.jpg`,
    storageProvider: "local",
    accessMode: "public",
    transferUrl: `/storage/approved/${id}.jpg`,
    readUrl: `${publicBase}/storage/approved/${id}.jpg`,
    publicReadUrl: `${publicBase}/storage/approved/${id}.jpg`,
    signedReadUrl: null,
    expiresAt: null,
    contentType: "image/jpeg",
    bytes: 1234,
    width: 1000,
    height: 1200,
    reviewedAt: new Date().toISOString(),
    poisonDetectionStatus: "queued"
  };
}

function task(id, title, candidateId) {
  return {
    id,
    title,
    status: "done",
    requirement: { topic: title, themePackage: "privacy-invasion" },
    candidates: [approvedCandidate(candidateId)],
    runs: [{ id: `run_${id}`, status: "done", rawCount: 1, readyCount: 1, failedCount: 0, finishedAt: new Date().toISOString(), steps: [] }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function approvedIds(payload) {
  return (payload.images || []).map((record) => record.candidateId).sort();
}

function poisonIds(payload) {
  return (payload.records || []).map((record) => record.candidate_id).sort();
}

let server;
try {
  await mkdir(appRoot, { recursive: true });
  await writeFile(path.join(appRoot, "server.js"), await readFile(path.join(root, "server.js")));
  await mkdir(path.join(dataDir, "storage", "approved"), { recursive: true });

  server = spawn(process.execPath, ["server.js"], {
    cwd: appRoot,
    env: {
      ...process.env,
      PORT: String(port),
      STORAGE_PROVIDER: "local",
      PUBLIC_BASE_URL: publicBase,
      PUBLIC_READ_BASE_URL: publicBase,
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
    task("task_delete_keep_a", "Delete keep A", "img_delete_keep_a"),
    task("task_delete_keep_b", "Delete keep B", "img_delete_keep_b")
  ];
  await writeFile(storePath, `${JSON.stringify(store, null, 2)}\n`);

  assert.deepEqual(approvedIds(await requestJson("/api/approved-images")), ["img_delete_keep_a", "img_delete_keep_b"], "precondition: both approved samples export before deletion");
  assert.deepEqual(poisonIds(await requestJson("/api/poison-test-urls")), ["img_delete_keep_a", "img_delete_keep_b"], "precondition: both poison URLs export before deletion");

  const deletePayload = await requestJson("/api/tasks/task_delete_keep_a", { method: "DELETE" });
  assert.equal(deletePayload.deletedTaskId, "task_delete_keep_a", "delete should report deleted task id");
  assert.equal(deletePayload.preservedApprovedCount, 1, "delete should report preserved approved samples");

  const taskList = await requestJson("/api/tasks");
  assert.deepEqual(taskList.tasks.map((item) => item.id), ["task_delete_keep_b"], "deleted task should disappear from task list");

  const approvedAfterDelete = await requestJson("/api/approved-images");
  assert.deepEqual(approvedIds(approvedAfterDelete), ["img_delete_keep_a", "img_delete_keep_b"], "global approved export must retain approved samples from deleted tasks");

  const poisonAfterDelete = await requestJson("/api/poison-test-urls");
  assert.deepEqual(poisonIds(poisonAfterDelete), ["img_delete_keep_a", "img_delete_keep_b"], "global poison URL export must retain approved samples from deleted tasks");

  const persistedStore = JSON.parse(await readFile(storePath, "utf8"));
  const deletedTask = persistedStore.tasks.find((item) => item.id === "task_delete_keep_a");
  assert.ok(deletedTask?.deletedAt, "deleted task should be kept as a tombstone so approved sample metadata remains durable");

  console.log("delete preserves approved export contract OK");
} finally {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => server.once("exit", resolve));
  }
  await rm(tempDir, { recursive: true, force: true });
}
