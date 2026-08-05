#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const server = await readFile(new URL("../server.js", import.meta.url), "utf8");
const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

assert.match(
  app,
  /function\s+normalizeReviewStatusForApi\s*\(\s*reviewStatus\s*\)[\s\S]*?reviewStatus\s*===\s*["']ignored["']\s*\?\s*["']rejected["']\s*:\s*reviewStatus/,
  "frontend must translate operator-facing ignored into backend reviewStatus=rejected before POST /review"
);

assert.doesNotMatch(
  app,
  /body:\s*JSON\.stringify\s*\(\s*\{\s*candidateIds:\s*readyIds,\s*reviewStatus\s*\}\s*\)/,
  "reviewCandidates must not send raw reviewStatus directly; ignored is not a backend enum"
);

assert.match(
  app,
  /body:\s*JSON\.stringify\s*\(\s*\{\s*candidateIds:\s*readyIds,\s*reviewStatus:\s*apiReviewStatus\s*\}\s*\)/,
  "main review POST should send normalized apiReviewStatus"
);

assert.match(
  app,
  /body:\s*JSON\.stringify\s*\(\s*\{\s*candidateIds:\s*ids,\s*reviewStatus:\s*normalizeReviewStatusForApi\s*\(\s*reviewStatus\s*\)\s*\}\s*\)/,
  "undo review POST should also normalize historical ignored statuses"
);

assert.match(
  server,
  /\[\s*["']pending["']\s*,\s*["']approved["']\s*,\s*["']rejected["']\s*\]\.includes\(body\.reviewStatus\)/,
  "backend reviewStatus enum should remain the storage/API contract: pending, approved, rejected"
);

assert.match(html, /app\.js\?v=(?:3[6-9]|[4-9]\d+)/, "app cache version should be bumped after ignore-status fix");

console.log("ignore reviewStatus normalization contract OK");
