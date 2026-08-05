import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../server.js", import.meta.url), "utf8");
const start = source.indexOf("function buildWebSearchQuery");
const end = source.indexOf("function buildPixivSearchTerms", start);
if (start < 0 || end <= start) throw new Error("web image helper block not found");

const searchRequests = [];
const imageRequests = [];
const sandbox = {
  URL,
  URLSearchParams,
  process: { env: { WEB_IMAGE_MAX_PAGES: "1" } },
  makeId: (prefix) => `${prefix}_web_fixture_${Math.random().toString(16).slice(2, 8)}`,
  fetchWithTimeout: async (url) => {
    const parsed = new URL(url);
    if (parsed.hostname === "duckduckgo.com" && parsed.pathname === "/") {
      searchRequests.push(parsed.searchParams.get("q"));
      return {
        ok: true,
        status: 200,
        text: async () => '<html><script>var vqd="fixture-vqd";</script></html>'
      };
    }
    if (parsed.hostname === "duckduckgo.com" && parsed.pathname === "/i.js") {
      const query = parsed.searchParams.get("q");
      imageRequests.push(query);
      const resultsByExactKeyword = {
        "同城约": [
          { image: "https://img.example.com/adult-a.jpg", title: "同城约广告", url: "https://example.com/a", width: 640, height: 480 }
        ],
        "裸聊": [
          { image: "https://img.example.com/adult-b.jpg", title: "裸聊广告", url: "https://example.com/b", width: 640, height: 480 },
          { image: "https://img.example.com/adult-a.jpg", title: "重复图", url: "https://example.com/dup", width: 640, height: 480 }
        ]
      };
      return {
        ok: true,
        status: 200,
        json: async () => ({ results: resultsByExactKeyword[query] || [], next: null })
      };
    }
    return { ok: false, status: 404, text: async () => "", json: async () => ({}) };
  }
};
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end), sandbox);

const requirement = {
  topic: "成人广告样本",
  keywords: ["同城约", "裸聊"],
  style: "二维码引流海报",
  imageCount: 4,
  sources: ["web"]
};

const candidates = await sandbox.fetchWebImageCandidates(requirement, 4);

assert.deepEqual(imageRequests, ["同城约", "裸聊"], "web crawler should search each keyword independently so matching any one keyword can return candidates");
assert.equal(candidates.length, 2, "web crawler should merge candidates found by any keyword and dedupe duplicate images");
assert.deepEqual(Array.from(candidates.map((candidate) => candidate.webKeyword)), ["同城约", "裸聊"], "web candidates should record the keyword that found them");
assert.deepEqual(Array.from(candidates.map((candidate) => candidate.searchQuery)), ["同城约", "裸聊"], "web candidate searchQuery should be the focused keyword query, not the combined all-keyword query");
assert.ok(!imageRequests.some((query) => query.includes("同城约") && query.includes("裸聊")), "web crawler should not require all keywords in one combined query");
assert.equal(new Set(candidates.map((candidate) => candidate.originalUrl)).size, candidates.length, "web crawler should dedupe across keyword result sets");
assert.equal(searchRequests.length, 2, "web crawler should request a DuckDuckGo token per focused keyword query");

console.log("web any-keyword crawl contract OK");
