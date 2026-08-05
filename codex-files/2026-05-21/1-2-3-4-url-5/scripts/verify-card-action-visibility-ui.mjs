import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const appJs = await readFile(resolve(root, "public/app.js"), "utf8");
const stylesCss = await readFile(resolve(root, "public/styles.css"), "utf8");
const indexHtml = await readFile(resolve(root, "public/index.html"), "utf8");

const thumbBlock = stylesCss.match(/\.thumb\s*\{[\s\S]*?\n\}/)?.[0] || "";
const actionsBlock = stylesCss.match(/\.candidate-actions\s*\{[\s\S]*?\n\}/)?.[0] || "";
const cardTemplate = appJs.match(/<article class="candidate-card[\s\S]*?<\/article>/)?.[0] || "";

assert.ok(cardTemplate, "candidate card template should exist");
assert.ok(thumbBlock, "thumbnail CSS should exist");
assert.ok(actionsBlock, "candidate action CSS should exist");

assert.ok(
  cardTemplate.indexOf("candidate-actions") > -1 && cardTemplate.indexOf("candidate-info") > -1,
  "candidate card should contain both actions and metadata"
);
assert.ok(
  cardTemplate.indexOf("candidate-actions") < cardTemplate.indexOf("candidate-info"),
  "review actions should appear before long metadata so ignore/reject is not buried"
);
assert.match(actionsBlock, /grid-template-columns:\s*minmax\(0,\s*4fr\)\s+minmax\(48px,\s*1fr\)/, "candidate actions should use an 8:2 approve/reject ratio");
assert.match(actionsBlock, /gap:\s*8px\s*;/, "candidate actions should remain compact");
assert.match(thumbBlock, /height:\s*160px\s*;/, "fixed 160px header should keep action controls in a predictable vertical position");
assert.match(indexHtml, /\/styles\.css\?v=13/, "CSS cache version should be bumped after dense-card action layout change");

console.log("card action visibility UI contract OK");
