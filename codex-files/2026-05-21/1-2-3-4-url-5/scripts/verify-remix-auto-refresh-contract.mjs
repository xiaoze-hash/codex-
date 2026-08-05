#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync("public/app.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");

assert.match(app, /taskAutoRefreshIds:\s*new Set\(\)/, "frontend state should track active auto-refresh polling tasks");
assert.match(app, /async\s+function\s+refreshAfterTaskSettled\s*\(taskId,\s*options\s*=\s*\{\}\)/, "app should provide a reusable task-settled refresh helper");
assert.match(app, /state\.taskAutoRefreshIds\.has\(taskId\)/, "refresh helper should dedupe polling by task id");
assert.match(app, /await\s+pollTaskUntilRunSettles\(taskId,\s*options\.initialTask\s*\|\|\s*null\)/, "refresh helper should poll task detail until the run settles");
assert.match(app, /await\s+loadTasks\(settledTask\.id\s*\|\|\s*taskId\)/, "refresh helper should reload task list and selected task after completion");
assert.match(app, /await\s+loadRemoteState\(\)/, "refresh helper should refresh uploads/image-host state after task completion");
assert.match(app, /await\s+loadPoisonDataset\(\)/, "refresh helper should refresh dataset exports after task completion");
assert.match(app, /await\s+loadSourceMatrix\(\)/, "refresh helper should refresh source matrix after task completion");
assert.match(app, /refreshAfterTaskSettled\(payload\.task\.id,\s*\{[\s\S]*initialTask:\s*payload\.task[\s\S]*directIngest:\s*remixDirectIngest/, "createImageRemixTask should start auto-refresh polling for both normal and direct-ingest remix tasks");
assert.match(app, /二创任务已创建，后台会自动刷新生成结果/, "normal remix creation toast should tell the operator auto-refresh is active");
assert.match(html, /app\.js\?v=(4[5-9]|[5-9][0-9])/, "HTML should keep app.js cache at or above the remix auto-refresh fix");

console.log("OK remix auto-refresh contract verified");
