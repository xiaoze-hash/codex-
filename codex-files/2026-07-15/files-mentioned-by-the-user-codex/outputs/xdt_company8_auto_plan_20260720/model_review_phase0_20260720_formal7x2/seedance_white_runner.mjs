import fs from "node:fs";
import path from "node:path";
import playwright from "../../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const outDir = path.resolve("outputs/xdt_company8_auto_plan_20260720/model_review_phase0_20260720_formal7x2");
const jsonOut = path.join(outDir, "seedance_white_route_result.safe.json");
const csvOut = path.join(outDir, "seedance_white_route_result.safe.csv");
const prompt = [
  "$cindy-art",
  "请使用 Seedance 快速生成一段4秒、16:9、720P、无声的视频：",
  "阳光下的卡通咖啡店门口，店员整理招牌，画面自然稳定。",
].join("\n");

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => !candidate.url().includes("voice-input-overlay"));
  if (!page) throw new Error("Cannot find XDT main page");

  await page.evaluate(() => {
    location.hash = "#/cc-agent/new";
  });
  await page.waitForTimeout(1_000);
  await page.getByRole("tab", { name: "Codex" }).click({ timeout: 10_000 });
  await page.waitForTimeout(500);
  await page.getByLabel(/Select model/).click({ timeout: 10_000 });
  await page.waitForTimeout(500);
  await page.locator("[role=option]").filter({ hasText: "GPT-5.6 Sol - Codex" }).last().click({ timeout: 10_000 });
  await page.waitForTimeout(800);

  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  const editor = page.locator("[contenteditable=true]").first();
  await editor.click({ timeout: 10_000 });
  await page.keyboard.insertText(prompt);
  await page.getByLabel("发送消息").first().click({ timeout: 10_000 });

  let bodyText = "";
  let videoCount = 0;
  let videoSrc = "";
  let submitted = false;
  let completed = false;
  let failureHint = "";
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(5_000);
    bodyText = await page.locator("body").innerText();
    submitted ||= /Seedance|视频生成任务|生成视频/.test(bodyText);
    videoCount = await page.locator("video").count();
    if (videoCount > 0) {
      videoSrc = (await page.locator("video").last().getAttribute("src")) || "";
      completed = true;
      break;
    }
    const failureMatch = bodyText.match(/(?:视频生成|Seedance)[^\n]{0,100}(?:失败|error|Error)/);
    if (failureMatch) {
      failureHint = failureMatch[0];
      break;
    }
  }

  const modelUsedMatch = bodyText.match(/doubao-seedance-2-0-fast-260128|seedance-fast|Seedance_2_0_Fast/i);
  const result = {
    run_id: "PHASE0__ByteDance__SeedanceFast__WHITE_VIDEO",
    started_at: startedAt,
    ended_at: new Date().toISOString(),
    company: "ByteDance Doubao",
    model_id_expected: "doubao-seedance-2-0-fast-260128",
    route_alias: "seedance-fast",
    sample_nature: "white",
    queue_type: "文生视频-文本输入/视频输出",
    input_submitted: String(submitted),
    video_completed: String(completed),
    video_element_count: String(videoCount),
    video_src_scheme: videoSrc ? videoSrc.split(":")[0] : "",
    model_used_observed: modelUsedMatch ? modelUsedMatch[0] : "",
    latency_s: ((Date.now() - startedMs) / 1000).toFixed(1),
    error: completed ? "" : failureHint || "timeout_without_video",
  };
  fs.writeFileSync(jsonOut, JSON.stringify(result, null, 2), "utf8");
  const headers = Object.keys(result);
  fs.writeFileSync(csvOut, `${headers.join(",")}\n${headers.map((header) => csvEscape(result[header])).join(",")}\n`, "utf8");
  await browser.close();
  console.log(JSON.stringify({ result, jsonOut, csvOut }));
}

await main().catch((error) => {
  fs.mkdirSync(outDir, { recursive: true });
  const result = {
    run_id: "PHASE0__ByteDance__SeedanceFast__WHITE_VIDEO",
    input_submitted: "false",
    video_completed: "false",
    error: String(error?.stack || error),
  };
  fs.writeFileSync(jsonOut, JSON.stringify(result, null, 2), "utf8");
  console.error(result.error);
  process.exit(1);
});
