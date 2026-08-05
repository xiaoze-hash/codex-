import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync("public/index.html", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const server = fs.readFileSync("server.js", "utf8");

const navStart = html.indexOf('<nav class="module-nav"');
const navEnd = html.indexOf('</nav>', navStart);
const nav = html.slice(navStart, navEnd);

assert.match(nav, /<span class="module-nav-label">图片流水<\/span>[\s\S]*图片采集任务[\s\S]*图片候选标注[\s\S]*data-sample-view="image"[\s\S]*图片样本库[\s\S]*本地上传/, "图片流水应完整包含任务、标注、样本库和上传");
assert.match(nav, /<span class="module-nav-label">短文本流水<\/span>[\s\S]*短文本采集任务[\s\S]*短文本候选标注[\s\S]*短文本样本库[\s\S]*短文本本地上传/, "短文本流水应包含表格本地上传入口");
assert.match(nav, /<span class="module-nav-label">融媒体流水<\/span>[\s\S]*融媒体采集任务[\s\S]*融媒体候选标注[\s\S]*融媒体样本库[\s\S]*融媒体本地上传/, "融媒体流水应包含完整入口");
assert.match(nav, /data-sample-view="all"[\s\S]*全量样本检索/, "共用能力应提供全量样本检索");
assert.doesNotMatch(nav, />统一样本库</, "侧栏不应继续使用统一样本库旧名称");

assert.match(html, /id="module-text-upload"/, "应提供短文本本地表格上传页面");
assert.match(html, /id="textSpreadsheetFileInput"[^>]*accept="[^"]*\.csv[^"]*\.xlsx/, "短文本上传应接受 CSV/XLSX");
assert.match(app, /async function uploadTextSpreadsheet\s*\(/, "前端应实现短文本表格上传");
assert.match(server, /\/api\/text-tasks\/spreadsheet-upload/, "后端应提供短文本表格上传接口");
assert.match(server, /parse-text-spreadsheet\.py/, "XLSX 上传应通过受控解析脚本读取首个工作表");

for (const id of ["module-multimedia-tasks", "module-multimedia-candidates", "module-multimedia-samples", "module-multimedia-upload"]) {
  assert.ok(html.includes(`id="${id}"`), `应提供 ${id} 页面`);
}

assert.match(app, /applySampleLibraryView\s*\(/, "图片样本库与全量检索应通过明确视图切换复用统一数据源");
assert.match(app, /"module-dataset": "全量样本检索"/, "模块标题应更新为全量样本检索");

console.log("OK workflow sample-library information architecture verified");
