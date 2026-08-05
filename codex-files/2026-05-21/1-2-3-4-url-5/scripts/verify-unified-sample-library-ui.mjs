#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync("public/index.html", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const css = fs.readFileSync("public/styles.css", "utf8");

assert.match(html, /<h2 id="sampleLibraryHeading">全量样本检索(?:\s|<span)/, "shared dataset module should be titled 全量样本检索");
assert.match(html, /data-sample-view="image"[^>]*>[\s\S]*图片样本库/, "image workflow should expose a dedicated image sample-library view");
assert.match(html, /id="sampleLibrarySearchInput"/, "sample library should have a search input");
assert.match(html, /id="sampleLibrarySourceFilter"/, "sample library should have source filter");
assert.match(html, /id="sampleLibraryLabelFilter"/, "sample library should have label filter");
assert.match(html, /id="sampleLibraryGrid"/, "sample library should render a browsable grid");
assert.match(html, /app\.js\?v=(4[6-9]|[5-9][0-9])/, "HTML should keep app.js cache at or above sample-library UI changes");
assert.match(html, /styles\.css\?v=(3[5-9]|[4-9][0-9])/, "HTML should keep styles.css cache at or above sample-library UI changes");

assert.match(app, /approvedImages:\s*\[\]/, "frontend state should store approved sample-library images");
assert.match(app, /async\s+function\s+loadApprovedSampleLibrary\s*\(/, "app should load the unified sample library for browsing");
assert.match(app, /api\(`\/api\/unified-samples\?\$\{params\.toString\(\)\}`/, "sample library should use the unified-samples API so image/text libraries stay consistent");
assert.match(app, /function\s+renderSampleLibrary\s*\(/, "app should render sample-library cards");
assert.match(app, /function\s+filteredSampleLibraryImages\s*\([\s\S]*currentDatasetTaskId\(\)[\s\S]*candidateThemePackageFilter/, "app should filter sample-library cards by dataset scope and theme package");
assert.match(app, /data-copy-sample-url/, "sample cards should expose copy URL buttons");
assert.match(app, /data-edit-sample-label/, "sample cards should expose edit-label buttons");
assert.match(app, /copyVisibleSampleUrls/, "sample library should support copying visible URLs");
assert.match(app, /scopes\.has\("dataset"\)[\s\S]{0,300}loadUnifiedSamples\(\)/, "dataset refresh should also refresh approved sample library");

assert.match(css, /\.sample-library-toolbar/, "CSS should style sample library toolbar");
assert.match(css, /\.sample-library-grid/, "CSS should style sample library grid");
assert.match(css, /\.sample-library-card/, "CSS should style sample library cards");

console.log("OK unified sample library UI contract verified");
