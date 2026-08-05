import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "image-review-reject-"));
const appRoot = path.join(tempDir, "app");
const dataDir = path.join(appRoot, "data");
const port = 19877 + Math.floor(Math.random() * 1000);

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
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${text}`);
  }
  return payload;
}

let server;
try {
  await mkdir(appRoot, { recursive: true });
  await copyFile(path.join(root, "server.js"), path.join(appRoot, "server.js"));
  await mkdir(path.join(dataDir, "storage", "raw"), { recursive: true });
  await writeFile(path.join(dataDir, "storage", "raw", "abc123.jpg"), "fake image bytes");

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
      id: "task_verify_reject",
      title: "verify reject hides urls",
      status: "pending_review",
      requirement: { topic: "verify" },
      candidates: [
        {
          id: "img_reject_me",
          title: "reject me",
          source: "web",
          provider: "test",
          sourcePage: "https://example.com/source",
          originalUrl: "https://example.com/original.jpg",
          normalizedUrl: "https://example.com/original.jpg",
          pipelineStatus: "ready",
          reviewStatus: "pending",
          hash: "abc123",
          downloadKey: "abc123.jpg",
          rawStorageKey: "raw/abc123.jpg",
          storageKey: "raw/abc123.jpg",
          storageProvider: "local",
          accessMode: "internal",
          transferUrl: "/storage/raw/abc123.jpg",
          readUrl: null,
          publicReadUrl: null,
          signedReadUrl: null,
          expiresAt: null,
          contentType: "image/jpeg"
        }
      ],
      runs: [
        {
          id: "run_verify",
          status: "pending_review",
          steps: [{ key: "human_review", label: "人工复核", status: "waiting", detail: "等待人工复核" }]
        }
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ];
  await writeFile(storePath, `${JSON.stringify(store, null, 2)}\n`);

  const rejected = await requestJson("/api/tasks/task_verify_reject/review", {
    method: "POST",
    body: JSON.stringify({ candidateIds: ["img_reject_me"], reviewStatus: "rejected" })
  });
  const rejectedCandidate = rejected.task.candidates.find((candidate) => candidate.id === "img_reject_me");
  assert.equal(rejectedCandidate.reviewStatus, "rejected");
  assert.equal(rejectedCandidate.accessMode, "rejected");
  assert.equal(rejectedCandidate.transferUrl, "", "reject should not generate/return transferUrl");
  assert.equal(rejectedCandidate.readUrl, null);
  assert.equal(rejectedCandidate.publicReadUrl, undefined);
  assert.equal(rejectedCandidate.signedReadUrl, null);
  assert.equal(rejectedCandidate.storageKey, "raw/abc123.jpg", "reject should keep raw object, not copy to rejected/ URL object");

  const fetched = await requestJson("/api/tasks/task_verify_reject");
  const fetchedCandidate = fetched.task.candidates.find((candidate) => candidate.id === "img_reject_me");
  assert.equal(fetchedCandidate.transferUrl, "", "task response must sanitize rejected transferUrl");
  assert.equal(fetchedCandidate.publicReadUrl, undefined, "task response must not expose publicReadUrl for rejected candidates");

  const approvedImages = await requestJson("/api/approved-images");
  assert.equal(approvedImages.images.length, 0, "rejected image must not enter frontend/approved image collection");

  const poison = await requestJson("/api/poison-test-urls?format=json");
  assert.equal(Array.isArray(poison.records), true);
  assert.equal(poison.records.length, 0, "rejected image must not be converted into detection URL dataset");

  console.log("OK rejected review hides images and does not generate URLs");
} finally {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
  }
  await rm(tempDir, { recursive: true, force: true });
}
