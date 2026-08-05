import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const source = readFileSync("server.js", "utf8");
const start = source.indexOf("function decodeBasicHtmlEntities");
const end = source.indexOf("function normalizeImageUrl");
assert.ok(start >= 0 && end > start, "Telegram helper block should exist");

const requestedUrls = [];
const sandbox = {
  URL,
  URLSearchParams,
  process: { env: { TELEGRAM_SOURCE_CHANNEL: "XueXi_China", TELEGRAM_HISTORY_MAX_PAGES: "2" } },
  makeId: (prefix) => `${prefix}_test`,
  fetchWithTimeout: async (url) => {
    requestedUrls.push(String(url));
    return {
      ok: true,
      text: async () => `<div class="tgme_widget_message" data-post="XueXi_China/100">
        <div class="tgme_widget_message_text">习近平 测试文本</div>
        <a class="tgme_widget_message_photo_wrap" style="background-image:url('https://cdn1.telesco.pe/file/photo-100.jpg')"></a>
      </div>`
    };
  }
};
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end), sandbox);

const candidates = await sandbox.fetchTelegramChannelCandidates({ topic: "习近平", keywords: ["漫画"], imageCount: 1 }, 1);
assert.equal(candidates.length, 1);
assert.ok(requestedUrls.length >= 1, "should request Telegram web page");
assert.match(requestedUrls[0], /[?&]q=%E4%B9%A0%E8%BF%91%E5%B9%B3\b/, "Telegram source should use topic/keyword search query, not full channel feed");
assert.equal(candidates[0].telegramSearchQuery, "习近平 漫画");

console.log("Telegram source uses topic/keyword search query");
