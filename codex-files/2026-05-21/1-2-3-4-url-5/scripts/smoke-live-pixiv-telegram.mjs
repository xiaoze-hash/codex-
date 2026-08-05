import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync("server.js", "utf8");
const start = source.indexOf("function buildPixivSearchUrl");
const end = source.indexOf("function normalizeImageUrl");
if (start < 0 || end <= start) throw new Error("source helper block not found");

const sandbox = {
  URL,
  URLSearchParams,
  process,
  console,
  makeId: (prefix) => `${prefix}_${Math.random().toString(16).slice(2, 10)}`,
  buildWebSearchQuery: (requirement) => [requirement.topic, ...(requirement.keywords || []), requirement.style].filter(Boolean).join(" "),
  fetchWithTimeout: async (url, timeoutMs, headers, options) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs || 15000);
    try {
      return await fetch(url, { ...(options || {}), signal: controller.signal, headers });
    } finally {
      clearTimeout(timer);
    }
  }
};
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end), sandbox);

const requirement = {
  topic: "猫",
  keywords: ["插画"],
  style: "动漫",
  imageCount: 4,
  sources: ["pixiv", "telegram"]
};

const pixiv = await sandbox.fetchPixivImageCandidates(requirement, 2);
const telegram = await sandbox.fetchTelegramChannelCandidates(requirement, 2);
console.log(JSON.stringify({
  pixiv: {
    count: pixiv.length,
    first: pixiv[0] ? { provider: pixiv[0].provider, sourcePage: pixiv[0].sourcePage, hasDownloadHeaders: Boolean(pixiv[0].downloadHeaders?.referer) } : null
  },
  telegram: {
    count: telegram.length,
    first: telegram[0] ? { provider: telegram[0].provider, sourcePage: telegram[0].sourcePage, originalUrlHost: new URL(telegram[0].originalUrl).hostname } : null
  }
}, null, 2));
