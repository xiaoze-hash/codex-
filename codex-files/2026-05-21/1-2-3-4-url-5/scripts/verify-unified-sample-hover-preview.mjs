import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");

assert.match(html, /id="sampleLibraryHoverPreview"[\s\S]*?<img[^>]+id="sampleLibraryHoverPreviewImg"/, "统一样本库应提供独立的悬停大图预览层");
assert.match(app, /data-sample-hover-preview=/, "图片缩略图应携带悬停预览 URL");
assert.match(app, /sampleLibraryGrid\?\.addEventListener\("mouseover"/, "样本图片列表应通过事件委托处理鼠标悬停");
assert.match(app, /sampleLibraryGrid\?\.addEventListener\("mouseout"/, "鼠标离开缩略图后应关闭悬停预览");
assert.match(css, /\.sample-library-hover-preview\s*\{[\s\S]*position:\s*fixed;[\s\S]*pointer-events:\s*none;/, "悬停大图应为不截断鼠标事件的固定浮层");
assert.match(css, /\.sample-library-hover-preview img\s*\{[\s\S]*object-fit:\s*contain;/, "悬停大图应按原比例完整展示");

console.log("OK unified sample hover preview contract verified");
