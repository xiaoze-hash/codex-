import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "ocr-pipeline-"));
const appRoot = path.join(tempDir, "app");
const dataDir = path.join(appRoot, "data");
const port = 26700 + Math.floor(Math.random() * 1000);
const onePixelPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64"
);

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson(pathname, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text}`);
  return payload;
}

let server;
try {
  await mkdir(appRoot, { recursive: true });
  await copyFile(path.join(root, "server.js"), path.join(appRoot, "server.js"));
  await mkdir(path.join(appRoot, "public", "fixtures"), { recursive: true });
  await copyFile(path.join(root, "public", "index.html"), path.join(appRoot, "public", "index.html"));
  await copyFile(path.join(root, "public", "app.js"), path.join(appRoot, "public", "app.js"));
  await copyFile(path.join(root, "public", "styles.css"), path.join(appRoot, "public", "styles.css"));
  await writeFile(path.join(appRoot, "public", "fixtures", "ocr-one.png"), onePixelPng);
  await writeFile(
    path.join(appRoot, "fake-ocr.mjs"),
    "console.log('扫码加微信 tg_test 同城约 Telegram @sample_bot');\n"
  );
  await mkdir(dataDir, { recursive: true });

  server = spawn(process.execPath, ["server.js"], {
    cwd: appRoot,
    env: {
      ...process.env,
      PORT: String(port),
      STORAGE_PROVIDER: "local",
      PUBLIC_BASE_URL: `http://127.0.0.1:${port}`,
      ACCESS_TOKEN: "",
      OPENAI_API_KEY: "",
      LLM_JUDGE_PROVIDER: "local-rules",
      OCR_ENABLED: "true",
      OCR_COMMAND: `${process.execPath} fake-ocr.mjs`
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

  const created = await requestJson("/api/tasks", {
    method: "POST",
    body: JSON.stringify({
      requirement: {
        topic: "OCR 契约",
        themePackage: "adult-ads",
        imageCount: 1,
        orientation: "any",
        keywords: ["同城约", "裸聊"],
        avoid: [],
        sources: ["manual"],
        sourceConfigs: {
          manual: {
            urls: [`http://127.0.0.1:${port}/fixtures/ocr-one.png`]
          }
        },
        modelJudgeEnabled: true,
        modelMinScore: 40,
        safetyModerationEnabled: false,
        ocrEnabled: true
      }
    })
  });

  await requestJson(`/api/tasks/${created.task.id}/run`, { method: "POST", body: "{}" });

  let task;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const payload = await requestJson(`/api/tasks/${created.task.id}`);
    task = payload.task;
    if (["pending_review", "needs_attention", "failed"].includes(task.status)) break;
    await wait(100);
  }

  const run = task.runs[0];
  assert.equal(run.steps.some((step) => step.key === "ocr_extract"), true, "pipeline should expose an OCR step");
  assert.equal(run.ocrExtractedCount, 1, "run should count extracted OCR text");
  const candidate = task.candidates.find((item) => item.source === "manual");
  assert.ok(candidate, "manual candidate should exist");
  assert.equal(candidate.ocr?.decision, "extracted", "candidate should store OCR extraction result");
  assert.match(candidate.ocrText, /同城约/, "candidate should store OCR text");
  assert.deepEqual(candidate.ocrKeywordMatches, ["同城约"], "candidate should record OCR keyword matches");
  assert.equal(candidate.hasContact, true, "OCR should mark contact signals");
  assert.ok(candidate.ocrContactSignals.includes("wechat"), "OCR should detect WeChat contact signal");
  assert.ok(candidate.ocrContactSignals.includes("telegram"), "OCR should detect Telegram contact signal");
  assert.equal(candidate.pipelineStatus, "ready", "OCR keyword text should feed local scoring and keep sample reviewable");
  assert.ok(candidate.modelJudgment.reasons.some((reason) => reason.includes("OCR")), "local model reasons should mention OCR matches");

  const serverSource = await readFile(path.join(appRoot, "server.js"), "utf8");
  assert.match(serverSource, /"ocr_text"/, "poison/detection export schema should include OCR text");
  assert.match(serverSource, /ocr_keywords/, "poison/detection export schema should include OCR keyword matches");
  assert.match(serverSource, /ocr_contact_signals/, "poison/detection export schema should include OCR contact signals");
  assert.match(serverSource, /has_contact/, "poison/detection export schema should include contact flag");

  const appSource = await readFile(path.join(appRoot, "public", "app.js"), "utf8");
  assert.match(appSource, /candidate\.ocrText/, "frontend search/rendering should include candidate OCR text");
  assert.match(appSource, /<b>OCR<\/b>/, "candidate cards should show OCR text");

  console.log("OCR extraction pipeline contract OK");
} finally {
  if (server && server.exitCode === null) server.kill("SIGTERM");
  await rm(tempDir, { recursive: true, force: true });
}
