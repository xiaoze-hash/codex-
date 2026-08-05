#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const themePackages = JSON.parse(fs.readFileSync(path.join(root, "data/theme-packages.json"), "utf8"));
const military = themePackages.themePackages.find((item) => item.id === "military-national-defense-unit-name-impersonation");
assert.ok(military, "military theme package should exist");

const prompt = military.template?.modelJudgePrompt || "";
assert.match(prompt, /不判断.*仿冒.*批准.*违规|不要判断.*仿冒.*批准.*违规/s, "military prompt should not require proving impersonation/approval/violation");
assert.match(prompt, /命中.*军队.*国防.*武警.*即.*保留|出现.*军队.*国防.*武警.*即.*保留/s, "military prompt should keep visible military/defense/police hits for operator review");
assert.match(prompt, /55\s*[-~—至到]\s*80.*复核|复核.*55\s*[-~—至到]\s*80/s, "military prompt should route borderline 55-80 cases to review rather than hard-rejecting");

assert.match(server, /function\s+sanitizeMilitaryIdentitySearchKeyword\s*\(/, "server should sanitize military query keywords before web search");
assert.match(server, /replace\(\/\^\[-\\s\]+\//, "sanitizer should strip leading markdown bullet/minus prefixes");
assert.match(server, /一二三四五六七八九十.*、/, "sanitizer should detect numbered section headings");
assert.match(server, /sanitizeMilitaryIdentitySearchKeyword\(value\)/, "focused web query builder should use the sanitizer");

console.log("military theme less-overreject contract OK");
