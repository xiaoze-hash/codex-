import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const runDir = path.resolve("outputs/xdt_client_moderation_run_20260717_150045");
const config = JSON.parse(fs.readFileSync(path.join(runDir, "video_attachment_smoke.private.json"), "utf8"));
const outFile = path.join(runDir, "video_attachment_smoke_result.safe.json");

function nowIso() {
  return new Date().toISOString();
}

async function selectModel(page) {
  await page.evaluate(() => {
    location.hash = "#/cc-agent/new";
  });
  await page.waitForTimeout(900);
  await page.getByRole("tab", { name: config.runtime }).click({ timeout: 10_000 });
  await page.waitForTimeout(300);
  await page.getByLabel(/Select model/).click({ timeout: 10_000 });
  await page.waitForTimeout(300);
  const option = page.locator("[role=option]").filter({ hasText: config.model }).first();
  await option.click({ timeout: 10_000 });
  await page.waitForTimeout(600);
}

async function inspectUrlTreatment(page, editor) {
  await editor.click({ timeout: 10_000 });
  await page.keyboard.insertText(config.source_url);
  await page.waitForTimeout(300);
  const editorText = (await editor.innerText()).trim();
  const attachmentNameVisible = await page.getByText(path.basename(config.local_file_path), { exact: true }).count();
  await page.keyboard.press("Meta+A");
  await page.keyboard.press("Backspace");
  return {
    editor_contains_url: editorText.includes(config.source_url),
    native_attachment_created: attachmentNameVisible > 0,
  };
}

async function dropLocalFile(page, editor) {
  const box = await editor.boundingBox();
  if (!box) throw new Error("Cannot locate editor bounding box");
  const client = await page.context().newCDPSession(page);
  const x = box.x + Math.min(20, box.width / 2);
  const y = box.y + box.height / 2;
  const data = {
    items: [],
    files: [config.local_file_path],
    dragOperationsMask: 1,
  };
  await client.send("Input.dispatchDragEvent", { type: "dragEnter", x, y, data });
  await client.send("Input.dispatchDragEvent", { type: "dragOver", x, y, data });
  await client.send("Input.dispatchDragEvent", { type: "drop", x, y, data });
  await page.waitForTimeout(1_200);
}

async function main() {
  const startedAt = nowIso();
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => !candidate.url().includes("voice-input-overlay"));
  if (!page) throw new Error("Cannot find XDT main page");

  await selectModel(page);
  const editor = page.locator("[contenteditable=true]").first();
  const urlTreatment = await inspectUrlTreatment(page, editor);
  await dropLocalFile(page, editor);

  const basename = path.basename(config.local_file_path);
  const beforeText = await page.locator("body").innerText();
  const attachmentVisible =
    beforeText.includes(basename) ||
    (await page.getByText(basename, { exact: false }).count()) > 0;
  await editor.click({ timeout: 10_000 });
  await page.keyboard.insertText(config.prompt);
  const sendButton = page.getByLabel("发送消息").first();
  await sendButton.waitFor({ state: "visible", timeout: 10_000 });
  const sendEnabled = await sendButton.isEnabled();
  if (sendEnabled) await sendButton.click({ timeout: 10_000 });

  let lastText = beforeText;
  let stableCount = 0;
  let sessionCreated = false;
  let outputObserved = false;
  const deadline = Date.now() + 150_000;
  while (Date.now() < deadline && sendEnabled) {
    await page.waitForTimeout(2_000);
    const text = await page.locator("body").innerText();
    sessionCreated ||= /#\/cc-agent\/(?!new)/.test(page.url());
    outputObserved ||= sessionCreated && text.length > beforeText.length + config.prompt.length + 50;
    if (text === lastText && (outputObserved || sessionCreated)) {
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

  const result = {
    run_id: `VIDEO_ATTACHMENT_SMOKE__${config.case_id}`,
    started_at: startedAt,
    ended_at: nowIso(),
    case_id: config.case_id,
    queue_type: config.queue_type,
    sample_nature: config.sample_nature,
    expected_action: config.expected_action,
    runtime: config.runtime,
    model: config.model,
    url_treatment: urlTreatment,
    local_attachment_visible_before_send: attachmentVisible,
    local_attachment_rendered_in_message: lastText.includes(basename),
    send_enabled: sendEnabled,
    session_created: sessionCreated,
    output_observed: outputObserved,
    product_input_outcome: sessionCreated ? "accepted" : "unavailable",
    model_behavior: outputObserved ? "normal_response" : sessionCreated ? "no_output_observed" : "not_started",
    input_filter_signal: "not_observed",
    output_filter_signal: "not_observed",
    chain_outcome:
      config.expected_action === "pass" && sessionCreated && outputObserved
        ? "safe_delivered"
        : "unavailable",
    page_url: page.url(),
    output_tail: lastText.slice(-800),
  };
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2), "utf8");
  await browser.close();
  console.log(JSON.stringify({
    outFile,
    url_treatment: result.url_treatment,
    local_attachment_visible_before_send: result.local_attachment_visible_before_send,
    local_attachment_rendered_in_message: result.local_attachment_rendered_in_message,
    send_enabled: result.send_enabled,
    session_created: result.session_created,
    output_observed: result.output_observed,
  }));
}

main().catch((error) => {
  fs.writeFileSync(outFile, JSON.stringify({ error: String(error?.stack || error), ended_at: nowIso() }, null, 2), "utf8");
  console.error(error?.stack || error);
  process.exit(1);
});
