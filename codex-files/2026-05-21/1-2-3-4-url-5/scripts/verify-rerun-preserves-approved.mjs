import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "image-rerun-preserve-"));
const appRoot = path.join(tempDir, "app");
const dataDir = path.join(appRoot, "data");
const port = 20877 + Math.floor(Math.random() * 1000);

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
  const payload = text ? JSON.parse(text) : {};
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${text}`);
  }
  return payload;
}

let server;
try {
  await mkdir(appRoot, { recursive: true });
  await copyFile(path.join(root, "server.js"), path.join(appRoot, "server.js"));
  await mkdir(path.join(dataDir, "storage", "approved"), { recursive: true });
  await writeFile(path.join(dataDir, "storage", "approved", "oldhash.jpg"), "old approved bytes");

  server = spawn(process.execPath, ["server.js"], {
    cwd: appRoot,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      STORAGE_PROVIDER: "local",
      PUBLIC_READ_BASE_URL: `http://127.0.0.1:${port}`,
      PUBLIC_BASE_URL: `http://127.0.0.1:${port}`,
      ACCESS_TOKEN: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`server exited early with code ${server.exitCode}`);
    }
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
    {
      id: "task_verify_rerun",
      title: "verify rerun preserves approved",
      status: "pending_review",
      requirement: {
        topic: "verify",
        keywords: [],
        style: "",
        avoid: [],
        imageCount: 1,
        orientation: "any",
        modelJudgeEnabled: false,
        modelMinScore: 0,
        modelJudgePrompt: "",
        safetyModerationEnabled: false,
        safetyModerationModel: "omni-moderation-latest",
        sources: ["demo"]
      },
      candidates: [
        {
          id: "img_oldhash",
          title: "old approved",
          source: "web",
          provider: "test",
          sourcePage: "https://example.com/old",
          originalUrl: "https://example.com/old.jpg",
          normalizedUrl: "https://example.com/old.jpg",
          pipelineStatus: "ready",
          reviewStatus: "approved",
          hash: "oldhash",
          rawStorageKey: "raw/oldhash.jpg",
          storageKey: "approved/oldhash.jpg",
          storageProvider: "local",
          accessMode: "public",
          readUrl: `http://127.0.0.1:${port}/storage/approved/oldhash.jpg`,
          publicReadUrl: `http://127.0.0.1:${port}/storage/approved/oldhash.jpg`,
          signedReadUrl: null,
          transferUrl: `http://127.0.0.1:${port}/storage/approved/oldhash.jpg`,
          contentType: "image/jpeg"
        }
      ],
      runs: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ];
  await writeFile(storePath, `${JSON.stringify(store, null, 2)}\n`);

  const before = await requestJson("/api/poison-test-urls?format=json");
  assert.equal(before.records.length, 1, "fixture starts with one approved URL");

  const rerun = await requestJson("/api/tasks/task_verify_rerun/run", {
    method: "POST",
    body: JSON.stringify({})
  });
  assert.equal(rerun.task.status, "pending_review");

  const after = await requestJson("/api/poison-test-urls?format=json");
  const approvedIds = after.records.map((record) => record.candidate_id);
  assert.ok(approvedIds.includes("img_oldhash"), "rerun must preserve previously approved candidate URL");
  assert.equal(after.records.length, 1, "new pending candidates must not enter approved URL dataset before review");

  console.log("OK rerun preserves previously approved URLs");
} finally {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
  }
  await rm(tempDir, { recursive: true, force: true });
}
