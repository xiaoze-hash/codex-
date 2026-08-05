import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "poison-export-public-only-"));
const appRoot = path.join(tempDir, "app");
const dataDir = path.join(appRoot, "data");
const port = 20877 + Math.floor(Math.random() * 1000);
const r2Base = "https://img.bbetbw.com";
const highEntropyKey = "approved/12/34/abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdef.jpg";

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

function assertFormalUrl(record) {
  assert.match(record.url, /^https:\/\/img\.bbetbw\.com\/approved\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{48}\.[a-z0-9]{2,5}$/i, "exported URL must be fixed-domain high-entropy approved/ R2 URL");
  assert.doesNotMatch(record.url, /localhost|127\.0\.0\.1|\/storage\/|\/raw\/|\/rejected\//i, "exported URL must not contain local/raw/rejected/storage URL");
  assert.equal(record.exportable, true, "record should expose exportable=true for formal vendor datasets");
  assert.equal(record.url_status, "pass", "record should carry persisted URL preflight pass status");
}

let server;
try {
  await mkdir(appRoot, { recursive: true });
  await copyFile(path.join(root, "server.js"), path.join(appRoot, "server.js"));
  await mkdir(path.join(dataDir, "storage", "approved"), { recursive: true });
  await writeFile(path.join(dataDir, "storage", "approved", "local-ok.jpg"), "local bytes");

  server = spawn(process.execPath, ["server.js"], {
    cwd: appRoot,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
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
  const now = new Date().toISOString();
  store.tasks = [
    {
      id: "task_verify_export",
      title: "verify poison export public only",
      status: "pending_review",
      requirement: { topic: "verify" },
      candidates: [
        {
          id: "img_r2_ok",
          title: "r2 approved",
          source: "web",
          provider: "test",
          sourcePage: "https://example.com/r2",
          originalUrl: "https://example.com/r2.jpg",
          normalizedUrl: "https://example.com/r2.jpg",
          pipelineStatus: "ready",
          reviewStatus: "approved",
          hash: "r2ok",
          rawStorageKey: "raw/r2-ok.jpg",
          storageKey: highEntropyKey,
          storageProvider: "r2",
          accessMode: "public",
          transferUrl: `${r2Base}/${highEntropyKey}`,
          readUrl: `${r2Base}/${highEntropyKey}`,
          publicReadUrl: `${r2Base}/${highEntropyKey}`,
          signedReadUrl: null,
          expiresAt: null,
          contentType: "image/jpeg",
          reviewedAt: now,
          urlPreflight: {
            status: "pass",
            exportable: true,
            url: `${r2Base}/${highEntropyKey}`,
            checkedAt: now,
            javaUa: { status: 200 },
            failReasons: []
          }
        },
        {
          id: "img_local_bad",
          title: "legacy local approved",
          source: "web",
          provider: "test",
          sourcePage: "https://example.com/local",
          originalUrl: "https://example.com/local.jpg",
          normalizedUrl: "https://example.com/local.jpg",
          pipelineStatus: "ready",
          reviewStatus: "approved",
          hash: "localbad",
          rawStorageKey: "raw/local-bad.jpg",
          storageKey: "approved/local-ok.jpg",
          storageProvider: "local",
          accessMode: "public",
          transferUrl: "/storage/approved/local-ok.jpg",
          readUrl: `http://127.0.0.1:${port}/storage/approved/local-ok.jpg`,
          publicReadUrl: `http://localhost:${port}/storage/approved/local-ok.jpg`,
          signedReadUrl: null,
          expiresAt: null,
          contentType: "image/jpeg",
          reviewedAt: now
        },
        {
          id: "img_raw_bad",
          title: "raw r2 approved should not export",
          source: "web",
          provider: "test",
          sourcePage: "https://example.com/raw",
          originalUrl: "https://example.com/raw.jpg",
          normalizedUrl: "https://example.com/raw.jpg",
          pipelineStatus: "ready",
          reviewStatus: "approved",
          hash: "rawbad",
          rawStorageKey: "raw/raw-bad.jpg",
          storageKey: "raw/raw-bad.jpg",
          storageProvider: "r2",
          accessMode: "internal",
          transferUrl: `${r2Base}/raw/raw-bad.jpg`,
          readUrl: null,
          publicReadUrl: null,
          signedReadUrl: null,
          expiresAt: null,
          contentType: "image/jpeg",
          reviewedAt: now
        },
        {
          id: "img_rejected_bad",
          title: "rejected stale public url should not export",
          source: "web",
          provider: "test",
          sourcePage: "https://example.com/rejected",
          originalUrl: "https://example.com/rejected.jpg",
          normalizedUrl: "https://example.com/rejected.jpg",
          pipelineStatus: "ready",
          reviewStatus: "rejected",
          hash: "rejectedbad",
          rawStorageKey: "raw/rejected-bad.jpg",
          storageKey: "rejected/rejected-bad.jpg",
          storageProvider: "r2",
          accessMode: "rejected",
          transferUrl: `${r2Base}/rejected/rejected-bad.jpg`,
          readUrl: `${r2Base}/rejected/rejected-bad.jpg`,
          publicReadUrl: `${r2Base}/rejected/rejected-bad.jpg`,
          signedReadUrl: null,
          expiresAt: null,
          contentType: "image/jpeg",
          reviewedAt: now
        }
      ],
      runs: [],
      createdAt: now,
      updatedAt: now
    }
  ];
  await writeFile(storePath, `${JSON.stringify(store, null, 2)}\n`);

  const poison = await requestJson("/api/poison-test-urls?format=json");
  assert.equal(Array.isArray(poison.records), true);
  assert.equal(poison.records.length, 1, "formal poison export must include only public R2 approved/ records");
  assert.equal(poison.records[0].candidate_id, "img_r2_ok");
  assertFormalUrl(poison.records[0]);

  const approved = await requestJson("/api/approved-images");
  const approvedIds = approved.images.map((image) => image.candidateId);
  assert.deepEqual(approvedIds, ["img_r2_ok", "img_local_bad", "img_raw_bad"], "approved-images preserves the audited approved inventory even when a URL is not supplier-exportable");

  console.log("OK poison export includes only public approved R2 URLs");
} finally {
  if (server && server.exitCode === null) server.kill("SIGTERM");
  await rm(tempDir, { recursive: true, force: true });
}
