#!/usr/bin/env node
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rename, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(new URL("../server.js", import.meta.url)));
const dataDir = join(root, "data");
const storeFile = join(dataDir, "tasks.json");
const storageDir = join(dataDir, "storage");
const backupDir = await mkdtemp(join(tmpdir(), "image-pipeline-concurrency-"));
const backupStore = join(backupDir, "tasks.json");

const baseCandidate = (id, suffix) => ({
  id,
  source: "demo",
  provider: "fixture",
  title: `并发样本 ${suffix}`,
  sourcePage: "https://example.test/source",
  originalUrl: `https://example.test/${suffix}.jpg`,
  normalizedUrl: `https://example.test/${suffix}.jpg`,
  hash: `hash_${suffix}`,
  downloadKey: `fixture-${suffix}.jpg`,
  rawStorageKey: `raw/fixture-${suffix}.jpg`,
  storageKey: `raw/fixture-${suffix}.jpg`,
  storageProvider: "local",
  contentType: "image/jpeg",
  bytes: 4,
  width: 10,
  height: 10,
  accessMode: "internal",
  pipelineStatus: "ready",
  reviewStatus: "pending",
  sampleType: "black",
  category: "adult",
  themePackage: "adult-edge",
  validSample: false,
  validReason: "待标注"
});

const fixtureTask = {
  id: "task_concurrency_fixture",
  title: "并发写入保护验收",
  status: "pending_review",
  requirement: {
    topic: "并发写入保护验收",
    keywords: [],
    style: "",
    avoid: [],
    imageCount: 2,
    orientation: "any",
    modelJudgeEnabled: false,
    modelMinScore: 0,
    modelJudgePrompt: "",
    safetyModerationEnabled: false,
    safetyModerationModel: "",
    sources: ["demo"],
    themePackage: "adult-edge",
    sampleType: "black",
    reviewNote: ""
  },
  candidates: [baseCandidate("img_concurrency_a", "a"), baseCandidate("img_concurrency_b", "b")],
  runs: [{
    id: "run_concurrency_fixture",
    status: "pending_review",
    startedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
    requirementSnapshot: {},
    readyCount: 2,
    steps: []
  }],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

async function jsonFetch(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  assert.equal(response.ok, true, `${options.method || "GET"} ${url} failed: HTTP ${response.status} ${text}`);
  return body;
}

try {
  await cp(storeFile, backupStore);
  const originalStore = JSON.parse(await readFile(storeFile, "utf8"));
  const cleanedTasks = (originalStore.tasks || []).filter((task) => !String(task.id).startsWith("task_concurrency_fixture") && !String(task.title || "").startsWith("并发创建验收"));
  await writeFile(storeFile, `${JSON.stringify({ ...originalStore, tasks: [fixtureTask, ...cleanedTasks] }, null, 2)}\n`);
  await mkdir(join(storageDir, "raw"), { recursive: true });
  await writeFile(join(storageDir, "raw/fixture-a.jpg"), "test");
  await writeFile(join(storageDir, "raw/fixture-b.jpg"), "test");

  const baseUrl = process.env.VERIFY_BASE_URL || "http://127.0.0.1:8787";

  const createBodies = ["A", "B"].map((name) => ({
    requirement: {
      topic: `并发创建验收-${name}-${Date.now()}`,
      imageCount: 1,
      sources: ["demo"],
      themePackage: "adult-edge",
      modelJudgeEnabled: false,
      safetyModerationEnabled: false
    }
  }));
  const created = await Promise.all(createBodies.map((body) => jsonFetch(`${baseUrl}/api/tasks`, {
    method: "POST",
    body: JSON.stringify(body)
  })));
  const createdIds = created.map((item) => item.task.id);
  let taskList = await jsonFetch(`${baseUrl}/api/tasks`);
  const taskIds = new Set(taskList.tasks.map((task) => task.id));
  for (const id of createdIds) {
    assert.equal(taskIds.has(id), true, `concurrent task create lost ${id}`);
  }

  await Promise.all([
    jsonFetch(`${baseUrl}/api/tasks/${fixtureTask.id}/review`, {
      method: "POST",
      body: JSON.stringify({ candidateId: "img_concurrency_a", reviewStatus: "ignored" })
    }),
    jsonFetch(`${baseUrl}/api/tasks/${fixtureTask.id}/review`, {
      method: "POST",
      body: JSON.stringify({ candidateId: "img_concurrency_b", reviewStatus: "ignored" })
    })
  ]);
  const reviewedTask = await jsonFetch(`${baseUrl}/api/tasks/${fixtureTask.id}`);
  const statuses = Object.fromEntries(reviewedTask.task.candidates.map((candidate) => [candidate.id, candidate.reviewStatus]));
  assert.equal(statuses.img_concurrency_a, "ignored", "first concurrent review was lost");
  assert.equal(statuses.img_concurrency_b, "ignored", "second concurrent review was lost");

  const deleteTarget = createdIds[0];
  const reviewPromise = jsonFetch(`${baseUrl}/api/tasks/${fixtureTask.id}/review`, {
    method: "POST",
    body: JSON.stringify({ candidateId: "img_concurrency_a", reviewStatus: "pending" })
  });
  const deletePromise = jsonFetch(`${baseUrl}/api/tasks/${deleteTarget}`, { method: "DELETE" });
  await Promise.all([reviewPromise, deletePromise]);
  taskList = await jsonFetch(`${baseUrl}/api/tasks`);
  const afterDeleteIds = new Set(taskList.tasks.map((task) => task.id));
  assert.equal(afterDeleteIds.has(deleteTarget), false, "delete was lost after concurrent review");
  const afterDeleteReview = await jsonFetch(`${baseUrl}/api/tasks/${fixtureTask.id}`);
  const candidateA = afterDeleteReview.task.candidates.find((candidate) => candidate.id === "img_concurrency_a");
  assert.equal(candidateA.reviewStatus, "pending", "review was overwritten by concurrent delete");

  console.log("store concurrency live API verification OK");
} finally {
  await rename(backupStore, storeFile).catch(async () => {
    await cp(backupStore, storeFile);
  });
  await rm(backupDir, { recursive: true, force: true });
}
