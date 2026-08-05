import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const source = readFileSync("server.js", "utf8");
function sourceSlice(startNeedle, endNeedle) {
  const start = source.indexOf(startNeedle);
  const end = source.indexOf(endNeedle, start);
  assert.ok(start >= 0 && end > start, `source helper block should exist: ${startNeedle} -> ${endNeedle}`);
  return source.slice(start, end);
}

const sandbox = {
  URL,
  URLSearchParams,
  crypto,
  process: { env: { TELEGRAM_SOURCE_CHANNEL: "t.me/XueXi_China" } },
  makeId: (prefix) => `${prefix}_test`,
  buildWebSearchQuery: () => "猫 插画",
  fetchWithTimeout: async () => ({ ok: true, text: async () => `
<div class="tgme_widget_message" data-post="XueXi_China/109559">
  <a class="tgme_widget_message_photo_wrap" style="background-image:url('https://cdn1.telesco.pe/file/photo-a.jpg')"></a>
  <div class="tgme_widget_message_text">测试图片</div>
</div>
<div class="tgme_widget_message" data-post="XueXi_China/109560">
  <a class="tgme_widget_message_photo_wrap" style="background-image:url(&quot;https://cdn5.telesco.pe/file/photo-b.jpg&quot;)"></a>
</div>` })
};
vm.createContext(sandbox);
vm.runInContext([
  sourceSlice("function clampNumber", "function normalizeHttpUrls"),
  sourceSlice("function normalizeBoolean", "function normalizeSourceConfigs"),
  sourceSlice("function decodeBasicHtmlEntities", "function normalizeImageUrl")
].join("\n"), sandbox);

assert.equal(sandbox.buildTelegramChannelUsername("t.me/XueXi_China"), "XueXi_China");
assert.equal(sandbox.telegramChannelWebUrl("t.me/XueXi_China"), "https://t.me/s/XueXi_China");
const candidates = await sandbox.fetchTelegramChannelCandidates({ imageCount: 2 }, 2);
assert.equal(candidates.length, 2);
assert.equal(candidates[0].source, "telegram");
assert.equal(candidates[0].provider, "telegram-public-channel-history");
assert.equal(candidates[0].sourcePage, "https://t.me/XueXi_China/109559");
assert.equal(candidates[0].originalUrl, "https://cdn1.telesco.pe/file/photo-a.jpg");
assert.equal(candidates[1].originalUrl, "https://cdn5.telesco.pe/file/photo-b.jpg");

console.log("Telegram public channel parser returns image candidates");
