import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const server = readFileSync("server.js", "utf8");
const app = readFileSync("public/app.js", "utf8");
const html = readFileSync("public/index.html", "utf8");

assert.match(server, /function buildPixivSearchUrl\(/, "server should build Pixiv search URLs");
assert.match(server, /async function fetchPixivImageCandidates\(/, "server should fetch Pixiv candidates");
assert.match(server, /provider:\s*"pixiv-search"/, "Pixiv candidates should be labeled pixiv-search");
assert.match(server, /xRestrict[^\n]+0|xRestrict[\s\S]{0,120}0/, "Pixiv source should filter restricted/R18 works");
assert.match(server, /function telegramChannelWebUrl\(/, "server should build Telegram public channel web URLs");
assert.match(server, /async function fetchTelegramChannelCandidates\(/, "server should fetch Telegram channel candidates");
assert.match(server, /provider:\s*"telegram-public-channel-history"/, "Telegram candidates should be labeled telegram-public-channel-history");
assert.match(server, /XueXi_China/, "default Telegram channel should include XueXi_China");
assert.match(server, /downloadHeaders/, "downloadCandidate should support per-source download headers");
assert.match(server, /referer:\s*"https:\/\/www\.pixiv\.net\//, "Pixiv downloads should send Pixiv referer");
assert.match(server, /\["pixiv",\s*fetchPixivImageCandidates\]/, "gatherCandidates should include Pixiv source loader");
assert.match(server, /\["telegram",\s*fetchTelegramMultiChannelCandidates\]/, "gatherCandidates should include Telegram multi-channel source loader");

assert.match(app, /pixiv:\s*"Pixiv"/, "UI should label Pixiv source");
assert.match(app, /telegram:\s*"主题包 TG 源"/, "UI should label Telegram as theme-package TG source binding");
assert.match(app, /querySelectorAll\('\[name="sources"\]:checked'\)|querySelectorAll\("\[name='sources'\]:checked"\)/, "UI should read checked source boxes");
assert.match(html, /value="pixiv"/, "HTML should offer Pixiv source checkbox");
assert.match(html, /value="telegram"/, "HTML should offer Telegram source checkbox");

console.log("Pixiv and Telegram source integration is wired");
