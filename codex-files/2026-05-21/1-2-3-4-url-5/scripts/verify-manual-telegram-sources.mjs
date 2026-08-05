import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "manual-telegram-sources-"));
const appRoot = path.join(tempDir, "app");
const dataDir = path.join(appRoot, "data");
const port = 25700 + Math.floor(Math.random() * 1000);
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
  await writeFile(path.join(appRoot, "public", "fixtures", "manual-one.png"), onePixelPng);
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
      LLM_JUDGE_PROVIDER: "local-rules"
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

  const mixed = await requestJson("/api/tasks", {
    method: "POST",
    body: JSON.stringify({
      requirement: {
        topic: "阶段二来源配置契约",
        themePackage: "adult-edge",
        imageCount: 3,
        orientation: "any",
        sources: ["manual", "telegram"],
        sourceConfigs: {
          manual: {
            urls: [
              `http://127.0.0.1:${port}/fixtures/manual-one.png`,
              "not-a-url",
              "https://example.com/a.jpg?utm_source=x"
            ]
          },
          telegram: {
            channels: ["XueXi_China", "https://t.me/s/test_channel", "@abc_channel"]
          }
        },
        modelJudgeEnabled: false,
        safetyModerationEnabled: false
      }
    })
  });
  assert.deepEqual(mixed.task.requirement.sources, ["manual", "telegram"], "manual and telegram should both be accepted sources");
  assert.deepEqual(
    mixed.task.requirement.sourceConfigs.manual.urls,
    [`http://127.0.0.1:${port}/fixtures/manual-one.png`, "https://example.com/a.jpg?utm_source=x"],
    "manual URL config should keep valid http(s) URLs and drop invalid lines"
  );
  assert.deepEqual(
    mixed.task.requirement.sourceConfigs.telegram.channels,
    ["XueXi_China", "test_channel", "abc_channel"],
    "telegram channel config should normalize usernames from names, @names, and t.me/s links"
  );

  const manualTask = await requestJson("/api/tasks", {
    method: "POST",
    body: JSON.stringify({
      requirement: {
        topic: "手工 URL 导入运行契约",
        keywords: ["manual"],
        themePackage: "adult-edge",
        imageCount: 1,
        orientation: "any",
        sources: ["manual"],
        sourceConfigs: {
          manual: { urls: [`http://127.0.0.1:${port}/fixtures/manual-one.png`] }
        },
        modelJudgeEnabled: false,
        safetyModerationEnabled: false
      }
    })
  });
  await requestJson(`/api/tasks/${encodeURIComponent(manualTask.task.id)}/run`, { method: "POST", body: "{}" });
  let runPayload;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    runPayload = await requestJson(`/api/tasks/${encodeURIComponent(manualTask.task.id)}`);
    if (["pending_review", "needs_attention", "failed"].includes(runPayload.task.status)) break;
    await wait(100);
  }
  const candidate = runPayload.task.candidates[0];
  assert.equal(runPayload.task.requirement.sources.includes("manual"), true, "manual source should survive run snapshots");
  assert.ok(candidate, "manual URL imports should create a candidate after async run completes");
  assert.equal(candidate.source, "manual", "manual URL imports should create manual-source candidates");
  assert.equal(candidate.provider, "manual-url-import", "manual URL imports should record the manual provider");
  assert.equal(candidate.sourcePage, `http://127.0.0.1:${port}/fixtures/manual-one.png`, "manual URL sourcePage should point to the submitted URL");
  assert.equal(candidate.originalUrl, `http://127.0.0.1:${port}/fixtures/manual-one.png`, "manual URL originalUrl should point to the submitted URL");
  assert.equal(candidate.pipelineStatus, "ready", "manual URL candidate should download and become reviewable when safety/model checks are disabled");

  const html = await readFile(path.join(root, "public", "index.html"), "utf8");
  const app = await readFile(path.join(root, "public", "app.js"), "utf8");
  assert.match(html, /value="manual"/, "UI should expose a manual URL import source checkbox");
  assert.match(html, /name="manualSourceUrls"/, "UI should expose a textarea for manual image URLs");
  assert.doesNotMatch(html, /name="telegramSourceChannels"/, "runtime task form should not expose one-off Telegram channel binding");
  assert.match(html, /name="themePackageTelegramSourceChannels"/, "theme package editor should expose persistent TG source binding");
  assert.match(app, /sourceConfigs/, "frontend should read and write sourceConfigs");
  assert.match(app, /manual:\s*\{[\s\S]*?urls:\s*splitLines\(formData\.get\("manualSourceUrls"\)\)/, "frontend should read manual URL lines into sourceConfigs.manual.urls");
  assert.match(app, /const themeTelegramConfig = themeSourceConfigs\.telegram/, "frontend should derive runtime Telegram config from selected theme package");
  assert.match(app, /themePackageTelegramSourceChannels/, "frontend should read persistent Telegram channel lines from the theme package editor");
  assert.match(app, /手工 URL 导入/, "frontend should label the manual URL source");
  assert.match(html, /长期 TG 频道源请在主题包编辑器里绑定/, "frontend should explain that TG source binding lives in the theme package editor");

  console.log("manual URL and Telegram multi-channel source contracts OK");
} finally {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => server.once("exit", resolve));
  }
  await rm(tempDir, { recursive: true, force: true });
}
