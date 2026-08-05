import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../server.js", import.meta.url), "utf8");
assert.match(source, /function normalizeWebSearchProviders\b/, "web source should normalize configurable image-search providers");
assert.match(source, /async function fetchBingImageQueryResults\b/, "web source should implement Bing Images provider before adding paid engines");
assert.match(source, /provider:\s*item\.provider/, "web candidates should preserve the concrete image-search provider label");

const start = source.indexOf("function buildWebSearchQuery");
const end = source.indexOf("function buildPixivSearchTerms", start);
if (start < 0 || end <= start) throw new Error("web image helper block not found");

const requests = [];
const sandbox = {
  URL,
  URLSearchParams,
  process: { env: { WEB_IMAGE_MAX_PAGES: "1", BING_IMAGE_MAX_PAGES: "1" } },
  makeId: (prefix) => `${prefix}_multi_engine_fixture_${Math.random().toString(16).slice(2, 8)}`,
  fetchWithTimeout: async (url) => {
    const parsed = new URL(url);
    requests.push({ host: parsed.hostname, path: parsed.pathname, query: parsed.searchParams.get("q") });
    if (parsed.hostname === "www.bing.com" && parsed.pathname === "/images/search") {
      return {
        ok: true,
        status: 200,
        text: async () => `
          <a class="iusc" m='{"murl":"https://img.example.com/bing-a.jpg","purl":"https://source.example.com/bing-a","t":"同城约 Bing 广告","w":800,"h":600}'></a>
          <a class="iusc" m="{&quot;murl&quot;:&quot;https://img.example.com/shared.jpg&quot;,&quot;purl&quot;:&quot;https://source.example.com/shared&quot;,&quot;t&quot;:&quot;重复广告&quot;,&quot;w&quot;:600,&quot;h&quot;:400}"></a>
        `
      };
    }
    if (parsed.hostname === "duckduckgo.com" && parsed.pathname === "/") {
      return { ok: true, status: 200, text: async () => '<html><script>var vqd="fixture-vqd";</script></html>' };
    }
    if (parsed.hostname === "duckduckgo.com" && parsed.pathname === "/i.js") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          results: [
            { image: "https://img.example.com/shared.jpg", title: "DDG 重复", url: "https://source.example.com/ddg-dup", width: 600, height: 400 },
            { image: "https://img.example.com/ddg-b.jpg", title: "DDG 新图", url: "https://source.example.com/ddg-b", width: 700, height: 500 }
          ],
          next: null
        })
      };
    }
    return { ok: false, status: 404, text: async () => "", json: async () => ({}) };
  }
};
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end), sandbox);

const requirement = {
  topic: "成人广告样本",
  keywords: ["同城约"],
  imageCount: 4,
  sources: ["web"],
  sourceConfigs: { web: { providers: ["bing", "duckduckgo"] } }
};

const candidates = await sandbox.fetchWebImageCandidates(requirement, 4);
assert.deepEqual(
  requests.filter((item) => item.host === "www.bing.com").map((item) => item.query),
  ["同城约"],
  "Bing Images should be queried for the focused keyword"
);
assert.deepEqual(
  requests.filter((item) => item.host === "duckduckgo.com" && item.path === "/i.js").map((item) => item.query),
  ["同城约"],
  "DuckDuckGo should still run as fallback/second provider for the same focused keyword"
);
assert.equal(candidates.length, 3, "multi-engine web crawl should merge results and dedupe duplicate image URLs across providers");
assert.deepEqual([...candidates.map((candidate) => candidate.provider)], ["bing-images", "bing-images", "duckduckgo-images"]);
assert.deepEqual([...candidates.map((candidate) => candidate.webKeyword)], ["同城约", "同城约", "同城约"]);
assert.equal(new Set(candidates.map((candidate) => candidate.originalUrl)).size, candidates.length, "provider results should dedupe globally");

console.log("web multi-engine crawl contract OK");
