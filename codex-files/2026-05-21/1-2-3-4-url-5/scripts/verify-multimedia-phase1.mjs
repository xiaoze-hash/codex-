#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const serverPath = path.join(ROOT, "server.js");

function requestJson(port, method, pathname, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === null ? null : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    const req = http.request({
      hostname: "127.0.0.1",
      port,
      path: pathname,
      method,
      headers: payload ? { "content-length": payload.length, ...headers } : headers
    }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { text += chunk; });
      res.on("end", () => {
        let data = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`${method} ${pathname} failed ${res.statusCode}: ${text.slice(0, 600)}`));
          return;
        }
        resolve(data);
      });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function waitForHealth(port, child) {
  const started = Date.now();
  while (Date.now() - started < 10000) {
    if (child.exitCode !== null) throw new Error(`server exited early with ${child.exitCode}`);
    try { return await requestJson(port, "GET", "/api/health"); }
    catch { await new Promise((resolve) => setTimeout(resolve, 150)); }
  }
  throw new Error("server did not become ready");
}

function multipartBody({ name = "file", filename, content, contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }) {
  const boundary = `----phase1-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const chunks = [
    Buffer.from(`--${boundary}\r\ncontent-disposition: form-data; name="${name}"; filename="${filename}"\r\ncontent-type: ${contentType}\r\n\r\n`),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  ];
  return { body: Buffer.concat(chunks), headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
}

function makeWorkbook(filePath) {
  const script = String.raw`
from openpyxl import Workbook
import sys
wb = Workbook()
ws = wb.active
ws.title = "audit-college-24"
headers = [
  "标题",
  "正文-文本", "正文-图片", "正文-点播视频", "正文-点播语音", "正文-文档", "正文-点播音视频",
  "被回复UGC内容-文本", "被回复UGC内容-图片", "被回复UGC内容-点播视频", "被回复UGC内容-点播语音", "被回复UGC内容-文档", "被回复UGC内容-点播音视频",
  "父级UGC内容-文本", "父级UGC内容-图片", "父级UGC内容-点播视频", "父级UGC内容-点播语音", "父级UGC内容-文档", "父级UGC内容-点播音视频",
  "正确结果状态（必填）", "正确结果一级分类", "正确标签", "", ""
]
ws.append(headers)
ws.append(["字段内容必须存在至少一个，无该字段内容置空即可，不要删除", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "0：通过\n2：不通过", "0：正常", "填写标签ID，支持多个，用\"、\"隔开", "提交时删除此行", ""])
ws.append(["有效待标注", "当前正文", "https://cdn.example/a.jpg、https://cdn.example/b.jpg", "", "", "", "", "被回复正文", "", "", "", "", "", "父级正文", "", "", "", "", "", "", "100", "诈骗、引流", "", ""])
ws.append(["有效违规", "", "", "https://cdn.example/v.mp4", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "2", "0", "正常", "", ""])
ws.append(["非法状态", "有内容", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "1", "100", "诈骗", "", ""])
ws.append(["非法分类", "有内容", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "0", "999", "诈骗", "", ""])
ws.append(["无内容", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "0", "100", "诈骗", "", ""])
wb.save(sys.argv[1])
`;
  const pythonCandidates = [process.env.PYTHON, process.env.HISTORICAL_TEXT_IMPORT_PYTHON, "/usr/local/bin/python3", "/opt/homebrew/bin/python3", "python3"].filter(Boolean);
  const python = pythonCandidates.find(candidate => spawnSync(candidate, ["-c", "import openpyxl"], { stdio: "ignore" }).status === 0) || pythonCandidates[0];
  const result = spawnSync(python, ["-c", script, filePath], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`failed to create xlsx fixture: ${result.stderr || result.stdout}`);
}

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "multimedia-phase1-"));
const dataDir = path.join(tempRoot, "data");
const fixturePath = path.join(tempRoot, "audit-college-24.xlsx");
makeWorkbook(fixturePath);
const reservation = http.createServer(); await new Promise(resolve => reservation.listen(0, "127.0.0.1", resolve)); const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
const child = spawn(process.execPath, [serverPath], {
  cwd: ROOT,
  env: { PATH: process.env.PATH || "", HOME: tempRoot, PYTHON: process.env.PYTHON || "/usr/local/bin/python3", PORT: String(port), DATA_DIR: dataDir, ACCESS_TOKEN: "", REMOTE_ACCESS_TOKEN: "" },
  stdio: ["ignore", "pipe", "pipe"]
});
let stdout = "", stderr = "";
child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });

try {
  await waitForHealth(port, child);

  for (const rel of [
    "multimedia-tasks.json",
    "multimedia-candidates.json",
    "multimedia-samples.json",
    "multimedia/raw",
    "multimedia/downloads",
    "multimedia/storage"
  ]) {
    assert.ok(fs.existsSync(path.join(dataDir, rel)), `isolated DATA_DIR should initialize ${rel}`);
  }

  const tasksPayload = await requestJson(port, "GET", "/api/multimedia-tasks");
  assert.deepEqual(tasksPayload.tasks, [], "multimedia tasks must be independent and initially empty");
  const candidatesPayload = await requestJson(port, "GET", "/api/multimedia-candidates");
  assert.deepEqual(candidatesPayload.candidates, [], "raw multimedia candidates must be stored separately from tasks");
  const samplesPayload = await requestJson(port, "GET", "/api/multimedia-samples");
  assert.deepEqual(samplesPayload.samples, [], "formal multimedia samples must be independent and initially empty");

  const samplesPath = path.join(dataDir, "multimedia-samples.json");
  const tasksPath = path.join(dataDir, "multimedia-tasks.json");
  const candidatesPath = path.join(dataDir, "multimedia-candidates.json");
  const beforeSamples = fs.readFileSync(samplesPath, "utf8");
  const beforeTasks = fs.readFileSync(tasksPath, "utf8");
  const beforeCandidates = fs.readFileSync(candidatesPath, "utf8");

  const mp = multipartBody({ filename: "audit-college-24.xlsx", content: fs.readFileSync(fixturePath) });
  const preflight = await requestJson(port, "POST", "/api/multimedia-samples/xlsx-preflight", mp.body, mp.headers);

  assert.equal(preflight.contract, "multimedia_xlsx_preflight_readonly_v1");
  assert.equal(preflight.expectedColumnCount, 24, "preflight should enforce the audit-college 24-column contract");
  assert.equal(preflight.fileCount, 1);
  assert.equal(preflight.summary.totalRows, 5, "template instruction row should be skipped, not counted as data");
  assert.equal(preflight.summary.skippedTemplateRows, 1);
  assert.equal(preflight.summary.validRows, 2);
  assert.equal(preflight.summary.invalidRows, 3);
  assert.equal(preflight.summary.pendingRows, 1, "empty result status is allowed and treated as pending annotation");
  assert.equal(preflight.summary.status2Rows, 1);
  assert.equal(preflight.rows.length, 5);
  assert.equal(Object.hasOwn(preflight.rows[0] || {}, "source"), false, "审核学院模板没有来源平台列，来源应作为内部审计字段另存");
  assert.equal(Object.hasOwn(preflight.rows[0] || {}, "sourceUrl"), false, "审核学院模板没有来源链接列，来源链接不应塞进空白列");

  const realTemplatePath = "/Users/caochenghua/.hermes/profiles/toudu/cache/documents/doc_710682340306_审核学院融媒体题目导入模版_TapTap融媒体 (8).xlsx";
  if (fs.existsSync(realTemplatePath)) {
    const realMp = multipartBody({ filename: "审核学院融媒体题目导入模版_TapTap融媒体.xlsx", content: fs.readFileSync(realTemplatePath) });
    const realPreflight = await requestJson(port, "POST", "/api/multimedia-samples/xlsx-preflight", realMp.body, realMp.headers);
    assert.equal(realPreflight.expectedColumnCount, 24, "真实审核学院模板应按 24 列合同识别");
    assert.equal(realPreflight.summary.skippedTemplateRows, 1, "真实模板说明行应被跳过");
    assert.equal(realPreflight.summary.totalRows, 0, "空白真实模板不应生成数据行");
  }

  const validPending = preflight.rows.find((row) => row.status === "valid" && row.correctResultStatus === "");
  assert.ok(validPending, "a valid row may have empty correct result status");
  assert.deepEqual(validPending.currentContent.images, ["https://cdn.example/a.jpg", "https://cdn.example/b.jpg"]);
  assert.equal(validPending.currentContent.text, "当前正文");
  assert.equal(validPending.repliedContent.text, "被回复正文");
  assert.equal(validPending.parentContent.text, "父级正文");
  assert.deepEqual(validPending.correctTags, ["诈骗", "引流"], "correct tags should split only by Chinese delimiter、");

  const invalidReasons = preflight.rows.filter((row) => row.status === "invalid").flatMap((row) => row.errors.map((error) => error.code));
  assert.ok(invalidReasons.includes("invalid_result_status"), "status must be only 0/2 or empty");
  assert.ok(invalidReasons.includes("invalid_primary_category"), "primary category code must be constrained");
  assert.ok(invalidReasons.includes("missing_content"), "each row needs at least one content field across current/replied/parent slots");

  assert.equal(fs.readFileSync(samplesPath, "utf8"), beforeSamples, "readonly preflight must not write formal multimedia samples");
  assert.equal(fs.readFileSync(tasksPath, "utf8"), beforeTasks, "readonly preflight must not create multimedia tasks");
  assert.equal(fs.readFileSync(candidatesPath, "utf8"), beforeCandidates, "readonly preflight must not write raw candidates");

  console.log(JSON.stringify({ ok: true, contract: "multimedia phase1 backend + readonly 24-column XLSX preflight", dataDir }));
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) => child.once("exit", resolve));
  fs.rmSync(tempRoot, { recursive: true, force: true });
  assert.equal(stderr.includes("EADDRINUSE"), false, `verify server should not hit EADDRINUSE: ${stderr}\n${stdout}`);
}
