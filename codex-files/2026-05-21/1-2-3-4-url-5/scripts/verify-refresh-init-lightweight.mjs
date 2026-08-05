import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

assert.match(index, /app\.js\?v=\d+/, "index.html must cache-bust app.js");
assert.match(index, /styles\.css\?v=\d+/, "index.html must cache-bust styles.css");
assert.match(app, /const\s+INITIAL_RENDER_LIMIT\s*=\s*\d+/, "frontend must define an initial candidate render limit");
assert.match(app, /const\s+RENDER_CHUNK_SIZE\s*=\s*\d+/, "frontend must define a candidate render chunk size");
assert.match(app, /candidateRenderLimit/, "frontend must track how many candidate cards are currently rendered");
assert.match(app, /filtered\.slice\(0,\s*renderLimit\)/, "frontend must render only the initial slice of filtered candidates");
assert.match(app, /data-load-more-candidates/, "frontend must expose a load-more control for deferred cards");
assert.doesNotMatch(app, /els\.candidateGrid\.innerHTML\s*=\s*filtered\s*\.map/, "renderCandidates should not synchronously render all filtered candidate cards");

console.log("refresh init lightweight contract OK");
