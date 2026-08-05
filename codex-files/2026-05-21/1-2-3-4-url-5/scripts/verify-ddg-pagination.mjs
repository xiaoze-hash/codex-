import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync("server.js", "utf8");
const fetchMatch = source.match(/async function fetchWebImageCandidates\(requirement, limit\) \{[\s\S]*?\n\}/);
assert(fetchMatch, "fetchWebImageCandidates function must exist");
const fetchBody = fetchMatch[0];

const queryFetchStart = source.indexOf("async function fetchDuckDuckGoQueryResults");
const webFetchStart = source.indexOf("async function fetchWebImageCandidates", queryFetchStart);
assert(queryFetchStart >= 0 && webFetchStart > queryFetchStart, "web source should have a DuckDuckGo per-query fetch helper");
const queryFetchBody = source.slice(queryFetchStart, webFetchStart);

assert.match(fetchBody, /for\s*\(const query of queries\)/, "web image fetch should iterate focused web queries");
assert.match(fetchBody, /providerLoaders[\s\S]*fetchDuckDuckGoQueryResults/, "web image fetch should keep DuckDuckGo wired as one provider loader");
assert.match(queryFetchBody, /while\s*\(|for\s*\(/, "DuckDuckGo helper should loop through multiple result pages");
assert.match(queryFetchBody, /next/i, "DuckDuckGo helper should use next page cursor/path");
assert.match(queryFetchBody, /maxPages|WEB_IMAGE_MAX_PAGES/i, "DuckDuckGo helper should have a max page guard");
assert.match(queryFetchBody, /collected|candidates|results/i, "DuckDuckGo helper should accumulate results across pages");

console.log("DuckDuckGo pagination integration is wired");
