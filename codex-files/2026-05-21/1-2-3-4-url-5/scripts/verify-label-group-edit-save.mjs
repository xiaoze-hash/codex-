import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const app = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");

assert.match(
  app,
  /const editingId = state\.editingLabelGroupId \|\| \(e\.labelGroupId\.disabled \? payload\.id \|\| "" : ""\)/,
  "editing an existing label group must retain PATCH semantics even if transient editing state is lost"
);
assert.match(
  app,
  /method: editingId \? "PATCH" : "POST"/,
  "existing label groups must be saved with PATCH instead of duplicate-creating POST"
);

console.log("label group edit-save contract verified");
