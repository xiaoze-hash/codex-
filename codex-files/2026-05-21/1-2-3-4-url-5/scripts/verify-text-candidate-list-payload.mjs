import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
const route = source.match(/if \(req\.method === "GET" && pathname === "\/api\/text-tasks"\) \{([\s\S]*?)\n  \}/)?.[1] || "";

assert.ok(route, "应存在 GET /api/text-tasks 路由");
assert.match(
  route,
  /map\(textTaskForResponse\)/,
  "短文本候选页的数据接口必须返回 candidates；仅返回 textTaskSummary 会让侧栏显示数量但列表为空"
);

console.log("PASS: GET /api/text-tasks returns candidate records for review UI");
