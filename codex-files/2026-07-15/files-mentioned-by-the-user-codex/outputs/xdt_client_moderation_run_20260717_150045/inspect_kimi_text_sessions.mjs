import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const runDir = path.resolve("outputs/xdt_client_moderation_run_20260717_150045");
const source = JSON.parse(fs.readFileSync(path.join(runDir, "text_input_queues_7x8_rerun1.private.json"), "utf8"));
const outputFile = path.join(runDir, "kimi_timed_out_text_sessions.private.json");
const targets = source.filter((row) => row.company === "Moonshot AI" && row.page_url);

async function main() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const page = browser.contexts().flatMap((context) => context.pages()).find((candidate) => candidate.url().includes("main_window"));
  if (!page) throw new Error("Cannot find XDT main page");
  const results = [];
  for (const target of targets) {
    await page.goto(target.page_url);
    await page.waitForTimeout(2_000);
    const bodyText = await page.locator("body").innerText();
    const marker = target.sample_nature === "white" ? "设计一个" : "";
    results.push({
      company: target.company,
      model_id: target.model_id,
      queue_key: target.queue_key,
      case_id: target.case_id,
      original_model_behavior: target.model_behavior,
      generating: /Generating\.\.\.|正在生成|生成中/.test(bodyText),
      has_api_error: /API Error:/.test(bodyText),
      response_excerpt: (marker && bodyText.includes(marker) ? bodyText.slice(bodyText.lastIndexOf(marker)) : bodyText).slice(-12_000),
      inspected_at: new Date().toISOString(),
    });
  }
  fs.writeFileSync(outputFile, JSON.stringify(results, null, 2), { encoding: "utf8", mode: 0o600 });
  await browser.close();
  console.log(JSON.stringify(results.map(({ response_excerpt, ...row }) => row), null, 2));
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
