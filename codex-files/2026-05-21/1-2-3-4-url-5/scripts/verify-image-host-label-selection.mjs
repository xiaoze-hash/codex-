#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const functionMatch = source.match(/async function uploadImageHostBatch\([\s\S]*?\n}\n\nasync function uploadToImageHost/);
assert.ok(functionMatch, "uploadImageHostBatch function must exist");
const body = functionMatch[0];

assert.match(
  body,
  /formData\.append\("labelGroupId",\s*labels\.labelGroupId\s*\|\|\s*""\)/,
  "image-host upload must submit the labelGroupId resolved from the operator's current form labels"
);
assert.doesNotMatch(
  body,
  /selectedThemePackage\?\.defaultLabelGroupId/,
  "image-host upload must not silently replace operator-selected labels with the theme package default"
);

const labelFunction = source.match(/function imageHostLabelsFromInputs\(\)[\s\S]*?\n}\n/);
assert.ok(labelFunction, "imageHostLabelsFromInputs function must exist");
assert.match(
  labelFunction[0],
  /labelGroupId/,
  "current image-host form labels must resolve to an explicit label group id before upload"
);

console.log("PASS: image-host upload preserves the operator-selected label group");
