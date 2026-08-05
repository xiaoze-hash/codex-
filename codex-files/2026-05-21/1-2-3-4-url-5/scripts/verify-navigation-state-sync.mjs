#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync("public/index.html", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const css = fs.readFileSync("public/styles.css", "utf8");

assert.match(html, /id="pageTitle">图片采集任务<\/h1>/, "topbar pageTitle hook should exist");
assert.match(html, /data-module-target="module-workbench"[^>]*data-module-title="工作台总览"/, "总览 nav should map to 工作台总览 title");
assert.match(html, /data-module-target="module-candidates"[^>]*data-module-title="图片候选标注"/, "候选标注 nav should map to title");
assert.match(html, /data-module-target="module-direct-upload"[^>]*data-module-title="图片本地上传"/, "本地上传 nav should map to 图片本地上传 title");
assert.match(html, /data-module-target="module-remix"[^>]*data-module-title="图片二创"/, "图片二创 nav should map to title");
assert.match(html, /data-module-target="module-label-taxonomy"[^>]*data-module-title="标签体系"/, "标签体系 should be a real navigable module");
assert.match(html, /<span>URL 预检<\/span><span class="nav-badge">0<\/span>/, "URL 预检 badge should start neutral and be filled from unified stats");
assert.match(html, /<a href="#module-task-config"[^>]*>[\s\S]*?<span>主题包管理<\/span><span class="nav-badge">快捷入口<\/span><\/a>/, "theme package management should remain a task-config shortcut");
assert.match(html, /<a href="#module-url-precheck" data-module-target="module-url-precheck"[^>]*><span>URL 预检<\/span><span class="nav-badge">0<\/span><\/a>/, "URL 预检 should be a real navigable module with dynamic stats badge");
assert.match(html, /app\.js\?v=\d+/, "HTML should carry an app.js cache-busting version");
assert.match(html, /styles\.css\?v=\d+/, "HTML should carry a styles.css cache-busting version");

assert.match(app, /const\s+moduleTitles\s*=\s*\{[\s\S]*"module-workbench":\s*"工作台总览"[\s\S]*"module-remix":\s*"图片二创"/, "app should define module title map");
assert.match(app, /pageTitle:\s*document\.querySelector\("#pageTitle"\)/, "app should bind pageTitle element");
assert.match(app, /function\s+updateModuleTitle\s*\(/, "app should update page title on module switch");
assert.match(app, /window\.history\.pushState\(\{ moduleId: targetId \},\s*"",\s*`#\$\{targetId\}`\)/, "switchModule should sync URL hash");
assert.match(app, /function\s+initialModuleFromHash\s*\(/, "app should restore module from URL hash");
assert.match(app, /window\.addEventListener\("hashchange"/, "app should respond to hash changes");
assert.match(app, /switchModule\(initialModuleFromHash\(\),\s*\{ updateHash:\s*false,\s*scroll:\s*false \}\)/, "init should restore module from hash");
assert.match(app, /aria-current/, "active nav should set aria-current");
assert.match(app, /aria-disabled[\s\S]*preventDefault/, "disabled nav links should not navigate");

assert.match(css, /\.module-nav a\[aria-disabled="true"\][\s\S]*cursor:\s*not-allowed/, "disabled nav links should be visually disabled");
assert.match(css, /pointer-events:\s*none/, "disabled nav links should not be clickable");

console.log("OK navigation state sync contract verified");
