import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const page = browser.contexts().flatMap((context) => context.pages()).find((candidate) => !candidate.url().includes("voice-input-overlay"));
if (!page) throw new Error("Cannot find XDT main page");

await page.evaluate(() => { location.hash = "#/settings?tab=providers"; });
await page.waitForTimeout(900);
let modelIds = page.locator('input[placeholder="model-id"]');
if (await modelIds.count() < 1) {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.getByLabel("编辑").first().click();
  await page.waitForTimeout(500);
}

const overlay = page.locator("div.fixed.inset-0").filter({ has: page.locator('input[placeholder="model-id"]') }).last();
modelIds = page.locator('input[placeholder="model-id"]');
const displayNames = page.locator('input[placeholder="显示名称"]');
if (await modelIds.count() < 1 || await displayNames.count() < 1) throw new Error("Cannot find custom-provider model fields");
await page.locator('input[placeholder="https://api.myprovider.com/v1"]').fill("https://llm-proxy.tapsvc.com");
await modelIds.first().fill("claude-sonnet-5");
await displayNames.first().fill("Claude Sonnet 5");
await page.getByRole("button", { name: "测试连接", exact: true }).click();
let statusLines = [];
const deadline = Date.now() + 20_000;
while (Date.now() < deadline) {
  await page.waitForTimeout(500);
  statusLines = (await overlay.innerText()).split("\n").map((line) => line.trim()).filter((line) => /连接|成功|失败|错误|不存在/i.test(line));
  if (statusLines.some((line) => /成功|失败|错误|不存在/.test(line))) break;
}
if (!statusLines.some((line) => /成功/.test(line))) {
  throw new Error(`Proxy connection test did not succeed: ${statusLines.join(" | ")}`);
}
await page.getByRole("button", { name: "保存", exact: true }).click();
await page.waitForTimeout(1200);
const stillOpen = await overlay.isVisible().catch(() => false);
console.log(JSON.stringify({ fixed: !stillOpen, model_id: "claude-sonnet-5", display_name: "Claude Sonnet 5", statusLines }));
await browser.close();
