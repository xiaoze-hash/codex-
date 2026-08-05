import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const css = await readFile(path.join(root, "public", "styles.css"), "utf8");
const html = await readFile(path.join(root, "public", "index.html"), "utf8");

assert.match(html, /id="multimediaAnnotationModal"[^>]*class="modal-shell"/);
assert.match(css, /\.modal-shell\s*\{[\s\S]*?position:\s*fixed[\s\S]*?inset:\s*0[\s\S]*?z-index:/, "融媒体标注层必须固定覆盖视口，不能留在长列表底部");
assert.match(css, /\.modal-shell\[hidden\]\s*\{[\s\S]*?display:\s*none/, "hidden 必须真正隐藏标注层");
assert.match(css, /\.modal-card\s*\{[\s\S]*?max-height:\s*calc\(100vh/, "标注卡片应限制在视口内");
console.log("PASS: multimedia annotation modal is viewport-fixed");
