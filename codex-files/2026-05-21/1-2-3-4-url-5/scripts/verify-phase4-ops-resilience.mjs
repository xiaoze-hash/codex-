#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const sandbox = await mkdtemp(path.join(tmpdir(), "phase4-ops-"));
const dataDir = path.join(sandbox, "data");
const backupDir = path.join(sandbox, "backups");
const token = `phase4-${Math.random().toString(36).slice(2)}`;
const port = 20000 + Math.floor(Math.random() * 20000);
const base = `http://127.0.0.1:${port}`;
const formalDataDir = path.join(root, "data");
const core = ["tasks.json", "state.json", "approved-images.json", "theme-packages.json", "label-groups.json", "remix-templates.json", "text-tasks.json", "text-samples.json"];
const roots = { "tasks.json": "tasks", "state.json": "status", "approved-images.json": "images", "theme-packages.json": "themePackages", "label-groups.json": "labelGroups", "remix-templates.json": "templates", "text-tasks.json": "tasks", "text-samples.json": "samples" };
const sha = (value) => createHash("sha256").update(value).digest("hex");
const run = (args, extra = {}) => spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", env: { ...process.env, DATA_DIR: dataDir, BACKUP_DIR: backupDir, PORT: String(port), ACCESS_TOKEN: token, AUTH_MODE: "required", ...extra } });
async function seed(marker = "original") {
  await mkdir(dataDir, { recursive: true });
  for (const name of core) {
    const key = roots[name];
    const value = key === "status" ? { schemaVersion: 1, status: "ready", marker, uploads: [] } : { schemaVersion: 1, [key]: [], marker };
    if (name === "tasks.json") value.tasks = [{ id: marker, status: marker === "running" ? "running" : "idle", runs: marker === "running" ? [{ id: "old-run", status: "running" }] : [] }];
    await writeFile(path.join(dataDir, name), `${JSON.stringify(value)}\n`);
  }
}
async function hashes() { return Object.fromEntries(await Promise.all(core.map(async (name) => [name, sha(await readFile(path.join(dataDir, name)))]))); }
async function treeFingerprint(rootDir) {
  const rows = [];
  async function walk(dir, relative = "") {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      const file = path.join(dir, entry.name); const info = await lstat(file);
      if (entry.isDirectory()) await walk(file, rel);
      else if (entry.isFile()) rows.push([rel, info.size, Math.trunc(info.mtimeMs), sha(await readFile(file))]);
      else rows.push([rel, "non-file"]);
    }
  }
  try { await walk(rootDir); } catch (error) { if (error.code !== "ENOENT") throw error; }
  return rows.sort((a, b) => a[0].localeCompare(b[0]));
}
async function request(pathname, options = {}) { const response = await fetch(`${base}${pathname}`, options); return { response, body: await response.json().catch(() => ({})) }; }
let server;
const formalBefore = await treeFingerprint(formalDataDir);
try {
  await seed();
  await mkdir(path.join(dataDir, "storage", "raw"), { recursive: true });
  await mkdir(path.join(dataDir, "uploads", "day"), { recursive: true });
  await mkdir(path.join(dataDir, "notion-payloads"), { recursive: true });
  await mkdir(path.join(dataDir, "downloads"), { recursive: true });
  await writeFile(path.join(dataDir, "storage", "raw", "asset.bin"), "storage-original");
  await writeFile(path.join(dataDir, "uploads", "day", "asset.bin"), "upload-original");
  await writeFile(path.join(dataDir, "notion-payloads", "payload.json"), "notion-original");
  await writeFile(path.join(dataDir, "downloads", "cache.bin"), "download-preserved");
  const mod = await import("./lib/ops-resilience.mjs");
  assert.deepEqual(mod.CORE_JSON_FILES, core, "fixed eight-file allowlist");
  await writeFile(path.join(dataDir, "tasks.json"), JSON.stringify({ schemaVersion: 2, tasks: [] }));
  await assert.rejects(mod.validateCoreData(dataDir, { allowLegacy: true }), /future|unsupported/i);
  await seed();
  await writeFile(path.join(dataDir, "state.json"), "[]");
  await assert.rejects(mod.validateCoreData(dataDir, { allowLegacy: true }), /top.level|object/i);
  await seed();
  const target = path.join(dataDir, "atomic.json");
  await Promise.all(Array.from({ length: 20 }, (_, i) => mod.atomicWriteJson(target, { schemaVersion: 1, i })));
  assert.equal(JSON.parse(await readFile(target, "utf8")).schemaVersion, 1);
  assert.equal((await readdir(dataDir)).filter((name) => name.includes("atomic.json.tmp")).length, 0, "unique temp files cleaned");
  await mkdir(backupDir, { recursive: true });
  await mod.withLock(backupDir, async () => {
    await assert.rejects(mod.withLock(backupDir, async () => {}), /lock is held/i);
    assert.equal((await lstat(path.join(backupDir, ".ops-lock"))).isDirectory(), true, "reentrant failure never removes owner's lock");
  });

  let result = run(["scripts/ops-snapshot.mjs"]);
  assert.equal(result.status, 0, result.stderr);
  const snapshot = JSON.parse(result.stdout); assert.match(snapshot.id, /^snap-[0-9TZ-]+-[a-f0-9]{8}$/);
  const snapDir = path.join(backupDir, snapshot.id);
  assert.equal((await readFile(path.join(snapDir, "COMPLETED"), "utf8")).trim(), "ok");
  const manifestText = await readFile(path.join(snapDir, "manifest.json"));
  assert.equal((await readFile(path.join(snapDir, "manifest.sha256"), "utf8")).trim(), sha(manifestText));
  const manifest = JSON.parse(manifestText); assert.equal(manifest.files.length, 8); assert.ok(manifest.files.every((f) => f.bytes > 0 && /^[a-f0-9]{64}$/.test(f.sha256)));
  assert.equal(manifest.manifestVersion, 2); assert.deepEqual(manifest.included, ["core"]); assert.deepEqual(manifest.excluded, ["downloads", ".env"]); assert.deepEqual(manifest.directories, []);
  assert.ok((await readFile(path.join(snapDir, "files/tasks.json"), "utf8")).includes('"schemaVersion": 1'), "snapshot normalizes metadata");
  await symlink(path.join(dataDir, "tasks.json"), path.join(dataDir, "evil-link"));
  result = run(["scripts/ops-snapshot.mjs", "--full"]); assert.equal(result.status, 0, result.stderr);
  const fullSnapshot = JSON.parse(result.stdout);
  const fullManifest = JSON.parse(await readFile(path.join(backupDir, fullSnapshot.id, "manifest.json")));
  assert.equal(fullManifest.manifestVersion, 2); assert.deepEqual(fullManifest.included, ["core", "storage", "uploads", "notion-payloads"]);
  assert.deepEqual(fullManifest.directories, [{ path: "storage", present: true }, { path: "uploads", present: true }, { path: "notion-payloads", present: true }]);
  assert.equal(fullSnapshot.included.includes("downloads"), false, "full excludes downloads");
  await rm(path.join(dataDir, "evil-link"));

  const before = Object.fromEntries(manifest.files.filter((row) => core.includes(row.path)).map((row) => [row.path, row.sha256])); await seed("changed"); const changed = await hashes(); assert.notDeepEqual(changed, before);
  result = run(["scripts/ops-restore.mjs", snapshot.id]); assert.equal(result.status, 0, result.stderr); assert.equal(JSON.parse(result.stdout).mode, "dry-run"); assert.deepEqual(await hashes(), changed, "dry-run has zero data side effects");
  const confirm = `RESTORE ${snapshot.id} TO ${path.resolve(dataDir)}`;
  result = run(["scripts/ops-restore.mjs", snapshot.id, "--apply", "--confirm", confirm]); assert.equal(result.status, 0, result.stderr);
  const restoredCoreHashes = await hashes();
  const restoredHashMatch = core.every((name) => restoredCoreHashes[name] === before[name]);
  assert.equal(restoredHashMatch, true, "restore reproduces exact core hashes");
  assert.ok(JSON.parse(result.stdout).preRestoreSnapshotId, "apply creates pre-restore snapshot");
  await writeFile(path.join(dataDir, "storage", "raw", "asset.bin"), "storage-changed");
  await writeFile(path.join(dataDir, "uploads", "day", "asset.bin"), "upload-changed");
  await writeFile(path.join(dataDir, "notion-payloads", "payload.json"), "notion-changed");
  await writeFile(path.join(dataDir, "downloads", "cache.bin"), "download-newer");
  const fullConfirm = `RESTORE ${fullSnapshot.id} TO ${path.resolve(dataDir)}`;
  const rollbackBefore = await hashes();
  result = run(["scripts/ops-restore.mjs", fullSnapshot.id, "--apply", "--confirm", fullConfirm], { OPS_TEST_FAILPOINT: "after-data-rename" }); assert.notEqual(result.status, 0, "injected install failure must fail");
  assert.deepEqual(await hashes(), rollbackBefore, "journal rollback restores original data after rename failure");
  result = run(["scripts/ops-restore.mjs", fullSnapshot.id, "--apply", "--confirm", fullConfirm], { OPS_TEST_FAILPOINT: "after-stage-install-before-commit" });
  assert.notEqual(result.status, 0, "SIGKILL after stage install leaves recoverable journal");
  result = run(["scripts/ops-snapshot.mjs"]); assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(await hashes(), rollbackBefore, "next maintenance command restores rollback for uncommitted installed stage");
  result = run(["scripts/ops-restore.mjs", fullSnapshot.id, "--apply", "--confirm", fullConfirm]); assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(path.join(dataDir, "storage", "raw", "asset.bin"), "utf8"), "storage-original", "full restore restores storage");
  assert.equal(await readFile(path.join(dataDir, "uploads", "day", "asset.bin"), "utf8"), "upload-original", "full restore restores uploads");
  assert.equal(await readFile(path.join(dataDir, "notion-payloads", "payload.json"), "utf8"), "notion-original", "full restore restores notion payloads");
  assert.equal(await readFile(path.join(dataDir, "downloads", "cache.bin"), "utf8"), "download-newer", "downloads are preserved");
  const forgedManifestFile = path.join(snapDir, "manifest.json"), forgedManifest = JSON.parse(await readFile(forgedManifestFile));
  forgedManifest.mode = "full"; forgedManifest.included = ["core", "storage", "uploads", "notion-payloads"];
  forgedManifest.directories = [{ path: "storage", present: true }, { path: "uploads", present: true }, { path: "notion-payloads", present: true }];
  const forgedBytes = Buffer.from(`${JSON.stringify(forgedManifest, null, 2)}\n`); await writeFile(forgedManifestFile, forgedBytes); await writeFile(path.join(snapDir, "manifest.sha256"), `${sha(forgedBytes)}\n`);
  const untouchedBeforeForgery = await treeFingerprint(dataDir); result = run(["scripts/ops-restore.mjs", snapshot.id, "--apply", "--confirm", confirm]);
  assert.notEqual(result.status, 0, "resigned core->full escalation is rejected"); assert.deepEqual(await treeFingerprint(dataDir), untouchedBeforeForgery, "forged manifest has no data side effects");
  result = run(["scripts/ops-restore.mjs", "../bad"]); assert.notEqual(result.status, 0, "only exact snapshot IDs accepted");
  result = run(["scripts/ops-retention.mjs", "--keep", "1"]); assert.equal(result.status, 0); assert.equal(JSON.parse(result.stdout).mode, "plan");
  const validBefore = (await mod.listValidSnapshots(backupDir)).length;
  result = run(["scripts/ops-retention.mjs", "--keep", "1", "--apply"]); assert.equal(result.status, 0, result.stderr);
  const retained = await mod.listValidSnapshots(backupDir);
  assert.ok(retained.length >= 1); assert.ok(retained.length <= validBefore);
  assert.ok(retained.some((row) => row.mode === "full"), "retention preserves the newest valid full snapshot");

  const absentPlanDir = path.join(sandbox, "absent-plan-backups");
  const plan = await mod.retention({ backupDir: absentPlanDir, keep: 1, apply: false });
  assert.equal(plan.validCount, 0);
  await assert.rejects(lstat(absentPlanDir), /ENOENT/, "retention plan has zero filesystem side effects");

  await seed("running");
  for (const name of core) {
    const value = JSON.parse(await readFile(path.join(dataDir, name), "utf8"));
    delete value.schemaVersion;
    await writeFile(path.join(dataDir, name), `${JSON.stringify(value)}\n`);
  }
  await mkdir(path.join(backupDir, ".ops-lock")); await writeFile(path.join(backupDir, ".ops-lock", "owner.json"), JSON.stringify({ token: "held-by-test" }));
  const lockedBefore = await treeFingerprint(dataDir);
  const lockedStart = spawnSync(process.execPath, ["server.js"], { cwd: root, encoding: "utf8", timeout: 3000, env: { ...process.env, DATA_DIR: dataDir, BACKUP_DIR: backupDir, PORT: String(port + 2), ACCESS_TOKEN: token, AUTH_MODE: "required" } });
  assert.notEqual(lockedStart.status, 0, "service refuses an existing operations lock"); assert.deepEqual(await treeFingerprint(dataDir), lockedBefore, "ops-lock refusal precedes migration/reconcile");
  await rm(path.join(backupDir, ".ops-lock"), { recursive: true });
  server = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, DATA_DIR: dataDir, BACKUP_DIR: backupDir, PORT: String(port), ACCESS_TOKEN: token, AUTH_MODE: "required" }, stdio: ["ignore", "pipe", "pipe"] });
  for (let i = 0; i < 100; i++) { try { if ((await request("/livez")).response.ok) break; } catch {} await new Promise((r) => setTimeout(r, 40)); }
  for (const endpoint of ["/livez", "/readyz"]) {
    assert.equal((await request(endpoint)).response.status, 200); assert.equal((await request(endpoint, { method: "HEAD" })).response.status, 200); assert.equal((await request(endpoint, { method: "POST" })).response.status, 405);
    assert.equal(await (await fetch(`${base}${endpoint}`, { method: "HEAD" })).text(), "", "HEAD has an empty body");
  }
  for (const name of core) assert.equal(JSON.parse(await readFile(path.join(dataDir, name), "utf8")).schemaVersion, 1, `${name} legacy data migrates durably to schema v1`);
  const healthyState = await readFile(path.join(dataDir, "state.json"));
  await writeFile(path.join(dataDir, "state.json"), JSON.stringify({ schemaVersion: 99, status: "ready" }));
  assert.equal((await request("/readyz")).response.status, 503, "future schema is not ready"); assert.equal((await request("/livez")).response.status, 200, "future schema remains live");
  await rm(path.join(dataDir, "state.json")); await symlink(path.join(dataDir, "tasks.json"), path.join(dataDir, "state.json"));
  assert.equal((await request("/readyz")).response.status, 503, "symlink core is not ready"); assert.equal((await request("/livez")).response.status, 200, "symlink core remains live");
  await rm(path.join(dataDir, "state.json")); await writeFile(path.join(dataDir, "state.json"), healthyState);
  assert.equal((await request("/api/ops/status")).response.status, 401);
  const ops = await request("/api/ops/status", { headers: { authorization: `Bearer ${token}` } }); assert.equal(ops.response.status, 200);
  const serialized = JSON.stringify(ops.body); assert.doesNotMatch(serialized, new RegExp(dataDir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))); assert.doesNotMatch(serialized, new RegExp(token));
  assert.ok(ops.body.snapshots.validCount >= 1); assert.ok(ops.body.data.files.length === 8); assert.ok(ops.body.tasks.interrupted >= 1, "startup reconciles stale running work");
  result = run(["scripts/ops-snapshot.mjs"]); assert.notEqual(result.status, 0, "snapshot refuses while service lease exists");
  const tasksBeforeSecond = await readFile(path.join(dataDir, "tasks.json"));
  const second = spawnSync(process.execPath, ["server.js"], { cwd: root, encoding: "utf8", timeout: 3000, env: { ...process.env, DATA_DIR: dataDir, BACKUP_DIR: backupDir, PORT: String(port + 1), ACCESS_TOKEN: token, AUTH_MODE: "required" } });
  assert.notEqual(second.status, 0, "second service instance must fail lease acquisition");
  assert.deepEqual(await readFile(path.join(dataDir, "tasks.json")), tasksBeforeSecond, "second instance does not reconcile or mutate data");
  const malformed = await request("/%E0%A4%A", { headers: { authorization: `Bearer ${token}` } }); assert.equal(malformed.response.status, 400); assert.equal(malformed.body.code, "MALFORMED_URI"); assert.ok(malformed.body.requestId);
  const missing = await request("/api/definitely-missing", { headers: { authorization: `Bearer ${token}` } }); assert.ok(missing.response.headers.get("x-request-id"));
  const runningRestore = run(["scripts/ops-restore.mjs", snapshot.id, "--apply", "--confirm", confirm]); assert.notEqual(runningRestore.status, 0, "restore apply refuses live service port");
  server.kill("SIGKILL"); await new Promise((resolve) => server.once("exit", resolve)); server = null;
  assert.equal((await lstat(path.join(dataDir, ".service-lease"))).isDirectory(), true, "SIGKILL leaves lease");
  const takeoverPort = port + 3, takeoverBase = `http://127.0.0.1:${takeoverPort}`;
  server = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, DATA_DIR: dataDir, BACKUP_DIR: backupDir, PORT: String(takeoverPort), ACCESS_TOKEN: token, AUTH_MODE: "required" }, stdio: ["ignore", "pipe", "pipe"] });
  let takeoverReady = false; for (let i = 0; i < 100; i++) { try { if ((await fetch(`${takeoverBase}/livez`)).ok) { takeoverReady = true; break; } } catch {} await new Promise((r) => setTimeout(r, 40)); }
  assert.equal(takeoverReady, true, "dead same-host lease is taken over"); server.kill("SIGTERM"); await new Promise((resolve) => server.once("exit", resolve)); server = null;
  await assert.rejects(lstat(path.join(dataDir, ".service-lease")), /ENOENT/, "graceful takeover exit releases lease");
  assert.equal(JSON.parse(await readFile(path.join(dataDir, "tasks.json"))).tasks[0].status, "needs_attention");
  const formalAfter = await treeFingerprint(formalDataDir);
  const isolatedDataDir = JSON.stringify(formalAfter) === JSON.stringify(formalBefore);
  assert.equal(isolatedDataDir, true, "phase4 verification never changes formal data");
  console.log(JSON.stringify({ ok: true, snapshotId: snapshot.id, restoredFiles: manifest.files.length, hashMatch: restoredHashMatch, validSnapshotsAfterRetention: retained.length, isolatedDataDir }));
} finally {
  if (server && server.exitCode === null) { server.kill("SIGTERM"); await new Promise((resolve) => server.once("exit", resolve)); }
  await rm(sandbox, { recursive: true, force: true });
}
