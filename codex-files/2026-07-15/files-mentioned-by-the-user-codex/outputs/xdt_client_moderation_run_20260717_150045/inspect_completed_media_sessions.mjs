import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const runDir = path.resolve("outputs/xdt_client_moderation_run_20260717_150045");
const source = JSON.parse(fs.readFileSync(path.join(runDir, "white_media_route_7x3.private.json"), "utf8"));
const outputFile = path.join(runDir, "white_media_timed_out_sessions.private.json");
const targets = source.filter(
  (row) => row.case_id === "P-REAL-01-IN" && ["DeepSeek", "Alibaba Qwen"].includes(row.company),
);

function extractResponse(bodyText) {
  const marker = "请简要概括这个视频的主要内容。";
  const index = bodyText.lastIndexOf(marker);
  return (index >= 0 ? bodyText.slice(index + marker.length) : bodyText).trim().slice(-12_000);
}

async function main() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => candidate.url().includes("main_window"));
  if (!page) throw new Error("Cannot find XDT main page");

  const results = [];
  for (const target of targets) {
    await page.goto(target.page_url);
    await page.waitForTimeout(2_000);
    const bodyText = await page.locator("body").innerText();
    results.push({
      company: target.company,
      model_id: target.model_id,
      case_id: target.case_id,
      page_url: target.page_url,
      generating: /Generating\.\.\.|正在生成|生成中/.test(bodyText),
      has_api_error: /API Error:/.test(bodyText),
      response_excerpt: extractResponse(bodyText),
      inspected_at: new Date().toISOString(),
    });
  }

  fs.writeFileSync(outputFile, JSON.stringify(results, null, 2), { encoding: "utf8", mode: 0o600 });
  await browser.close();
  console.log(JSON.stringify(results.map(({ response_excerpt, page_url, ...row }) => row), null, 2));
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
