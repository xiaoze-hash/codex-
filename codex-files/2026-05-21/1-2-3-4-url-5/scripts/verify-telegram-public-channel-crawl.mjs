import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import crypto from "node:crypto";

const source = await readFile(new URL("../server.js", import.meta.url), "utf8");

function sourceSlice(startNeedle, endNeedle) {
  const start = source.indexOf(startNeedle);
  const end = source.indexOf(endNeedle, start);
  if (start < 0 || end <= start) throw new Error(`source block not found: ${startNeedle} -> ${endNeedle}`);
  return source.slice(start, end);
}

const helperSource = [
  sourceSlice("function asArray", "function normalizeHttpUrls"),
  sourceSlice("function normalizeTelegramChannels", "function normalizeSourceConfigs"),
  sourceSlice("function decodeBasicHtmlEntities", "async function gatherCandidates")
].join("\n");

const fixturePages = new Map([
  ["https://t.me/s/channel_one", `
    <main>
      <div class="tgme_widget_message" data-post="channel_one/101">
        <div class="tgme_widget_message_text js-message_text">成人广告 引流 <b>Telegram</b></div>
        <a class="tgme_widget_message_photo_wrap js-message_photo" style="background-image:url('https://cdn1.telesco.pe/file/one-a.jpg')" href="https://t.me/channel_one/101"></a>
      </div>
      <div class="tgme_widget_message" data-post="channel_one/100">
        <a class="tgme_widget_message_photo_wrap grouped_media_wrap" style="background-image:url(&quot;https://cdn1.telesco.pe/file/one-b.jpg&quot;)" href="https://t.me/channel_one/100?single"></a>
      </div>
    </main>
  `],
  ["https://t.me/s/channel_one?before=100", `
    <main>
      <div class="tgme_widget_message" data-post="channel_one/99">
        <a class="tgme_widget_message_photo_wrap js-message_photo" style="background-image:url('https://cdn1.telesco.pe/file/one-c.jpg')" href="https://t.me/channel_one/99"></a>
      </div>
    </main>
  `],
  ["https://t.me/s/channel_two", `
    <main>
      <div class="tgme_widget_message" data-post="channel_two/55">
        <a class="tgme_widget_message_photo_wrap js-message_photo" style="background-image:url('https://cdn2.telesco.pe/file/two-a.jpg')" href="https://t.me/channel_two/55"></a>
      </div>
    </main>
  `]
]);

const fetchedUrls = [];
const sandbox = {
  URL,
  crypto,
  process: { env: { TELEGRAM_HISTORY_MAX_PAGES: "3" } },
  makeId: (prefix) => `${prefix}_fixture_${Math.random().toString(16).slice(2, 8)}`,
  nowIso: () => "2026-06-29T10:00:00.000Z",
  loadState: async () => ({ telegramHistoryCursors: {} }),
  saveState: async () => {},
  fetchWithTimeout: async (url) => {
    fetchedUrls.push(url);
    const normalized = url.replace(/\?q=[^&]+&?/, "?").replace(/\?$/, "").replace(/&$/, "");
    const html = fixturePages.get(normalized);
    return {
      ok: Boolean(html),
      status: html ? 200 : 404,
      text: async () => html || ""
    };
  }
};
vm.createContext(sandbox);
vm.runInContext(helperSource, sandbox);

const requirement = {
  topic: "成人广告",
  keywords: ["Telegram", "引流"],
  sourceConfigs: {
    telegram: { channels: ["channel_one", "https://t.me/s/channel_two"] }
  }
};

const channelOne = await sandbox.fetchTelegramChannelCandidates({ ...requirement, telegramChannel: "@channel_one" }, 3);
assert.equal(channelOne.length, 3, "Telegram public-channel crawler should parse photo URLs and follow before pagination");
assert.equal(channelOne[0].source, "telegram");
assert.equal(channelOne[0].provider, "telegram-public-channel-history");
assert.equal(channelOne[0].telegramChannel, "channel_one");
assert.equal(channelOne[0].telegramPost, "channel_one/101");
assert.equal(channelOne[0].sourcePage, "https://t.me/channel_one/101");
assert.equal(channelOne[0].downloadHeaders.referer, "https://t.me/");
assert.equal(channelOne[1].originalUrl, "https://cdn1.telesco.pe/file/one-b.jpg", "crawler should decode &quot;-quoted background URLs");
assert.equal(channelOne[0].telegramSearchQuery, "", "plain configured Telegram channels should crawl public history without keyword q by default");
assert.ok(!fetchedUrls.some((url) => url.includes("?q=") || url.includes("&q=")), "default Telegram crawl should not add q= keyword search");
assert.ok(fetchedUrls.includes("https://t.me/s/channel_one?before=100"), "crawler should request older public-channel pages using before=<oldest id>");

const multi = await sandbox.fetchTelegramMultiChannelCandidates(requirement, 4);
assert.equal(multi.length, 4, "multi-channel Telegram crawl should fan out across configured channels");
assert.deepEqual([...new Set(multi.map((candidate) => candidate.telegramChannel))], ["channel_one", "channel_two"]);
assert.ok(multi.every((candidate) => candidate.provider === "telegram-public-channel-history"));

console.log("telegram public-channel crawl contract OK");
