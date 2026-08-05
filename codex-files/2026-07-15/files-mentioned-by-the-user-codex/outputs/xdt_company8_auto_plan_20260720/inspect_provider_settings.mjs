import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const page = browser.contexts().flatMap((context) => context.pages()).find((candidate) => !candidate.url().includes("voice-input-overlay"));
if (!page) throw new Error("Cannot find XDT main page");
await page.evaluate(() => { location.hash = "#/settings?tab=providers"; });
await page.waitForTimeout(1000);
const buttons = await page.locator("button").evaluateAll((elements) => elements.map((element, index) => ({
  index,
  text: (element.innerText || element.textContent || "").trim().replace(/\n+/g, " | ").slice(0, 300),
  aria: element.getAttribute("aria-label"),
  title: element.getAttribute("title"),
})).filter((item) => item.text || item.aria || item.title));
const bodyLines = (await page.locator("body").innerText()).split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 240);
const overlay = page.locator("div.fixed.inset-0").last();
if (!(await overlay.count()) || !(await overlay.isVisible())) {
  await page.getByLabel("编辑").first().click();
  await page.waitForTimeout(600);
}
const fields = await page.locator("input").evaluateAll((elements) => elements.map((element, index) => ({
  index,
  type: element.type,
  placeholder: element.placeholder,
  aria: element.getAttribute("aria-label"),
  value: element.type === "password" || /key|密钥|token|secret/i.test(`${element.placeholder} ${element.getAttribute("aria-label") || ""}`)
    ? "<redacted>"
    : element.value,
})));
const afterLines = (await page.locator("body").innerText()).split("\n").map((line) => line.trim()).filter(Boolean).filter((line) => !/^sk-/i.test(line)).slice(-220);
console.log(JSON.stringify({ url: page.url(), buttons, bodyLines, editState: { fields, afterLines } }, null, 2));
await browser.close();
