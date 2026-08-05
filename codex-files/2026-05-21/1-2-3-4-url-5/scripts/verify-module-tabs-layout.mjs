import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync("public/index.html", "utf8");
const css = fs.readFileSync("public/styles.css", "utf8");
const js = fs.readFileSync("public/app.js", "utf8");

function includesAll(source, values, label) {
  for (const value of values) {
    assert.ok(source.includes(value), `${label} missing: ${value}`);
  }
}

// Existing image functionality must remain wired.
includesAll(html, [
  'id="module-task-config"',
  'id="module-direct-upload"',
  'id="module-remix"',
  'id="module-dataset"',
  'id="module-source-matrix"',
  'id="module-candidates"',
  'id="imageHostFileInput"',
  'id="imageHostUploadButton"',
  'id="createImageRemixTaskButton"',
  'id="directIngestButton"',
  'id="candidateGrid"',
], "html feature/module hook");

// Navigation should switch visible modules instead of leaving one very long page.
includesAll(html, [
  'data-module-target="module-workbench"',
  'data-module-target="module-task-config"',
  'data-module-target="module-direct-upload"',
  'data-module-target="module-remix"',
  'data-module-target="module-dataset"',
  'data-module-target="module-source-matrix"',
  'data-module-target="module-candidates"',
], "module nav target");

includesAll(css, [
  '.module-page',
  '.module-page[hidden]',
  '.module-page.active',
  '.hidden-system-panel',
], "module visibility CSS");

includesAll(js, [
  'function switchModule',
  'function bindModuleNavigation',
  'data-module-target',
  'module-page',
  'bindModuleNavigation();',
], "module switching JS");

assert.ok(html.includes('/app.js?v=41'), "HTML should bump app.js cache to v41");
assert.ok(html.includes('/styles.css?v=32'), "HTML should bump styles.css cache to v32");
assert.ok(html.includes('remote-state-surface hidden-system-panel'), "remote state should be hidden into system panel, not visible in the daily long page");

console.log("module tabs layout contract ok");
