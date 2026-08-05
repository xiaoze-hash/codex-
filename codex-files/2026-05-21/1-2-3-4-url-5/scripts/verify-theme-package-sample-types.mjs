import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const serverPath = path.join(ROOT, "server.js");
const appPath = path.join(ROOT, "public", "app.js");
const htmlPath = path.join(ROOT, "public", "index.html");
const themePath = path.join(ROOT, "data", "theme-packages.json");

const server = fs.readFileSync(serverPath, "utf8");
const app = fs.readFileSync(appPath, "utf8");
const html = fs.readFileSync(htmlPath, "utf8");
const themePayload = JSON.parse(fs.readFileSync(themePath, "utf8"));

function assertMatch(text, regex, message) {
  assert.match(text, regex, message);
}

assertMatch(server, /function\s+normalizeThemePackageSampleTypes\s*\(/, "server should normalize sampleTypes");
assertMatch(server, /sampleTypes\s*=\s*normalizeThemePackageSampleTypes\(input,\s*existing\)/, "server normalizeThemePackageConfig should derive sampleTypes");
assertMatch(server, /imageConfig\s*=\s*defaultImageConfigFromTemplate\(/, "server normalizeThemePackageConfig should derive imageConfig");
assertMatch(server, /textConfig\s*=\s*defaultTextConfig\(/, "server normalizeThemePackageConfig should derive textConfig");

assert.ok(Array.isArray(themePayload.themePackages), "theme-packages.json should contain themePackages array");
for (const pack of themePayload.themePackages) {
  assert.ok(Array.isArray(pack.sampleTypes), `${pack.id} should persist sampleTypes`);
  assert.ok(pack.sampleTypes.length > 0, `${pack.id} sampleTypes should not be empty`);
  assert.ok(pack.sampleTypes.every((type) => ["image", "text"].includes(type)), `${pack.id} sampleTypes should only include image/text`);
  assert.ok(pack.imageConfig && typeof pack.imageConfig === "object", `${pack.id} should persist imageConfig`);
  assert.ok(pack.textConfig && typeof pack.textConfig === "object", `${pack.id} should persist textConfig`);
  for (const key of ["textTypes", "keywords", "variants", "regexRules", "excludeRules"]) {
    assert.ok(Array.isArray(pack.textConfig[key]), `${pack.id} textConfig.${key} should be array`);
  }
}

for (const needle of [
  'name="themePackageSampleTypes" value="image"',
  'name="themePackageSampleTypes" value="text"',
  'name="themePackageTextTypes"',
  'name="themePackageTextKeywords"',
  'name="themePackageTextVariants"',
  'name="themePackageRegexRules"',
  'name="themePackageExcludeRules"',
  'name="themePackageGenerationNotes"',
  'name="themePackageNormalizationNotes"'
]) {
  assert.ok(html.includes(needle), `theme package editor should include ${needle}`);
}

assertMatch(app, /function\s+themePackageSupportsSampleType\s*\(/, "frontend should expose themePackageSupportsSampleType");
assertMatch(app, /function\s+imageThemePackages\s*\(/, "frontend should expose imageThemePackages");
assertMatch(app, /function\s+textThemePackages\s*\(/, "frontend should expose textThemePackages");
assertMatch(app, /function\s+renderTextThemePackageOptions\s*\(/, "frontend should have reusable text theme-package option renderer for future short-text task UI");
assertMatch(app, /const\s+packages\s*=\s*imageThemePackages\(\)/, "image task theme select should list image-capable packages only");
assertMatch(app, /themePackageSampleTypes/g, "frontend editor should read/write sampleTypes fields");
assertMatch(app, /themePackageTextTypes/g, "frontend editor should read/write textTypes");
assertMatch(app, /themePackageTextKeywords/g, "frontend editor should read/write text keywords");
assertMatch(app, /\btextConfig\b/, "frontend save payload should include textConfig");
assertMatch(app, /\bimageConfig\b/, "frontend save payload should include imageConfig");
assertMatch(app, /\bsampleTypes\b/, "frontend save payload should include sampleTypes");

assert.doesNotMatch(app, /primaryLabel\s*=\s*String\([^\n]*\|\|\s*["']黑样本["']/, "frontend should not default primaryLabel to 黑样本 in theme editor");

console.log("OK theme-package sampleTypes/imageConfig/textConfig contract verified");
