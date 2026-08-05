import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const server = readFileSync("server.js", "utf8");
const app = readFileSync("public/app.js", "utf8");
const css = readFileSync("public/styles.css", "utf8");

assert.match(server, /req\.method === "DELETE"[\s\S]{0,220}!action/, "API should expose DELETE /api/tasks/:id for task deletion");
assert.match(server, /const preservedApprovedCount = approvedCandidates\(target\)\.length/, "DELETE task API should count approved samples before deleting");
assert.match(server, /preservedApprovedCount[\s\S]{0,220}deletePolicy = "preserve-approved-export"/, "DELETE task API should tombstone tasks with approved samples instead of purging their export metadata");
assert.match(server, /store\.tasks\.splice\(index, 1\)/, "DELETE task API should physically remove tasks that have no approved samples to preserve");
assert.match(server, /sendJson\(res, 200, \{[\s\S]{0,180}deletedTaskId[\s\S]{0,180}preservedApprovedCount[\s\S]{0,180}\}\)/, "DELETE task API should return deletedTaskId and preservedApprovedCount so UI can reconcile state");
assert.match(server, /writeApprovedImagesIndex\(store, req\)/, "task deletion should refresh the approved-image index because exports derive from tasks");

assert.match(app, /async function deleteTask\(/, "frontend should have a dedicated deleteTask helper");
assert.match(app, /api\(`\/api\/tasks\/\$\{encodeURIComponent\(taskId\)\}`,[\s\S]{0,120}method: "DELETE"/, "frontend delete helper should call DELETE /api/tasks/:id");
assert.match(app, /确认删除任务[\s\S]{0,420}已入库[\s\S]{0,220}正式黑样本 URL[\s\S]{0,220}检测数据集导出/, "frontend should confirm destructive task deletion and explain approved samples remain in formal exports");
assert.match(app, /data-delete-task-id=\"\$\{escapeHtml\(task\.id\)\}\"/, "task list should render a per-task delete button");
assert.match(app, /closest\("\[data-delete-task-id\]"\)/, "task list should bind click handling for delete buttons");
assert.match(app, /event\.stopPropagation\(\)/, "delete button click should not select/switch the task row");
assert.match(app, /state\.currentTask\?\.id === taskId[\s\S]{0,260}state\.currentTask = null/, "deleting the selected task should clear currentTask before reloading the list");
assert.match(app, /showToast\(["`]任务已删除/, "frontend should confirm deletion with a toast");
assert.match(app, /deleteTask\([^)]*\)\.catch\(\(error\) => showToast\(error\.message\)\)/, "delete click should surface API errors in toast");

assert.match(css, /\.task-row-shell/, "task row should use a wrapper so selection and deletion controls can coexist");
assert.match(css, /\.task-delete-button/, "task delete button should have explicit styling");
assert.match(css, /\.task-delete-button:hover[\s\S]{0,120}var\(--red\)/, "task delete hover state should communicate danger");

console.log("delete task UI/API contract is present");
