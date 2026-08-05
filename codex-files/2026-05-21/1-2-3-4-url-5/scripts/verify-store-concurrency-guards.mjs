#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../server.js", import.meta.url), "utf8");

function requirePattern(pattern, message) {
  assert.match(source, pattern, message);
}

const mutateStoreMatch = source.match(/async\s+function\s+mutateStore\s*\([^)]*mutator[^)]*\)\s*\{[\s\S]*?\n\}/);
assert(mutateStoreMatch, "server.js must expose mutateStore(mutator) so writes load the latest store inside the queue.");
const mutateStoreSource = mutateStoreMatch[0];

requirePattern(
  /let\s+storeMutationQueue\s*=\s*Promise\.resolve\(\)/,
  "server.js must maintain a module-level storeMutationQueue for serializing write operations."
);
assert.match(
  mutateStoreSource,
  /storeMutationQueue\.then\(/,
  "mutateStore must chain onto storeMutationQueue so concurrent writes execute sequentially."
);
assert.match(
  mutateStoreSource,
  /const\s+(latestStore|store)\s*=\s*await\s+loadStore\(\)/,
  "mutateStore must load the latest tasks.json snapshot inside the queued operation."
);
assert.match(
  mutateStoreSource,
  /await\s+saveStore\((latestStore|store)\)/,
  "mutateStore must persist the mutated latest store before resolving."
);
assert.match(
  mutateStoreSource,
  /storeMutationQueue\s*=\s*runMutation\.catch\(\(\)\s*=>\s*\{\}\)/,
  "mutateStore should keep the queue usable after a failed mutation."
);

requirePattern(
  /await\s+mutateStore\s*\(\s*async\s*\(\s*(latestStore|store)\s*\)\s*=>\s*\{[\s\S]*\1\.tasks\.unshift\(task\)/,
  "POST /api/tasks must create tasks inside mutateStore so simultaneous creates keep both tasks."
);

requirePattern(
  /await\s+mutateStore\s*\(\s*async\s*\(\s*(latestStore|store)\s*\)\s*=>\s*\{[\s\S]*\1\.tasks\.splice\(index,\s*1\)/,
  "DELETE /api/tasks/:id must delete inside mutateStore so it cannot overwrite concurrent reviews."
);

requirePattern(
  /await\s+mutateStore\s*\(\s*async\s*\(\s*(latestStore|store)\s*\)\s*=>\s*\{[\s\S]*createPipelineRun\(latestTask\)[\s\S]*schedulePipelineExecution\(taskId,\s*runId\)/,
  "POST /api/tasks/:id/run must create a run through mutateStore and schedule async execution by runId."
);

requirePattern(
  /await\s+mutateStore\s*\(\s*async\s*\(\s*(latestStore|store)\s*\)\s*=>\s*\{[\s\S]*candidate\.reviewStatus\s*=\s*body\.reviewStatus/,
  "POST /api/tasks/:id/review must review inside mutateStore so simultaneous candidate reviews merge."
);

const handleApiBody = source.slice(
  source.indexOf("async function handleApi"),
  source.indexOf("async function handleRequest")
);
assert.doesNotMatch(
  handleApiBody,
  /await\s+saveStore\(store\)/,
  "handleApi write routes must persist through mutateStore, not direct saveStore(store)."
);

console.log("store concurrency guard contract OK");
