#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync("public/app.js", "utf8");
const renderer = app.match(/function\s+renderImageHostUrls\s*\([^)]*\)\s*\{[\s\S]*?\n\}/)?.[0] || "";

assert.ok(renderer, "renderImageHostUrls renderer should exist");
const linkStart = renderer.indexOf('<a class="upload-preview-link"');
const linkEnd = renderer.indexOf('</a>', linkStart);
assert.ok(linkStart >= 0 && linkEnd > linkStart, "image-host preview link must close with </a> so thumbnails render in the correct row");
const previewMarkup = renderer.slice(linkStart, linkEnd + 4);
assert.ok(previewMarkup.includes('<img class="upload-thumb"'), "preview link should contain the thumbnail image");
assert.ok(!previewMarkup.includes('</button>'), "image-host preview link must not use a mismatched </button> closing tag");

console.log("OK image-host thumbnail markup verified");
