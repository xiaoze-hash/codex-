import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const css = await readFile(path.join(root, "public", "styles.css"), "utf8");
const html = await readFile(path.join(root, "public", "index.html"), "utf8");

assert.match(html, /<main class="workspace">/, "main layout should still use the workspace container");
assert.match(html, /\/styles\.css\?v=15/, "HTML should bump CSS cache version so browsers fetch the new layout");
assert.match(css, /\.workspace\s*\{[\s\S]*?width:\s*100%;[\s\S]*?max-width:\s*none;/, "workspace should be full-width with no max-width cap");
assert.doesNotMatch(css, /\.workspace\s*\{[\s\S]*?width:\s*min\(1540px,\s*100%\)/, "workspace should not cap desktop width at 1540px");
assert.match(css, /\.workspace\s*\{[\s\S]*?margin:\s*0;/, "workspace should not be centered with auto side margins");
assert.match(css, /\.workspace\s*\{[\s\S]*?padding:\s*10px\s+12px\s+28px;/, "workspace should use very compact full-page gutters");
assert.match(css, /\.workspace\s*\{[\s\S]*?grid-template-columns:\s*minmax\(220px,\s*280px\)\s+minmax\(0,\s*1fr\);[\s\S]*?gap:\s*12px;/, "sidebar should be noticeably narrower and page gaps tighter");
assert.match(css, /\.topbar\s*\{[\s\S]*?min-height:\s*76px;[\s\S]*?padding:\s*12px\s+14px;/, "topbar should be shorter and align to compact gutters");
assert.match(css, /\.main-column\s*\{[\s\S]*?gap:\s*12px;/, "main column should use tighter vertical gaps");
assert.match(css, /\.candidate-grid\s*\{[\s\S]*?padding:\s*10px;[\s\S]*?grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);[\s\S]*?gap:\s*16px;/, "candidate cards should use a fixed 4-column dense review grid with 16px gaps");
assert.match(css, /@media \(min-width:\s*1800px\)\s*\{[\s\S]*?\.workspace\s*\{[\s\S]*?grid-template-columns:\s*260px\s+minmax\(0,\s*1fr\);/, "very wide screens should keep a narrow stable sidebar and let the main pane expand");
assert.match(css, /@media \(max-width:\s*680px\)\s*\{[\s\S]*?\.workspace\s*\{[\s\S]*?padding:\s*8px;/, "mobile gutters should remain compact");

console.log("full-width layout CSS contract OK");
