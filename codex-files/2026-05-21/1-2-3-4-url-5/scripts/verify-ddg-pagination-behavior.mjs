import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync("server.js", "utf8");
const start = source.indexOf("function buildWebSearchQuery");
const end = source.indexOf("async function gatherCandidates", start);
if (start < 0 || end < 0) throw new Error("cannot locate DuckDuckGo helper block");
const snippets = source.slice(start, end);

let pageCalls = 0;
const context = {
  process: { env: { WEB_IMAGE_MAX_PAGES: "5" } },
  URLSearchParams,
  URL,
  makeId(prefix) { return `${prefix}_${Math.random().toString(16).slice(2)}`; },
  fetchWithTimeout: async (url) => {
    if (String(url).startsWith("https://duckduckgo.com/?")) {
      return { ok: true, text: async () => "vqd='test-vqd-123'" };
    }
    pageCalls += 1;
    const base = (pageCalls - 1) * 100;
    const results = Array.from({ length: 100 }, (_, index) => ({
      image: `https://img.example/${base + index}.jpg`,
      title: `候选 ${base + index}`,
      url: `https://page.example/${base + index}`,
      width: 800,
      height: 600
    }));
    return {
      ok: true,
      json: async () => ({ results, next: pageCalls < 3 ? `/i.js?page=${pageCalls + 1}` : null })
    };
  }
};

vm.createContext(context);
vm.runInContext(`${snippets}; globalThis.fetchWebImageCandidates = fetchWebImageCandidates;`, context);
const candidates = await context.fetchWebImageCandidates({ topic: "测试", keywords: [], style: "", sources: ["web"] }, 200);
if (candidates.length !== 200) throw new Error(`expected 200 candidates, got ${candidates.length}`);
if (pageCalls !== 2) throw new Error(`expected 2 image pages, got ${pageCalls}`);
console.log("DuckDuckGo pagination behavior returns 200 candidates across pages");
