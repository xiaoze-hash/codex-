import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const stylesCss = await readFile(resolve(root, "public/styles.css"), "utf8");
const indexHtml = await readFile(resolve(root, "public/index.html"), "utf8");

const thumbBlock = stylesCss.match(/\.thumb\s*\{[\s\S]*?\n\}/)?.[0] || "";
const thumbImgBlock = stylesCss.match(/\.thumb\s+img\s*\{[\s\S]*?\n\}/)?.[0] || "";

assert.ok(thumbBlock, "thumbnail container CSS should exist");
assert.ok(thumbImgBlock, "thumbnail image CSS should exist");
assert.doesNotMatch(thumbBlock, /aspect-ratio\s*:\s*4\s*\/\s*3\s*;/, "thumbnail container should not force a 4:3 crop-like viewport");
assert.match(thumbBlock, /height\s*:\s*160px\s*;/, "dense card header should have a fixed 160px preview/placeholder area");
assert.match(thumbBlock, /background\s*:\s*#f5f7fa\s*;/, "text-only placeholder should use the requested light gray background");
assert.match(thumbBlock, /align-items\s*:\s*center\s*;/, "thumbnail should center the text placeholder vertically");
assert.match(thumbBlock, /justify-content\s*:\s*center\s*;/, "thumbnail should center the text placeholder horizontally");
assert.match(thumbBlock, /padding\s*:\s*0\s*;/, "fixed header should not add padding around cover images");

assert.match(thumbImgBlock, /max-width\s*:\s*100%\s*;/, "thumbnail image should fit within card width");
assert.match(thumbImgBlock, /max-height\s*:\s*100%\s*;/, "thumbnail image should fit within the fixed header height");
assert.match(thumbImgBlock, /width\s*:\s*100%\s*;/, "thumbnail image should fill the fixed header width");
assert.match(thumbImgBlock, /height\s*:\s*100%\s*;/, "thumbnail image should fill the fixed header height");
assert.match(thumbImgBlock, /object-fit\s*:\s*cover\s*;/, "dense review cards should use object-fit: cover in the 160px header");
assert.match(thumbImgBlock, /object-position\s*:\s*center\s*center\s*;/, "thumbnail image should stay centered");
assert.match(indexHtml, /\/styles\.css\?v=13/, "CSS cache version should be bumped after thumbnail layout change");

console.log("thumbnail full-image UI contract OK");
