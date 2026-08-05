#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const serverSource = await readFile(new URL("../server.js", import.meta.url), "utf8");
const appSource = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const indexSource = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

assert.match(
  serverSource,
  /function\s+createPipelineRun\s*\(/,
  "server should create a running run record synchronously before long pipeline work starts"
);
assert.match(
  serverSource,
  /function\s+schedulePipelineExecution\s*\(/,
  "server should schedule pipeline execution after replying to POST /run"
);
assert.match(
  serverSource,
  /sendJson\s*\(\s*res\s*,\s*202\s*,\s*\{\s*task\s*,\s*runId\s*\}\s*\)\s*;\s*schedulePipelineExecution\s*\(\s*taskId\s*,\s*runId\s*\)/s,
  "POST /run should return 202 quickly, then start the long pipeline asynchronously"
);
assert.doesNotMatch(
  serverSource,
  /if\s*\(req\.method\s*===\s*"POST"\s*&&\s*action\s*===\s*"run"\s*\)\s*\{[\s\S]*?await\s+executePipeline\s*\(/,
  "POST /run handler must not await executePipeline, otherwise Cloudflare can 524 before the browser receives a response"
);
assert.match(
  serverSource,
  /task\?\.status\s*===\s*"running"\s*\|\|\s*run\?\.status\s*===\s*"running"/,
  "computed review state should preserve running status even if previous ready candidates exist"
);
assert.match(
  appSource,
  /const\s+RUN_POLL_TIMEOUT_MS\s*=\s*(?:[6-9]\d{5,}|\d{7,})\s*;/,
  "frontend polling timeout should be long enough for 200-image runs"
);
assert.match(
  indexSource,
  /app\.js\?v=(?:2[2-9]|[3-9]\d+)/,
  "index.html should bump app.js cache version for async run behavior"
);

console.log("async run 524 guard contract OK");
