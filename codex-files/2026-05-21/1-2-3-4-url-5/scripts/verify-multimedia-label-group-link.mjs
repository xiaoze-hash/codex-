#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const index = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
const app = fs.readFileSync(path.join(ROOT, "public/app.js"), "utf8");
const server = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");
assert.match(index, /id="multimediaAnnotationLabelGroup"/, "annotation modal must choose a label group");
assert.match(app, /multimediaAnnotationLabelGroup: document\.querySelector/, "app must bind annotation label group");
assert.match(app, /labelGroupId, correctTags, primaryCategory/, "review must send label group");
assert.match(server, /invalid labelGroupId/, "server must validate review label group");

assert.match(app, /multimediaTaskLabelGroup: document\.querySelector/, "app must bind multimedia task label group");
assert.match(app, /renderLabelGroupOptions\(els\.multimediaTaskLabelGroup/, "task label groups must use the global taxonomy");
assert.match(app, /labelGroupId, platform: "telegram"/, "task creation must send labelGroupId");
assert.match(server, /labelGroupId = String\(body\.labelGroupId/, "server must validate task labelGroupId");
assert.match(server, /labelSnapshot: structuredClone\(labelGroup\)/, "server must persist label snapshot");
assert.match(server, /labelGroupId: snapshot\.labelGroupId/, "candidates must inherit task label group");
console.log("PASS: multimedia task label-group linkage contract");
