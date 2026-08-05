import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const page = browser.contexts().flatMap((context) => context.pages()).find((candidate) => !candidate.url().includes("voice-input-overlay"));
if (!page) throw new Error("Cannot find XDT main page");
await page.evaluate(() => { location.hash = "#/cc-agent/new"; });
await page.waitForTimeout(1000);
const actionMenu = page.getByLabel("操作菜单");
if (await actionMenu.count()) {
  await actionMenu.click();
  await page.waitForTimeout(500);
}
const controls = await page.evaluate(() => {
  const selectors = "input,[role=menuitem],[role=option],[role=dialog] button,[data-radix-menu-content] *,[contenteditable=true]";
  return [...document.querySelectorAll(selectors)].map((element, index) => {
    const box = element.getBoundingClientRect();
    return {
      index,
      tag: element.tagName,
      type: element.getAttribute("type") || "",
      accept: element.getAttribute("accept") || "",
      aria: element.getAttribute("aria-label") || "",
      title: element.getAttribute("title") || "",
      text: (element.innerText || element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 120),
      visible: box.width > 0 && box.height > 0,
      disabled: Boolean(element.disabled),
    };
  }).filter((item) => item.visible || item.tag === "INPUT");
});
console.log(JSON.stringify({ url: page.url(), controls }, null, 2));
await browser.close();
