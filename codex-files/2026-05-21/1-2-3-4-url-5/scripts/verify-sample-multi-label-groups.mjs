import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync("public/index.html", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const server = fs.readFileSync("server.js", "utf8");

assert.match(html, /id="sampleEditLabelGroup"[^>]*multiple/, "图片样本标签编辑器应支持标签组多选");
assert.match(html, /id="textSampleEditLabelGroup"[^>]*multiple/, "短文本样本标签编辑器应支持标签组多选");
assert.match(app, /selectedLabelGroupIds\s*\(/, "前端应读取多选标签组 ID");
assert.match(app, /labelGroupIds,/, "保存请求应提交 labelGroupIds");
assert.match(app, /labelGroupIdsForSample\s*\(/, "编辑器应回显样本已有的多个标签组");
assert.match(app, /labelSnapshots/, "样本卡片和搜索应读取多个标签快照");
assert.match(server, /resolveLabelGroupSnapshots\s*\(/, "服务端应批量解析标签组快照");
assert.match(server, /labelGroupIds/, "服务端样本模型应保存 labelGroupIds");
assert.match(server, /labelSnapshots/, "服务端样本模型应保存 labelSnapshots");
assert.match(server, /labelGroupIds is required/, "服务端应要求至少选择一个标签组");

console.log("OK multi-label-group sample contract verified");
