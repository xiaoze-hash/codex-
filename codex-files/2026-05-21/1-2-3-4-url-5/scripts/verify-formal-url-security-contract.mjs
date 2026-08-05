import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "formal-url-security-"));
const port = 21877 + Math.floor(Math.random() * 1000);
const highEntropyUrlPattern = /^https:\/\/img\.bbetbw\.com\/approved\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{48}\.(jpg|jpeg|png|webp|gif)$/;
const highEntropyKey = "approved/ab/cd/0123456789abcdef0123456789abcdef0123456789abcdef.jpg";
const highEntropyUrl = `https://img.bbetbw.com/${highEntropyKey}`;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(pathname, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, options);
  const text = await response.text();
  return { response, text };
}

async function requestJson(pathname, options = {}) {
  const { response, text } = await request(pathname, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {})
    }
  });
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text}`);
  return { response, payload };
}

let server;
try {
  const dataDir = path.join(tempDir, "data");
  await mkdir(dataDir, { recursive: true });
  const now = new Date().toISOString();
  await writeFile(path.join(dataDir, "tasks.json"), `${JSON.stringify({
    tasks: [
      {
        id: "task_formal_security",
        title: "formal security fixture",
        status: "pending_review",
        requirement: { topic: "security", themePackage: "adult-edge" },
        candidates: [
          {
            id: "candidate_secure",
            title: "secure approved",
            source: "manual",
            provider: "fixture",
            originalUrl: "https://source.example/secure.jpg",
            normalizedUrl: "https://source.example/secure.jpg",
            pipelineStatus: "ready",
            reviewStatus: "approved",
            sampleType: "black",
            category: "adult",
            themePackage: "adult-edge",
            hash: "securehash",
            rawStorageKey: "raw/source.jpg",
            storageKey: highEntropyKey,
            approvedStorageKey: highEntropyKey,
            storageProvider: "r2",
            accessMode: "public",
            publicReadUrl: highEntropyUrl,
            readUrl: highEntropyUrl,
            transferUrl: highEntropyUrl,
            contentType: "image/jpeg",
            reviewedAt: now,
            urlPreflight: {
              status: "pass",
              exportable: true,
              url: highEntropyUrl,
              checkedAt: now,
              checks: { javaUa: true, mime: true, magic: true, mimeMatchesMagic: true },
              javaUa: { ok: true, status: 200 }
            }
          },
          {
            id: "candidate_raw_public",
            title: "raw must not export",
            source: "manual",
            provider: "fixture",
            originalUrl: "https://source.example/raw.jpg",
            normalizedUrl: "https://source.example/raw.jpg",
            pipelineStatus: "ready",
            reviewStatus: "pending",
            sampleType: "black",
            category: "adult",
            themePackage: "adult-edge",
            hash: "rawhash",
            rawStorageKey: "raw/source-raw.jpg",
            storageKey: "raw/source-raw.jpg",
            storageProvider: "r2",
            accessMode: "internal",
            publicReadUrl: null,
            readUrl: null,
            transferUrl: "https://img.bbetbw.com/raw/source-raw.jpg",
            contentType: "image/jpeg"
          }
        ],
        runs: [],
        createdAt: now,
        updatedAt: now
      }
    ]
  }, null, 2)}\n`);

  server = spawn(process.execPath, [path.join(root, "server.js")], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      STORAGE_PROVIDER: "r2",
      R2_PUBLIC_BASE_URL: "https://img.bbetbw.com",
      PUBLIC_READ_BASE_URL: "https://img.bbetbw.com",
      PUBLIC_BASE_URL: `http://127.0.0.1:${port}`,
      ACCESS_TOKEN: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`server exited early with code ${server.exitCode}`);
    try {
      const { payload } = await requestJson("/healthz");
      if (payload.ok) {
        ready = true;
        break;
      }
    } catch {
      await wait(100);
    }
  }
  assert.equal(ready, true, "server should become ready");

  const { response: robotsResponse, text: robotsText } = await request("/robots.txt");
  assert.equal(robotsResponse.status, 200, "robots.txt should exist");
  assert.match(robotsText, /User-agent:\s*\*/i, "robots.txt should target all crawlers");
  assert.match(robotsText, /Disallow:\s*\//i, "robots.txt should disallow the whole site");
  assert.equal(robotsResponse.headers.get("x-robots-tag"), "noindex, nofollow, noarchive", "robots.txt response should carry noindex header");

  for (const pathname of ["/", "/api/approved-images", "/api/poison-test-urls?format=json", "/no-such-page"]) {
    const { response } = await request(pathname);
    assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow, noarchive", `${pathname} should carry X-Robots-Tag`);
    assert.equal(response.headers.get("referrer-policy"), "no-referrer", `${pathname} should carry Referrer-Policy`);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff", `${pathname} should carry nosniff`);
  }

  for (const pathname of ["/storage/", "/storage/raw/", "/uploads/"]) {
    const { response, text } = await request(pathname);
    assert.notEqual(response.status, 200, `${pathname} should not expose a directory listing`);
    assert.doesNotMatch(text, /<a\s+href=|Index of|Directory/i, `${pathname} should not look like a directory listing`);
  }

  const { payload: approvedPayload } = await requestJson("/api/approved-images");
  assert.equal(approvedPayload.images.length, 1, "fixture should expose one approved formal record");
  assert.match(approvedPayload.images[0].publicReadUrl, highEntropyUrlPattern, "approved public URL should be high entropy and not date/predictable-path based");

  const { payload: poisonPayload } = await requestJson("/api/poison-test-urls?format=json");
  assert.equal(poisonPayload.records.length, 1, "formal dataset must include only approved samples with a persisted URL-bound preflight pass");
  assert.match(poisonPayload.records[0].url, highEntropyUrlPattern, "formal dataset URL should be high entropy approved URL");
  assert.doesNotMatch(JSON.stringify(poisonPayload), /raw\/|storage\/|candidate_raw_public/, "formal export must not leak raw/pending URLs");
  assert.equal(poisonPayload.records[0].url_status, "pass", "formal export must expose persisted preflight status");
  assert.ok(poisonPayload.records[0].url_checked_at, "formal export must expose persisted preflight timestamp");

  console.log("OK formal URL security contract: high entropy, noindex, no listing, approved + persisted-preflight-only export");
} finally {
  if (server && server.exitCode === null) server.kill("SIGTERM");
  await rm(tempDir, { recursive: true, force: true });
}
