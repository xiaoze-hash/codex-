import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const XLSX_PYTHON = process.env.HISTORICAL_TEXT_IMPORT_PYTHON
  || process.env.PYTHON
  || (["/usr/local/bin/python3", "/Library/Frameworks/Python.framework/Versions/3.14/bin/python3", "/usr/bin/python3", "/opt/homebrew/bin/python3"].find((candidate) => fs.existsSync(candidate)) || "python3");
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "historical-text-import-"));
const port = 18900 + Math.floor(Math.random() * 500);
const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "historical-text-xlsx-"));
const xlsxFixture = path.join(fixtureDir, "part-3.xlsx");
const xlsxBuild = spawnSync(XLSX_PYTHON, ["-c", `from openpyxl import Workbook\nwb=Workbook(); ws=wb.active\nws.append(['批次名称','短文本','审核结果','一级标签','二级标签','来源','原始ID'])\nws.append(['B3','XLSX文本','通过','诈骗','刷单','xlsx','r-7'])\nwb.save(r'${xlsxFixture}')`], { encoding: "utf8" });
assert.equal(xlsxBuild.status, 0, `XLSX fixture failed: ${xlsxBuild.stderr}`);
fs.writeFileSync(path.join(dataDir, "label-groups.json"), JSON.stringify({ labelGroups: [
  { id: "fraud-a", name: "诈骗/A", primaryLabel: "诈骗", secondaryLabel: "刷单", tertiaryLabels: ["真实三级A"], enabled: true },
  { id: "fraud-b", name: "诈骗/B", primaryLabel: "诈骗", secondaryLabel: "刷单", tertiaryLabels: ["真实三级B"], enabled: true },
  { id: "disabled", name: "停用", primaryLabel: "诈骗", secondaryLabel: "刷单", tertiaryLabels: ["停用三级"], enabled: false }
] }));
fs.writeFileSync(path.join(dataDir, "text-samples.json"), JSON.stringify({ samples: [
  { id: "old", text: "同一 文本", normalizedText: "同一 文本", reviewStatus: "approved", source: "legacy", labelGroupIds: ["fraud-a"], labelSnapshots: [{ id: "fraud-a", primaryLabel: "诈骗", secondaryLabel: "刷单", tertiaryLabels: [] }] },
  { id: "conflict", text: "冲突文本", normalizedText: "冲突文本", reviewStatus: "rejected", source: "legacy" }
] }));

const child = spawn(process.execPath, [path.join(ROOT, "server.js")], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, HISTORICAL_TEXT_IMPORT_TTL_MS: "250", HISTORICAL_TEXT_IMPORT_MAX_FILES: "4", HISTORICAL_TEXT_IMPORT_MAX_FILE_BYTES: "200000", HISTORICAL_TEXT_IMPORT_MAX_TOTAL_BYTES: "500000", HISTORICAL_TEXT_IMPORT_MAX_ROWS: "20", HISTORICAL_TEXT_IMPORT_MAX_CELL_CHARS: "1000", HISTORICAL_TEXT_IMPORT_MAX_TEXT_CHARS: "500", HISTORICAL_TEXT_IMPORT_MAX_PREVIEWS: "3", HISTORICAL_TEXT_IMPORT_MAX_CACHED_ROWS: "30" },
  stdio: ["ignore", "pipe", "pipe"]
});
let logs = "";
child.stdout.on("data", (chunk) => logs += chunk);
child.stderr.on("data", (chunk) => logs += chunk);

async function waitReady() {
  for (let i = 0; i < 80; i += 1) {
    try { const response = await fetch(`http://127.0.0.1:${port}/api/text-samples`); if (response.ok) return; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`server not ready: ${logs}`);
}

try {
  await waitReady();
  const csv1 = [
    "批次名称,短文本,审核结果,一级标签,二级标签,来源,原始ID,备注",
    "B1,  同一   文本  ,通过,诈骗,刷单,csv,r-1,合并来源",
    "B1,冲突文本,通过,诈骗,刷单,csv,r-2,不可覆盖",
    "B1,检测失败,检测失败,诈骗,刷单,csv,r-3,不能当不通过",
    "B1,待选文本,通过,未知,未知,csv,r-4,待补标签"
  ].join("\n");
  const csv2 = [
    "批次名称,短文本,审核结果,一级标签,二级标签,来源,原始ID",
    "B2,新文本,不通过,诈骗,刷单,file2,r-5",
    "B2,,通过,诈骗,刷单,file2,r-6"
  ].join("\n");
  const form = new FormData();
  form.append("files", new Blob([csv1], { type: "text/csv" }), "part-1.csv");
  form.append("files", new Blob([csv2], { type: "text/csv" }), "part-2.csv");
  form.append("files", new Blob([fs.readFileSync(xlsxFixture)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "part-3.xlsx");
  const previewResponse = await fetch(`http://127.0.0.1:${port}/api/text-samples/historical-import/preflight`, { method: "POST", body: form });
  const previewText = await previewResponse.text();
  assert.equal(previewResponse.status, 200, previewText);
  const preview = JSON.parse(previewText);
  assert.ok(preview.previewToken, "预检应返回仅用于确认入库的 token");
  assert.equal(preview.fileCount, 3, "支持一次上传多个 CSV/XLSX 文件");
  assert.deepEqual(preview.summary, { total: 7, new: 2, duplicate: 1, conflict: 1, pendingLabel: 1, invalid: 2 });
  assert.equal(preview.groups.length, 4, "有效行按批次+审核结果+一级+二级分组，无效行不混入批量赋值");
  const duplicate = preview.rows.find((row) => row.originalId === "r-1");
  assert.equal(duplicate.status, "duplicate");
  assert.deepEqual(duplicate.candidateLabelGroupIds, ["fraud-a", "fraud-b"], "只自动候选匹配启用标签组");
  assert.ok(!duplicate.candidateLabelGroupIds.includes("disabled"));
  assert.equal(preview.rows.find((row) => row.originalId === "r-2").status, "conflict");
  assert.equal(preview.rows.find((row) => row.originalId === "r-3").status, "invalid", "检测失败不能转换为不通过");

  const before = JSON.parse(fs.readFileSync(path.join(dataDir, "text-samples.json"), "utf8"));
  assert.equal(before.samples.length, 2, "预检不得写正式库");

  const groupAssignments = Object.fromEntries(preview.groups.map((group) => [group.key, ["fraud-a", "fraud-b"]]));
  const newRow = preview.rows.find((row) => row.originalId === "r-5");
  const confirmResponse = await fetch(`http://127.0.0.1:${port}/api/text-samples/historical-import/confirm`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ previewToken: preview.previewToken, groupAssignments, rowOverrides: { [newRow.id]: ["fraud-b"] } })
  });
  const confirmText = await confirmResponse.text();
  assert.equal(confirmResponse.status, 200, confirmText);
  const confirmed = JSON.parse(confirmText);
  assert.deepEqual(confirmed.summary, { inserted: 3, merged: 1, skipped: 3 }, "pendingLabel 经人工指定真实启用标签后也必须入库");

  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, "text-samples.json"), "utf8"));
  assert.equal(saved.samples.length, 5);
  const merged = saved.samples.find((sample) => sample.id === "old");
  assert.deepEqual(merged.labelGroupIds, ["fraud-a", "fraud-b"], "同审核结果重复文本合并标签");
  assert.ok(merged.sources.some((item) => item.sourceBatch === "B1" && item.originalId === "r-1"), "保留 source batch 追溯");
  const inserted = saved.samples.find((sample) => sample.normalizedText === "新文本");
  assert.equal(inserted.reviewStatus, "rejected");
  assert.deepEqual(inserted.labelGroupIds, ["fraud-b"], "单条覆盖组批量选择");
  assert.equal(inserted.labelGroupId, "fraud-b", "首项兼容字段");
  assert.equal(inserted.labelSnapshot.id, "fraud-b", "首项快照兼容字段");
  assert.deepEqual(inserted.tertiaryLabels, ["真实三级B"], "三级标签只能来自真实标签组，不能由历史二级字段伪造");
  assert.ok(Array.isArray(inserted.importAudit) && inserted.importAudit.at(-1)?.groupAssignment && inserted.importAudit.at(-1)?.rowOverride, "批量选择及单条覆盖状态以数组留存审计");
  assert.equal(inserted.approvedAt, null, "不通过样本不得伪造 approvedAt");
  const pendingInserted = saved.samples.find((sample) => sample.normalizedText === "待选文本");
  assert.deepEqual(pendingInserted.labelGroupIds, ["fraud-a", "fraud-b"]);
  assert.equal(saved.samples.find((sample) => sample.id === "conflict").reviewStatus, "rejected", "冲突不得自动覆盖");

  const reused = await fetch(`http://127.0.0.1:${port}/api/text-samples/historical-import/confirm`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ previewToken: preview.previewToken })
  });
  assert.equal(reused.status, 409, "确认 token 必须一次性，避免重复入库");

  const library = await (await fetch(`http://127.0.0.1:${port}/api/text-samples?reviewStatus=rejected&q=新文本`)).json();
  assert.equal(library.samples.length, 1, "短文本样本库按审核结果可检索不通过的正式样本");

  async function preflightCsv(name, lines, defaults = {}) {
    const one = new FormData();
    one.append("files", new Blob([lines.join("\n")], { type: "text/csv" }), name);
    Object.entries(defaults).forEach(([key, value]) => one.append(key, value));
    const response = await fetch(`http://127.0.0.1:${port}/api/text-samples/historical-import/preflight`, { method: "POST", body: one });
    return { response, payload: await response.json() };
  }
  const ace = await preflightCsv("ace.csv", [
    "测试内容(check_content),场景(scene),测试结果(test_result),结果标签(label),审核结果(check_result),关键词过滤后文本(filtered_text)",
    "ACE原文一,UGC短文本测试,违规,未成年高危,1,ACE过滤文本一",
    "ACE后备文本,UGC短文本测试,,普通结果,0,",
    "文件列优先,UGC短文本测试,正常,追溯标签,0,文件短文本"
  ], { sourceBatch: "ACE-默认批次", primaryLabel: "诈骗", secondaryLabel: "刷单", source: "ACE机审" });
  assert.equal(ace.response.status, 200, JSON.stringify(ace.payload));
  assert.equal(ace.payload.rows[0].text, "ACE过滤文本一", "ACE 短文本优先 filtered_text");
  assert.equal(ace.payload.rows[1].text, "ACE后备文本", "filtered_text 为空时回退 check_content");
  assert.deepEqual(ace.payload.rows.map((row) => row.reviewStatus), ["rejected", "approved", "approved"], "ACE test_result 正常/违规优先，空值才按 ACE check_result 0正常/1违规回退");
  assert.ok(ace.payload.rows.every((row) => row.sourceBatch === "ACE-默认批次" && row.primaryLabel === "诈骗" && row.secondaryLabel === "刷单" && row.source === "ACE机审"), "缺列使用 multipart 页面默认信息");
  assert.equal(ace.payload.rows[0].rawResultLabel, "未成年高危", "ACE label 仅保留原始追溯，不冒充内部一级/二级标签");

  const fileWins = await preflightCsv("file-wins.csv", [
    "批次名称,短文本,审核结果,一级标签,二级标签,来源",
    "文件批次,逐行值,通过,文件一级,文件二级,文件来源",
    ",空值回退,不通过,,,"
  ], { sourceBatch: "默认批次", primaryLabel: "默认一级", secondaryLabel: "默认二级", source: "默认来源" });
  assert.equal(fileWins.response.status, 200, JSON.stringify(fileWins.payload));
  assert.deepEqual([fileWins.payload.rows[0].sourceBatch, fileWins.payload.rows[0].primaryLabel, fileWins.payload.rows[0].secondaryLabel, fileWins.payload.rows[0].source], ["文件批次", "文件一级", "文件二级", "文件来源"], "文件逐行非空值优先于默认值");
  assert.deepEqual([fileWins.payload.rows[1].sourceBatch, fileWins.payload.rows[1].primaryLabel, fileWins.payload.rows[1].secondaryLabel, fileWins.payload.rows[1].source], ["默认批次", "默认一级", "默认二级", "默认来源"], "文件空值回退页面默认值");

  const missingDefault = await preflightCsv("missing-default.csv", ["短文本,审核结果", "文本,通过"], { sourceBatch: "批次", secondaryLabel: "二级" });
  assert.equal(missingDefault.response.status, 400);
  assert.match(missingDefault.payload.error, /一级标签.*页面默认值|页面默认值.*一级标签/, "错误须指出缺少哪个文件列/页面默认字段");
  const internal = await preflightCsv("internal.csv", [
    "批次名称,短文本,审核结果,一级标签,二级标签,来源,原始ID",
    "I,内部   重复,通过,诈骗,刷单,a,i-1",
    "I,内部 重复,通过,诈骗,刷单,b,i-2",
    "I,内部 重复,不通过,诈骗,刷单,c,i-3"
  ]);
  assert.equal(internal.response.status, 200);
  assert.deepEqual(internal.payload.rows.map((row) => row.status), ["new", "duplicate", "conflict"], "多文件/本批内部规范化重复和审核冲突须在预检识别");

  const retryPreview = await preflightCsv("retry.csv", ["批次名称,短文本,审核结果,一级标签,二级标签", "R,失败可重试,通过,诈骗,刷单"]);
  const retryRow = retryPreview.payload.rows[0];
  const badConfirm = await fetch(`http://127.0.0.1:${port}/api/text-samples/historical-import/confirm`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ previewToken: retryPreview.payload.previewToken, rowOverrides: { [retryRow.id]: ["disabled"] } }) });
  assert.equal(badConfirm.status, 400);
  const retryConfirm = await fetch(`http://127.0.0.1:${port}/api/text-samples/historical-import/confirm`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ previewToken: retryPreview.payload.previewToken, rowOverrides: { [retryRow.id]: ["fraud-a"] } }) });
  assert.equal(retryConfirm.status, 200, "持久化失败不得消费 token");

  const concurrentPreview = await preflightCsv("concurrent.csv", ["批次名称,短文本,审核结果,一级标签,二级标签", "C,并发一次,通过,诈骗,刷单"]);
  const concurrentBody = JSON.stringify({ previewToken: concurrentPreview.payload.previewToken, groupAssignments: { [concurrentPreview.payload.rows[0].groupKey]: ["fraud-a"] } });
  const concurrent = await Promise.all([1, 2].map(() => fetch(`http://127.0.0.1:${port}/api/text-samples/historical-import/confirm`, { method: "POST", headers: { "content-type": "application/json" }, body: concurrentBody })));
  assert.deepEqual(concurrent.map((item) => item.status).sort(), [200, 409], "并发双确认只能成功一次");

  const expired = await preflightCsv("expired.csv", ["批次名称,短文本,审核结果,一级标签,二级标签", "E,过期,通过,诈骗,刷单"]);
  await new Promise((resolve) => setTimeout(resolve, 300));
  const expiredConfirm = await fetch(`http://127.0.0.1:${port}/api/text-samples/historical-import/confirm`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ previewToken: expired.payload.previewToken }) });
  assert.equal(expiredConfirm.status, 409, "confirm 必须严格复查 TTL");

  const malformed = await preflightCsv("bad.csv", ["批次名称,短文本,审核结果,一级标签,二级标签", "B,\"未闭合,通过,诈骗,刷单"]);
  assert.equal(malformed.response.status, 400, `严格拒绝未闭合 CSV 引号: ${JSON.stringify(malformed.payload)}`);

  const tooMany = new FormData(); for (let i = 0; i < 5; i += 1) tooMany.append("files", new Blob([csv2]), `many-${i}.csv`);
  const tooManyResponse = await fetch(`http://127.0.0.1:${port}/api/text-samples/historical-import/preflight`, { method: "POST", body: tooMany });
  assert.equal(tooManyResponse.status, 413, "限制上传文件数");
  console.log("OK historical short-text batch import integration verified");
} finally {
  child.kill("SIGTERM");
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(fixtureDir, { recursive: true, force: true });
}
