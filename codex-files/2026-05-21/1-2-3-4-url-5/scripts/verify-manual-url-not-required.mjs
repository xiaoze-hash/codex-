import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(new URL("..", import.meta.url).pathname);
const appJs = await readFile(resolve(root, "public/app.js"), "utf8");

assert.ok(!appJs.includes("选择手工 URL 导入时，请至少填写一个图片 URL"), "manual source should not require at least one image URL in frontend validation");
assert.doesNotMatch(
  appJs,
  /sources\.includes\(["']manual["']\)[\s\S]{0,160}sourceConfigs\?\.manual\?\.urls[\s\S]{0,160}issues\.push/,
  "requirementValidation should not push an issue when manual source has empty urls"
);
assert.match(appJs, /sources\.includes\(["']telegram["']\)[\s\S]{0,220}(请至少填写一个频道|请至少绑定一个 TG 频道源)/, "telegram source should still require at least one channel");
assert.match(appJs, /if \(!sources\.length\) issues\.push\(["']请至少选择一个图片来源["']\)/, "at least one source should still be required");

console.log("manual URL is optional when manual source is selected");
