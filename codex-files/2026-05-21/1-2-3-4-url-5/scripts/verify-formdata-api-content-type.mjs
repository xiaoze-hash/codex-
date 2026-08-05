#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const apiStart = source.indexOf("async function api(path, options = {})");
const apiEnd = source.indexOf("\nasync function withTimeout", apiStart);
assert.ok(apiStart >= 0 && apiEnd > apiStart, "应能定位 api 请求帮助函数");
const apiSource = source.slice(apiStart, apiEnd);

assert.match(apiSource, /FormData/, "api 请求帮助函数必须识别 FormData 请求体");
assert.match(apiSource, /content-type["']?\s*\]\s*=|delete\s+headers\[["']content-type["']\]/i, "FormData 请求不得强制 application/json Content-Type，必须让浏览器写入 multipart boundary");

console.log(JSON.stringify({ ok: true, contract: "FormData uses browser-generated multipart Content-Type with boundary" }));
