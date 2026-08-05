import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const themePackages = JSON.parse(readFileSync(new URL("../data/theme-packages.json", import.meta.url), "utf8"));

const taskForm = index.match(/<form id="requirementForm"[\s\S]*?<\/form>/)?.[0] || "";
assert.ok(taskForm, "task requirement form should exist");
assert.doesNotMatch(taskForm, /补充描述|supplement-grid/, "task form should not render the supplemental-description block");
assert.doesNotMatch(taskForm, /name="keywords"|name="style"|name="avoid"|name="modelJudgePrompt"|name="reviewNote"/, "task form should not expose theme-package long-text fields");

const themeEditor = index.match(/<form id="themePackageEditor"[\s\S]*?<\/form>/)?.[0] || "";
assert.ok(themeEditor, "theme package editor should exist");
for (const field of [
  "themePackageKeywords",
  "themePackageStyle",
  "themePackageAvoid",
  "themePackageModelJudgePrompt",
  "themePackageReviewNote"
]) {
  assert.match(themeEditor, new RegExp(`name="${field}"`), `theme package editor should keep ${field}`);
}

for (const snippet of [
  "formData.has(\"keywords\") ? splitList(formData.get(\"keywords\")) : themeKeywords",
  "formData.has(\"style\") ? String(formData.get(\"style\") || \"\").trim() : themeTemplate.style || \"\"",
  "formData.has(\"avoid\") ? splitList(formData.get(\"avoid\")) : themeTemplate.avoid || []",
  "formData.has(\"modelJudgePrompt\") ? String(formData.get(\"modelJudgePrompt\") || \"\").trim() : themeTemplate.modelJudgePrompt || \"\"",
  "formData.has(\"reviewNote\") ? String(formData.get(\"reviewNote\") || \"\").trim() : themeTemplate.reviewNote || \"\""
]) {
  assert.ok(app.includes(snippet), `readRequirementForm should fall back to theme package value: ${snippet}`);
}

assert.match(app, /if \(els\.form\.elements\.keywords\)/, "writeRequirementForm should tolerate hidden keywords field");
assert.match(index, /app\.js\?v=30/, "index should cache-bust app.js after hiding the block");

const militaryPack = themePackages.themePackages.find((pack) => pack.id === "military-identity-impersonation");
assert.ok(militaryPack, "military identity theme package should remain configured");
assert.ok((militaryPack.template?.keywords || militaryPack.keywords || []).length > 20, "military theme package keywords should remain intact");
assert.ok(militaryPack.template?.style, "military theme package style should remain intact");
assert.ok((militaryPack.template?.avoid || []).length > 5, "military theme package exclusions should remain intact");
assert.ok(militaryPack.template?.modelJudgePrompt, "military theme package model prompt should remain intact");
assert.ok(militaryPack.template?.reviewNote, "military theme package review note should remain intact");

console.log("task supplemental description hidden; theme package fields preserved");
