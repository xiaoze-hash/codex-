import { createHash, randomBytes } from "node:crypto";
import { constants, existsSync } from "node:fs";
import { copyFile, lstat, mkdir, open, readFile, readdir, realpath, rename, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

export const SCHEMA_VERSION = 1;
export const CORE_JSON_FILES = Object.freeze(["tasks.json", "state.json", "approved-images.json", "theme-packages.json", "label-groups.json", "remix-templates.json", "text-tasks.json", "text-samples.json"]);
const ROOT_KEYS = Object.freeze({ "tasks.json": "tasks", "state.json": "status", "approved-images.json": "images", "theme-packages.json": "themePackages", "label-groups.json": "labelGroups", "remix-templates.json": "templates", "text-tasks.json": "tasks", "text-samples.json": "samples" });
export const FULL_DIRS = Object.freeze(["storage", "uploads", "notion-payloads"]);
const SNAPSHOT_RE = /^snap-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[a-f0-9]{8}$/;
const SHA_RE = /^[a-f0-9]{64}$/;
export const sha256 = (data) => createHash("sha256").update(data).digest("hex");
export const canonical = (value) => path.resolve(value);

function assertPlainObject(value, label) { if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label}: top-level JSON must be an object`); }
export function validateCoreDocument(name, value, { allowLegacy = true } = {}) {
  if (!CORE_JSON_FILES.includes(name)) throw new Error(`not in core allowlist: ${name}`);
  assertPlainObject(value, name);
  if (value.schemaVersion === undefined) { if (!allowLegacy) throw new Error(`${name}: schemaVersion is required`); }
  else if (!Number.isInteger(value.schemaVersion) || value.schemaVersion !== SCHEMA_VERSION) throw new Error(`${name}: unsupported future schemaVersion ${String(value.schemaVersion)}`);
  const key = ROOT_KEYS[name];
  if (key === "status") { if (typeof value.status !== "string") throw new Error(`${name}: status must be a string`); }
  else if (!Array.isArray(value[key])) throw new Error(`${name}: ${key} must be an array`);
  return { ...value, schemaVersion: SCHEMA_VERSION };
}
async function regularFile(file, label) { const info = await lstat(file); if (!info.isFile() || info.isSymbolicLink()) throw new Error(`${label}: regular non-symlink file required`); return info; }
export async function validateCoreData(dataDir, options = {}) {
  const files = [];
  for (const name of CORE_JSON_FILES) {
    const file = path.join(canonical(dataDir), name); await regularFile(file, name);
    let value; try { value = JSON.parse(await readFile(file, "utf8")); } catch (error) { throw new Error(`${name}: invalid JSON: ${error.message}`); }
    files.push({ name, value: validateCoreDocument(name, value, options) });
  }
  return files;
}
export async function atomicWriteFile(file, data) {
  const dir = path.dirname(file); await mkdir(dir, { recursive: true });
  const temp = path.join(dir, `.${path.basename(file)}.tmp-${process.pid}-${Date.now()}-${randomBytes(6).toString("hex")}`); let handle;
  try {
    handle = await open(temp, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600); await handle.writeFile(data); await handle.sync(); await handle.close(); handle = null;
    await rename(temp, file); try { const directory = await open(dir, constants.O_RDONLY); await directory.sync(); await directory.close(); } catch {}
  } catch (error) { if (handle) await handle.close().catch(() => {}); await rm(temp, { force: true }).catch(() => {}); throw error; }
}
export async function atomicWriteJson(file, value) { return atomicWriteFile(file, `${JSON.stringify(value, null, 2)}\n`); }

function serviceLease(dataDir) { return path.join(canonical(dataDir), ".service-lease"); }
async function assertNoService(dataDir) { if (existsSync(serviceLease(dataDir))) throw new Error("maintenance refused: service lease is held; stop the service first"); }
async function releaseOwnedLock(lock, token) {
  try { const owner = JSON.parse(await readFile(path.join(lock, "owner.json"), "utf8")); if (owner.token === token) await rm(lock, { recursive: true }); } catch {}
}
export async function withLock(backupDir, fn) {
  backupDir = canonical(backupDir); await mkdir(backupDir, { recursive: true }); const lock = path.join(backupDir, ".ops-lock"); const token = randomBytes(16).toString("hex");
  try { await mkdir(lock); } catch (error) {
    if (error.code !== "EEXIST") throw error;
    let stale = false;
    try { const owner = JSON.parse(await readFile(path.join(lock, "owner.json"), "utf8")); if (owner.hostname === os.hostname() && Number.isSafeInteger(owner.pid) && owner.pid > 0) try { process.kill(owner.pid, 0); } catch (probe) { stale = probe.code === "ESRCH"; } } catch {}
    if (!stale) throw new Error(`operations lock is held; inspect ${path.basename(lock)}/owner.json`);
    const quarantine = path.join(backupDir, `.ops-lock.stale-${Date.now()}-${randomBytes(4).toString("hex")}`); try { await rename(lock, quarantine); await rm(quarantine, { recursive: true, force: true }); await mkdir(lock); } catch (moveError) { throw new Error(`operations lock stale takeover failed: ${moveError.message}`); }
  }
  try { await atomicWriteJson(path.join(lock, "owner.json"), { token, hostname: os.hostname(), pid: process.pid, createdAt: new Date().toISOString() }); return await fn({ token, lock }); }
  finally { await releaseOwnedLock(lock, token); }
}
function snapshotId() { return `snap-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`; }
function safeRelative(rel) { return typeof rel === "string" && rel.length > 0 && rel === rel.split(path.sep).join("/") && !path.posix.isAbsolute(rel) && !rel.split("/").includes("..") && path.posix.normalize(rel) === rel; }
function allowedManifestPath(rel) { const top = rel.split("/")[0]; return CORE_JSON_FILES.includes(rel) || FULL_DIRS.includes(top); }
async function safeTreeFiles(root, relative = "") {
  const output = []; const dir = path.join(root, ...relative.split("/").filter(Boolean));
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = relative ? `${relative}/${entry.name}` : entry.name; const full = path.join(root, ...rel.split("/")); const info = await lstat(full);
    if (info.isSymbolicLink()) throw new Error(`symlink refused: ${rel}`); if (info.isDirectory()) output.push(...await safeTreeFiles(root, rel)); else if (info.isFile()) output.push(rel); else throw new Error(`non-regular path refused: ${rel}`);
  }
  return output;
}
async function syncDirectory(dir) { try { const handle = await open(dir, constants.O_RDONLY); await handle.sync(); await handle.close(); } catch {} }

export async function createSnapshotImpl({ dataDir, backupDir, full = false, reason = "scheduled" }) {
  dataDir = canonical(dataDir); backupDir = canonical(backupDir); await assertNoService(dataDir);
  const id = snapshotId(), staging = path.join(backupDir, `.staging-${id}`), final = path.join(backupDir, id); await mkdir(path.join(staging, "files"), { recursive: true });
  try {
    const entries = [];
    for (const { name, value } of await validateCoreData(dataDir, { allowLegacy: true })) {
      const bytes = Buffer.from(`${JSON.stringify(value, null, 2)}\n`); await atomicWriteFile(path.join(staging, "files", name), bytes); entries.push({ path: name, bytes: bytes.length, sha256: sha256(bytes), schemaVersion: 1 });
    }
    const included = ["core"], directories = [];
    if (full) for (const directory of FULL_DIRS) {
      const source = path.join(dataDir, directory), present = existsSync(source); directories.push({ path: directory, present }); included.push(directory); if (!present) continue; const info = await lstat(source); if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`unsafe full path: ${directory}`); await mkdir(path.join(staging, "files", directory));
      for (const rel of await safeTreeFiles(source)) { const manifestPath = `${directory}/${rel}`, target = path.join(staging, "files", ...manifestPath.split("/")); await mkdir(path.dirname(target), { recursive: true }); await copyFile(path.join(source, ...rel.split("/")), target); const bytes = await readFile(target); entries.push({ path: manifestPath, bytes: bytes.length, sha256: sha256(bytes) }); }
    }
    entries.sort((a, b) => a.path.localeCompare(b.path)); const manifest = { manifestVersion: 2, id, createdAt: new Date().toISOString(), reason, mode: full ? "full" : "core", included, excluded: ["downloads", ".env"], directories, files: entries };
    const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`); await atomicWriteFile(path.join(staging, "manifest.json"), manifestBytes); await atomicWriteFile(path.join(staging, "manifest.sha256"), `${sha256(manifestBytes)}\n`);
    await verifySnapshotDirectory(staging, { expectedId: id, requireCompleted: false }); await atomicWriteFile(path.join(staging, "COMPLETED"), "ok\n"); await rename(staging, final); await syncDirectory(backupDir);
    return { id, mode: manifest.mode, included, files: entries.length };
  } catch (error) { await rm(staging, { recursive: true, force: true }); throw error; }
}
export async function createSnapshot(options) {
  const dataDir = canonical(options.dataDir), backupDir = canonical(options.backupDir); if (dataDir === backupDir || backupDir.startsWith(`${dataDir}${path.sep}`)) throw new Error("BACKUP_DIR must be outside DATA_DIR");
  return withLock(backupDir, async () => { await recoverJournal(backupDir, dataDir); return createSnapshotImpl({ ...options, dataDir, backupDir }); });
}

export async function verifySnapshotDirectory(directory, { expectedId, requireCompleted = true } = {}) {
  const info = await lstat(directory); if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("snapshot must be a non-symlink directory");
  for (const control of ["manifest.json", "manifest.sha256", ...(requireCompleted ? ["COMPLETED"] : [])]) await regularFile(path.join(directory, control), control);
  if (requireCompleted && (await readFile(path.join(directory, "COMPLETED"), "utf8")).trim() !== "ok") throw new Error("snapshot is not COMPLETED");
  const manifestBytes = await readFile(path.join(directory, "manifest.json")); const expectedHash = (await readFile(path.join(directory, "manifest.sha256"), "utf8")).trim(); if (!SHA_RE.test(expectedHash) || sha256(manifestBytes) !== expectedHash) throw new Error("manifest checksum mismatch");
  let manifest; try { manifest = JSON.parse(manifestBytes); } catch { throw new Error("manifest invalid JSON"); } assertPlainObject(manifest, "manifest");
  const v1 = manifest.manifestVersion === 1, expectedKeys = ["createdAt", "excluded", "files", "id", "included", "manifestVersion", "mode", "reason", ...(!v1 ? ["directories"] : [])];
  const keys = Object.keys(manifest).sort().join(","); if (keys !== expectedKeys.sort().join(",")) throw new Error("manifest schema has unknown or missing keys");
  if (![1, 2].includes(manifest.manifestVersion) || !SNAPSHOT_RE.test(manifest.id) || (expectedId && manifest.id !== expectedId)) throw new Error("snapshot ID/version mismatch");
  if (!['core','full'].includes(manifest.mode) || !Array.isArray(manifest.files) || !Array.isArray(manifest.included) || !Array.isArray(manifest.excluded)) throw new Error("manifest schema invalid");
  if (v1 && manifest.mode === "full") throw new Error("full v1 manifest lacks directory presence semantics");
  const expectedIncluded = manifest.mode === "core" ? ["core"] : ["core", ...FULL_DIRS];
  if (JSON.stringify(manifest.included) !== JSON.stringify(expectedIncluded) || JSON.stringify(manifest.excluded) !== JSON.stringify(["downloads", ".env"])) throw new Error("manifest included/excluded semantics invalid");
  if (!v1) {
    const expectedDirectories = manifest.mode === "core" ? [] : FULL_DIRS;
    if (!Array.isArray(manifest.directories) || manifest.directories.length !== expectedDirectories.length || manifest.directories.some((row, index) => !row || Object.keys(row).sort().join(",") !== "path,present" || row.path !== expectedDirectories[index] || typeof row.present !== "boolean")) throw new Error("manifest directories semantics invalid");
  }
  if (manifest.mode === "core" && manifest.files.some((row) => !CORE_JSON_FILES.includes(row.path))) throw new Error("core mode contains non-core path");
  const seen = new Set();
  for (const row of manifest.files) {
    if (!row || Object.keys(row).some((key) => !["path", "bytes", "sha256", "schemaVersion"].includes(key)) || !safeRelative(row.path) || !allowedManifestPath(row.path) || seen.has(row.path) || !Number.isSafeInteger(row.bytes) || row.bytes < 0 || !SHA_RE.test(row.sha256)) throw new Error(`invalid manifest row: ${row?.path}`); seen.add(row.path);
    if (CORE_JSON_FILES.includes(row.path) ? row.schemaVersion !== 1 : row.schemaVersion !== undefined) throw new Error(`manifest schemaVersion mismatch: ${row.path}`);
    if (!CORE_JSON_FILES.includes(row.path) && !manifest.included.includes(row.path.split("/")[0])) throw new Error(`manifest row is not included: ${row.path}`);
    const file = path.join(directory, "files", ...row.path.split("/")); await regularFile(file, row.path); const bytes = await readFile(file); if (bytes.length !== row.bytes || sha256(bytes) !== row.sha256) throw new Error(`file checksum mismatch: ${row.path}`); if (CORE_JSON_FILES.includes(row.path)) validateCoreDocument(row.path, JSON.parse(bytes), { allowLegacy: false });
  }
  for (const name of CORE_JSON_FILES) if (!seen.has(name)) throw new Error(`missing core file: ${name}`);
  if (!v1) for (const row of manifest.directories) {
    const stored = path.join(directory, "files", row.path), rowsPresent = manifest.files.some((file) => file.path.startsWith(`${row.path}/`));
    if (row.present) { const info = await lstat(stored).catch(() => null); if (!info?.isDirectory() || info.isSymbolicLink()) throw new Error(`present directory missing: ${row.path}`); }
    else if (existsSync(stored) || rowsPresent) throw new Error(`absent directory has snapshot content: ${row.path}`);
  }
  return manifest;
}
export function assertSnapshotId(id) { if (!SNAPSHOT_RE.test(String(id || ""))) throw new Error("exact snapshot ID required"); return id; }
export async function listValidSnapshots(backupDir, { create = false } = {}) {
  backupDir = canonical(backupDir);
  if (!existsSync(backupDir)) {
    if (!create) return [];
    await mkdir(backupDir, { recursive: true });
  }
  const output = [];
  for (const entry of await readdir(backupDir, { withFileTypes: true })) if (entry.isDirectory() && SNAPSHOT_RE.test(entry.name)) try { const manifest = await verifySnapshotDirectory(path.join(backupDir, entry.name), { expectedId: entry.name }); output.push({ id: entry.name, createdAt: manifest.createdAt, mode: manifest.mode, files: manifest.files.length }); } catch {}
  return output.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

async function copyRecursive(source, target) { const info = await lstat(source); if (info.isSymbolicLink()) throw new Error(`symlink refused: ${source}`); if (info.isDirectory()) { await mkdir(target); for (const name of await readdir(source)) await copyRecursive(path.join(source, name), path.join(target, name)); } else if (info.isFile()) { await mkdir(path.dirname(target), { recursive: true }); await copyFile(source, target); } else throw new Error("non-regular path refused"); }
async function verifyInstalled(root, manifest) { for (const row of manifest.files) { const bytes = await readFile(path.join(root, ...row.path.split("/"))); if (bytes.length !== row.bytes || sha256(bytes) !== row.sha256) throw new Error(`installed checksum mismatch: ${row.path}`); } await validateCoreData(root, { allowLegacy: false }); }
async function recoverJournal(backupDir, expectedDataDir) {
  const journalFile = path.join(backupDir, ".restore-journal.json"); if (!existsSync(journalFile)) return;
  let journal; try { journal = JSON.parse(await readFile(journalFile, "utf8")); } catch { throw new Error("restore journal is invalid JSON; manual recovery required"); }
  const keys = Object.keys(journal || {}).sort().join(",");
  if (keys !== ["dataDir", "id", "phase", "rollback", "stage", "version"].sort().join(",") || journal.version !== 1 || !SNAPSHOT_RE.test(journal.id) || !["prepared", "data_moved", "committed"].includes(journal.phase)) throw new Error("restore journal schema invalid; manual recovery required");
  for (const key of ["dataDir", "stage", "rollback"]) if (typeof journal[key] !== "string" || !path.isAbsolute(journal[key]) || canonical(journal[key]) !== journal[key]) throw new Error("restore journal path invalid; manual recovery required");
  if (!expectedDataDir || journal.dataDir !== canonical(expectedDataDir)) throw new Error("restore journal DATA_DIR mismatch; manual recovery required");
  const parent = path.dirname(journal.dataDir), base = path.basename(journal.dataDir).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (path.dirname(journal.stage) !== parent || path.dirname(journal.rollback) !== parent || !new RegExp(`^\\.${base}\\.restore-[a-f0-9]{12}$`).test(path.basename(journal.stage)) || !new RegExp(`^\\.${base}\\.rollback-[a-f0-9]{12}$`).test(path.basename(journal.rollback))) throw new Error("restore journal boundary invalid; manual recovery required");
  if (existsSync(journal.rollback)) {
    let keepCommitted = false;
    if (journal.phase === "committed" && existsSync(journal.dataDir)) try { const manifest = await verifySnapshotDirectory(path.join(backupDir, journal.id), { expectedId: journal.id }); await verifyInstalled(journal.dataDir, manifest); keepCommitted = true; } catch {}
    if (keepCommitted) await rm(journal.rollback, { recursive: true, force: true });
    else { await rm(journal.dataDir, { recursive: true, force: true }); await rename(journal.rollback, journal.dataDir); }
  }
  if (existsSync(journal.stage)) await rm(journal.stage, { recursive: true, force: true }); await rm(journalFile, { force: true });
}
export async function restoreSnapshot({ dataDir, backupDir, id, apply = false, confirm = "" }) {
  dataDir = canonical(dataDir); backupDir = canonical(backupDir); assertSnapshotId(id); const snapshotDir = path.join(backupDir, id);
  if (dataDir === backupDir || backupDir.startsWith(`${dataDir}${path.sep}`)) throw new Error("BACKUP_DIR must be outside DATA_DIR");
  if (!apply) { const manifest = await verifySnapshotDirectory(snapshotDir, { expectedId: id }); return { id, mode: "dry-run", valid: true, files: manifest.files.length, restore: manifest.files.map((row) => row.path), preserve: ["downloads"] }; }
  if (confirm !== `RESTORE ${id} TO ${dataDir}`) throw new Error(`confirmation mismatch; required: RESTORE ${id} TO ${dataDir}`);
  return withLock(backupDir, async () => {
    await assertNoService(dataDir); await recoverJournal(backupDir, dataDir); const manifest = await verifySnapshotDirectory(snapshotDir, { expectedId: id });
    const pre = await createSnapshotImpl({ dataDir, backupDir, reason: `pre-restore:${id}` });
    const parent = path.dirname(dataDir), realParent = await realpath(parent); if (path.dirname(await realpath(dataDir)) !== realParent) throw new Error("DATA_DIR realpath boundary mismatch");
    const suffix = randomBytes(6).toString("hex"), stage = path.join(parent, `.${path.basename(dataDir)}.restore-${suffix}`), rollback = path.join(parent, `.${path.basename(dataDir)}.rollback-${suffix}`), journalFile = path.join(backupDir, ".restore-journal.json");
    await mkdir(stage);
    try {
      const replaced = new Set([...CORE_JSON_FILES, ...(manifest.mode === "full" ? manifest.directories.map((row) => row.path) : [])]);
      for (const entry of await readdir(dataDir, { withFileTypes: true })) if (!replaced.has(entry.name) && entry.name !== ".service-lease") { if (entry.isSymbolicLink()) throw new Error(`symlink refused during restore: ${entry.name}`); await copyRecursive(path.join(dataDir, entry.name), path.join(stage, entry.name)); }
      for (const row of manifest.directories || []) if (row.present) await mkdir(path.join(stage, row.path));
      for (const row of manifest.files) { const target = path.join(stage, ...row.path.split("/")); await mkdir(path.dirname(target), { recursive: true }); await copyFile(path.join(snapshotDir, "files", ...row.path.split("/")), target); }
      await verifyInstalled(stage, manifest); await atomicWriteJson(journalFile, { version: 1, dataDir, stage, rollback, id, phase: "prepared" });
      await rename(dataDir, rollback); await atomicWriteJson(journalFile, { version: 1, dataDir, stage, rollback, id, phase: "data_moved" });
      if (process.env.OPS_TEST_FAILPOINT === "after-data-rename") throw new Error("injected failure after data rename");
      await rename(stage, dataDir); await verifyInstalled(dataDir, manifest);
      if (process.env.OPS_TEST_FAILPOINT === "after-stage-install-before-commit") { process.kill(process.pid, "SIGKILL"); await new Promise(() => {}); }
      await atomicWriteJson(journalFile, { version: 1, dataDir, stage, rollback, id, phase: "committed" });
      await rm(rollback, { recursive: true, force: true }).catch(() => {}); await rm(journalFile, { force: true }).catch(() => {}); return { id, mode: "apply", files: manifest.files.length, preRestoreSnapshotId: pre.id };
    } catch (error) {
      if (existsSync(rollback)) { await rm(dataDir, { recursive: true, force: true }).catch(() => {}); await rename(rollback, dataDir).catch(() => {}); } await rm(stage, { recursive: true, force: true }).catch(() => {}); await rm(journalFile, { force: true }).catch(() => {}); throw error;
    }
  });
}
export async function retention({ backupDir, keep = 7, apply = false }) {
  backupDir = canonical(backupDir); keep = Math.max(1, Number.parseInt(keep, 10) || 7);
  const calculate = async () => { const valid = await listValidSnapshots(backupDir); const fulls = valid.filter((row) => row.mode === "full"); const protectedFull = fulls[0]?.id; const deletable = valid.slice(keep).filter((row) => row.id !== protectedFull).map((row) => row.id); return { valid, deletable }; };
  if (!apply) { const { valid, deletable } = await calculate(); return { mode: "plan", keep, validCount: valid.length, delete: deletable }; }
  return withLock(backupDir, async () => { const { valid, deletable } = await calculate(); for (const id of deletable) { const deleting = path.join(backupDir, `.deleting-${id}-${randomBytes(4).toString("hex")}`); await rename(path.join(backupDir, id), deleting); await rm(deleting, { recursive: true }); } return { mode: "apply", keep, validCount: valid.length, delete: deletable }; });
}
