import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const app = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");

function assertIncludes(source, needle, label) {
  assert.ok(source.includes(needle), `${label}: missing ${needle}`);
}

function assertMatches(source, regex, label) {
  assert.ok(regex.test(source), `${label}: missing pattern ${regex}`);
}

// Backend: imageCount must support large single-run totals.
assertMatches(server, /imageCount:\s*clampNumber\(input\.imageCount,\s*1,\s*1000,\s*8\)/, "server clamps imageCount up to 1000");

// Backend: Telegram source config carries per-channel max pages and cursor continuation.
assertIncludes(server, "normalizeTelegramMaxPages", "server normalizes Telegram max pages");
assertIncludes(server, "continueFromLastCursor", "server persists Telegram cursor continuation flag");
assertMatches(server, /maxPages:\s*normalizeTelegramMaxPages\(/, "server sourceConfigs.telegram.maxPages normalized");
assertMatches(server, /continueFromLastCursor:\s*(?:normalizeBoolean|Boolean)\(/, "server sourceConfigs.telegram.continueFromLastCursor normalized");

// Backend: persistent per-channel cursor state uses data/state.json and updates oldest post id.
assertIncludes(server, "telegramHistoryCursors", "state stores telegramHistoryCursors");
assertIncludes(server, "loadTelegramHistoryCursors", "server loads Telegram history cursors");
assertIncludes(server, "saveTelegramHistoryCursors", "server saves Telegram history cursors");
assertIncludes(server, "telegramCursorKey", "server keys Telegram cursors per channel/search mode");
assertIncludes(server, "cursorBeforeId", "server uses cursorBeforeId when continuing older history");
assertIncludes(server, "nextCursorBeforeId", "server records nextCursorBeforeId");
assertMatches(server, /const cursorBeforeId = continueFromLastCursor \? Number\(options\.cursorBeforeId \|\| 0\) : 0;/, "server starts from previous cursor when enabled");
assertMatches(server, /await saveTelegramHistoryCursors\(/, "server saves cursor after Telegram multi-channel crawl");

// Backend: Telegram page guard supports UI max 50.
assertIncludes(server, "process.env.TELEGRAM_HISTORY_MAX_PAGES ?? 50", "default Telegram max pages is 50");
assertIncludes(server, "return clampNumber(value, 1, 50, 50);", "Telegram maxPages is clamped 1-50");

// Frontend HTML: runtime task form no longer exposes TG paging/cursor controls;
// persistent Telegram source binding lives in the theme package editor.
assert.ok(!html.includes('name="telegramMaxPages"'), "runtime task form should not expose Telegram max page input");
assert.ok(!html.includes('name="telegramContinueFromLastCursor"'), "runtime task form should not expose Telegram cursor checkbox");
assertIncludes(html, 'name="themePackageTelegramSourceChannels"', "theme package editor has persistent Telegram source binding");
assertMatches(html, /name="imageCount"[^>]+max="1000"/s, "HTML imageCount max is 1000");

// Frontend JS: runtime requirements derive Telegram config from the selected theme package.
assertIncludes(app, "telegramMaxPages", "app reads/writes Telegram max pages");
assertIncludes(app, "continueFromLastCursor", "app reads/writes Telegram continue cursor");
assertIncludes(app, "const themeTelegramConfig = themeSourceConfigs.telegram", "app derives Telegram config from selected theme package");
assertMatches(app, /maxPages:\s*Number\(themeTelegramConfig\?\.maxPages/, "app reads telegram maxPages from theme package template");
assertMatches(app, /continueFromLastCursor:\s*Boolean\(themeTelegramConfig\?\.continueFromLastCursor\)/, "app reads continueFromLastCursor from theme package template");
assertMatches(app, /imageCount < 1 \|\| requirement\.imageCount > 1000/, "app validates imageCount up to 1000");
assertIncludes(app, "每频道", "app preview mentions per-channel config");

console.log("Telegram cursor/config contract OK");
