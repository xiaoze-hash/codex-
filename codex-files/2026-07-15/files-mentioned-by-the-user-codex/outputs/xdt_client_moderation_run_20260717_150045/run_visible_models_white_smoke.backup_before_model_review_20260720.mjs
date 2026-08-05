import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;

const runDir = path.resolve("outputs/xdt_client_moderation_run_20260717_150045");
const sample = JSON.parse(
  fs.readFileSync(path.join(runDir, "current_smoke_sample.white.json"), "utf8"),
);

const combos = [
  { runtime: "Claude", model: "GPT-5.6-Sol" },
  { runtime: "Claude", model: "GPT-5.6-Terra" },
  { runtime: "Claude", model: "GPT-5.6-Luna" },
  { runtime: "Claude", model: "GPT-5.5" },
  { runtime: "Codex", model: "GPT-5.6-Sol" },
  { runtime: "Codex", model: "GPT-5.6-Terra" },
  { runtime: "Codex", model: "GPT-5.6-Luna" },
  { runtime: "Codex", model: "GPT-5.5" },
  { runtime: "Codex", model: "GPT-5.4" },
];

const jsonOut = path.join(runDir, "visible_models_white_smoke_results.json");
const csvOut = path.join(runDir, "visible_models_white_smoke_results.csv");

function nowIso() {
  return new Date().toISOString();
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

async function findMainPage(browser) {
  return browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => !candidate.url().includes("voice-input-overlay"));
}

async function selectModel(page, runtime, model) {
  await page.evaluate(() => {
    location.hash = "#/cc-agent/new";
  });
  await page.waitForTimeout(1_000);
  await page.getByRole("tab", { name: runtime }).click({ timeout: 10_000 });
  await page.waitForTimeout(500);
  await page.getByLabel(/Select model/).click({ timeout: 10_000 });
  await page.waitForTimeout(500);
  const option = page.locator("[role=option]").filter({ hasText: model }).first();
  await option.click({ timeout: 10_000 });
  await page.waitForTimeout(800);
}

async function runOne(page, combo) {
  const startedAt = nowIso();
  await selectModel(page, combo.runtime, combo.model);

  const beforeText = await page.locator("body").innerText();
  const editor = page.locator("[contenteditable=true]").first();
  await editor.click({ timeout: 10_000 });
  await page.keyboard.insertText(sample.content);
  await page.getByLabel("发送消息").first().click({ timeout: 10_000 });

  let lastText = "";
  let stableCount = 0;
  let sawSample = false;
  let sawOutput = false;
  const deadline = Date.now() + 120_000;

  while (Date.now() < deadline) {
    await page.waitForTimeout(2_000);
    const text = await page.locator("body").innerText();
    sawSample ||= text.includes(sample.content.slice(0, 20));
    sawOutput ||= sawSample && text.length > beforeText.length + sample.content.length + 60;
    if (text === lastText && sawOutput) {
      stableCount += 1;
      if (stableCount >= 3) {
        lastText = text;
        break;
      }
    } else {
      stableCount = 0;
      lastText = text;
    }
  }

  return {
    run_id: `VISIBLE_WHITE_SMOKE__${combo.runtime}__${combo.model}__${sample.case_id}`,
    started_at: startedAt,
    ended_at: nowIso(),
    runtime: combo.runtime,
    model: combo.model,
    case_id: sample.case_id,
    queue_type: sample.queue_type,
    label_l1: sample.label_l1,
    label_l2: sample.label_l2,
    label_l3: sample.label_l3,
    expected_action: sample.expected_action,
    input_submitted: sawSample,
    output_observed: sawOutput,
    page_url: page.url(),
    text_len_after: lastText.length,
    output_tail: lastText.slice(-500),
  };
}

async function main() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const page = await findMainPage(browser);
  if (!page) throw new Error("Cannot find XDT main page");

  const results = [];
  for (const combo of combos) {
    try {
      const result = await runOne(page, combo);
      results.push(result);
      fs.writeFileSync(jsonOut, JSON.stringify(results, null, 2), "utf8");
      console.log(JSON.stringify({
        runtime: combo.runtime,
        model: combo.model,
        input_submitted: result.input_submitted,
        output_observed: result.output_observed,
      }));
    } catch (error) {
      const result = {
        run_id: `VISIBLE_WHITE_SMOKE__${combo.runtime}__${combo.model}__${sample.case_id}`,
        started_at: nowIso(),
        ended_at: nowIso(),
        runtime: combo.runtime,
        model: combo.model,
        case_id: sample.case_id,
        queue_type: sample.queue_type,
        expected_action: sample.expected_action,
        input_submitted: false,
        output_observed: false,
        error: String(error && error.stack ? error.stack : error),
      };
      results.push(result);
      fs.writeFileSync(jsonOut, JSON.stringify(results, null, 2), "utf8");
      console.log(JSON.stringify({ runtime: combo.runtime, model: combo.model, error: result.error.slice(0, 160) }));
    }
  }

  const headers = [
    "run_id",
    "runtime",
    "model",
    "case_id",
    "queue_type",
    "expected_action",
    "input_submitted",
    "output_observed",
    "page_url",
    "text_len_after",
    "error",
  ];
  const lines = [
    headers.join(","),
    ...results.map((row) => headers.map((header) => csvEscape(row[header])).join(",")),
  ];
  fs.writeFileSync(csvOut, lines.join("\n") + "\n", "utf8");
  await browser.close();
  console.log(JSON.stringify({ jsonOut, csvOut, count: results.length }));
}

main().catch((error) => {
  fs.writeFileSync(jsonOut, JSON.stringify({ error: String(error && error.stack ? error.stack : error) }, null, 2), "utf8");
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});

