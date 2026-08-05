import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");

const rejectFn = server.match(/function shouldRejectSearchResultForRequirement\(item, requirement\) \{[\s\S]*?\n\}/)?.[0] || "";
assert.ok(rejectFn, "shouldRejectSearchResultForRequirement should exist");

assert.doesNotMatch(
  rejectFn,
  /item\?\.searchQuery|item\?\.webKeyword/,
  "military result reject gate must not inspect searchQuery/webKeyword because military queries intentionally contain negative terms like -赛马/-horse"
);

assert.match(server, /-赛马 -马术 -马匹 -horse -racing -thoroughbred -jockey/, "military queries should keep horse-racing negative terms");
assert.match(server, /shouldRejectSearchResultForRequirement\(candidate, requirement\)/, "web candidates should still pass through the result reject gate");

console.log("military search negative terms no longer self-reject all results");
