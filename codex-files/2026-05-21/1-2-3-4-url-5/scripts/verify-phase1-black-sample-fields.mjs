import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = await readFile(path.join(root, "server.js"), "utf8");
const app = await readFile(path.join(root, "public/app.js"), "utf8");
const html = await readFile(path.join(root, "public/index.html"), "utf8");

function mustInclude(source, needle, label) {
  assert.ok(source.includes(needle), `${label}: missing ${needle}`);
}

function mustMatch(source, regex, label) {
  assert.ok(regex.test(source), `${label}: missing ${regex}`);
}

// 1. 有效样本标准字段化
mustInclude(server, "category", "candidate records include category");
mustInclude(server, "themePackage", "candidate records include themePackage");
mustInclude(server, "validSample", "candidate records include validSample");
mustInclude(server, "validReason", "candidate records include validReason");
mustInclude(server, "sampleType", "candidate records include sampleType");
mustInclude(server, "sampleType: \"black\"", "black sample type is explicit");
mustInclude(server, "applyBlackSampleMetadata", "black sample metadata helper exists");

// 2. 主题包 v1：5–8 个主题包、关键词、目标数量、入库数量、接口/导出筛选
const themePackageMatches = server.match(/id:\s*"[a-z0-9-]+"[\s\S]*?targetCount:\s*\d+[\s\S]*?keywords:\s*\[/g) || [];
assert.ok(themePackageMatches.length >= 5 && themePackageMatches.length <= 8, `expected 5-8 theme packages, got ${themePackageMatches.length}`);
mustInclude(server, "THEME_PACKAGES_V1", "theme package v1 config exists");
mustInclude(server, "themePackageStats", "theme package stats include approved count");
mustMatch(server, /searchParams\.get\("themePackage"\)/, "poison export supports themePackage query filter");
mustInclude(app, "candidateThemePackageFilter", "UI state has theme package filter");
mustInclude(html, "candidateThemePackageFilter", "UI has theme package filter select");

// 3. ignored/skipped/rejected 导出门禁统一
mustMatch(server, /EXPORTABLE_REVIEW_STATUSES\s*=\s*new Set\(\[\s*"approved"\s*\]\)/, "only approved is exportable");
mustMatch(server, /NON_EXPORTABLE_REVIEW_STATUSES\s*=\s*new Set\(\[[\s\S]*"ignored"[\s\S]*"skipped"[\s\S]*"rejected"[\s\S]*\]\)/, "ignored/skipped/rejected are non-exportable");
mustInclude(server, "isExportableCandidate", "shared export gate helper exists");
mustMatch(server, /reviewStatus must be pending, approved, ignored, skipped, or rejected\./, "review API accepts explicit statuses");

console.log("phase1 black-sample fields/theme/export-gates contracts OK");
