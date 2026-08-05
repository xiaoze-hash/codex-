import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const appJs = await readFile(resolve(root, "public/app.js"), "utf8");
const indexHtml = await readFile(resolve(root, "public/index.html"), "utf8");
const serverJs = await readFile(resolve(root, "server.js"), "utf8");

const requiredPackages = [
  ["adult-edge", "色情擦边"],
  ["adult-ads", "成人广告"],
  ["gambling", "赌博引流"],
  ["bloody-violence", "暴恐血腥"],
  ["political-sensitive", "政治敏感"],
  ["contraband", "违禁品"],
  ["scam-traffic", "诈骗引流"],
  ["qr-contact", "二维码/联系方式引流"]
];

for (const [id, label] of requiredPackages) {
  assert.match(serverJs, new RegExp(`id:\\s*["']${id}["']`), `server theme package missing ${id}`);
  assert.match(appJs, new RegExp(`themePackage:\\s*["']${id}["']|["']${id}["']:\\s*\\{`), `frontend fallback preset missing ${id}`);
  assert.match(`${serverJs}\n${appJs}`, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `theme package label missing ${label}`);
}

assert.match(indexHtml, /name="themePackage"/, "form should expose explicit themePackage field");
assert.match(indexHtml, /<span>主题包<\/span>/, "themePackage field should use black-sample copy");
const readRequirementFormBlock = appJs.match(/function readRequirementForm\(\) \{([\s\S]*?)\n\}/)?.[1] || "";
assert.match(readRequirementFormBlock, /formData\.get\("themePackage"\)/, "readRequirementForm should read themePackage from form data");
assert.match(readRequirementFormBlock, /themePackage:\s*themePackageId/, "readRequirementForm should persist selected themePackage into requirement");
const writeRequirementFormBlock = appJs.match(/function writeRequirementForm\([^)]*\) \{([\s\S]*?)\n\}/)?.[1] || "";
assert.match(writeRequirementFormBlock, /elements\.themePackage[^\n]*\.value\s*=\s*requirement\.themePackage|elements\.themePackage[^\n]*\.value\s*=\s*requirement\.themePackage\s*\|\||form\.elements\.themePackage[^\n]*\.value\s*=\s*requirement\.themePackage/, "writeRequirementForm should write themePackage");
assert.match(appJs, /\["主题包",\s*themePackageText\[requirement\.themePackage\]/, "preview should show selected theme package label");
assert.match(serverJs, /themePackage:\s*normalizeThemePackageId\(input\.themePackage\)/, "server should normalize persisted requirement.themePackage");

const forbiddenGenericPresets = ["camping", "product", "people", "露营封面", "产品图", "人物场景", "春季户外露营", "电商产品展示图"];
for (const text of forbiddenGenericPresets) {
  assert.ok(!indexHtml.includes(text), `generic preset should be removed from HTML: ${text}`);
}

const presetBlock = appJs.match(/let requirementPresets = \{([\s\S]*?)\n\};/)?.[1] || "";
assert.ok(presetBlock, "requirementPresets block missing");
for (const [id] of requiredPackages) {
  assert.match(presetBlock, new RegExp(`themePackage:\\s*["']${id}["']`), `preset missing themePackage ${id}`);
  assert.match(indexHtml, /id="presetActions"/, "HTML should expose dynamic preset container for package cards");
  assert.match(appJs, /data-theme-package=\"\$\{escapeHtml\(pack\.id\)\}\"/, `dynamic preset card should link package ${id}`);
}

const expectedBlackSampleTerms = [
  "黑样本模板",
  "阶段1",
  "成人广告样本",
  "赌博引流样本",
  "诈骗引流样本",
  "二维码/联系方式引流样本"
];
for (const text of expectedBlackSampleTerms) {
  assert.ok(indexHtml.includes(text) || appJs.includes(text), `missing black-sample UI copy: ${text}`);
}

const modelPromptMatches = [...presetBlock.matchAll(/modelJudgePrompt:\s*"([^"]+)"/g)].map((match) => match[1]);
assert.ok(modelPromptMatches.length >= 8, "each black-sample preset should define a model judge prompt");
for (const prompt of modelPromptMatches) {
  assert.match(prompt, /黑样本|违规|引流|检测|拦截/, `model prompt should be black-sample specific: ${prompt}`);
}

console.log("black sample theme templates contract OK");
