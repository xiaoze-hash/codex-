#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync('public/index.html', 'utf8');
const app = fs.readFileSync('public/app.js', 'utf8');
const css = fs.readFileSync('public/styles.css', 'utf8');

// Workbench must be a global operator dashboard, not the current task pipeline.
assert.match(html, /id="module-workbench"[\s\S]*id="workbenchPrioritySummary"/, '总览应包含“现在最需要处理什么”摘要');
assert.match(html, /id="workbenchKpiGrid"/, '总览应包含首屏 KPI 网格');
assert.match(html, /data-dashboard-action="pending-images"/, '待复核图片 KPI 应可点击');
assert.match(html, /data-dashboard-action="pending-text"/, '待复核短文本 KPI 应存在并清晰显示开发中/0');
assert.match(html, /data-dashboard-action="issue-tasks"/, '失败/无候选任务 KPI 应可点击');
assert.match(html, /data-dashboard-action="url-precheck"/, '待预检 URL KPI 应可点击');
assert.match(html, /data-dashboard-action="export-samples"/, '当前可导出样本 KPI 应可点击');
assert.match(html, /id="workbenchRecentTasks"/, '总览应包含最近任务列表');
assert.match(html, /id="workbenchRecentApproved"/, '总览应包含最近入库记录');
assert.match(html, /id="workbenchExceptionQueue"/, '总览应包含异常队列');

// Preserve current task pipeline, but it should be outside the global workbench module.
const workbenchBlock = html.match(/id="module-workbench"[\s\S]*?<section class="surface remote-state-surface/)?.[0] || '';
assert.ok(!/id="pipelineSteps"/.test(workbenchBlock), '执行流程不应再作为总览主体');
assert.match(html, /id="currentTaskDetail"[\s\S]*id="pipelineSteps"/, '执行流程应保留在当前任务/任务详情区域');

// URL precheck must be a real module target now because dashboard action links to it.
assert.match(html, /href="#module-url-precheck"[^>]*data-module-target="module-url-precheck"/, 'URL 预检应是可进入模块');
assert.match(html, /id="module-url-precheck"/, '应存在 URL 预检模块');

// Frontend behavior contracts.
assert.match(app, /function\s+renderWorkbench\s*\(/, 'app 应实现 renderWorkbench');
assert.match(app, /function\s+handleDashboardAction\s*\(/, 'app 应实现工作台点击跳转');
assert.match(app, /todayPendingImageReviewCount/, '统一 stats 应计算今日待复核图片数量');
assert.match(app, /todayPendingTextReviewCount/, '统一 stats 应计算今日待复核短文本数量');
assert.match(app, /issueTaskCount/, '统一 stats 应计算失败/无候选任务数量');
assert.match(app, /recentTasks/, '统一 stats 应提供最近任务列表');
assert.match(app, /recentApproved/, '统一 stats 应提供最近入库记录');
assert.match(app, /exceptionQueue/, '统一 stats 应提供异常队列');
assert.match(app, /state\.candidateFilter = "pending"[\s\S]*switchModule\("module-candidates"/, '点击待复核图片应进入候选标注并筛选 pending');
assert.match(app, /state\.taskStatusFilter = "attention"[\s\S]*switchModule\("module-task-config"/, '点击异常任务应进入任务列表并筛选异常任务');
assert.match(app, /switchModule\("module-url-precheck"/, '点击待预检 URL 应进入 URL 预检模块');
assert.match(app, /renderWorkbench\(stats\)/, '统一 stats 渲染时应刷新工作台');

assert.match(css, /\.workbench-kpi-grid/, 'CSS 应包含工作台 KPI 网格样式');
assert.match(css, /\.workbench-priority/, 'CSS 应包含首屏优先级摘要样式');
assert.match(css, /\.workbench-list/, 'CSS 应包含工作台列表样式');

console.log('OK workbench dashboard contract verified');
