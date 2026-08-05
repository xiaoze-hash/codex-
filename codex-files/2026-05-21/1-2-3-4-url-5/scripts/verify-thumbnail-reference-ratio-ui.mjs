import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const stylesCss = await readFile(resolve(root, "public/styles.css"), "utf8");
const indexHtml = await readFile(resolve(root, "public/index.html"), "utf8");

const candidateGridBlock = stylesCss.match(/\.candidate-grid\s*\{[\s\S]*?\n\}/)?.[0] || "";
const thumbBlock = stylesCss.match(/\.thumb\s*\{[\s\S]*?\n\}/)?.[0] || "";
const thumbImgBlock = stylesCss.match(/\.thumb\s+img\s*\{[\s\S]*?\n\}/)?.[0] || "";
const desktopMediaBlock = stylesCss.match(/@media \(max-width: 1100px\) \{[\s\S]*?@media \(max-width: 680px\)/)?.[0] || "";
const mobileBlock = stylesCss.match(/@media \(max-width: 680px\) \{[\s\S]*?\n\}/)?.[0] || "";

assert.ok(candidateGridBlock, "candidate grid CSS should exist");
assert.ok(thumbBlock, "thumbnail container CSS should exist");
assert.ok(thumbImgBlock, "thumbnail image CSS should exist");

assert.match(candidateGridBlock, /grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/, "desktop review area should use an explicit 3-column dense card grid");
assert.match(candidateGridBlock, /gap:\s*10px\s*;/, "candidate card gap should stay compact for side-by-side review");
assert.match(desktopMediaBlock, /\.candidate-grid\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/, "tablet width should reduce candidate grid to two columns");
assert.match(mobileBlock, /\.candidate-grid\s*,[\s\S]*?\.candidate-toolbar\s*\{[\s\S]*?grid-template-columns:\s*1fr\s*;/, "mobile width should reduce candidate grid to one column");

assert.match(thumbBlock, /height:\s*160px\s*;/, "thumbnail/header frame should use the requested fixed 160px height");
assert.match(thumbBlock, /overflow:\s*visible\s*;/, "thumbnail frame should not clip overlay affordances");
assert.match(thumbBlock, /padding:\s*0\s*;/, "cover preview frame should not add image padding");

assert.match(thumbImgBlock, /width:\s*100%\s*;/, "image should fill the fixed preview frame width");
assert.match(thumbImgBlock, /height:\s*100%\s*;/, "image should fill the fixed preview frame height");
assert.match(thumbImgBlock, /object-fit:\s*cover\s*;/, "thumbnail image should cover the fixed header frame");
assert.match(thumbImgBlock, /object-position:\s*center\s*center\s*;/, "thumbnail image should be centered in the frame");
assert.doesNotMatch(thumbImgBlock, /object-fit:\s*contain\s*;/, "dense card contract intentionally replaces contain thumbnails with cover headers");
assert.match(indexHtml, /\/styles\.css\?v=13/, "CSS cache version should be bumped after dense card ratio/action visibility change");

console.log("thumbnail reference-ratio UI contract OK");
