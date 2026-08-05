#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const app = fs.readFileSync(path.join(root, "public", "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "public", "styles.css"), "utf8");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const html = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");

assert.match(app, /function\s+isImageUpload\s*\(/, "frontend should expose an isImageUpload helper");
assert.match(app, /const\s+imageUploads\s*=\s*uploads\.filter\(isImageUpload\)/, "renderUploads should filter upload list to image files only");
assert.match(app, /renderRemixUploadOptions\(imageUploads\)/, "remix source select should receive only image uploads");
assert.match(app, /<img[^>]+class="upload-thumb"[^>]+src="\$\{escapeHtml\(item\.url\)\}"/s, "upload list rows should render image thumbnails");
assert.match(app, /class="upload-delete-button"/s, "upload rows should include a delete button");
assert.match(app, /async\s+function\s+deleteUpload\s*\(/, "frontend should implement deleteUpload");
assert.match(app, /fetch\(`\/api\/uploads\/\$\{encodeURIComponent\(uploadId\)\}`,[\s\S]*method:\s*"DELETE"/, "deleteUpload should call DELETE /api/uploads/:id");
assert.match(app, /function\s+formatUploadSize\s*\([\s\S]*0KB[\s\S]*测试小图/, "rendered metadata should identify tiny/0KB uploads");
assert.match(app, /title="删除这个上传文件"/, "delete button should be self-explanatory");

assert.match(server, /async\s+function\s+handleDeleteUpload\s*\(/, "server should implement handleDeleteUpload");
assert.match(server, /const\s+uploadMatch\s*=\s*pathname\.match\([\s\S]*api[\s\S]*uploads[\s\S]*\)/, "router should define /api/uploads/:id matcher");
assert.match(server, /req\.method\s*===\s*"DELETE"\s*&&\s*uploadMatch/, "router should handle DELETE /api/uploads/:id");
assert.match(server, /fs\.rm\([^\n]+force:\s*true/, "delete route should remove the stored upload file with force");

assert.match(css, /\.upload-thumb\s*\{/, "CSS should style upload thumbnails");
assert.match(css, /\.upload-delete-button\s*\{/, "CSS should style upload delete buttons");
assert.match(css, /\.upload-row\s*\{[\s\S]*grid-template-columns:/, "upload rows should use grid layout for thumbnail + metadata + actions");

assert.match(html, /styles\.css\?v=(2[8-9]|[3-9]\d+)/, "CSS cache version should be bumped from v=27");
assert.match(html, /app\.js\?v=(3[4-9]|[4-9]\d+)/, "JS cache version should be bumped from v=33");

console.log("upload list preview contract OK");
