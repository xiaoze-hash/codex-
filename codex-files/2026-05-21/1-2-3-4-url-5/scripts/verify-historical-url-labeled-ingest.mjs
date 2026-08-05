#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const server = fs.readFileSync("server.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const css = fs.readFileSync("public/styles.css", "utf8");

assert.match(server, /async\s+function\s+createHistoricalImportTask\s*\(body\s*=\s*\{\},\s*store\)/, "server should create historical import tasks");
assert.match(server, /请选择带有一级\/二级\/三级标签的标签组后再导入历史URL/, "server must require a complete independent label group before historical import");
assert.match(server, /const labels = await directIngestLabels\(body\)/, "historical import should resolve an independent label snapshot");
assert.match(server, /labelGroupId:\s*labels\.labelGroupId/, "historical task should freeze labelGroupId");
assert.match(server, /labelSnapshot:\s*labels\.labelSnapshot/, "historical task should freeze labelSnapshot");
assert.match(server, /source:\s*"historical_import"/, "historical candidates should be marked as historical_import source");
assert.match(server, /provider:\s*"historical-url-import"/, "historical candidates should preserve provider");
assert.match(server, /model:\s*"manual-label"/, "historical import should be manual-label, not model-generated labels");
assert.match(server, /pathname\s*===\s*"\/api\/historical-url-imports\/ingest"/, "server should expose historical import ingest endpoint");
assert.match(server, /writeApprovedImagesIndex\(store,\s*req\)/, "historical import should refresh approved/export indexes");
assert.match(server, /return task;/, "historical import should return a task for persistence through the mutation queue");

assert.match(html, /class="historicalImportLabelGroup"/, "UI should allow selecting an independent label group before import");
assert.match(html, /id="historicalImportStatusFilter"/, "UI should allow choosing which historical status to import");
assert.match(html, /id="historicalImportLimitInput"/, "UI should limit batch size");
assert.match(html, /class="historicalImportIngestButton[^"']*"/, "UI should expose an ingest button");
assert.match(html, /app\.js\?v=(4[8-9]|[5-9][0-9])/, "HTML should keep app.js cache at or above historical ingest UI changes");

assert.match(app, /function\s+renderAllLabelGroupOptions\s*\(/, "frontend should populate independent label-group options for historical import");
assert.match(app, /async\s+function\s+ingestHistoricalUrlsWithTheme\s*\(/, "frontend should retain a compatible historical ingest action");
assert.match(app, /api\("\/api\/historical-url-imports\/ingest"/, "frontend should call historical ingest endpoint");
assert.match(app, /请先选择标签组，历史URL必须带一\/二\/三级标签入库/, "frontend should block unlabeled historical import");
assert.match(app, /loadHistoricalImportPreview\(\)/, "frontend should refresh historical preview after ingest");
assert.match(app, /historicalImportIngestButton.*ingestHistoricalUrlsWithTheme/s, "ingest button should bind to the ingest action");

assert.match(css, /\.historical-import-actions/, "CSS should style historical import action row");

console.log("OK historical URL labeled ingest contract verified");
