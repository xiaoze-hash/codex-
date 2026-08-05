import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const serverPath = path.join(ROOT, "server.js");
const themePath = path.join(ROOT, "data", "theme-packages.json");
const textTasksPath = path.join(ROOT, "data", "text-tasks.json");
const textSamplesPath = path.join(ROOT, "data", "text-samples.json");

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function normalizeText(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

function assertHasFunction(source, name) {
  assert.match(source, new RegExp(`function\\s+${name}\\s*\\(`), `server.js should define ${name}()`);
}

const source = fs.readFileSync(serverPath, "utf8");

assert.match(source, /TEXT_TASKS_FILE\s*=\s*path\.join\(DATA_DIR,\s*["']text-tasks\.json["']\)/, "server.js should define TEXT_TASKS_FILE under data/text-tasks.json");
assert.match(source, /TEXT_SAMPLES_FILE\s*=\s*path\.join\(DATA_DIR,\s*["']text-samples\.json["']\)/, "server.js should define TEXT_SAMPLES_FILE under data/text-samples.json");

for (const fn of [
  "normalizeThemePackageSampleTypes",
  "defaultImageConfigFromTemplate",
  "defaultTextConfig",
  "normalizeTextValue",
  "textHash",
  "normalizeTextCandidate",
  "normalizeTextSample",
  "loadTextTasksStore",
  "saveTextTasksStore",
  "loadTextSamplesStore",
  "saveTextSamplesStore",
  "freezeTextSampleLabels"
]) {
  assertHasFunction(source, fn);
}

assert.ok(fs.existsSync(textTasksPath), "data/text-tasks.json should exist after ensureDataFiles");
assert.ok(fs.existsSync(textSamplesPath), "data/text-samples.json should exist after ensureDataFiles");

const textTasks = readJson(textTasksPath);
assert.deepEqual(Object.keys(textTasks).sort(), ["generatedAt", "tasks"].sort(), "text-tasks.json should use { generatedAt, tasks } shape");
assert.ok(Array.isArray(textTasks.tasks), "text-tasks.json tasks should be an array");

const textSamples = readJson(textSamplesPath);
assert.deepEqual(Object.keys(textSamples).sort(), ["generatedAt", "samples"].sort(), "text-samples.json should use { generatedAt, samples } shape");
assert.ok(Array.isArray(textSamples.samples), "text-samples.json samples should be an array");

const themePayload = readJson(themePath);
assert.ok(Array.isArray(themePayload.themePackages), "theme-packages.json should contain themePackages");
assert.ok(themePayload.themePackages.length > 0, "themePackages should not be empty");

for (const pack of themePayload.themePackages) {
  assert.ok(pack.id, "theme package should keep id");
  assert.ok(pack.label, `${pack.id} should keep label`);
  assert.ok(pack.category, `${pack.id} should keep category`);
  assert.ok(typeof pack.primaryLabel === "string", `${pack.id} should keep primaryLabel`);
  assert.ok(typeof pack.secondaryLabel === "string", `${pack.id} should keep secondaryLabel`);
  assert.ok(Array.isArray(pack.tertiaryLabels), `${pack.id} should keep tertiaryLabels array`);
  assert.ok(typeof pack.enabled === "boolean", `${pack.id} should keep enabled`);
  assert.ok(Number.isFinite(Number(pack.order)), `${pack.id} should keep numeric order`);
  assert.ok(Array.isArray(pack.sampleTypes), `${pack.id} should expose sampleTypes`);
  assert.ok(pack.sampleTypes.includes("image"), `${pack.id} legacy package should default to image sample type`);
  assert.ok(pack.sampleTypes.every((type) => ["image", "text"].includes(type)), `${pack.id} sampleTypes should only include image/text`);
  assert.ok(pack.imageConfig && typeof pack.imageConfig === "object", `${pack.id} should expose imageConfig`);
  assert.ok(pack.textConfig && typeof pack.textConfig === "object", `${pack.id} should expose textConfig`);
  assert.ok(Array.isArray(pack.textConfig.textTypes), `${pack.id} textConfig.textTypes should be array`);
  assert.ok(Array.isArray(pack.textConfig.keywords), `${pack.id} textConfig.keywords should be array`);
  assert.ok(Array.isArray(pack.textConfig.variants), `${pack.id} textConfig.variants should be array`);
  assert.ok(Array.isArray(pack.textConfig.regexRules), `${pack.id} textConfig.regexRules should be array`);
  assert.ok(Array.isArray(pack.textConfig.excludeRules), `${pack.id} textConfig.excludeRules should be array`);
}

const sampleText = "  加 微❤️  ABC，测试！\n\t第二行  ";
const normalized = normalizeText(sampleText);
assert.equal(normalized, "加 微❤️ ABC，测试！ 第二行", "test expectation should only trim and collapse whitespace");
assert.equal(sha256(sampleText).length, 64, "sha256 should produce 64 hex chars");
assert.notEqual(sha256(sampleText), sha256(normalized), "rawTextHash and normalizedTextHash may differ when whitespace changes");

const sampleShapeNeedles = [
  "rawTextHash",
  "normalizedTextHash",
  "sourceDetail",
  "themePackageId",
  "themePackageLabel",
  "primaryLabel",
  "secondaryLabel",
  "tertiaryLabels",
  "approvedAt",
  "candidateId"
];
for (const needle of sampleShapeNeedles) {
  assert.match(source, new RegExp(needle), `server.js should include text sample field ${needle}`);
}

assert.doesNotMatch(source, /copyCandidateToStoragePrefix\([^\n]*(text|Text)/, "text helpers must not use image storage/R2 copy path");
assert.doesNotMatch(source, /r2PublicUrl\([^\n]*(text|Text)/, "text helpers must not generate R2 public URLs");

console.log("OK short-text data model contract verified");
