import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync("public/app.js", "utf8");
const html = readFileSync("public/index.html", "utf8");
const joined = `${html}\n${app}`;

for (const phrase of [
  "黑样本抓取平台",
  "候选样本",
  "待标注",
  "已入库",
  "已忽略",
  "收入样本库",
  "忽略",
  "黑样本数据集",
  "样本状态",
  "批量入库",
  "批量忽略"
]) {
  assert.match(joined, new RegExp(phrase), `UI should contain black-sample copy: ${phrase}`);
}

for (const stale of [
  "候选图片",
  "待复核",
  "已通过",
  "已驳回",
  "批量通过",
  "批量驳回",
  "复核状态",
  "投毒测试数据",
  "人工复核",
  "确认驳回"
]) {
  assert.doesNotMatch(joined, new RegExp(stale), `UI should not use review-console copy: ${stale}`);
}

assert.match(app, /确认忽略[\s\S]{0,220}不会进入黑样本数据集/, "ignore confirmation should explain black-sample consequence");
assert.match(app, /已入库 \$\{count\} 张/, "approved status should be presented as black-sample ingestion");
assert.match(app, /已忽略 \$\{count\} 张/, "rejected status should be presented as ignored samples");

console.log("black sample platform copy contract is present");
