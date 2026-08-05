#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

function requireApp(pattern, message) {
  assert.match(app, pattern, message);
}

requireApp(
  /const\s+REVIEW_ACTION_TIMEOUT_MS\s*=\s*\d+;/,
  "review actions should have an explicit timeout guard so UI cannot stay stuck forever"
);
requireApp(
  /function\s+reviewActionLabel\s*\(/,
  "frontend should derive a human label for approve/ignore actions"
);
requireApp(
  /function\s+renderReviewInProgress\s*\(/,
  "frontend should render immediate feedback while ignoring/approving selected samples"
);
requireApp(
  /function\s+refreshDerivedReviewStats\s*\(/,
  "derived export/source stats should refresh through a separate non-blocking helper"
);
requireApp(
  /Promise\.allSettled\s*\(\s*\[\s*loadPoisonDataset\s*\(\s*\)\s*,\s*loadSourceMatrix\s*\(\s*\)\s*\]/,
  "review action must not keep the whole UI busy while derived stats refresh; use allSettled"
);
requireApp(
  /const\s+payload\s*=\s*await\s+withTimeout\s*\(\s*api\(`/,
  "review API call should be wrapped with a timeout guard"
);
requireApp(
  /renderReviewInProgress\s*\(\s*readyIds\s*,\s*reviewStatus\s*\)/,
  "reviewCandidates should optimistically remove/hide ignored samples before awaiting derived refresh"
);
requireApp(
  /setBusy\s*\(\s*false\s*\)[\s\S]{0,220}refreshDerivedReviewStats\s*\(\s*\)\.catch/,
  "reviewCandidates should release busy state before background derived stat refresh catches errors"
);
assert.match(html, /app\.js\?v=(?:1[8-9]|[2-9]\d+)/, "app cache version should be bumped for review-stability fix");
assert.match(html, /styles\.css\?v=(?:1[8-9]|[2-9]\d+)/, "style cache version should move with app cache version");

console.log("review action stability contract OK");
