import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const storePath = path.join(root, "data", "tasks.json");
const timeoutMs = Number(process.env.PREFLIGHT_TIMEOUT_MS || 15000);
const concurrency = Number(process.env.PREFLIGHT_CONCURRENCY || 8);
const javaUserAgent = process.env.PREFLIGHT_JAVA_UA || "Java/1.8.0_202";
const browserUserAgent = process.env.PREFLIGHT_BROWSER_UA || "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_1_1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

function loadDotEnv(filePath = path.join(root, ".env")) {
  try {
    for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const [key, ...rest] = trimmed.split("=");
      process.env[key] ??= rest.join("=").trim().replace(/^['"]|['"]$/g, "");
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function r2PublicUrl(storageKey) {
  const base = (process.env.R2_PUBLIC_BASE_URL || process.env.PUBLIC_READ_BASE_URL || "").replace(/\/$/, "");
  if (!base || !storageKey) return "";
  return `${base}/${String(storageKey).split("/").map(encodeURIComponent).join("/")}`;
}

function formalPublicReadUrlForCandidate(candidate) {
  if (candidate.pipelineStatus !== "ready" || candidate.reviewStatus !== "approved") return "";
  if (candidate.storageProvider !== "r2" || candidate.accessMode !== "public") return "";
  if (!String(candidate.storageKey || "").startsWith("approved/")) return "";
  const url = r2PublicUrl(candidate.storageKey) || candidate.publicReadUrl || candidate.readUrl || candidate.transferUrl || "";
  if (!/^https:\/\//i.test(url)) return "";
  if (/localhost|127\.0\.0\.1|\/storage\/|\/raw\/|\/rejected\//i.test(url)) return "";
  if (!/\/approved\//i.test(url)) return "";
  return url;
}

function requestWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

async function probe(url, userAgent) {
  const headers = {
    "user-agent": userAgent,
    accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
    range: "bytes=0-0"
  };
  let response;
  let method = "HEAD";
  try {
    response = await requestWithTimeout(url, { method, headers });
    if (response.status === 405 || response.status === 403 || response.status === 400) {
      method = "GET";
      response = await requestWithTimeout(url, { method, headers });
    }
    const text = response.ok ? "" : (await response.text()).slice(0, 300);
    return {
      ok: response.ok || response.status === 206,
      method,
      status: response.status,
      contentType: response.headers.get("content-type") || "",
      contentLength: response.headers.get("content-length") || "",
      xRobotsTag: response.headers.get("x-robots-tag") || "",
      cfRay: response.headers.get("cf-ray") || "",
      cfCacheStatus: response.headers.get("cf-cache-status") || "",
      errorCode1010: /error\s+code:\s*1010/i.test(text),
      bodySnippet: text
    };
  } catch (error) {
    return { ok: false, method, status: 0, error: error.name === "AbortError" ? `timeout ${timeoutMs}ms` : error.message };
  }
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

loadDotEnv();
const store = JSON.parse(readFileSync(storePath, "utf8"));
const candidates = [];
for (const task of store.tasks || []) {
  for (const candidate of task.candidates || []) {
    const url = formalPublicReadUrlForCandidate(candidate);
    if (url) candidates.push({ task, candidate, url });
  }
}

const results = await mapLimit(candidates, concurrency, async ({ task, candidate, url }) => {
  const [browser, java] = await Promise.all([probe(url, browserUserAgent), probe(url, javaUserAgent)]);
  const ok = Boolean(browser.ok && java.ok);
  const status = ok ? "ok" : java.errorCode1010 ? "blocked_java_1010" : browser.ok && !java.ok ? "blocked_java" : "failed";
  candidate.urlStatus = status;
  candidate.urlCheckedAt = new Date().toISOString();
  candidate.urlHttpStatus = java.status || browser.status || 0;
  candidate.urlError = ok ? "" : JSON.stringify({ browser, java }).slice(0, 1000);
  return {
    taskId: task.id,
    candidateId: candidate.id,
    url,
    ok,
    status,
    browser,
    java
  };
});

writeFileSync(storePath, `${JSON.stringify(store, null, 2)}\n`);
const summary = results.reduce((acc, result) => {
  acc[result.status] = (acc[result.status] || 0) + 1;
  return acc;
}, {});
const failed = results.filter((result) => !result.ok);
console.log(JSON.stringify({ ok: failed.length === 0, checked: results.length, summary, failed: failed.slice(0, 20) }, null, 2));
if (failed.length) process.exitCode = 2;
