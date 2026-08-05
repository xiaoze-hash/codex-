import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const page = browser.contexts().flatMap((context) => context.pages()).find((candidate) => !candidate.url().includes("voice-input-overlay"));
if (!page) throw new Error("Cannot find XDT main page");

await page.evaluate(() => { location.hash = "#/cc-agent/new"; });
await page.waitForTimeout(900);
await page.getByRole("tab", { name: "Claude" }).click();
await page.waitForTimeout(300);
await page.getByLabel(/Select model/).click();
await page.waitForTimeout(300);
const option = page.locator("[role=option]").filter({ hasText: /^\s*T\s*claude-sonnet-5/i });
const before = await option.evaluate((element) => ({
  text: (element.innerText || element.textContent || "").trim().replace(/\n+/g, " | "),
  html: element.outerHTML.slice(0, 3000),
}));
await option.click();
await page.waitForTimeout(600);
const selectors = await page.locator("button").evaluateAll((elements) => elements
  .map((element) => ({
    text: (element.innerText || element.textContent || "").trim().replace(/\n+/g, " | "),
    aria: element.getAttribute("aria-label"),
    dataState: element.getAttribute("data-state"),
  }))
  .filter((item) => /claude|sonnet|select model/i.test(`${item.text} ${item.aria || ""}`)));
const storage = await page.evaluate(() => ({
  local: Object.fromEntries(Object.entries(localStorage).filter(([key]) => /model|provider|agent/i.test(key))),
  session: Object.fromEntries(Object.entries(sessionStorage).filter(([key]) => /model|provider|agent/i.test(key))),
}));
await page.getByLabel(/Select model/).click();
await page.waitForTimeout(300);
await page.locator("[role=option]").filter({ hasText: /^\s*T\s*claude-sonnet-5/i }).getByRole("button", { name: "Edit" }).click();
await page.waitForTimeout(500);
const fields = await page.locator("input").evaluateAll((elements) => elements.map((element) => ({
  type: element.type,
  name: element.name,
  placeholder: element.placeholder,
  aria: element.getAttribute("aria-label"),
  value: element.type === "password" || /key|token|secret/i.test(`${element.name} ${element.placeholder}`) ? "<redacted>" : element.value,
})));
const dialogText = (await page.locator("[role=dialog]").innerText()).split("\n").filter((line) => !/密钥|key/i.test(line)).slice(0, 80);
console.log(JSON.stringify({ before, selectors, storage, edit_dialog: { fields, dialogText } }, null, 2));
await browser.close();
