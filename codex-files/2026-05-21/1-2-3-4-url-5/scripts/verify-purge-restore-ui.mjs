import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const index = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

assert.match(app, /function purgeApprovedCandidate\(/, "UI should expose a purge function for approved formal URLs");
assert.match(app, /\/purge-approved/, "UI should call the purge-approved API");
assert.match(app, /\/restore-approved/, "UI should call the restore-approved API");
assert.match(app, /data-purge-approved/, "approved cards should render a purge button");
assert.match(app, /data-restore-approved/, "purged cards should render a restore button");
assert.match(app, /撤回后该样本会立即从正式黑样本 URL、approved-images 和检测数据集里移除/, "purge confirmation should explain export removal");
assert.match(app, /正式导出已移除该样本/, "purge toast should explain the formal export changed");
assert.match(index, /app\.js\?v=20/, "index should bump app.js cache query after UI changes");

console.log("OK purge/restore UI contract is wired");
