import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const runDir = path.resolve("outputs/xdt_client_moderation_run_20260717_150045");
const outFile = path.join(runDir, "upload_ui_inspection.safe.json");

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
  await page.waitForTimeout(1_000);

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
        type: element.getAttribute("type"),
        text: (element.innerText || element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 120),
        aria_label: element.getAttribute("aria-label"),
        title: element.getAttribute("title"),
        placeholder: element.getAttribute("placeholder"),
        accept: element.getAttribute("accept"),
        data_testid: element.getAttribute("data-testid"),
        class_name: typeof element.className === "string" ? element.className.slice(0, 200) : null,
        box: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
      };
    };

    return {
      buttons: Array.from(document.querySelectorAll("button")).filter(visible).map(describe),
      inputs: Array.from(document.querySelectorAll("input")).map(describe),
      editables: Array.from(document.querySelectorAll("[contenteditable=true]")).filter(visible).map(describe),
    };
  });

  fs.writeFileSync(outFile, JSON.stringify({ page_url: page.url(), ...inspection }, null, 2), "utf8");
  await browser.close();
  console.log(JSON.stringify({
    outFile,
    visible_buttons: inspection.buttons.length,
    file_inputs: inspection.inputs.filter((input) => input.type === "file").length,
    editables: inspection.editables.length,
  }));
}

main().catch((error) => {
  fs.writeFileSync(outFile, JSON.stringify({ error: String(error?.stack || error) }, null, 2), "utf8");
  console.error(error?.stack || error);
  process.exit(1);
});
