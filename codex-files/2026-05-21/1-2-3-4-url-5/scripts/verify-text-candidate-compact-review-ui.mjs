import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const html = await readFile(path.join(root, "public/index.html"), "utf8");
const app = await readFile(path.join(root, "public/app.js"), "utf8");
const css = await readFile(path.join(root, "public/styles.css"), "utf8");
const server = await readFile(path.join(root, "server.js"), "utf8");

assert.match(html, /id="textCandidateReviewDrawer"/, "应提供右侧标注抽屉");
assert.match(html, /id="textCandidateDrawerPrimaryLabel"[\s\S]*id="textCandidateDrawerSecondaryLabel"[\s\S]*id="textCandidateDrawerTertiaryLabels"/, "抽屉应集中展示三级标签");
assert.doesNotMatch(html.match(/<div class="section-title-actions">[\s\S]*?id="refreshTextCandidatesButton"[\s\S]*?<\/div>/)?.[0] || "", /bulkApproveTextCandidatesButton|bulkIgnoreTextCandidatesButton/, "批量按钮不应常驻标题栏");
assert.match(app, /textCandidateBatchToolbar\.hidden\s*=\s*selected\.length\s*===\s*0/, "未选择时应隐藏吸顶批量栏");
assert.match(app, /function openTextCandidateReviewDrawer\s*\(/, "点击候选应打开标注抽屉");
assert.match(app, /data-open-text-candidate-drawer/, "候选行应提供抽屉入口");
assert.match(app, /showToast\([\s\S]*label:\s*"撤销"[\s\S]*undoTextCandidateIgnore/, "忽略后应提供撤销");
assert.match(server, /\["approve",\s*"ignore",\s*"restore"\]/, "服务端应支持把忽略项恢复为待标注");

const candidateCss = css.match(/\.text-candidate-card\s*\{([\s\S]*?)\}/)?.[1] || "";
assert.match(candidateCss, /min-height:\s*110px/);
assert.match(candidateCss, /max-height:\s*150px/);
assert.match(candidateCss, /grid-template-rows:\s*none/);
assert.doesNotMatch(candidateCss, /height:\s*100%|flex:\s*1(?:\s|;)|grid-auto-rows:\s*1fr/);
assert.match(css, /\.text-candidate-card\s+\.candidate-actions[\s\S]*width:\s*auto/);
assert.match(css, /\.text-candidate-card\s+\.button\.text-ignore-action[\s\S]*background:\s*(?:#fff|white)/, "忽略应为灰色描边而非红底");

const tempDir = await mkdtemp(path.join(tmpdir(), "text-ignore-undo-"));
const dataDir = path.join(tempDir, "data");
const port = 27000 + Math.floor(Math.random() * 800);
const now = new Date().toISOString();
const snapshot = { id: "label_fixture", primaryLabel: "风险", secondaryLabel: "未成年", tertiaryLabels: ["行为"] };
const task = { id: "task_undo", title: "撤销测试", status: "pending_review", labelGroupId: snapshot.id, labelSnapshot: snapshot, textType: "昵称", candidates: [{ id: "candidate_undo", text: "测试撤销忽略", normalizedText: "测试撤销忽略", rawTextHash: "raw", normalizedTextHash: "norm", source: "fixture", reviewStatus: "pending", createdAt: now }], createdAt: now, updatedAt: now };
let proc;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function request(pathname, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, { ...options, headers: { "content-type": "application/json", ...(options.headers || {}) } });
  const body = await response.json();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${JSON.stringify(body)}`);
  return body;
}
try {
  await mkdir(dataDir, { recursive: true });
  await writeFile(path.join(dataDir, "text-tasks.json"), JSON.stringify({ generatedAt: now, tasks: [task] }));
  await writeFile(path.join(dataDir, "text-samples.json"), JSON.stringify({ generatedAt: now, samples: [] }));
  proc = spawn(process.execPath, [path.join(root, "server.js")], { cwd: root, env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, ACCESS_TOKEN: "" }, stdio: "ignore" });
  for (let i = 0; i < 80; i++) { try { await request("/api/text-tasks"); break; } catch { await wait(100); } }
  const ignored = await request("/api/text-tasks/task_undo/candidates/candidate_undo/review", { method: "POST", body: JSON.stringify({ action: "ignore" }) });
  assert.equal(ignored.candidate.reviewStatus, "ignored");
  const restored = await request("/api/text-tasks/task_undo/candidates/candidate_undo/review", { method: "POST", body: JSON.stringify({ action: "restore" }) });
  assert.equal(restored.candidate.reviewStatus, "pending");
  assert.equal(restored.candidate.reviewedAt, null);
  console.log("PASS: compact candidate rows, drawer and undo-ignore contract");
} finally {
  if (proc && proc.exitCode === null) proc.kill("SIGTERM");
  await rm(tempDir, { recursive: true, force: true });
}
