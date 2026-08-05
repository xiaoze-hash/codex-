#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync("public/app.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");

assert.match(html, /id="uploadFileInput"[^>]*type="file"[^>]*accept="image\/\*"[^>]*multiple/, "图片二创面板应提供多图上传 file input");
assert.match(html, /id="remixUploadSelect"[^>]*multiple/, "图片二创面板应保留多选原图列表");

assert.match(app, /pendingRemixUploads:\s*\[\]/, "frontend state should keep just-uploaded remix files as a fallback before /api/state refresh settles");
assert.match(app, /function\s+mergeRemixUploads\s*\(/, "app should merge persisted uploads with pending just-uploaded files");
assert.match(app, /function\s+selectedRemixUploadIds\s*\(/, "app should resolve selected remix uploads from select options plus freshly uploaded fallback state");
assert.match(app, /const\s+sourceUploadIds\s*=\s*selectedRemixUploadIds\s*\(\s*\)/, "createImageRemixTask should not read only selectedOptions directly");
assert.match(app, /state\.pendingRemixUploads\s*=\s*mergeRemixUploads\(state\.pendingRemixUploads,\s*payload\.uploads\s*\|\|\s*\[\]\)/, "uploadFiles should preserve uploaded ids immediately after successful upload");
assert.match(app, /renderRemixUploadOptions\(mergeRemixUploads\(state\.remoteState\?\.uploads\s*\|\|\s*\[\],\s*state\.pendingRemixUploads\)\)/, "uploadFiles should refresh remix select immediately with uploaded image ids");
assert.match(app, /showToast\(`已上传 \$\{payload\.uploads\.length\} 个文件，请在“选择上传原图”中确认已选中后再生成二创候选`\)/, "upload success copy should explain the required selection step");

console.log("OK remix upload selection contract verified");
