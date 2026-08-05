import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const renderStart = source.indexOf("function renderSampleLibraryImages(items)");
const renderEnd = source.indexOf("function openSampleLabelEditor", renderStart);
assert.ok(renderStart >= 0 && renderEnd > renderStart, "应存在统一样本库图片卡片渲染函数");

const renderSource = source.slice(renderStart, renderEnd);
const previewMarkup = renderSource.slice(renderSource.indexOf('<a class="sample-library-thumb"'), renderSource.indexOf('<div class="sample-library-card-body">'));
assert.match(previewMarkup, /<\/a>\s*$/, "图片预览链接必须在卡片正文前正确闭合，避免后续卡片 DOM 嵌套和版式错乱");
assert.doesNotMatch(previewMarkup, /<\/button>/, "图片预览链接不能用 </button> 错误闭合");

console.log("OK unified sample card markup verified");
