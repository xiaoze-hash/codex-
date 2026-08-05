#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
const start = source.indexOf("async function parseTextSpreadsheet(file = {})");
const end = source.indexOf("\nfunction textValuesFromSpreadsheet", start);
assert.ok(start >= 0 && end > start, "应能定位本地短文本 XLSX 解析函数");
const parser = source.slice(start, end);

assert.doesNotMatch(parser, /spawnSync\(\s*["']python3["']/, "本地短文本 XLSX 解析不得依赖 PATH 中不确定的 python3");
assert.match(parser, /spawnSync\(\s*historicalTextImportPython\(\)/, "本地短文本 XLSX 解析应复用已验证的 Python 解释器选择器");

console.log(JSON.stringify({ ok: true, contract: "local XLSX upload uses the verified Python interpreter" }));
