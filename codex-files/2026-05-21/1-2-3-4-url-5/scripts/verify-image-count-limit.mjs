import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");
const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

assert.match(server, /imageCount:\s*clampNumber\(input\.imageCount,\s*1,\s*200,\s*8\)/, "server should clamp imageCount to max 200");
assert.match(app, /requirement\.imageCount\s*>\s*200/, "frontend validation should reject imageCount above 200");
assert.match(app, /需要数量必须在 1-200 之间/, "frontend validation copy should mention 1-200");
assert.match(html, /name="imageCount"[^>]*max="200"/, "imageCount input max should be 200");
assert.match(readme, /数量 1-200/, "README should document 1-200 validation");

console.log("imageCount limit is consistently set to 200");
