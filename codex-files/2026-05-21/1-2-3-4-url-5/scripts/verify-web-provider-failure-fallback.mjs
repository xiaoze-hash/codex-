#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const server = await readFile(new URL("../server.js", import.meta.url), "utf8");
const themePackages = JSON.parse(await readFile(new URL("../data/theme-packages.json", import.meta.url), "utf8"));

assert.match(server, /const providerAttempts\s*=\s*\[\]/, "web crawl should track attempted providers, not just errors");
assert.match(server, /providerAttempts\.push\(provider\)/, "each provider attempt should be recorded");
assert.match(server, /failedProviders\.size\s*===\s*attemptedProviders\.size/, "web source should throw only when every attempted provider failed");
assert.match(server, /return candidates\.slice\(0, limit\)/, "web source should still return partial/empty non-fatal results when at least one provider responded");

const military = themePackages.themePackages.find((item) => item.id === "military-identity-impersonation")
  || themePackages.themePackages.find((item) => String(item.id || "").startsWith("military-"));
assert.ok(military, "a military-style theme package must exist for provider fallback coverage");
const providers = military.template?.sourceConfigs?.web?.providers || [];
assert.ok(providers.includes("bing"), "military theme should keep Bing as web provider");
assert.ok(providers.includes("duckduckgo"), "military theme should keep DuckDuckGo when available");
assert.ok(providers.includes("google_direct"), "military theme should include google_direct fallback for low/no TG supply");

console.log("web provider failure fallback contract verified");
