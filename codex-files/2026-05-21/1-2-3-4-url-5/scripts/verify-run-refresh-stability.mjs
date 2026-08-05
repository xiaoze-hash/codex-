#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const indexSource = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

function requireMatch(pattern, message) {
  assert.match(appSource, pattern, message);
}

function requireIndexMatch(pattern, message) {
  assert.match(indexSource, pattern, message);
}

requireMatch(
  /const\s+RUN_POLL_INTERVAL_MS\s*=\s*\d+;/,
  "frontend should define a polling interval for long-running task runs"
);
requireMatch(
  /const\s+RUN_POLL_TIMEOUT_MS\s*=\s*\d+;/,
  "frontend should define a timeout guard for long-running task runs"
);
requireMatch(
  /async\s+function\s+pollTaskUntilRunSettles\s*\(/,
  "frontend should poll the task detail endpoint until the run is no longer running"
);
requireMatch(
  /await\s+pollTaskUntilRunSettles\s*\(\s*payload\.task\.id\s*,\s*payload\.task\s*\)/,
  "runCurrentTask should not render only the immediate POST /run response; it must poll latest task detail"
);
requireMatch(
  /resetCandidateWorkspace\s*\(\s*\)/,
  "runCurrentTask should reset stale candidate search/filter/selection state before a fresh run"
);
requireMatch(
  /renderRunInProgress\s*\(/,
  "frontend should render an explicit running state instead of leaving old empty candidate results visible"
);
requireMatch(
  /流程运行中，正在刷新最新候选样本|正在生成候选样本，请稍候/,
  "candidate grid should show an explicit in-progress message while a run is executing"
);
requireMatch(
  /await\s+loadTasks\s*\(\s*settledTask\.id\s*\)/,
  "runCurrentTask should reload task list/detail using the settled task after polling"
);
requireIndexMatch(
  /app\.js\?v=(?:1[7-9]|[2-9]\d+)/,
  "index.html should bump app.js cache version so browsers do not keep stale run-refresh behavior"
);

console.log("run refresh stability contract OK");
