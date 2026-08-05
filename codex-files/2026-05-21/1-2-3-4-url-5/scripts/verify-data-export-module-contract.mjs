import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const js = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");

assert.match(html, /href="#module-data-export"[\s\S]*data-module-target="module-data-export"[\s\S]*>数据导出</, "左侧数据导出应进入独立导出页");
assert.match(html, /id="module-data-export"[\s\S]*导出前摘要/, "数据导出页应包含导出前摘要");
assert.match(html, /id="module-data-export"[\s\S]*图片样本导出/, "数据导出页应包含图片样本导出");
assert.match(html, /id="module-data-export"[\s\S]*短文本样本导出/, "数据导出页应包含短文本样本导出");
assert.match(html, /id="module-data-export"[\s\S]*历史导出记录/, "数据导出页应包含历史导出记录");
for (const id of [
  "dataExportSummary",
  "imageSampleExportPanel",
  "textSampleExportPanel",
  "dataExportHistory",
  "dataExportImageCsvLink",
  "dataExportImageJsonLink",
  "dataExportImageTxtLink",
  "dataExportCopyImageUrlsButton"
]) {
  assert.match(html, new RegExp(`id="${id}"`), `数据导出模块缺少 ${id}`);
}
assert.match(html, /总数[\s\S]*通过 URL 数[\s\S]*被排除 URL 数[\s\S]*字段 schema/, "导出前摘要应展示总数、通过 URL、排除 URL、字段 schema");

assert.match(js, /function renderDataExportSummary/, "前端应渲染导出前摘要");
assert.match(js, /function renderDataExportHistory/, "前端应渲染历史导出记录");
assert.match(js, /function recordDataExportHistory/, "前端应记录历史导出操作");
assert.match(js, /copyDataExportImageUrls/, "前端应支持复制导出 URL");
assert.match(js, /dataExportImageCsvLink/, "前端应注册图片 CSV 导出入口");
assert.match(js, /shortTextExportCount|textSampleExportPanel/, "短文本导出面板应有占位计数/状态");
assert.match(js, /renderDataExportSummary\(.*\)/s, "数据变化后应刷新数据导出摘要");

assert.match(server, /approvedImageRecords\(store, req\)/, "图片导出来源应来自 approved 样本");
assert.match(server, /const exportableRecords = records\.filter\(\(record\) => record\.exportable === true\)/, "导出必须只包含 URL 预检通过的 exportable 记录");
assert.match(server, /url_error|url_status|exportable/, "导出记录应包含预检状态和失败原因字段");
assert.match(html, /\/styles\.css\?v=\d+/);
assert.match(html, /\/app\.js\?v=\d+/);

console.log("OK data export module contract verified");
