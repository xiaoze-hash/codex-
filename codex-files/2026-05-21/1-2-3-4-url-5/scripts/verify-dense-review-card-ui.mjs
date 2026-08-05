import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

function requireMatch(source, regex, message) {
  assert.match(source, regex, message);
}

function cssBlock(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`, "m"));
  assert.ok(match, `Missing CSS block for ${selector}`);
  return match[1];
}

const grid = cssBlock(".candidate-grid");
requireMatch(grid, /grid-template-columns\s*:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/, "candidate grid must be an explicit 3-column layout on desktop");
requireMatch(grid, /gap\s*:\s*10px/, "candidate grid should stay compact with 10px gap");

const card = cssBlock(".candidate-card");
requireMatch(card, /background\s*:\s*#fff/, "candidate cards must have white background");
requireMatch(card, /border-radius\s*:\s*1[02]px/, "candidate cards should use clear rounded corners");
requireMatch(card, /box-shadow\s*:/, "candidate cards need a subtle shadow");

const select = cssBlock(".candidate-select");
requireMatch(select, /position\s*:\s*absolute/, "checkbox wrapper must be absolutely positioned");
requireMatch(select, /top\s*:\s*10px/, "checkbox top must be 10px");
requireMatch(select, /left\s*:\s*10px/, "checkbox left must be 10px");

const thumb = cssBlock(".thumb");
requireMatch(thumb, /height\s*:\s*160px/, "thumbnail/header area must be fixed height 160px");
requireMatch(thumb, /background\s*:\s*#f5f7fa/, "text-only placeholder must use #f5f7fa background");
requireMatch(thumb, /padding\s*:\s*0/, "image container should not add padding that causes misalignment");

const thumbImg = cssBlock(".thumb img");
requireMatch(thumbImg, /object-fit\s*:\s*cover/, "images must object-fit: cover in the fixed header");

const title = cssBlock(".candidate-title");
requireMatch(title, /font-size\s*:\s*14px/, "title font size must be 14px");
requireMatch(title, /font-weight\s*:\s*800|font-weight\s*:\s*900|font-weight\s*:\s*bold/, "title must be bold");
requireMatch(title, /-webkit-line-clamp\s*:\s*2/, "title must clamp to two lines");
requireMatch(title, /text-overflow\s*:\s*ellipsis/, "title overflow must ellipsize");

const actions = cssBlock(".candidate-actions");
requireMatch(actions, /grid-template-columns\s*:\s*minmax\(0,\s*4fr\)\s+minmax\(48px,\s*1fr\)/, "action buttons must use an approx 8:2 horizontal ratio");

const info = cssBlock(".candidate-info");
requireMatch(info, /grid-template-columns\s*:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/, "metadata must align in two columns");
requireMatch(info, /font-size\s*:\s*12px/, "metadata font size must be 12px");
requireMatch(info, /color\s*:\s*#606266/, "metadata must use #606266");

requireMatch(css, /\.candidate-info span\s*\{[\s\S]*?min-width\s*:\s*0[\s\S]*?overflow\s*:\s*hidden[\s\S]*?text-overflow\s*:\s*ellipsis[\s\S]*?white-space\s*:\s*nowrap/s, "metadata rows must be single-line ellipsis to protect raw/hash paths");
requireMatch(css, /\.candidate-info b\s*\{[\s\S]*?display\s*:\s*inline-block[\s\S]*?min-width\s*:\s*3em/s, "metadata keys must have fixed width for colon alignment");

requireMatch(app, /<span>纯文本样本<\/span>/, "no-image candidates must render the text-only placeholder copy");
requireMatch(app, /class=\"candidate-title\"/, "candidate title must use a dedicated clamped class");
requireMatch(app, /class=\"candidate-status-row\"/, "status labels must sit in a dedicated horizontal row");
requireMatch(app, /<b>对象<\/b>：\$\{escapeHtml\(shortObjectKey\)\}/, "long raw/storage object paths must be rendered through a shortened display value");
requireMatch(app, /title=\"\$\{escapeHtml\(candidate\.storageKey\)\}\"/, "full object path must remain available in title tooltip");
requireMatch(app, /function shortPath\(/, "app must provide a shortPath helper for raw/hash-like paths");
requireMatch(html, /styles\.css\?v=13/, "CSS cache version must be bumped after card redesign");

console.log("Dense review card UI contract passed");
