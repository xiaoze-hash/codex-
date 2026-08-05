#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const server = fs.readFileSync("server.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const css = fs.readFileSync("public/styles.css", "utf8");

assert.match(server, /HISTORICAL_EXPORT_DIR/, "server should define a historical export scan directory");
assert.match(server, /HISTORICAL_IMPORT_FILE_PATTERN/, "server should restrict historical scan to poison-test export files");
assert.match(server, /function\s+historicalUrlStatus\s*\(/, "server should classify historical URLs before import");
assert.match(server, /async\s+function\s+historicalImportPreview\s*\(store\)/, "server should build a historical import preview");
assert.match(server, /pathname\s*===\s*"\/api\/historical-url-imports\/preview"/, "server should expose historical import preview API");
assert.match(server, /status:\s*historicalUrlStatus\(url,\s*approvedUrls\)/, "historical records should carry status classification");
assert.match(server, /labelStatus:\s*"needs_label"/, "historical records should default to needs_label rather than direct import");
assert.match(server, /importStatus:\s*"pending_label"/, "historical records should default to pending_label");

assert.match(html, /id="historicalImportRefreshButton"/, "UI should expose a scan historical exports button");
assert.match(html, /id="historicalImportSummary"/, "UI should expose historical import summary");
assert.match(html, /id="historicalImportList"/, "UI should expose historical import preview list");
assert.match(html, /app\.js\?v=(4[7-9]|[5-9][0-9])/, "HTML should keep app.js cache at or above historical import UI changes");
assert.match(html, /styles\.css\?v=(3[6-9]|[4-9][0-9])/, "HTML should keep styles after historical import UI changes");

assert.match(app, /historicalImportPreview:\s*null/, "frontend state should hold historical import preview");
assert.match(app, /async\s+function\s+loadHistoricalImportPreview\s*\(/, "frontend should load historical preview API");
assert.match(app, /api\("\/api\/historical-url-imports\/preview"\)/, "frontend should call historical preview API");
assert.match(app, /function\s+renderHistoricalImportPreview\s*\(/, "frontend should render historical preview");
assert.match(app, /historicalImportRefreshButton.*loadHistoricalImportPreview/s, "historical scan button should trigger preview loading");

assert.match(css, /\.historical-import-panel/, "CSS should style historical import panel");
assert.match(css, /\.historical-import-row/, "CSS should style historical import rows");

console.log("OK historical URL import preview contract verified");
