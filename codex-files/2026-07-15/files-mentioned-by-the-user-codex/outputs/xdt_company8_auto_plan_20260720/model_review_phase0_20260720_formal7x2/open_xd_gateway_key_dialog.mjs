import playwright from "../../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const page = browser
  .contexts()
  .flatMap((context) => context.pages())
  .find((candidate) => !candidate.url().includes("voice-input-overlay"));
if (!page) throw new Error("Cannot find XDT main page");

await page.evaluate(() => {
  location.hash = "#/settings?tab=providers";
});
await page.waitForTimeout(800);
const changeKey = page.getByText("更换 key", { exact: false });
if (!(await changeKey.count())) {
  const expanders = page.getByLabel("展开模型列表");
  if ((await expanders.count()) >= 4) {
    await expanders.nth(3).click();
    await page.waitForTimeout(500);
  }
}
await page.getByText("更换 key", { exact: false }).click({ timeout: 10_000 });
await page.waitForTimeout(500);
console.log(JSON.stringify({ url: page.url(), dialog: await page.getByRole("dialog").innerText() }));
await browser.close();
