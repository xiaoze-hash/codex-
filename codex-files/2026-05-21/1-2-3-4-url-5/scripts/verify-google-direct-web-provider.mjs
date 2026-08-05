import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../server.js", import.meta.url), "utf8");
const appSource = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const htmlSource = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

assert.match(source, /fetchGoogleImagesDirectQueryResults/, "server should implement Google Images direct provider");
assert.match(source, /google-images-direct/, "candidate metadata should preserve google-images-direct provider label");
assert.match(source, /google_direct/, "server should support canonical google_direct provider key");
assert.match(source, /google-direct/, "server should support google-direct alias");
assert.match(source, /google-images-direct/, "server should support google-images-direct alias");

const start = source.indexOf("function buildWebSearchQuery");
const end = source.indexOf("function buildPixivSearchTerms", start);
if (start < 0 || end <= start) throw new Error("web image helper block not found");

const sampleGoogleHtml = String.raw`
<html><script nonce="x">
AF_initDataCallback({data:[["https://img.example.com/a.jpg",640,480],["https://encrypted-tbn0.gstatic.com/images?q=tbn:abc",100,100],["https://www.google.com/logos/doodle.png",100,100],["https://lh3.googleusercontent.com/thumb",100,100],["https:\/\/img.example.com\/b.png?sig\u003d1",720,1280],["https://img.example.com/a.jpg",640,480]]});
</script></html>`;

const requests = [];
const sandbox = {
  URL,
  URLSearchParams,
  process: { env: { WEB_IMAGE_MAX_PAGES: "1", BING_IMAGE_MAX_PAGES: "1", GOOGLE_CSE_MAX_PAGES: "1" } },
  makeId: (prefix) => `${prefix}_google_direct_fixture`,
  fetchWithTimeout: async (url, timeout, headers) => {
    const parsed = new URL(url);
    requests.push({
      host: parsed.hostname,
      path: parsed.pathname,
      tbm: parsed.searchParams.get("tbm"),
      q: parsed.searchParams.get("q"),
      timeout,
      userAgent: headers?.["user-agent"] || "",
      accept: headers?.accept || ""
    });
    if (parsed.hostname === "www.google.com" && parsed.pathname === "/search") {
      return { ok: true, status: 200, text: async () => sampleGoogleHtml };
    }
    return { ok: false, status: 404, text: async () => "", json: async () => ({}) };
  }
};
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end), sandbox);

assert.deepEqual(
  Array.from(sandbox.normalizeWebSearchProviders(["google_direct", "google-direct", "google-images-direct", "bing"])),
  ["google_direct", "bing"],
  "provider normalizer should canonicalize google direct aliases without duplicates"
);

const requirement = {
  topic: "长期主题包通用图片源",
  keywords: ["官方认证"],
  imageCount: 5,
  sources: ["web"],
  sourceConfigs: { web: { providers: ["google-direct"] } }
};

const candidates = await sandbox.fetchWebImageCandidates(requirement, 5);
assert.equal(requests.length, 1, "Google direct should use one zero-JS search request for one query");
assert.equal(requests[0].host, "www.google.com");
assert.equal(requests[0].path, "/search");
assert.equal(requests[0].tbm, "isch");
assert.equal(requests[0].q, "官方认证");
assert.match(requests[0].userAgent, /Mozilla|Chrome|Safari/i, "request should use a browser-like User-Agent");
assert.match(requests[0].accept, /text\/html/i, "request should accept HTML");

assert.equal(candidates.length, 2, "Google direct parser should return direct external URLs only, deduped");
assert.deepEqual(Array.from(candidates.map((candidate) => candidate.originalUrl)), [
  "https://img.example.com/a.jpg",
  "https://img.example.com/b.png?sig=1"
]);
assert.deepEqual(Array.from(candidates.map((candidate) => candidate.provider)), ["google-images-direct", "google-images-direct"]);
assert.deepEqual(Array.from(candidates.map((candidate) => candidate.source)), ["web", "web"]);
assert.deepEqual(Array.from(candidates.map((candidate) => candidate.webKeyword)), ["官方认证", "官方认证"]);
assert.equal(candidates[0].sourcePage, "https://www.google.com/search?tbm=isch&q=%E5%AE%98%E6%96%B9%E8%AE%A4%E8%AF%81");

assert.match(appSource, /google_direct/, "frontend defaults should expose google_direct as a general web provider, not a single theme-only tweak");
assert.match(htmlSource, /Google Images Direct/, "frontend should expose Google Images Direct checkbox");
assert.match(htmlSource, /不走 Google API|无需 Google API|直连/i, "frontend copy should distinguish direct scraping from Google CSE/API");

console.log("Google Images Direct web provider contract OK");
