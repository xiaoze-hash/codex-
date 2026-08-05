import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync("public/app.js", "utf8");
const html = readFileSync("public/index.html", "utf8");
const css = readFileSync("public/styles.css", "utf8");

assert.match(app, /bulkApproveButton\.textContent[\s\S]{0,140}入库 \$\{readySelected\.length\} 张/, "bulk approve button should show selected ready count with sample-domain copy");
assert.match(app, /bulkRejectButton\.textContent[\s\S]{0,140}忽略 \$\{readySelected\.length\} 张/, "bulk ignore button should show selected ready count with sample-domain copy");
assert.match(app, /function confirmBulkReject\(/, "bulk ignore should go through a confirmation helper");
assert.match(app, /确认忽略[\s\S]{0,280}不会进入黑样本数据集、样本库、发布、检测或导出/, "ignore confirmation should explain the consequence");
assert.match(app, /showToast\([\s\S]{0,320}undoReviewAction/, "review completion toast should expose an undo action");
assert.match(app, /function undoReviewAction\(/, "review actions should be undoable");
assert.match(app, /function selectFilteredReadyCandidates\(/, "there should be a dedicated helper to select all currently filtered ready candidates");
assert.match(app, /selectFilteredReadyCandidates\(\);[\s\S]{0,80}renderCandidates/, "select current results button should use filtered ready helper");
assert.match(html, /全选当前筛选结果/, "selection button should clearly say it selects the current filtered result set");
assert.match(app, /function taskAttentionLabel\(/, "needs_attention should be split into concrete user-facing labels");
for (const label of ["无候选样本", "抓取失败", "下载失败较多", "模型全部拒绝"]) {
  assert.match(app, new RegExp(label), `attention label should include ${label}`);
}
assert.match(css, /\.toast-action/, "toast action button should be styled for undo");

console.log("review action UX contract is present");
