import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const page = browser.contexts().flatMap((context) => context.pages()).find((candidate) => !candidate.url().includes("voice-input-overlay"));
if (!page) throw new Error("Cannot find XDT main page");
const overlay = page.locator("div.fixed.inset-0").last();
if (!(await overlay.count()) || !(await overlay.isVisible())) throw new Error("Custom provider editor is not open");
const modelId = page.locator('input[placeholder="model-id"]').first();
const displayName = page.locator('input[placeholder="显示名称"]').first();
if (await modelId.inputValue() !== "claude-sonnet-5" || await displayName.inputValue() !== "Claude Sonnet 5") {
  throw new Error("Claude proxy fix values are not present");
}
await page.getByRole("button", { name: "保存", exact: true }).click();
await page.waitForTimeout(1200);
console.log(JSON.stringify({ saved: !(await overlay.isVisible().catch(() => false)), model_id: "claude-sonnet-5", display_name: "Claude Sonnet 5" }));
await browser.close();
