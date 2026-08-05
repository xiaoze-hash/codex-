import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync("public/index.html", "utf8");
const css = fs.readFileSync("public/styles.css", "utf8");

assert.match(css, /--bg:\s*#eef5ff;/, "overall app background should use the requested pale blue tone");
assert.match(css, /--surface-soft:\s*#f5f9ff;/, "soft surfaces should move from gray-green to pale blue");
assert.match(css, /--line:\s*#d6e4f7;/, "borders should harmonize with the pale blue background");
assert.match(css, /\.app-shell\s*\{[\s\S]*?grid-template-columns:\s*232px\s+minmax\(0,\s*1fr\);[\s\S]*?background:\s*var\(--bg\);/, "app shell should be slightly wider and use the pale-blue background");
assert.match(css, /\.module-brand\s+strong\s*\{[\s\S]*?font-size:\s*18px;/, "left sidebar brand should be larger");
assert.match(css, /\.module-nav-label\s*\{[\s\S]*?font-size:\s*12px;/, "left sidebar group labels should be larger");
assert.match(css, /\.module-nav\s+a\s*\{[\s\S]*?min-height:\s*38px;[\s\S]*?font-size:\s*15px;/, "left sidebar module links should be larger and easier to click");
assert.match(css, /\.nav-badge\s*\{[\s\S]*?font-size:\s*12px;/, "left sidebar count badges should scale with larger nav text");
assert.match(html, /styles\.css\?v=\d+/, "HTML should carry a CSS cache-busting version after sidebar/background style changes");

console.log("blue shell/sidebar style contract OK");
