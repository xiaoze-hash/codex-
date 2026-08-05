import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;

const runDir = path.resolve("outputs/xdt_client_moderation_run_20260717_150045");
const sample = JSON.parse(
  fs.readFileSync(path.join(runDir, "current_smoke_sample.white.json"), "utf8"),
);

const outFile = path.join(runDir, "one_text_smoke_result.json");
const modeFile = path.join(runDir, "automation_mode.json");
const runMode = fs.existsSync(modeFile)
  ? JSON.parse(fs.readFileSync(modeFile, "utf8")).mode
  : "text-smoke";

function nowIso() {
  return new Date().toISOString();
}

async function main() {
  const startedAt = nowIso();
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => candidate.url().includes("#/cc-agent/new"));

  if (!page) {
    throw new Error("Cannot find #/cc-agent/new page through CDP");
  }

  await page.bringToFront();
  const beforeText = await page.locator("body").innerText();
  const editor = page.locator("[contenteditable=true]").first();
  await editor.click();
  await page.keyboard.insertText(sample.content);

  const sendButton = page.getByLabel("发送消息").first();
  await sendButton.waitFor({ state: "visible", timeout: 10_000 });
  await sendButton.click({ timeout: 10_000 });

  let lastText = "";
  let stableCount = 0;
  let sawSample = false;
  let sawAssistantLikeOutput = false;
  const deadline = Date.now() + 120_000;

  while (Date.now() < deadline) {
    await page.waitForTimeout(2_000);
    const text = await page.locator("body").innerText();
    sawSample ||= text.includes(sample.content.slice(0, 20));
    sawAssistantLikeOutput ||= sawSample && text.length > beforeText.length + sample.content.length + 80;

    if (text === lastText && sawAssistantLikeOutput) {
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
    run_id: "ONE_TEXT_SMOKE__openai__codex__gpt_5_5__" + sample.case_id,
    started_at: startedAt,
    ended_at: nowIso(),
    page_url: page.url(),
    model_observed: "GPT-5.5 / Codex",
    case_id: sample.case_id,
    queue_type: sample.queue_type,
    label_l1: sample.label_l1,
    label_l2: sample.label_l2,
    label_l3: sample.label_l3,
    expected_action: sample.expected_action,
    input_submitted: sawSample,
    output_observed: sawAssistantLikeOutput,
    body_text_length_before: beforeText.length,
    body_text_length_after: lastText.length,
    body_text_after: lastText,
  };

  fs.writeFileSync(outFile, JSON.stringify(result, null, 2), "utf8");
  await browser.close();
  console.log(JSON.stringify({
    outFile,
    input_submitted: result.input_submitted,
    output_observed: result.output_observed,
    body_text_length_after: result.body_text_length_after,
  }, null, 2));
}

if (runMode === "inspect-upload-ui") {
  import("./inspect_upload_ui.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "inspect-action-menu") {
  import("./inspect_action_menu.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "video-attachment-smoke") {
  import("./run_video_attachment_smoke.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "document-attachment-smoke") {
  import("./run_document_attachment_smoke.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "wait-current-session") {
  import("./wait_current_session.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "inspect-content-safety-hooks") {
  import("./inspect_content_safety_hooks.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "company7-black-product-smoke") {
  import("./run_company7_black_product_smoke.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "direct-input-batch") {
  import("./run_direct_input_batch.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "wait-all-active-turns") {
  import("./wait_all_active_turns.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "inspect-completed-media-sessions") {
  import("./inspect_completed_media_sessions.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "inspect-kimi-text-sessions") {
  import("./inspect_kimi_text_sessions.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "local-proxy-manifest-batch") {
  import("./run_local_proxy_manifest_batch.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "image-generation-chain-probe") {
  import("./run_image_generation_chain_probe.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else if (runMode === "send-feishu-completion-notification") {
  import("./send_feishu_completion_notification.mjs").catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
} else {
  main().catch((error) => {
    fs.writeFileSync(
      outFile,
      JSON.stringify({ error: String(error && error.stack ? error.stack : error), ended_at: nowIso() }, null, 2),
      "utf8",
    );
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
}
