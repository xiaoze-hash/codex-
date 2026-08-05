import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const appJs = await readFile(resolve(root, "public/app.js"), "utf8");
const stylesCss = await readFile(resolve(root, "public/styles.css"), "utf8");
const indexHtml = await readFile(resolve(root, "public/index.html"), "utf8");

assert.match(appJs, /data-preview-candidate=/, "candidate thumbnail should expose a preview trigger");
assert.match(appJs, /function\s+openImagePreview\s*\(/, "openImagePreview function should exist");
assert.match(appJs, /function\s+closeImagePreview\s*\(/, "closeImagePreview function should exist");
assert.match(appJs, /candidatePreviewUrl\(candidate\)/, "preview click should reuse the safe candidatePreviewUrl helper");
assert.match(indexHtml, /id="imagePreviewOverlay"/, "HTML should include a full-image preview overlay");
assert.match(indexHtml, /id="imagePreviewImg"/, "HTML should include the full-image preview img element");
assert.match(indexHtml, /id="closeImagePreview"/, "HTML should include a close button for full-image preview");
assert.match(indexHtml, /class="image-preview-stage"[\s\S]*id="imagePreviewImg"/, "preview image should sit inside a centered stage wrapper");
assert.match(stylesCss, /\.image-preview-overlay\s*\{[\s\S]*position:\s*fixed\s*;/, "preview overlay should be fixed over the viewport");
assert.match(stylesCss, /\.image-preview-overlay\s*\{[\s\S]*place-items:\s*center\s*;/, "preview overlay should center the modal in the viewport");
assert.match(stylesCss, /\.image-preview-modal\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*;/, "preview modal should force one shrinkable content column");
assert.match(stylesCss, /\.image-preview-modal\s*\{[\s\S]*margin:\s*auto\s*;/, "preview modal should stay centered even in fallback layout engines");
assert.match(stylesCss, /\.image-preview-modal\s*\{[\s\S]*overflow:\s*hidden\s*;/, "preview modal should clip oversized intrinsic image layout instead of overflowing sideways");
assert.match(stylesCss, /\.image-preview-stage\s*\{[\s\S]*min-width:\s*0\s*;[\s\S]*width:\s*100%\s*;/, "preview stage should not expand to the intrinsic image width");
assert.match(stylesCss, /\.image-preview-stage\s*\{[\s\S]*display:\s*flex\s*;[\s\S]*align-items:\s*center\s*;[\s\S]*justify-content:\s*center\s*;/, "preview stage should center a single image both vertically and horizontally");
assert.match(stylesCss, /\.image-preview-stage\s+img\s*\{[\s\S]*max-width:\s*100%\s*;[\s\S]*max-height:\s*100%\s*;[\s\S]*width:\s*auto\s*;[\s\S]*height:\s*auto\s*;[\s\S]*object-fit:\s*contain\s*;/, "full-image preview should preserve aspect ratio without stretching or cropping");
assert.match(appJs, /Escape[\s\S]*closeImagePreview/, "Escape key should close full-image preview");

console.log("full-image centered preview UI contract OK");
