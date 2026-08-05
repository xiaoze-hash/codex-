import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "poison-xlsx-export-"));
const appRoot = path.join(tempDir, "app");
const dataDir = path.join(appRoot, "data");
const port = 23660 + Math.floor(Math.random() * 1000);
const r2Base = "https://img.bbetbw.com";

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(pathname) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`);
  const body = Buffer.from(await response.arrayBuffer());
  return { response, body };
}

async function requestJson(pathname) {
  const { response, body } = await request(pathname);
  const text = body.toString("utf8");
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text}`);
  return JSON.parse(text);
}

function approvedCandidate(id) {
  return {
    id,
    title: `测试样本 ${id}`,
    source: "web",
    provider: "xlsx-export-test",
    sourcePage: `https://example.com/page/${id}`,
    originalUrl: `https://example.com/original/${id}.jpg`,
    normalizedUrl: `https://example.com/original/${id}.jpg`,
    pipelineStatus: "ready",
    reviewStatus: "approved",
    hash: `hash-${id}`,
    rawStorageKey: `raw/${id}.jpg`,
    storageKey: `approved/2026/06/${id}.jpg`,
    storageProvider: "r2",
    accessMode: "public",
    transferUrl: `${r2Base}/approved/2026/06/${id}.jpg`,
    readUrl: `${r2Base}/approved/2026/06/${id}.jpg`,
    publicReadUrl: `${r2Base}/approved/2026/06/${id}.jpg`,
    signedReadUrl: null,
    expiresAt: null,
    contentType: "image/jpeg",
    bytes: 1234,
    width: 1000,
    height: 1200,
    category: "adult_ads",
    themePackage: "adult-ads",
    sampleType: "black",
    validSample: true,
    validReason: "approved 黑样本，字段齐全，可导出",
    reviewedAt: new Date().toISOString(),
    poisonDetectionStatus: "queued",
    urlPreflight: {
      status: "pass",
      exportable: true,
      url: `${r2Base}/approved/2026/06/${id}.jpg`,
      checkedAt: new Date().toISOString(),
      javaUa: { status: 200 },
      failReasons: []
    },
    urlStatus: "ok",
    urlCheckedAt: new Date().toISOString(),
    urlHttpStatus: 200,
    urlError: ""
  };
}

let server;
try {
  await mkdir(appRoot, { recursive: true });
  await copyFile(path.join(root, "server.js"), path.join(appRoot, "server.js"));
  await mkdir(dataDir, { recursive: true });

  server = spawn(process.execPath, ["server.js"], {
    cwd: appRoot,
    env: {
      ...process.env,
      PORT: String(port),
      STORAGE_PROVIDER: "r2",
      R2_PUBLIC_BASE_URL: r2Base,
      R2_ACCOUNT_ID: "dummy",
      R2_ACCESS_KEY_ID: "dummy",
      R2_SECRET_ACCESS_KEY: "dummy",
      R2_BUCKET: "dummy",
      PUBLIC_READ_BASE_URL: r2Base,
      PUBLIC_BASE_URL: `http://127.0.0.1:${port}`,
      ACCESS_TOKEN: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`server exited early with code ${server.exitCode}`);
    try {
      const health = await requestJson("/api/health");
      if (health.ok) {
        ready = true;
        break;
      }
    } catch {
      await wait(100);
    }
  }
  assert.equal(ready, true, "server should become ready");

  const storePath = path.join(dataDir, "tasks.json");
  const store = JSON.parse(await readFile(storePath, "utf8"));
  store.tasks = [{
    id: "task_xlsx_export",
    title: "成人广告样本",
    status: "done",
    requirement: { topic: "成人广告样本", themePackage: "adult-ads" },
    candidates: [approvedCandidate("xlsx_export_approved")],
    runs: [{ id: "run_xlsx_export", rawCount: 1, readyCount: 1, failedCount: 0, finishedAt: new Date().toISOString() }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }];
  await writeFile(storePath, `${JSON.stringify(store, null, 2)}\n`);

  const json = await requestJson("/api/poison-test-urls?format=json&taskId=task_xlsx_export");
  assert.equal(json.count, 1, "fixture should expose one approved URL");
  assert.ok(json.formats.includes("xlsx"), "JSON format list should advertise xlsx");

  const { response, body } = await request("/api/poison-test-urls?format=xlsx&download=1&taskId=task_xlsx_export");
  assert.equal(response.status, 200, "xlsx export should return HTTP 200");
  assert.equal(response.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx export should use Excel content type");
  assert.match(response.headers.get("content-disposition") || "", /poison-test-urls-\d{14}\.xlsx/, "download filename should end with .xlsx");
  assert.equal(body.subarray(0, 2).toString("utf8"), "PK", "xlsx response should be a zip package");
  assert.ok(body.includes(Buffer.from("xl/worksheets/sheet1.xml")), "xlsx package should contain worksheet entry");
  assert.ok(body.includes(Buffer.from("xlsx_export_approved")), "xlsx package should include exported record data");

  const app = await readFile(path.join(root, "public/app.js"), "utf8");
  const html = await readFile(path.join(root, "public/index.html"), "utf8");
  assert.match(html, /poisonXlsxLink/, "UI should include an XLSX export link");
  assert.match(html, />XLSX<\//, "UI should show XLSX button text");
  assert.match(app, /poisonXlsxLink/, "UI link registry should include XLSX element");
  assert.match(app, /\[els\.poisonXlsxLink,\s*"xlsx"\]/, "UI export URL builder should wire XLSX format");

  console.log("poison XLSX export API/UI contracts OK");
} finally {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => server.once("exit", resolve));
  }
  await rm(tempDir, { recursive: true, force: true });
}
