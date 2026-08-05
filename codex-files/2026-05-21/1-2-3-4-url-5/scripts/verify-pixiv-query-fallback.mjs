import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const server = readFileSync("server.js", "utf8");

assert.match(
  server,
  /function buildPixivSearchTerms\(/,
  "Pixiv should build a list of focused search terms instead of one over-specific web query"
);

assert.match(
  server,
  /function buildPixivSearchUrl\(query,\s*page\s*=\s*1\)/,
  "Pixiv URL builder should accept one focused query term"
);

assert.match(
  server,
  /for \(const query of searchTerms\)/,
  "Pixiv fetcher should try multiple focused terms until enough candidates are collected"
);

assert.match(
  server,
  /s_mode:\s*"s_tag_full"/,
  "Pixiv should use full tag search for each focused term rather than exact-matching the combined requirement text"
);

assert.match(
  server,
  /pixivSearchQuery:\s*query/,
  "Pixiv candidates should record the actual Pixiv term that found them"
);

console.log("Pixiv query fallback contract is present");
