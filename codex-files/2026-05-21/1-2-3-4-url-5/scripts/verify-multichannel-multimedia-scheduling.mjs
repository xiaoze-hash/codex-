#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const server = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");
const app = fs.readFileSync(path.join(ROOT, "public/app.js"), "utf8");
const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
const userHome = path.resolve(ROOT, "../../../..");
const scheduler = fs.readFileSync(path.join(userHome, ".hermes/profiles/toudu/scripts/check-multimedia-incremental.sh"), "utf8");

// Channel category is source metadata for filtering only; it must not replace or derive labels.
assert.match(server, /channelCategory:\s*String\(input\.channelCategory/);
assert.match(server, /channelCategory\s*=\s*String\(body\.channelCategory/);
assert.match(server, /channelCategory:\s*snapshot\.channelCategory/);
assert.doesNotMatch(server, /labelGroupId\s*[:=]\s*(?:input|body|snapshot)\.channelCategory|labelSnapshot\s*[:=]\s*(?:input|body|snapshot)\.channelCategory/);

// UI can assign a category to each source and filter both tasks and candidates by category/channel.
for (const id of ["multimediaTaskChannelCategory", "multimediaTaskCategoryFilter", "multimediaCandidateChannelFilter", "multimediaCandidateCategoryFilter"]) {
  assert.match(html, new RegExp(`id="${id}"`), `missing UI control ${id}`);
  assert.match(app, new RegExp(`${id}:\\s*document\\.querySelector`), `missing app binding ${id}`);
}
assert.match(app, /channelCategory/);
assert.match(app, /multimediaCandidateChannelFilter/);
assert.match(app, /multimediaCandidateCategoryFilter/);

// One scheduler checks every enabled task and isolates a failed channel instead of aborting the rest.
assert.match(scheduler, /while IFS= read -r id/);
assert.match(scheduler, /if\s+!\s+\/usr\/bin\/curl[\s\S]*multimedia-tasks\/\$encoded\/check/);
assert.match(scheduler, /failed=\$\(\(failed \+ 1\)\)/);
assert.doesNotMatch(scheduler, /set -euo pipefail/);

console.log(JSON.stringify({ ok: true, contract: "multichannel timed multimedia ingestion with filter-only channel categories" }));
