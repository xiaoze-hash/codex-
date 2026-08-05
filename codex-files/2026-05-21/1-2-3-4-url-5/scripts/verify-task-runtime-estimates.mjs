import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const server = readFileSync("server.js", "utf8");
const app = readFileSync("public/app.js", "utf8");
const html = readFileSync("public/index.html", "utf8");

assert.match(server, /function\s+estimateTaskRunDurationMs\s*\(/, "server should expose an estimateTaskRunDurationMs helper");
assert.match(server, /function\s+finishedRunDurationMs\s*\(/, "server should compute finished run durations from startedAt/finishedAt");
assert.match(server, /estimatedRunDurationMs\s*:/, "task summaries/detail responses should include estimatedRunDurationMs");
assert.match(server, /latestRunDurationMs\s*:/, "task summaries/detail responses should include latestRunDurationMs");

assert.match(app, /function\s+formatDuration\s*\(/, "frontend should format duration values for display");
assert.match(app, /function\s+estimatedRuntimeLabel\s*\(/, "frontend should centralize estimated runtime label copy");
assert.match(app, /预计运行/, "frontend should show estimated runtime copy");
assert.match(app, /estimatedRunDurationMs/, "frontend should read estimatedRunDurationMs from API payloads");
assert.match(app, /latestRunDurationMs/, "frontend should read latestRunDurationMs from API payloads");
assert.match(app, /task-meta runtime|task-runtime/, "task list rows should include a runtime-specific UI hook");

assert.match(html, /app\.js\?v=(2[4-9]|[3-9]\d+)/, "app.js cache version should be bumped after runtime-estimate frontend changes");

console.log("task runtime estimate contract verified");
