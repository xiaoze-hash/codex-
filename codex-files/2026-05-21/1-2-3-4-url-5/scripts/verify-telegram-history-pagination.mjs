import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const source = readFileSync("server.js", "utf8");
const start = source.indexOf("function decodeBasicHtmlEntities");
const end = source.indexOf("function normalizeImageUrl");
assert.ok(start >= 0 && end > start, "Telegram helper block should exist");

const requestedUrls = [];
const pageHtml = {
  first: `<div class="tgme_widget_message" data-post="XueXi_China/100">
    <a class="tgme_widget_message_photo_wrap" style="background-image:url('https://cdn1.telesco.pe/file/photo-100.jpg')"></a>
  </div>`,
  second: `<div class="tgme_widget_message" data-post="XueXi_China/90">
    <a class="tgme_widget_message_photo_wrap" style="background-image:url('https://cdn1.telesco.pe/file/photo-90.jpg')"></a>
  </div>`
};

const sandbox = {
  URL,
  URLSearchParams,
  process: { env: { TELEGRAM_SOURCE_CHANNEL: "XueXi_China", TELEGRAM_HISTORY_MAX_PAGES: "3" } },
  makeId: (prefix) => `${prefix}_test`,
  fetchWithTimeout: async (url) => {
    requestedUrls.push(String(url));
    return {
      ok: true,
      text: async () => String(url).includes("before=100") ? pageHtml.second : pageHtml.first
    };
  }
};
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end), sandbox);

const candidates = await sandbox.fetchTelegramChannelCandidates({ imageCount: 2 }, 2);
assert.equal(candidates.length, 2, "should collect images across Telegram history pages");
assert.equal(candidates[0].sourcePage, "https://t.me/XueXi_China/100");
assert.equal(candidates[1].sourcePage, "https://t.me/XueXi_China/90");
assert.equal(requestedUrls.length, 2, "should request a second history page");
assert.match(requestedUrls[1], /[?&]before=100\b/, "second request should use before=<oldest post id from previous page>");

console.log("Telegram history pagination follows before=<oldest post id>");
