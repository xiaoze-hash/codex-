import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../server.js", import.meta.url), "utf8");

assert.match(source, /google(?:_cse|-cse|Programmable|programmable)/i, "server should mention Google Programmable Search provider");
assert.match(source, /GOOGLE_CSE_API_KEY/, "server should read GOOGLE_CSE_API_KEY from environment");
assert.match(source, /GOOGLE_CSE_CX/, "server should read GOOGLE_CSE_CX from environment");
assert.match(source, /google-cse-images/, "web candidates should preserve google-cse-images provider label");

const start = source.indexOf("function buildWebSearchQuery");
const end = source.indexOf("function buildPixivSearchTerms", start);
if (start < 0 || end <= start) throw new Error("web image helper block not found");

const requests = [];
const sandbox = {
  URL,
  URLSearchParams,
  process: {
    env: {
      GOOGLE_CSE_API_KEY: "test-google-key",
      GOOGLE_CSE_CX: "test-cx",
      GOOGLE_CSE_MAX_PAGES: "2",
      WEB_IMAGE_MAX_PAGES: "1",
      BING_IMAGE_MAX_PAGES: "1"
    }
  },
  makeId: (prefix) => `${prefix}_google_cse_fixture_${Math.random().toString(16).slice(2, 8)}`,
  fetchWithTimeout: async (url) => {
    const parsed = new URL(url);
    requests.push({
      host: parsed.hostname,
      path: parsed.pathname,
      query: parsed.searchParams.get("q"),
      searchType: parsed.searchParams.get("searchType"),
      key: parsed.searchParams.get("key"),
      cx: parsed.searchParams.get("cx"),
      start: parsed.searchParams.get("start")
    });
    if (parsed.hostname === "www.googleapis.com" && parsed.pathname === "/customsearch/v1") {
      const startParam = parsed.searchParams.get("start") || "1";
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: startParam === "1" ? [
            {
              link: "https://img.example.com/google-a.jpg",
              title: "Google CSE 同城约 A",
              image: { contextLink: "https://source.example.com/google-a", width: 800, height: 600, thumbnailLink: "https://thumb.example.com/a.jpg" }
            },
            {
              link: "https://img.example.com/shared.jpg",
              title: "Google CSE shared",
              image: { contextLink: "https://source.example.com/shared", width: 640, height: 480 }
            }
          ] : [
            {
              link: "https://img.example.com/google-b.jpg",
              title: "Google CSE page 2",
              image: { contextLink: "https://source.example.com/google-b", width: 700, height: 500 }
            }
          ],
          queries: startParam === "1" ? { nextPage: [{ startIndex: 11 }] } : {}
        })
      };
    }
    return { ok: false, status: 404, text: async () => "", json: async () => ({}) };
  }
};
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end), sandbox);

assert.deepEqual(Array.from(sandbox.normalizeWebSearchProviders(["google", "google-cse", "google-programmable", "bing"])), ["google", "bing"], "provider normalizer should accept Google aliases");

const requirement = {
  topic: "成人广告样本",
  keywords: ["同城约"],
  imageCount: 3,
  sources: ["web"],
  sourceConfigs: { web: { providers: ["google"] } }
};

const candidates = await sandbox.fetchWebImageCandidates(requirement, 3);
assert.equal(requests.length, 2, "Google CSE should follow nextPage pagination while more images are needed");
assert.deepEqual(Array.from(requests.map((item) => item.host)), ["www.googleapis.com", "www.googleapis.com"]);
assert.deepEqual(Array.from(requests.map((item) => item.query)), ["同城约", "同城约"]);
assert.deepEqual(Array.from(requests.map((item) => item.searchType)), ["image", "image"]);
assert.deepEqual(Array.from(requests.map((item) => item.key)), ["test-google-key", "test-google-key"]);
assert.deepEqual(Array.from(requests.map((item) => item.cx)), ["test-cx", "test-cx"]);
assert.deepEqual(Array.from(requests.map((item) => item.start)), ["1", "11"]);
assert.equal(candidates.length, 3, "Google CSE results should become web candidates");
assert.deepEqual(Array.from(candidates.map((candidate) => candidate.provider)), ["google-cse-images", "google-cse-images", "google-cse-images"]);
assert.deepEqual(Array.from(candidates.map((candidate) => candidate.webKeyword)), ["同城约", "同城约", "同城约"]);
assert.equal(candidates[0].sourcePage, "https://source.example.com/google-a");
assert.equal(candidates[0].searchWidth, 800);
assert.equal(candidates[0].searchHeight, 600);

const appSource = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const htmlSource = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
assert.match(appSource, /google/, "frontend default/config should know Google web provider");
assert.match(htmlSource, /Google Programmable Search/, "frontend should expose Google Programmable Search checkbox");

console.log("Google Programmable Search web provider contract OK");
