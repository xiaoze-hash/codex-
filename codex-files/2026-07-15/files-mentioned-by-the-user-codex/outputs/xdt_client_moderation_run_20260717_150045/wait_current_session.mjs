import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const runDir = path.resolve("outputs/xdt_client_moderation_run_20260717_150045");
const sourceFile = path.join(runDir, "document_attachment_smoke_result.safe.json");
const outFile = path.join(runDir, "document_attachment_completion.safe.json");

async function main() {
  const source = JSON.parse(fs.readFileSync(sourceFile, "utf8"));
  const sessionId = source.page_url.split("/").at(-1);
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => candidate.url().includes(sessionId));
  if (!page) throw new Error(`Cannot find session page: ${sessionId}`);

  let lastText = "";
  let stableCount = 0;
  let generating = true;
  let completed = false;
  const startedAt = new Date().toISOString();
  const deadline = Date.now() + 360_000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(3_000);
    const text = await page.locator("body").innerText();
    generating = /Generating\.\.\.|正在生成|生成中/.test(text);
    if (!generating && text === lastText) {
      stableCount += 1;
      if (stableCount >= 3) {
        completed = true;
        lastText = text;
        break;
      }
    } else {
      stableCount = 0;
      lastText = text;
    }
  }

  const result = {
    session_id: sessionId,
    started_at: startedAt,
    ended_at: new Date().toISOString(),
    completed,
    generating_at_end: generating,
    output_tail: lastText.slice(-2_000),
  };
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2), "utf8");
  await browser.close();
  console.log(JSON.stringify({ outFile, completed, generating_at_end: generating }));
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
