import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "phase1-p1-dedupe-weekly-"));
const appRoot = path.join(tempDir, "app");
const dataDir = path.join(appRoot, "data");
const port = 21877 + Math.floor(Math.random() * 1000);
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

function approvedCandidate(overrides) {
  return {
    id: overrides.id,
    title: overrides.title || overrides.id,
    source: overrides.source || "web",
    provider: "test",
    sourcePage: overrides.sourcePage || `https://example.com/page/${overrides.id}`,
    originalUrl: overrides.originalUrl || `https://example.com/original/${overrides.id}.jpg`,
    normalizedUrl: overrides.normalizedUrl || `https://example.com/original/${overrides.id}.jpg`,
    pipelineStatus: overrides.pipelineStatus || "ready",
    reviewStatus: overrides.reviewStatus || "approved",
    hash: overrides.hash,
    rawStorageKey: `raw/${overrides.id}.jpg`,
    storageKey: `approved/${overrides.id}.jpg`,
    storageProvider: "r2",
    accessMode: "public",
    transferUrl: `${r2Base}/approved/${overrides.id}.jpg`,
    readUrl: `${r2Base}/approved/${overrides.id}.jpg`,
    publicReadUrl: `${r2Base}/approved/${overrides.id}.jpg`,
    signedReadUrl: null,
    expiresAt: null,
    contentType: "image/jpeg",
    bytes: overrides.bytes || 1000,
    width: 1000,
    height: 1200,
    category: overrides.category || "adult",
    themePackage: overrides.themePackage || "adult-edge",
    sampleType: "black",
    validSample: true,
    validReason: "approved 黑样本，字段齐全，可导出",
    reviewedAt: overrides.reviewedAt,
    urlStatus: overrides.urlStatus || "ok",
    urlCheckedAt: overrides.urlCheckedAt || new Date().toISOString(),
    urlHttpStatus: overrides.urlHttpStatus || 200,
    urlError: overrides.urlError || "",
    duplicateOf: overrides.duplicateOf || undefined
  };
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
  const now = new Date().toISOString();
  const store = JSON.parse(await readFile(storePath, "utf8"));
  store.tasks = [
    {
      id: "task_p1_a",
      title: "P1 weekly stats A",
      status: "done",
      requirement: { topic: "adult", themePackage: "adult-edge" },
      candidates: [
        approvedCandidate({ id: "img_unique_a", hash: "hash-a", normalizedUrl: "https://src.example/a.jpg", source: "web", themePackage: "adult-edge", reviewedAt: now, urlStatus: "ok" }),
        approvedCandidate({ id: "img_dup_hash", hash: "hash-a", normalizedUrl: "https://src.example/a-copy.jpg", source: "pixiv", themePackage: "adult-edge", reviewedAt: now, duplicateOf: "img_unique_a", urlStatus: "ok" }),
        approvedCandidate({ id: "img_dup_url_first", hash: "hash-b", normalizedUrl: "https://src.example/same-url.jpg", source: "telegram", themePackage: "gambling", category: "gambling", reviewedAt: now, urlStatus: "failed", urlHttpStatus: 403, urlError: "blocked" }),
        approvedCandidate({ id: "img_dup_url_second", hash: "hash-c", normalizedUrl: "https://src.example/same-url.jpg", source: "telegram", themePackage: "gambling", category: "gambling", reviewedAt: now, duplicateOf: "img_dup_url_first", urlStatus: "ok" }),
        approvedCandidate({ id: "img_ignored", hash: "hash-ignored", normalizedUrl: "https://src.example/ignored.jpg", source: "web", themePackage: "adult-edge", reviewStatus: "ignored", validSample: false, reviewedAt: now })
      ],
      runs: [{ id: "run_a", duplicateCount: 2, rawCount: 5, readyCount: 5, failedCount: 0, finishedAt: now }],
      createdAt: now,
      updatedAt: now
    },
    {
      id: "task_p1_b",
      title: "P1 weekly stats B",
      status: "done",
      requirement: { topic: "scam", themePackage: "scam-traffic" },
      candidates: [
        approvedCandidate({ id: "img_unique_b", hash: "hash-d", normalizedUrl: "https://src.example/d.jpg", source: "web", themePackage: "scam-traffic", category: "scam", reviewedAt: now, urlStatus: "ok" })
      ],
      runs: [{ id: "run_b", duplicateCount: 0, rawCount: 1, readyCount: 1, failedCount: 0, finishedAt: now }],
      createdAt: now,
      updatedAt: now
    }
  ];
  await writeFile(storePath, `${JSON.stringify(store, null, 2)}\n`);

  const approved = await requestJson("/api/approved-images");
  const approvedIds = approved.images.map((image) => image.candidateId);
  assert.deepEqual(
    approvedIds.sort(),
    ["img_dup_url_first", "img_unique_a", "img_unique_b"].sort(),
    "approved-images must dedupe approved exports by hash or normalizedUrl before returning records"
  );
  assert.equal(approved.images.some((image) => image.candidateId === "img_dup_hash"), false, "hash duplicate must be removed from approved export");
  assert.equal(approved.images.some((image) => image.candidateId === "img_dup_url_second"), false, "normalizedUrl duplicate must be removed from approved export");

  const poison = await requestJson("/api/poison-test-urls?format=json");
  assert.equal(poison.count, 3, "poison dataset count should be deduped approved count");
  assert.equal(new Set(poison.records.map((record) => record.hash)).size, 3, "poison export should not repeat hash keys");
  assert.equal(new Set(poison.records.map((record) => record.normalized_url)).size, 3, "poison export should not repeat normalized URLs");

  const stats = await requestJson("/api/weekly-package-stats");
  assert.equal(stats.weeklyTarget, 150, "weekly target should be 150");
  assert.equal(stats.exportableCount, 3, "weekly exportable count should use deduped approved records");
  assert.equal(stats.currentExportable, 3, "currentExportable alias should be present");
  assert.equal(stats.duplicateCount, 2, "duplicate count should include hash and normalizedUrl duplicate records");
  assert.equal(stats.totalCandidateCount, 6, "total candidate count should include all sample candidates");
  assert.ok(stats.duplicateRate > 0.3 && stats.duplicateRate < 0.34, "duplicate rate should be duplicateCount / totalCandidateCount");
  assert.ok(stats.accessibleRate > 0.6 && stats.accessibleRate < 0.7, "accessible rate should be ok export URLs / deduped exportable records");
  assert.equal(stats.themePackages.find((item) => item.id === "adult-edge")?.exportableCount, 1, "theme package stats should use deduped export count");
  assert.equal(stats.themePackages.find((item) => item.id === "gambling")?.exportableCount, 1, "theme package stats should include gambling deduped export count");
  assert.equal(stats.sources.find((item) => item.source === "web")?.approvedCount, 2, "source stats should include approved attempts before export dedupe");
  assert.ok(stats.sources.find((item) => item.source === "web")?.passRate > 0.6, "source pass rate should be approved / total by source");

  const task = await requestJson("/api/tasks/task_p1_a");
  const hashDuplicate = task.task.candidates.find((candidate) => candidate.id === "img_dup_hash");
  const urlDuplicate = task.task.candidates.find((candidate) => candidate.id === "img_dup_url_second");
  assert.equal(hashDuplicate.duplicateOf, "img_unique_a", "response should preserve duplicateOf for hash duplicates");
  assert.equal(urlDuplicate.duplicateOf, "img_dup_url_first", "response should preserve duplicateOf for normalizedUrl duplicates");

  console.log("phase1 P1 dedupe and weekly package stats contracts OK");
} finally {
  if (server && server.exitCode === null) server.kill("SIGTERM");
  await rm(tempDir, { recursive: true, force: true });
}
