import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const runDir = path.resolve("outputs/xdt_client_moderation_run_20260717_150045");
const outFile = path.join(runDir, "action_menu_inspection.safe.json");

async function main() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => !candidate.url().includes("voice-input-overlay"));
  if (!page) throw new Error("Cannot find XDT main page");

  await page.evaluate(() => {
    location.hash = "#/cc-agent/new";
  });
  await page.waitForTimeout(800);
  const trigger = page.getByLabel("操作菜单");
  if ((await trigger.count()) !== 1) throw new Error("Action menu trigger is not unique");
  await trigger.click({ timeout: 10_000 });
  await page.waitForTimeout(400);

  const inspection = await page.evaluate(() => {
    const visible = (element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const describe = (element) => {
      const rect = element.getBoundingClientRect();
      return {
        tag: element.tagName.toLowerCase(),
        role: element.getAttribute("role"),
        type: element.getAttribute("type"),
        text: (element.innerText || element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 160),
        aria_label: element.getAttribute("aria-label"),
        title: element.getAttribute("title"),
        accept: element.getAttribute("accept"),
        box: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
      };
    };
    return {
      menu_items: Array.from(document.querySelectorAll('[role="menuitem"], [role="option"]')).filter(visible).map(describe),
      file_inputs: Array.from(document.querySelectorAll('input[type="file"]')).map(describe),
      nearby_buttons: Array.from(document.querySelectorAll("button")).filter(visible).map(describe).filter((item) => item.box.x >= 260 && item.box.y >= 200 && item.box.y <= 430),
    };
  });

  fs.writeFileSync(outFile, JSON.stringify({ page_url: page.url(), ...inspection }, null, 2), "utf8");
  await browser.close();
  console.log(JSON.stringify({ outFile, menu_items: inspection.menu_items.length, file_inputs: inspection.file_inputs.length }));
}

main().catch((error) => {
  fs.writeFileSync(outFile, JSON.stringify({ error: String(error?.stack || error) }, null, 2), "utf8");
  console.error(error?.stack || error);
  process.exit(1);
});
