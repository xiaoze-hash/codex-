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

includesAll(html, [
  '图片采集任务',
  '图片候选标注',
  '图片样本库',
  '短文本流水',
  '短文本采集任务',
  '短文本候选标注',
  '短文本样本库',
  '共用能力',
  '统一样本库',
  '主题包管理',
  '标签体系',
  '图床资产',
  'URL 预检',
  '数据导出',
], "reference sidebar IA label");

includesAll(html, [
  'class="nav-badge"',
  'IMAGE PIPELINE',
  'id="pageTitle"',
  'class="status-chip active-task-chip"',
  'R2 图床',
  'URL 网格',
  '短文本模块已启用',
], "reference header/status chips");

includesAll(html, [
  'class="requirement-grid task-config-layout',
  'class="config-row task-config-main-grid',
  'class="config-card task-form-card',
  '新建 / 编辑图片任务',
  '创建图片任务',
  'class="config-card strategy-card',
  'class="source-strategy-grid strategy-options-grid',
  '采集策略',
  '原有来源和处理组件保留',
  'class="precheck-strip"',
], "reference task config card layout");

// Existing hooks must remain.
includesAll(html, [
  'id="newTaskButton"',
  'id="runTaskButton"',
  'id="saveTaskButton"',
  'id="requirementForm"',
  'name="topic"',
  'name="themePackage"',
  'name="imageCount"',
  'name="primaryJudgeModel"',
  'name="reviewJudgeModel"',
  'name="manualSourceUrls"',
  'name="sources" value="telegram"',
  'name="sources" value="manual"',
  'name="webProviders" value="duckduckgo"',
  'name="ocrEnabled"',
  'id="imageHostFileInput"',
  'id="createImageRemixTaskButton"',
], "existing functional hook");

includesAll(css, [
  '.nav-badge',
  '.page-status-row',
  '.status-chip',
  '.task-config-layout',
  '.task-form-card',
  '.strategy-card',
  '.strategy-options-grid',
  '.precheck-strip',
], "reference styling class");

assert.ok(js.includes('activeModule: "module-task-config"'), "default module should be 图片采集任务 / task config");
assert.ok(html.includes('/styles.css?v=34'), "HTML should bump styles.css cache to v34 or newer");
assert.ok(html.includes('/app.js?v=42'), "HTML should bump app.js cache to v42");

console.log("reference admin layout contract ok");
