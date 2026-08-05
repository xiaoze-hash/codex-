import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

const renderStart = app.indexOf("function renderHistoricalImportPreview");
const renderEnd = app.indexOf("async function runUrlPrecheck", renderStart);
assert.ok(renderStart >= 0 && renderEnd > renderStart, "应存在历史补标列表渲染函数");
const render = app.slice(renderStart, renderEnd);

assert.doesNotMatch(render, /records\.slice\(0,\s*12\)/, "历史补标列表不能固定只显示12条");
assert.match(render, /selectedHistoricalUrls/, "历史补标列表应依据已选集合渲染");
assert.match(render, /selectedRecords[\s\S]*remainingRecords/, "已选记录应优先显示，确保已选30条都可见核对");
assert.match(render, /historicalImportLimitInput/, "列表显示量应沿用单次处理数量，默认可显示50条");

const moduleStart = html.indexOf('aria-label="历史 URL 导入待补标"');
const moduleEnd = html.indexOf('class="dataset-scope-toggle"', moduleStart);
const moduleHtml = html.slice(moduleStart, moduleEnd);
assert.equal((moduleHtml.match(/historicalImportIngestButton/g) || []).length, 1, "历史补标工具栏只能保留一个入库按钮");

console.log("OK historical labeling selected-record visibility verified");
