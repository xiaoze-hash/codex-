import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
const js = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");

const taskModule = html.match(/<div[^>]+id="module-task-config"[\s\S]*?<div class="workbench-dashboard module-anchor module-page" id="module-workbench"/)?.[0] || "";
assert(taskModule, "应能定位图片采集任务模块");

assert.match(taskModule, /class="[^"]*task-config-three-pane[^"]*"/, "图片采集任务页应采用三块布局容器 task-config-three-pane");
assert.match(taskModule, /<aside[^>]+class="[^"]*task-config-left[^"]*"[\s\S]*id="taskList"/, "左侧应是任务列表，并保留 taskList 钩子");
assert.match(taskModule, /<section[^>]+class="[^"]*task-config-center[^"]*"[\s\S]*id="requirementForm"/, "中间应是新建/编辑图片采集任务表单，并保留 requirementForm");
assert.match(taskModule, /<aside[^>]+class="[^"]*task-config-right[^"]*"[\s\S]*class="[^"]*task-config-check-card[^"]*"[\s\S]*创建前检查[\s\S]*id="requirementChecklist"[\s\S]*class="[^"]*task-config-summary-card[^"]*"[\s\S]*当前任务摘要[\s\S]*id="taskConfigSummary"/, "右侧应明确拆成创建前检查卡片和当前任务摘要卡片");

assert.doesNotMatch(taskModule, /class="creation-assistant"/, "不应再把主题包列表、创建前检查铺在表单上方");
assert.match(taskModule, /<select name="themePackage"[\s\S]*<\/select>[\s\S]*id="manageThemePackagesButton"/, "主题包应以选择器为主，并提供管理主题包按钮");
assert.match(taskModule, /id="themePackageManagementPanel"[\s\S]*id="themePackageManager"[\s\S]*id="presetActions"[\s\S]*id="themePackageEditor"/, "主题包管理应收纳到独立区域/弹层，保留管理、列表、编辑器钩子");
assert.match(taskModule, /id="themePackageManagementPanel"[^>]*hidden/, "主题包管理区域默认应隐藏，点击管理主题包后再打开");

for (const label of ["基础信息", "来源配置", "模型配置", "入库策略"]) {
  assert.match(taskModule, new RegExp(`<h3[^>]*>${label}<\\/h3>`), `表单应包含分组：${label}`);
}

for (const name of ["topic", "themePackage", "imageCount", "sampleType", "sources", "webProviders", "manualSourceUrls", "directIngestFileInput", "ocrEnabled", "primaryJudgeModel", "reviewJudgeModel", "modelJudgeEnabled", "modelMinScore", "directIngestMode", "writeNotionEnabled"]) {
  assert.match(taskModule, new RegExp(`(?:name|id)="${name}"`), `应保留/新增字段钩子：${name}`);
}

assert.match(css, /\.workspace\s*{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)/, "workspace 应交给任务页三栏使用，不再保留左半屏两栏壳");
assert.match(css, /\.task-config-three-pane\s*{[\s\S]*grid-template-columns:\s*minmax\(240px,\s*300px\)\s+minmax\(520px,\s*1fr\)\s+minmax\(380px,\s*480px\)/, "CSS 应定义充分利用宽度的左/中/右三栏布局，右栏不应太窄");
assert.match(css, /\.task-config-right\s*{[\s\S]*min-width:\s*380px/, "右侧检查/摘要栏应有最小宽度避免拥挤换行");
assert.match(css, /\.requirement-checklist\s*{[\s\S]*display:\s*grid/, "CSS 应提供创建前检查逐项列表样式");
assert.match(css, /\.current-task-detail-surface\s*{[\s\S]*opacity:\s*0\.74/, "当前任务详情/执行流程默认应弱化");
assert.match(html, /<details[^>]+id="currentTaskDetail"/, "当前任务详情应默认折叠为 details，不抢占创建主路径");

assert.match(js, /manageThemePackagesButton:\s*document\.querySelector\("#manageThemePackagesButton"\)/, "JS 应注册管理主题包按钮");
assert.match(js, /requirementChecklist:\s*document\.querySelector\("#requirementChecklist"\)/, "JS 应注册逐项创建前检查容器");
assert.match(js, /function buildRequirementCheckItems/, "JS 应逐项生成创建前检查：主题、主题包、来源、数量、OCR、模型、入库策略、Notion");
assert.match(js, /creationReadiness\.textContent\s*=\s*validation\.ok \? "可运行" : `还差 \$\{validation\.issues\.length\} 项`/, "总状态应显示可运行 / 还差 N 项");
assert.match(js, /renderTaskConfigSummary/, "JS 应渲染当前任务摘要");
for (const label of ["主题", "主题包", "来源", "数量", "OCR", "模型", "入库策略", "Notion"]) {
  assert.match(js, new RegExp(`label:\\s*"${label}"`), `创建前检查应包含：${label}`);
}
assert.match(html, /\/styles\.css\?v=43/);
assert.match(html, /\/app\.js\?v=55/);

console.log("OK simplified task config layout contract verified");
