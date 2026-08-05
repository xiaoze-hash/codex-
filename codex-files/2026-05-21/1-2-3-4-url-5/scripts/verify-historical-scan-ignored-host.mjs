import assert from "node:assert/strict";
import fs from "node:fs";

const server = fs.readFileSync("server.js", "utf8");

assert.match(server, /HISTORICAL_SCAN_IGNORED_HOSTS/, "historical scan should define ignored hosts");
assert.match(server, /img\.gupiaozhanshen\.com/, "retired .com image host must be ignored");
assert.match(server, /img\.gupiaozhanshen\.cc/, "retired .cc image host must be ignored");
assert.match(server, /historicalUrlIgnored\(url\)/, "historical scan must filter ignored URLs before building records");

console.log("OK retired historical host exclusion verified");
