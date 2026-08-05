import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const html = await readFile(path.join(root, "public/index.html"), "utf8");
const app = await readFile(path.join(root, "public/app.js"), "utf8");
const css = await readFile(path.join(root, "public/styles.css"), "utf8");

assert.match(html, /class="page-status-row"/, "顶部应保留可按模块控制的状态区");
assert.match(app, /function updateTopbarContext\s*\(/, "顶部栏应按当前模块切换语义");
assert.match(app, /module-text-samples/, "短文本样本库应纳入模块语义判断");
assert.match(app, /TEXT PIPELINE/, "短文本模块应使用 TEXT PIPELINE 标识");
assert.match(app, /isAggregateSampleView[\s\S]*SAMPLE LIBRARY/, "全量样本检索应使用聚合样本库语义而非图片流水语义");
assert.match(app, /isAdminModule[\s\S]*ADMIN/, "标签体系/主题包等共用管理页应使用管理语义");
assert.match(app, /pageStatusRow\.hidden\s*=\s*!showImageStatus/, "图片专属状态行应按模块显隐");
assert.match(app, /newTaskButton\.hidden\s*=\s*!showImageTaskAction/, "非图片任务工作流不应显示图片新建任务入口");
assert.match(app, /updateTopbarContext\(targetId,\s*sourceLink\)/, "共享模块应把来源链接传给顶部栏以区分图片样本库和全量样本检索");
assert.match(html, /data-module-title="主题包管理"/, "主题包管理快捷入口标题不应显示为图片采集任务");
assert.match(css, /\.page-status-row\[hidden\]\s*\{[\s\S]*display:\s*none\s*!important/, "状态行 hidden 必须覆盖 .page-status-row display:flex，否则短文本页仍会显示图片状态");

console.log("PASS: module-aware topbar context contract");
