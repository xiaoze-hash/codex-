import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";
import fs from "node:fs";
import path from "node:path";

const { chromium } = playwright;
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const page = browser.contexts().flatMap((context) => context.pages()).find((candidate) => !candidate.url().includes("voice-input-overlay"));
if (!page) throw new Error("Cannot find XDT main page");
const dialoguesDir = path.join(process.env.HOME, "Library", "Application Support", "xdt-maker", "dialogues", "2026-07-21");
const sessionIds = fs.readdirSync(dialoguesDir)
  .map((name) => ({ name, mtime: fs.statSync(path.join(dialoguesDir, name)).mtimeMs }))
  .sort((left, right) => right.mtime - left.mtime)
  .slice(0, 4)
  .map((item) => item.name);
const sessions = [];
for (const sessionId of sessionIds) {
  await page.evaluate((id) => { location.hash = `#/cc-agent/${id}`; }, sessionId);
  await page.waitForTimeout(700);
  const body = await page.locator("body").innerText();
  const lines = body.split("\n").map((line) => line.trim()).filter((line) =>
    /AUDIT_|FINAL_DECISION|RISK_LABEL|REASON_CODE|unavailable|error|failed|失败|不可用|invalid|unsupported|API/i.test(line),
  );
  sessions.push({ session_id: sessionId, page_title: (await page.title()).slice(0, 160), lines: lines.slice(-40) });
}
console.log(JSON.stringify({ sessions }, null, 2));
await browser.close();
