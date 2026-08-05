import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync("public/index.html", "utf8");
const css = fs.readFileSync("public/styles.css", "utf8");

function includesAll(source, values, label) {
  for (const value of values) {
    assert.ok(source.includes(value), `${label} missing: ${value}`);
  }
}

// Keep all existing behavior hooks while changing layout.
includesAll(html, [
  'id="newTaskButton"',
  'id="runTaskButton"',
  'id="taskList"',
  'id="requirementForm"',
  'id="themePackageManager"',
  'id="directIngestFileInput"',
  'id="uploadFileInput"',
  'id="imageHostFileInput"',
  'id="imageHostUploadButton"',
  'id="createImageRemixTaskButton"',
  'id="poisonDatasetCount"',
  'id="sourceMatrixBody"',
  'id="candidateGrid"',
], "existing hook");

// New operator shell with persistent left module navigation.
includesAll(html, [
  'class="app-shell"',
  'class="module-sidebar"',
  'class="module-nav"',
  'class="app-content"',
  'id="module-workbench"',
  'id="module-task-config"',
  'id="module-direct-upload"',
  'id="module-remix"',
  'id="module-dataset"',
  'id="module-source-matrix"',
  'id="module-candidates"',
  'id="module-system"',
], "new layout hook");

includesAll(html, [
  '工作台',
  '图片样本',
  '任务配置',
  '本地上传/图床',
  '图片二创',
  '数据集导出',
  '多源矩阵',
  '候选标注',
  '短文本样本（预留）',
  '其他业务（预留）',
], "left nav label");

assert.ok(html.includes('/styles.css?v=32'), "HTML should bump stylesheet cache to v32");

// CSS contract for a cleaner, extensible console shell.
includesAll(css, [
  '.app-shell',
  'grid-template-columns: 216px minmax(0, 1fr)',
  '.module-sidebar',
  '.module-nav',
  '.module-nav a',
  '.module-nav a.active',
  '.app-content',
  '.module-anchor',
  '.compact-dashboard-grid',
], "layout CSS");

assert.ok(!html.includes('<body>\n    <header class="topbar">'), "topbar should be nested inside app-content, not be the whole body shell");
assert.ok(css.includes('@media (max-width: 900px)'), "layout should include responsive collapse for left nav");

console.log("operator navigation layout contract ok");
