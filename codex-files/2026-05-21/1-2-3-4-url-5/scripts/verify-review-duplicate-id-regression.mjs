#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const server = await readFile(new URL("../server.js", import.meta.url), "utf8");

assert.match(
  server,
  /function\s+findReviewTargetCandidates\s*\(/,
  "server should resolve review targets through a helper that can disambiguate duplicate candidate ids"
);
assert.match(
  server,
  /findReviewTargetCandidates\s*\(\s*task\s*,\s*uniqueCandidateIds\s*\)/,
  "review route should use findReviewTargetCandidates instead of filtering all same-id candidates"
);
assert.doesNotMatch(
  server,
  /const\s+targets\s*=\s*task\.candidates\.filter\s*\(\s*\(?\s*item\s*\)?\s*=>\s*uniqueCandidateIds\.includes\s*\(\s*item\.id\s*\)\s*\)/,
  "review route must not select every candidate sharing the same id, because duplicate skipped rows can block ready originals"
);
assert.match(
  server,
  /candidates\.filter\s*\(\s*\(?\s*candidate\s*\)?\s*=>\s*candidate\.id\s*===\s*id\s*\)[\s\S]{0,260}candidate\.pipelineStatus\s*===\s*"ready"/,
  "review target helper should prefer the ready candidate for a duplicated id"
);

console.log("review duplicate-id regression contract OK");
