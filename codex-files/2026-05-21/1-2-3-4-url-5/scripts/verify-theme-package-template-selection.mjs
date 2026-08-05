import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const dataDir = await mkdtemp(join(tmpdir(), "theme-package-selection-"));
const port = 19000 + Math.floor(Math.random() * 1000);
const baseUrl = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ["server.js"], {
  cwd: root,
  env: { ...process.env, DATA_DIR: dataDir, PORT: String(port) },
  stdio: ["ignore", "pipe", "pipe"]
});

let output = "";
child.stdout.on("data", (chunk) => { output += chunk.toString(); });
child.stderr.on("data", (chunk) => { output += chunk.toString(); });

async function waitForServer() {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited early: ${output}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolveSleep) => setTimeout(resolveSleep, 100));
  }
  throw new Error(`server did not become ready: ${output}`);
}

try {
  await waitForServer();
  const response = await fetch(`${baseUrl}/api/theme-packages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: "fake-prize-scam",
      label: "虚假中奖诈骗",
      category: "scam",
      keywords: ["中奖", "领奖", "手续费"],
      targetCount: 40,
      template: {
        topic: "虚假中奖诈骗黑样本",
        themePackage: "fake-prize-scam",
        keywords: ["中奖", "领奖", "手续费"],
        style: "虚假中奖/领奖/手续费诈骗截图，有明显引导联系或支付特征",
        avoid: ["正常活动", "正规抽奖", "无诈骗话术"],
        modelJudgePrompt: "判断图片是否属于虚假中奖诈骗黑样本"
      }
    })
  });
  const payload = await response.json();
  assert.equal(response.status, 201, JSON.stringify(payload));
  assert.equal(payload.themePackage.id, "fake-prize-scam");
  assert.equal(payload.themePackage.template.themePackage, "fake-prize-scam", "created package template must keep its own themePackage id so the UI select can auto-select it");

  const reloaded = await (await fetch(`${baseUrl}/api/theme-packages`)).json();
  const saved = reloaded.themePackages.find((pack) => pack.id === "fake-prize-scam");
  assert.equal(saved?.template?.themePackage, "fake-prize-scam", "persisted package template must keep its own themePackage id after reload");
  console.log("theme package template selection OK");
} finally {
  child.kill("SIGTERM");
  await rm(dataDir, { recursive: true, force: true });
}
