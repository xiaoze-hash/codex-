import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync("public/app.js", "utf8");
const html = readFileSync("public/index.html", "utf8");

assert.match(
  app,
  /function hiddenFromCandidateGrid\(candidate\) \{[\s\S]*?NON_EXPORTABLE_REVIEW_STATUSES\.has\(candidate\?\.reviewStatus\)[\s\S]*?accessMode === "rejected"[\s\S]*?\}/,
  "candidate grid should have a dedicated helper for hiding non-exportable review statuses"
);

assert.match(
  app,
  /const NON_EXPORTABLE_REVIEW_STATUSES = new Set\(\["ignored", "skipped", "rejected"\]\);/,
  "frontend should treat ignored/skipped/rejected as non-exportable hidden statuses"
);

assert.match(
  app,
  /if \(hiddenFromCandidateGrid\(candidate\)\) return false;/,
  "filteredCandidates should hide ignored/skipped/rejected candidates from the normal grid"
);

assert.match(
  app,
  /const existingIds = new Set\(candidates\.filter\(\(candidate\) => !hiddenFromCandidateGrid\(candidate\)\)\.map\(\(candidate\) => candidate\.id\)\);/,
  "renderCandidates should prune selected ids for candidates hidden after ignore"
);

assert.doesNotMatch(
  html,
  /data-filter="ignored"|data-filter="rejected"/,
  "normal candidate filter chips should not keep ignored/rejected pools visible after ignore-all"
);

assert.match(html, /app\.js\?v=(?:1[7-9]|[2-9]\d+)/, "app cache version should be bumped so browsers fetch the fix");
assert.match(html, /styles\.css\?v=(?:1[7-9]|[2-9]\d+)/, "style cache version should move with app cache version");

console.log("ignored candidate hiding UI contract is present");
