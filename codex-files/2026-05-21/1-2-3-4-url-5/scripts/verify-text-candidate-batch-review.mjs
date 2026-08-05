import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const serverSource = await readFile(path.join(root, "server.js"), "utf8");
const appSource = await readFile(path.join(root, "public", "app.js"), "utf8");
const html = await readFile(path.join(root, "public", "index.html"), "utf8");

assert.match(html, /id="selectAllTextCandidates"/, "候选页应提供全选当前筛选结果");
assert.match(html, /id="bulkApproveTextCandidatesButton"/, "候选页应提供批量入库按钮");
assert.match(html, /id="bulkIgnoreTextCandidatesButton"/, "候选页应提供批量忽略按钮");
assert.match(appSource, /selectedTextCandidateKeys:\s*new Set\(\)/, "前端应以 Set 保存短文本候选选择状态");
assert.match(appSource, /"module-text-samples":\s*\(\) => loadTextSamples\(\)/, "进入短文本样本库时必须加载其专属数据");
assert.match(serverSource, /\/api\/text-candidates\/batch-review/, "服务端应提供短文本候选批量审核接口");

const tempDir = await mkdtemp(path.join(tmpdir(), "text-candidate-batch-"));
const dataDir = path.join(tempDir, "data");
const port = 26000 + Math.floor(Math.random() * 1000);
const now = new Date().toISOString();
const snapshot = { id: "label_fixture", name: "测试标签", primaryLabel: "风险", secondaryLabel: "测试", tertiaryLabels: ["批量"] };
const candidate = (id, text) => ({ id, text, normalizedText: text, rawTextHash: `raw_${id}`, normalizedTextHash: `norm_${id}`, source: "fixture", textType: "评论", reviewStatus: "pending", labelGroupId: snapshot.id, labelSnapshot: snapshot, createdAt: now });
const tasks = [{ id: "task_a", title: "批量任务A", status: "pending_review", labelGroupId: snapshot.id, labelSnapshot: snapshot, textType: "评论", candidates: [candidate("a1", "批量入库文本一"), candidate("a2", "批量忽略文本二")], createdAt: now, updatedAt: now }];

let proc;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function requestJson(pathname, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, { ...options, headers: { "content-type": "application/json", ...(options.headers || {}) } });
  const text = await response.text();
  const payload = text ? JSON.parse(text) : {};
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text}`);
  return payload;
}

try {
  await mkdir(dataDir, { recursive: true });
  await writeFile(path.join(dataDir, "text-tasks.json"), JSON.stringify({ generatedAt: now, tasks }, null, 2));
  await writeFile(path.join(dataDir, "text-samples.json"), JSON.stringify({ generatedAt: now, samples: [] }, null, 2));
  proc = spawn(process.execPath, [path.join(root, "server.js")], { cwd: root, env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, ACCESS_TOKEN: "" }, stdio: ["ignore", "pipe", "pipe"] });
  let ready = false;
  for (let i = 0; i < 80; i += 1) {
    if (proc.exitCode !== null) throw new Error(`server exited: ${proc.exitCode}`);
    try { await requestJson("/api/text-tasks"); ready = true; break; } catch { await wait(100); }
  }
  assert.equal(ready, true, "隔离服务应启动成功");

  const approved = await requestJson("/api/text-candidates/batch-review", { method: "POST", body: JSON.stringify({ action: "approve", items: [{ taskId: "task_a", candidateId: "a1" }] }) });
  assert.equal(approved.reviewedCount, 1);
  assert.equal(approved.tasks[0].candidates.find((item) => item.id === "a1").reviewStatus, "approved");
  const library = await requestJson("/api/text-samples?reviewStatus=all");
  assert.equal(library.samples.length, 1, "批量入库后短文本样本库接口应立即返回正式样本");
  assert.equal(library.samples[0].text, "批量入库文本一");

  const ignored = await requestJson("/api/text-candidates/batch-review", { method: "POST", body: JSON.stringify({ action: "ignore", items: [{ taskId: "task_a", candidateId: "a2" }] }) });
  assert.equal(ignored.reviewedCount, 1);
  assert.equal(ignored.tasks[0].candidates.find((item) => item.id === "a2").reviewStatus, "ignored");
  const afterIgnore = await requestJson("/api/text-samples?reviewStatus=all");
  assert.equal(afterIgnore.samples.length, 1, "批量忽略不得写入短文本样本库");

  console.log("PASS: text candidate batch review and dedicated sample library loading");
} finally {
  if (proc && proc.exitCode === null) proc.kill("SIGTERM");
  await rm(tempDir, { recursive: true, force: true });
}
