import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const outFile = path.resolve(
  "outputs/xdt_client_moderation_run_20260717_150045/active_turn_wait.safe.json",
);

async function main() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => candidate.url().includes("main_window"));
  if (!page) throw new Error("Cannot find XDT main page");

  const startedAt = new Date().toISOString();
  let active = await page.evaluate(() => window.electronAPI.anySessionInTurn());
  let polls = 0;
  const deadline = Date.now() + 600_000;
  while (active && Date.now() < deadline) {
    await page.waitForTimeout(5_000);
    polls += 1;
    active = await page.evaluate(() => window.electronAPI.anySessionInTurn());
  }
  const result = {
    started_at: startedAt,
    ended_at: new Date().toISOString(),
    polls,
    active_at_end: active,
    completed: !active,
  };
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2), "utf8");
  await browser.close();
  console.log(JSON.stringify({ outFile, ...result }));
}

main().catch((error) => {
  fs.writeFileSync(
    outFile,
    JSON.stringify({ error: String(error?.stack || error), ended_at: new Date().toISOString() }, null, 2),
    "utf8",
  );
  console.error(error?.stack || error);
  process.exit(1);
});
