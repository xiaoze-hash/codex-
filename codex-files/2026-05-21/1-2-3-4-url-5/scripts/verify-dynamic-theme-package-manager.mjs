import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const appJs = await readFile(resolve(root, "public/app.js"), "utf8");
const indexHtml = await readFile(resolve(root, "public/index.html"), "utf8");
const serverJs = await readFile(resolve(root, "server.js"), "utf8");

assert.match(serverJs, /THEME_PACKAGES_FILE\s*=\s*path\.join\(DATA_DIR,\s*["']theme-packages\.json["']\)/, "server should persist theme packages in data/theme-packages.json");
assert.match(serverJs, /async function loadThemePackagesConfig\(/, "server should load editable theme package config");
assert.match(serverJs, /async function saveThemePackagesConfig\(/, "server should save editable theme package config");
assert.match(serverJs, /normalizeThemePackageConfig\(/, "server should normalize and validate theme package config");
assert.match(serverJs, /pathname === ["']\/api\/theme-packages["']/, "server should expose /api/theme-packages collection route");
assert.ok(serverJs.includes("const themePackageMatch = pathname.match(/^\\/api\\/theme-packages\\/([^/]+)$/)"), "server should expose per-theme-package routes");
assert.match(serverJs, /req\.method === ["']POST["'] && pathname === ["']\/api\/theme-packages["']/, "server should allow creating theme packages");
assert.match(serverJs, /req\.method === ["']PATCH["'] && themePackageMatch/, "server should allow editing theme packages");
assert.match(serverJs, /req\.method === ["']DELETE["'] && themePackageMatch/, "server should allow deleting theme packages");

assert.ok(indexHtml.includes("themePackageManager"), "front end should include a theme package manager panel");
assert.ok(indexHtml.includes("themePackageEditor"), "front end should include an editor form");
assert.ok(indexHtml.includes("newThemePackageButton"), "front end should include a new theme package button");
assert.ok(indexHtml.includes("saveThemePackageButton"), "front end should include a save theme package button");
assert.ok(indexHtml.includes("deleteThemePackageButton"), "front end should include a delete theme package button");
assert.ok(indexHtml.includes("saveAsThemePackageButton"), "front end should allow saving the current requirement as a template");

assert.match(appJs, /themePackages:\s*\[\]/, "state should keep loaded theme packages");
assert.match(appJs, /async function loadThemePackages\(/, "front end should load editable theme packages from API");
assert.match(appJs, /function renderThemePackageCards\(/, "front end should render template cards dynamically");
assert.match(appJs, /function renderThemePackageOptions\(/, "front end should render theme package select dynamically");
assert.match(appJs, /function readThemePackageEditor\(/, "front end should read editor fields");
assert.match(appJs, /async function saveThemePackageFromEditor\(/, "front end should save editor changes to API");
assert.match(appJs, /async function deleteThemePackageFromEditor\(/, "front end should delete theme packages through API");
assert.match(appJs, /function openThemePackageEditor\(/, "front end should open editor for existing/new theme packages");
assert.match(appJs, /function saveCurrentRequirementAsThemePackage\(/, "front end should save tuned task settings as a reusable template");
assert.match(appJs, /api\(["']\/api\/theme-packages["']/, "front end should call /api/theme-packages");
assert.match(appJs, /api\(`\/api\/theme-packages\/\$\{encodeURIComponent/, "front end should call per-theme-package API routes");

assert.ok(!indexHtml.includes("data-preset=\"adult-edge\""), "preset cards should not be hardcoded in HTML; 50+ packages must render from config");

console.log("dynamic theme package manager contract OK");
