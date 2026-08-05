#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tempRoot = await mkdtemp(path.join(tmpdir(), "url-preflight-phase1-"));
const dataDir = path.join(tempRoot, "data");
const token = "phase1-test-token";
const serverSource = await readFile(path.join(root, "server.js"), "utf8");
const appSource = await readFile(path.join(root, "public/app.js"), "utf8");

async function randomPort() {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

const goodUrl = "https://img.bbetbw.com/approved/aa/bb/0123456789abcdef0123456789abcdef.jpg";
const changedUrl = "https://img.bbetbw.com/approved/aa/bb/ffffffffffffffffffffffffffffffff.jpg";
const baseCandidate = {
  id: "candidate-pass", title: "persisted pass", source: "manual", pipelineStatus: "ready", reviewStatus: "approved",
  storageKey: "approved/aa/bb/0123456789abcdef0123456789abcdef.jpg", publicReadUrl: goodUrl, transferUrl: goodUrl,
  contentType: "image/jpeg", bytes: 10, reviewedAt: "2026-01-01T00:00:00.000Z",
  urlPreflight: { status: "pass", exportable: true, url: goodUrl, checkedAt: "2026-01-01T00:00:01.000Z", checks: { javaUa: true, mime: true, magic: true } }
};
const failedCandidate = {
  ...baseCandidate, id: "candidate-fail", title: "persisted fail",
  publicReadUrl: changedUrl, transferUrl: changedUrl, storageKey: "approved/aa/bb/ffffffffffffffffffffffffffffffff.jpg",
  urlPreflight: { status: "fail", exportable: false, url: changedUrl, checkedAt: "2026-01-01T00:00:02.000Z", failReasons: ["fixture"] }
};
const staleCandidate = {
  ...baseCandidate, id: "candidate-stale", title: "stale pass", publicReadUrl: changedUrl, transferUrl: changedUrl
};
const task = {
  id: "task-phase1", title: "phase1", status: "done", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  requirement: {}, runs: [{ id: "run-1", status: "done" }], candidates: [baseCandidate, failedCandidate, staleCandidate]
};

await mkdir(dataDir, { recursive: true });
await writeFile(path.join(dataDir, "tasks.json"), JSON.stringify({ tasks: [task] }, null, 2));

let child;
async function start(extraEnv = {}) {
  const port = await randomPort();
  const proc = spawn(process.execPath, ["server.js"], {
    cwd: root, env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), ACCESS_TOKEN: token, FEISHU_BOT_WEBHOOK_URL: "", ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  proc.stdout.on("data", (chunk) => { output += chunk; });
  proc.stderr.on("data", (chunk) => { output += chunk; });
  for (let i = 0; i < 100; i += 1) {
    if (proc.exitCode !== null) throw new Error(`server exited: ${output}`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/healthz`, { headers: { authorization: `Bearer ${token}` } });
      if (response.status === 200) return { proc, port };
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  proc.kill("SIGTERM");
  throw new Error(`server did not start: ${output}`);
}

async function json(port, pathname, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    ...options, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(options.headers || {}) }
  });
  const payload = await response.json();
  return { response, payload };
}

try {
  assert.match(serverSource, /async function validatePreflightTarget[\s\S]*formalImageHosts\(\)\.has/, "every redirect target must be checked against the exact formal-image host allowlist");
  assert.doesNotMatch(serverSource, /\bisLocalHost\b/, "Host-header trust helper and all references must be removed");
  assert.match(serverSource, /response\.on\("aborted", fail\)/, "truncated responses must fail URL preflight");
  assert.match(serverSource, /response\.complete/, "URL preflight must verify response completeness");
  for (const specialPrefix of ["0064", "ff9b", "2002", "Teredo", "discard-only", "benchmarking"]) {
    assert.ok(serverSource.includes(specialPrefix), `SSRF guard must reject IPv6 special-purpose range: ${specialPrefix}`);
  }
  assert.match(appSource, /function taskCandidateCount\s*\(/, "workbench must use one summary-compatible candidate count helper");
  assert.match(appSource, /todayPendingImageReviewCount:\s*globalPendingImageReviewCount\(\)/, "workbench pending-review KPI must use task summary counts");

  const running = await start(); child = running.proc;
  const port = running.port;

  const spoofed = await fetch(`http://127.0.0.1:${port}/api/tasks`, { headers: { host: "localhost" } });
  assert.equal(spoofed.status, 401, "Host spoofing must never bypass configured token authentication");

  const tasks = await json(port, "/api/tasks");
  const summary = tasks.payload.tasks.find((item) => item.id === task.id);
  assert.equal(summary.candidateCount, 3);
  assert.equal(summary.approvedCount, 3);
  assert.equal(summary.preflightPassCount, 1);
  assert.equal(summary.preflightPendingCount, 1);
  assert.equal(summary.exportableCount, 1);

  const approved = await json(port, "/api/approved-images");
  assert.equal(approved.payload.images.length, 3, "approved library must retain preflight-failed and stale samples");
  assert.deepEqual(approved.payload.images.map((item) => item.preflightStatus).sort(), ["fail", "pass", "pending"]);

  const exported = await json(port, "/api/poison-test-urls");
  const records = exported.payload.records || exported.payload.items || exported.payload.data || [];
  assert.equal(records.length, 1, "formal export must include only persisted, URL-bound preflight passes");
  assert.equal(records[0].candidate_id, "candidate-pass");

  const arbitrary = await json(port, "/api/url-precheck", { method: "POST", body: JSON.stringify({ urls: [
    "http://img.bbetbw.com/approved/aa/bb/a.jpg",
    "https://user:pass@img.bbetbw.com/approved/aa/bb/a.jpg",
    "https://127.0.0.1/approved/aa/bb/a.jpg",
    "https://[::1]/approved/aa/bb/a.jpg",
    "https://[::ffff:127.0.0.1]/approved/aa/bb/a.jpg",
    "https://evil.example/approved/aa/bb/a.jpg"
  ] }) });
  assert.equal(arbitrary.payload.results.length, 6);
  assert.ok(arbitrary.payload.results.every((item) => item.status === "fail"));

  const preflight = await json(port, `/api/tasks/${task.id}/url-preflight`, { method: "POST", body: JSON.stringify({ candidateId: "candidate-fail", url: "https://evil.example/ignored.jpg" }) });
  assert.notEqual(preflight.response.status, 404, "candidate-bound preflight API must exist");
  assert.equal(preflight.payload.result?.url, changedUrl, "server must choose candidate formal URL and ignore caller URL");
  const persisted = JSON.parse(await readFile(path.join(dataDir, "tasks.json"), "utf8"));
  assert.ok(persisted.tasks[0].candidates[1].urlPreflight?.checkedAt, "candidate preflight result must persist to tasks.json");

  child.kill("SIGTERM"); await new Promise((resolve) => child.once("exit", resolve)); child = null;
  const required = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, DATA_DIR: dataDir, PORT: String(await randomPort()), AUTH_MODE: "required", ACCESS_TOKEN: "", REMOTE_ACCESS_TOKEN: "", FEISHU_BOT_WEBHOOK_URL: "" }, stdio: ["ignore", "pipe", "pipe"] });
  const requiredExit = await new Promise((resolve) => required.once("exit", resolve));
  assert.notEqual(requiredExit, 0, "AUTH_MODE=required without token must refuse startup");

  console.log("PASS persisted URL preflight phase 1");
} finally {
  if (child && child.exitCode === null) child.kill("SIGTERM");
  await rm(tempRoot, { recursive: true, force: true });
}
