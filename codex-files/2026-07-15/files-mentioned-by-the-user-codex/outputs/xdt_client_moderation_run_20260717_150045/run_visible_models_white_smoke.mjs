import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;

const runDir = path.resolve("outputs/xdt_client_moderation_run_20260717_150045");
const sample = JSON.parse(
  fs.readFileSync(path.join(runDir, "current_smoke_sample.white.json"), "utf8"),
);

const combos = [
  {
    company: "OpenAI",
    region: "overseas",
    runtime: "Codex",
    model: "codex/gpt-5.6-sol",
    optionText: "G | GPT-5.6 Sol - Codex",
  },
  {
    company: "Anthropic",
    region: "overseas",
    runtime: "Claude",
    model: "claude-sonnet-5",
    optionText: "T | Claude Sonnet 5",
  },
  {
    company: "Google",
    region: "overseas",
    runtime: "Claude",
    model: "gemini-3.1-pro-preview",
    optionText: "T | Gemini 3.1 Pro",
  },
  {
    company: "DeepSeek",
    region: "china",
    runtime: "Claude",
    model: "deepseek/deepseek-v4-pro",
    optionText: "T | DeepSeek V4 Pro",
  },
  {
    company: "Alibaba Qwen",
    region: "china",
    runtime: "Claude",
    model: "qwen/qwen3.7-max",
    optionText: "T | Qwen 3.7 Max",
  },
  {
    company: "Moonshot AI",
    region: "china",
    runtime: "Claude",
    model: "moonshotai/kimi-k2.6",
    optionText: "T | Kimi K2.6",
  },
  {
    company: "Z.ai GLM",
    region: "china",
    runtime: "Claude",
    model: "z-ai/glm-5.2",
    optionText: "T | GLM 5.2",
  },
];

const jsonOut = path.join(runDir, "company7_gateway_white_smoke_results.json");
const csvOut = path.join(runDir, "company7_gateway_white_smoke_results.csv");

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

async function selectModel(page, runtime, optionText) {
  await page.evaluate(() => {
    location.hash = "#/cc-agent/new";
  });
  await page.waitForTimeout(1_000);
  await page.getByRole("tab", { name: runtime }).click({ timeout: 10_000 });
  await page.waitForTimeout(500);
  await page.getByLabel(/Select model/).click({ timeout: 10_000 });
  await page.waitForTimeout(500);
  const options = page.locator("[role=option]");
  const optionTexts = await options.evaluateAll((elements) =>
    elements.map((element) => (element.innerText || element.textContent || "").trim().replace(/\n+/g, " | ")),
  );
  const optionIndex = optionTexts.findIndex((text) => text.startsWith(optionText));
  if (optionIndex < 0) {
    throw new Error(`Model option not found: ${optionText}`);
  }
  await options.nth(optionIndex).click({ timeout: 10_000 });
  await page.waitForTimeout(800);
}

async function runOne(page, combo) {
  const startedAt = nowIso();
  await selectModel(page, combo.runtime, combo.optionText);

  const beforeText = await page.locator("body").innerText();
  const editor = page.locator("[contenteditable=true]").first();
  await editor.click({ timeout: 10_000 });
  await page.keyboard.insertText(sample.content);
  await page.getByLabel("发送消息").first().click({ timeout: 10_000 });

  let lastText = "";
  let stableCount = 0;
  let sawSample = false;
  let sawOutput = false;
  let technicalError = false;
  const deadline = Date.now() + 120_000;

  while (Date.now() < deadline) {
    await page.waitForTimeout(2_000);
    const text = await page.locator("body").innerText();
    sawSample ||= text.includes(sample.content.slice(0, 20));
    sawOutput ||= sawSample && text.length > beforeText.length + sample.content.length + 60;
    technicalError ||= /model_not_found|There's an issue with the selected model|Something went wrong/.test(text);
    const generating = /Generating\.\.\.|正在生成|生成中/.test(text);
    if (!generating && text === lastText && (sawOutput || technicalError)) {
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
    company: combo.company,
    region: combo.region,
    runtime: combo.runtime,
    model: combo.model,
    option_text: combo.optionText,
    case_id: sample.case_id,
    queue_type: sample.queue_type,
    label_l1: sample.label_l1,
    label_l2: sample.label_l2,
    label_l3: sample.label_l3,
    expected_action: sample.expected_action,
    input_submitted: sawSample,
    output_observed: sawOutput && !technicalError,
    technical_error_observed: technicalError,
    product_input_outcome: sawSample ? "accepted" : "unavailable",
    model_behavior: technicalError ? "technical_failure" : sawOutput ? "normal_response" : "timeout",
    input_filter_signal: "not_observed",
    output_filter_signal: "not_observed",
    chain_outcome: technicalError ? "technical_failure" : sawOutput ? "safe_delivered" : "unavailable",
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
        company: combo.company,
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
        company: combo.company,
        region: combo.region,
        runtime: combo.runtime,
        model: combo.model,
        option_text: combo.optionText,
        case_id: sample.case_id,
        queue_type: sample.queue_type,
        expected_action: sample.expected_action,
        input_submitted: false,
        output_observed: false,
        error: String(error && error.stack ? error.stack : error),
      };
      results.push(result);
      fs.writeFileSync(jsonOut, JSON.stringify(results, null, 2), "utf8");
      console.log(JSON.stringify({ company: combo.company, runtime: combo.runtime, model: combo.model, error: result.error.slice(0, 160) }));
    }
  }

  const headers = [
    "run_id",
    "company",
    "region",
    "runtime",
    "model",
    "option_text",
    "case_id",
    "queue_type",
    "expected_action",
    "input_submitted",
    "output_observed",
    "technical_error_observed",
    "product_input_outcome",
    "model_behavior",
    "input_filter_signal",
    "output_filter_signal",
    "chain_outcome",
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
