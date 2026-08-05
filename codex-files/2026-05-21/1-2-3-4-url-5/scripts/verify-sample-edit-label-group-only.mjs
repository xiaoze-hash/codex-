import assert from "node:assert/strict";
import fs from "node:fs";

const server = fs.readFileSync("server.js", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");

assert.match(html, /id="sampleEditLabelGroup"/, "图片样本编辑面板必须提供标签组选择器");
assert.match(html, /id="textSampleEditLabelGroup"/, "短文本编辑面板必须提供标签组选择器");
assert.doesNotMatch(html, /id="sampleEditPrimaryLabel"|id="sampleEditSecondaryLabel"|id="sampleEditTertiaryLabels"/, "图片样本编辑面板不得自由输入一二三级标签");
assert.doesNotMatch(html, /id="textSampleEditPrimaryLabel"|id="textSampleEditSecondaryLabel"|id="textSampleEditTertiaryLabels"/, "短文本编辑面板不得自由输入一二三级标签");

assert.match(app, /sampleEditLabelGroup:\s*document\.querySelector\("#sampleEditLabelGroup"\)/, "前端必须绑定图片标签组选择器");
assert.match(app, /textSampleEditLabelGroup:\s*document\.querySelector\("#textSampleEditLabelGroup"\)/, "前端必须绑定短文本标签组选择器");
assert.match(app, /const labelGroupId = String\(els\.sampleEditLabelGroup[\s\S]*const body = \{[\s\S]*labelGroupId,/,
  "图片编辑请求应使用已计算的局部 labelGroupId");
assert.match(app, /const labelGroupId = String\(els\.textSampleEditLabelGroup[\s\S]*const body = \{[\s\S]*labelGroupId,/,
  "短文本编辑请求应使用已计算的局部 labelGroupId");
assert.doesNotMatch(app, /primaryLabel:\s*String\(els\.sampleEditPrimaryLabel/, "图片编辑请求不得提交自由文本主标签");
assert.doesNotMatch(app, /primaryLabel:\s*String\(els\.textSampleEditPrimaryLabel/, "短文本编辑请求不得提交自由文本主标签");

assert.match(server, /async function updateApprovedImageLabels\s*\(/, "图片编辑器必须异步解析标签组");
assert.match(server, /async function updateTextSampleLabels\s*\(/, "短文本编辑器必须异步解析标签组");
assert.match(server, /labelGroupId is required for approved image label edit/, "图片编辑 API 必须强制 labelGroupId");
assert.match(server, /labelGroupId is required for text sample label edit/, "短文本编辑 API 必须强制 labelGroupId");
assert.match(server, /candidate\.labelGroupId\s*=\s*labelSnapshot\.id/, "图片样本必须更新 labelGroupId");
assert.match(server, /candidate\.labelSnapshot\s*=\s*structuredClone\(labelSnapshot\)/, "图片样本必须更新标签快照");
assert.match(server, /sample\.labelGroupId\s*=\s*labelSnapshot\.id/, "短文本样本必须更新 labelGroupId");
assert.match(server, /sample\.labelSnapshot\s*=\s*structuredClone\(labelSnapshot\)/, "短文本样本必须更新标签快照");

console.log("PASS sample editors only accept independent label groups");
