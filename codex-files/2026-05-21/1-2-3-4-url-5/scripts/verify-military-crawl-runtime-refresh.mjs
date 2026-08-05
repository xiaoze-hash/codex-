#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const server = await readFile(new URL("../server.js", import.meta.url), "utf8");
const app = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const config = await readFile(new URL("../data/theme-packages.json", import.meta.url), "utf8");
const themePackages = JSON.parse(config).themePackages;
const military = themePackages.find((pack) => pack.id === "military-identity-impersonation");

assert.ok(military, "military identity theme package should exist");
assert.match(server, /function\s+shouldRejectSearchResultForRequirement\s*\(/, "server should have a theme-specific search-result reject filter");
assert.match(server, /horse-\?racing|thoroughbred|jockey|赛马|马术|马匹/, "server should reject horse racing / equestrian drift for military identity queries");
assert.match(server, /-赛马 -马术 -马匹 -horse -racing -thoroughbred -jockey/, "military web queries should include negative search terms");
assert.match(server, /shouldRejectSearchResultForRequirement\(candidate, requirement\)/, "fetchWebImageCandidates should filter irrelevant search results before adding candidates");
assert.match(server, /estimatedRunDurationMs\s*:\s*estimateTaskRunDurationMs\(task\)/, "task list summaries should include estimated runtime");
assert.match(server, /copy\.estimatedRunDurationMs\s*=\s*estimateTaskRunDurationMs\(copy\)/, "task detail responses should include estimated runtime");
assert.match(server, /task\?\.status\s*===\s*"running"\s*\|\|\s*run\?\.status\s*===\s*"running"/, "computed review state should preserve running state");
assert.match(app, /const\s+latestPayload\s*=\s*await\s+api\(`\/api\/tasks\/\$\{encodeURIComponent\(settledTask\.id\)\}`\)/, "frontend should refetch task detail when run settles");
assert.match(app, /resetCandidateWorkspace\(\);\s*\n\s*renderCurrentTask\(\);/, "frontend should reset and render candidate grid after final refetch");
assert.ok((military.template?.avoid || []).some((item) => /赛马|马术|horse/i.test(item)), "theme package avoid list should mention horse racing drift");
assert.deepEqual(military.template?.sources, ["web", "manual"], "military theme template should not include pixiv or telegram by default");
assert.ok(!(military.template?.sourceConfigs?.web?.providers || []).includes("google"), "military theme should not default to API Google provider");

console.log("military crawl runtime refresh fixes verified");
