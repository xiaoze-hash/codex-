#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const indexPath = path.join(ROOT, "public", "index.html");
const appPath = path.join(ROOT, "public", "app.js");
const stylesPath = path.join(ROOT, "public", "styles.css");

const index = fs.readFileSync(indexPath, "utf8");
const app = fs.readFileSync(appPath, "utf8");
const styles = fs.readFileSync(stylesPath, "utf8");

function sectionHtml(id) {
  const re = new RegExp(`<section\\b[^>]*id=["']${id}["'][\\s\\S]*?<\\/section>`, "m");
  const match = index.match(re);
  assert.ok(match, `missing section #${id}`);
  return match[0];
}

function navHtml(id) {
  const re = new RegExp(`<a\\b[^>]*data-module-target=["']${id}["'][\\s\\S]*?<\\/a>`, "m");
  const match = index.match(re);
  assert.ok(match, `missing nav link for ${id}`);
  return match[0];
}

function versionOf(asset) {
  const re = new RegExp(`${asset.replace(".", "\\.")}\\?v=(\\d+)`);
  const match = index.match(re);
  assert.ok(match, `missing cache-busted ${asset}`);
  return Number(match[1]);
}

const uploadNav = navHtml("module-multimedia-upload");
assert.match(uploadNav, /融媒体本地上传/);
assert.doesNotMatch(uploadNav, /建设中/, "upload nav must no longer be marked coming soon");
assert.match(uploadNav, /<span class="nav-badge">表格<\/span>|<span class="nav-badge">预检<\/span>/, "upload nav should advertise the table preflight feature");

for (const id of ["module-multimedia-tasks", "module-multimedia-candidates"]) {
  const section = sectionHtml(id);
  assert.doesNotMatch(section, /multimedia-coming-soon/, `${id} has advanced beyond the phase1 placeholder`);
  assert.doesNotMatch(navHtml(id), /建设中/, `${id} nav badge should now show a live count`);
}
for (const id of ["module-multimedia-samples"]) {
  const section = sectionHtml(id);
  assert.match(section, /multimedia-coming-soon/, `${id} must remain a construction placeholder`);
  assert.match(section, /建设中/, `${id} must still honestly say 建设中`);
  assert.match(navHtml(id), /建设中/, `${id} nav badge must remain 建设中`);
}

const uploadSection = sectionHtml("module-multimedia-upload");
assert.doesNotMatch(uploadSection, /multimedia-coming-soon/, "upload page should be real, not coming-soon");
assert.doesNotMatch(uploadSection, /当前不可上传|待明确真实文件/, "upload page should not use the old unavailable placeholder");
assert.match(uploadSection, /xlsx-preflight|融媒体本地上传预检|本地上传预检/, "upload page should describe the xlsx preflight feature");
assert.match(uploadSection, /id="multimediaXlsxFileInput"[^>]+type="file"[^>]+accept="[^"]*\.xlsx/, "upload page needs a .xlsx file input");
assert.match(uploadSection, /id="preflightMultimediaXlsxButton"/, "upload page needs a preflight button");
assert.match(uploadSection, /id="multimediaPreflightSummary"/, "upload page needs a summary card target");
assert.match(uploadSection, /id="multimediaPreflightRows"/, "upload page needs row preview target");
assert.match(uploadSection, /仅预检不入库/, "must explicitly state readonly preflight");
assert.match(uploadSection, /正式来源字段内部保存/, "must state source fields are stored internally");
assert.match(uploadSection, /审核学院\s*24\s*列/, "must state audit-college 24-column support");
assert.doesNotMatch(uploadSection, /来源平台|来源链接/, "source platform/link must not appear as import template columns in the UI copy");

assert.ok(versionOf("styles.css") >= 84, "styles.css cache version should be bumped from v=83");
assert.ok(versionOf("app.js") >= 83, "app.js cache version should be bumped from v=82");

for (const id of [
  "multimediaXlsxFileInput",
  "preflightMultimediaXlsxButton",
  "multimediaPreflightSummary",
  "multimediaPreflightRows"
]) {
  assert.match(app, new RegExp(`${id}:\\s*document\\.querySelector\\(\\"#${id}\\"\\)`), `app.js must reference #${id}`);
}

assert.match(app, /function\s+validateMultimediaXlsxPreflightForm\s*\(/, "app.js needs file-selection validation");
assert.match(app, /function\s+renderMultimediaXlsxPreflight\s*\(/, "app.js needs a renderer for preflight results");
assert.match(app, /async\s+function\s+preflightMultimediaXlsx\s*\(/, "app.js needs an upload/preflight action");
assert.match(app, /new\s+FormData\s*\(\s*\)/, "preflight action must use FormData");
assert.match(app, /\.append\(\s*["']file["']\s*,\s*file\s*\)/, "preflight action must send multipart field named file");
assert.match(app, /\/api\/multimedia-samples\/xlsx-preflight/, "preflight action must call the completed backend endpoint");
assert.doesNotMatch(app, /xlsx-preflight[\s\S]{0,240}content-type/i, "do not manually set Content-Type around the multipart xlsx-preflight call");
assert.match(app, /preflightMultimediaXlsxButton\?\.addEventListener\(\s*"click"\s*,\s*preflightMultimediaXlsx\s*\)/, "preflight button must be bound to the action");
assert.match(app, /multimediaXlsxFileInput\?\.addEventListener\(\s*"change"\s*,\s*validateMultimediaXlsxPreflightForm\s*\)/, "file input change must update button state");
assert.match(app, /contract[^\n]+multimedia_xlsx_preflight_readonly_v1|multimedia_xlsx_preflight_readonly_v1[^\n]+contract/, "renderer must surface/verify the readonly contract");
assert.match(app, /summary\.validRows|validRows/, "renderer must show valid rows");
assert.match(app, /summary\.invalidRows|invalidRows/, "renderer must show invalid rows");
assert.match(app, /summary\.pendingRows|pendingRows/, "renderer must show pending rows");
assert.match(app, /currentContent|repliedContent|parentContent/, "row preview must render multimedia content groups");
assert.match(app, /correctResultStatus|correctPrimaryCategory|correctTags/, "row preview must render expected result fields");

assert.match(styles, /multimedia-preflight|multimedia-upload/, "styles should include lightweight multimedia upload/preflight styling");

console.log(JSON.stringify({ ok: true, contract: "multimedia phase1 UI xlsx preflight", files: ["public/index.html", "public/app.js", "public/styles.css"] }));
