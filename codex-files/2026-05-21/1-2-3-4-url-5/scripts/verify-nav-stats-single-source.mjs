import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

function mustInclude(source, needle, message) {
  assert.ok(source.includes(needle), message || `Missing ${needle}`);
}

function mustNotMatch(source, regex, message) {
  assert.ok(!regex.test(source), message || `Unexpected match ${regex}`);
}

// Static badge numbers caused operator-visible drift. Dynamic modules must start neutral
// and be populated from the single stats/state calculation in app.js.
mustNotMatch(html, /data-module-target="module-candidates"[\s\S]*?<span class="nav-badge">8<\/span>/, '图片候选标注不能保留硬编码 8');
mustNotMatch(html, /data-module-target="module-dataset"[\s\S]*?<span class="nav-badge">444<\/span>/, '统一样本库不能保留硬编码 444');
mustNotMatch(html, /class="status-chip active-task-chip">当前任务：直播人库测试<\/span>/, '顶部当前任务 chip 不能保留硬编码任务名');
mustNotMatch(html, /class="status-chip warning-chip">URL 网格 1 项待处理<\/span>/, '顶部 URL 待处理 chip 不能保留硬编码数量');

// Contract: one stats source drives nav badges, top chips, and module count labels.
mustInclude(app, 'function computeUnifiedStats(', '缺少统一 stats 计算函数 computeUnifiedStats');
mustInclude(app, 'function renderUnifiedStats(', '缺少统一 stats 渲染函数 renderUnifiedStats');
mustInclude(app, 'const stats = computeUnifiedStats();', 'renderUnifiedStats 必须从 computeUnifiedStats 取数');
mustInclude(app, 'setModuleBadge("module-candidates", stats.visibleCandidateCount)', '候选标注 badge 必须来自 visibleCandidateCount');
mustInclude(app, 'setModuleBadge("module-dataset", stats.approvedSampleCount + stats.textApprovedSampleCount)', '全量样本检索 badge 必须来自图片与短文本正式样本总数');
mustInclude(app, 'setModuleBadge("module-url-precheck", stats.pendingUrlPrecheckCount)', 'URL 预检 badge 必须来自 pendingUrlPrecheckCount');
mustInclude(app, 'els.poisonDatasetCount.textContent = `${stats.exportUrlCount} 条 URL`', '正式导出数量必须使用持久化预检通过的 exportUrlCount');
mustInclude(app, 'updateTopStatusChips(stats)', '顶部状态 chip 必须由统一 stats 更新');

// All data-loading and filter-changing render paths should refresh the unified stats.
for (const fn of ['renderTaskList', 'renderCandidates', 'renderHistoricalImportPreview', 'renderImageHostUrls', 'renderSourceMatrix']) {
  const pattern = new RegExp(`function ${fn}\\([\\s\\S]*?\\n}`);
  const match = app.match(pattern);
  assert.ok(match, `缺少 ${fn}`);
  assert.ok(match[0].includes('renderUnifiedStats('), `${fn} 未刷新统一 stats`);
}

console.log('nav stats single-source contract passed');
