#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dataDir = await mkdtemp(path.join(tmpdir(), "phase2-performance-"));
const port = 24000 + Math.floor(Math.random() * 10000);
const token = `phase2-${Math.random().toString(36).slice(2)}`;
const base = `http://127.0.0.1:${port}`;
const headers = { authorization: `Bearer ${token}` };
const candidate = (index) => ({
  id: `candidate-${index}`, title: `asset ${index}`, source: index % 2 ? "web" : "telegram",
  originalUrl: `https://cdn.example.test/original/${index}.jpg`, normalizedUrl: `https://cdn.example.test/original/${index}.jpg`,
  publicReadUrl: `https://cdn.example.test/approved/${index}.jpg`, readUrl: `https://cdn.example.test/approved/${index}.jpg`,
  transferUrl: `https://cdn.example.test/approved/${index}.jpg`, storageKey: `approved/${index}.jpg`, accessMode: "public",
  pipelineStatus: "ready", reviewStatus: "approved", finalDecision: "approved", validSample: true, hash: `hash-${index}`, contentType: "image/jpeg",
  themePackage: index < 4 ? "theme-a" : "theme-b", themePackagePrimaryLabel: "P", themePackageSecondaryLabel: index % 2 ? "S1" : "S2",
  themePackageTertiaryLabels: [`T${index % 3}`], featureTags: [], isSynthetic: index % 2 === 0, syntheticType: index % 2 === 0 ? "AI生成/二创" : "",
  reviewedAt: new Date(1700000000000 + index).toISOString(), poisonDetectionStatus: "queued",
  urlPreflight: { status: "pass", exportable: true, url: `https://cdn.example.test/approved/${index}.jpg`, checkedAt: new Date().toISOString(), javaUa: { status: 200 }, failReasons: [] },
  formalUrl: `https://cdn.example.test/approved/${index}.jpg`
});
const tasks = [
  { id: "task-a", title: "A", requirement: { themePackage: "theme-a" }, candidates: Array.from({ length: 4 }, (_, i) => candidate(i)), runs: [] },
  { id: "task-b", title: "B", requirement: { themePackage: "theme-b" }, candidates: Array.from({ length: 4 }, (_, i) => candidate(i + 4)), runs: [] }
];
const texts = Array.from({ length: 7 }, (_, i) => ({ id: `text-${i}`, text: `text sample ${i}`, normalizedText: `text sample ${i}`, reviewStatus: "approved", source: i % 2 ? "manual" : "sheet", textType: i % 2 ? "短句" : "段落", themePackageId: i < 4 ? "theme-a" : "theme-b", primaryLabel: "P", secondaryLabel: i % 2 ? "S1" : "S2", tertiaryLabels: [`T${i % 3}`], createdAt: new Date(1700000100000 + i).toISOString() }));

async function get(pathname, raw = false) {
  const response = await fetch(`${base}${pathname}`, { headers });
  const body = raw ? await response.text() : await response.json().catch(() => ({}));
  return { response, body };
}
async function traverse(pathname, key, cursorKey = "cursor") {
  const seen = [];
  let cursor = "";
  do {
    const separator = pathname.includes("?") ? "&" : "?";
    const { response, body } = await get(`${pathname}${cursor ? `${separator}${cursorKey}=${encodeURIComponent(cursor)}` : ""}`);
    assert.equal(response.status, 200);
    seen.push(...body[key].map((row) => row.id || row.candidate_id || row.candidateId));
    cursor = body.pageInfo?.nextCursor || "";
  } while (cursor);
  return seen;
}

let server;
try {
  await mkdir(dataDir, { recursive: true });
  await writeFile(path.join(dataDir, "tasks.json"), JSON.stringify({ tasks }));
  await writeFile(path.join(dataDir, "text-samples.json"), JSON.stringify({ samples: texts }));
  server = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), ACCESS_TOKEN: token, PUBLIC_BASE_URL: base, PUBLIC_READ_BASE_URL: "https://cdn.example.test" }, stdio: ["ignore", "pipe", "pipe"] });
  for (let i = 0; i < 80; i++) { try { if ((await get("/api/health")).response.ok) break; } catch {} await new Promise((r) => setTimeout(r, 50)); }

  const legacyAssets = (await get("/api/image-assets")).body;
  assert.equal(legacyAssets.assets.length, legacyAssets.total, "image-assets without limit remains full");
  const assetPage = (await get("/api/image-assets?limit=3&q=asset&status=approved")).body;
  assert.equal(assetPage.assets.length, 3); assert.equal(assetPage.total, 8); assert.equal(assetPage.filteredTotal, 8);
  assert.equal(Object.values(assetPage.assetStatus).reduce((a, b) => a + b, 0), assetPage.total);
  const assetIds = await traverse("/api/image-assets?limit=3&q=asset&status=approved", "assets");
  assert.equal(new Set(assetIds).size, 8); assert.equal(assetIds.length, 8, "asset pagination has no duplicates/gaps");
  const badAssetCursor = await get(`/api/image-assets?limit=3&q=different&cursor=${encodeURIComponent(assetPage.pageInfo.nextCursor)}`);
  assert.equal(badAssetCursor.response.status, 400, "asset cursor is filter-bound");
  const [assetCursorPayload, assetCursorMac] = assetPage.pageInfo.nextCursor.split(".");
  const tamperedCursor = `${assetCursorPayload.slice(0, -1)}${assetCursorPayload.endsWith("A") ? "B" : "A"}.${assetCursorMac}`;
  assert.equal((await get(`/api/image-assets?limit=3&q=asset&status=approved&cursor=${encodeURIComponent(tamperedCursor)}`)).response.status, 400, "cursor payload tampering is rejected");

  const legacySamples = (await get("/api/unified-samples")).body;
  assert.equal(legacySamples.imageSamples.length, 8); assert.equal(legacySamples.textSamples.length, 7);
  const samplePage = (await get("/api/unified-samples?sampleType=image&limit=3&source=web")).body;
  assert.equal(samplePage.imageSamples.length, 3); assert.equal(samplePage.imageTotal, 4); assert.equal(samplePage.labelStats.bySampleType.image, 4);
  assert.ok(samplePage.facets.sources.web >= 4); assert.ok(samplePage.pageInfo.nextCursor);
  const sampleIds = await traverse("/api/unified-samples?sampleType=image&limit=3&source=web", "imageSamples");
  assert.equal(sampleIds.length, 4); assert.equal(new Set(sampleIds).size, 4);
  const badSampleCursor = await get(`/api/unified-samples?sampleType=image&limit=3&source=telegram&cursor=${encodeURIComponent(samplePage.pageInfo.nextCursor)}`);
  assert.equal(badSampleCursor.response.status, 400, "sample cursor is filter-bound");
  const allPage = (await get("/api/unified-samples?sampleType=all&imageLimit=2&textLimit=3")).body;
  assert.equal(allPage.imageSamples.length, 2); assert.equal(allPage.textSamples.length, 3); assert.equal(allPage.total, 15);
  assert.ok(allPage.pageInfo.image.nextCursor); assert.ok(allPage.pageInfo.text.nextCursor);

  const poison = (await get("/api/poison-test-urls?taskId=task-a&themePackage=theme-a&limit=2")).body;
  assert.equal(poison.count, 4); assert.equal(poison.records.length, 2); assert.equal(poison.filters.taskId, "task-a");
  const poisonNext = await get(`/api/poison-test-urls?taskId=task-b&themePackage=theme-b&limit=2&cursor=${encodeURIComponent(poison.pageInfo.nextCursor)}`);
  assert.equal(poisonNext.response.status, 400, "poison cursor is scope-bound");
  const download = await get("/api/poison-test-urls?taskId=task-a&limit=1&format=txt&download=1", true);
  assert.equal(download.body.trim().split("\n").length, 4, "download is never truncated");

  const app = await readFile(path.join(root, "public/app.js"), "utf8");
  const serverSource = await readFile(path.join(root, "server.js"), "utf8");
  const html = await readFile(path.join(root, "public/index.html"), "utf8");
  const css = await readFile(path.join(root, "public/styles.css"), "utf8");
  assert.doesNotMatch(app, /loadApprovedImages\s*\(/, "undefined loadApprovedImages reference removed");
  assert.match(app, /inflightApiRequests/); assert.match(app, /MULTIUSER_SYNC_INTERVAL_MS\s*=\s*60000/); assert.match(app, /VISIBILITY_REFRESH_THROTTLE_MS\s*=\s*5000/);
  assert.match(app, /refreshSharedStatePromise/); assert.match(app, /refreshForScope/);
  assert.match(app, /pendingRefreshScopes/); assert.match(app, /queueMicrotask/);
  assert.match(app, /loadGlobalSampleSummary/); assert.match(app, /imageLimit=1&textLimit=1/);
  assert.match(app, /globalSampleSummary\?\.textTotal/);
  assert.match(serverSource, /scope: "text-tasks"/); assert.match(serverSource, /scope: "text-samples,dataset"/);
  assert.match(serverSource, /scope: "tasks,dataset,poison,image-assets,source-matrix"/);
  const poisonFn = app.match(/async function loadPoisonDataset\(\)[\s\S]*?\n}/)?.[0] || "";
  assert.doesNotMatch(poisonFn, /loadUnifiedSamples/, "poison loader has no hidden unified-sample coupling");
  const initBody = app.match(/async function init\(\)[\s\S]*?\n}/)?.[0] || "";
  for (const heavy of ["loadImageAssets", "loadPoisonDataset", "loadUnifiedSamples", "loadSourceMatrix"]) assert.doesNotMatch(initBody, new RegExp(`${heavy}\\s*\\(`), `init must not eagerly call ${heavy}`);
  assert.match(app, /\/api\/image-assets\?[`$\{\}A-Za-z0-9_.?=&()\s:-]*params/); assert.match(app, /imageLimit.*60/); assert.match(app, /textLimit.*60/);
  for (const id of ["tasks", "candidates", "samples", "upload"]) {
    assert.match(html, new RegExp(`module-multimedia-${id}[\\s\\S]{0,500}建设中`));
  }
  assert.equal((html.match(/aria-label="[^"]*建设中[^"]*"/g) || []).length >= 4, true);
  assert.equal((html.match(/role="region"/g) || []).length >= 4, true); assert.match(css, /focus-visible/);
  assert.match(css, /\.module-nav a:focus-visible/, "module navigation has an explicit keyboard focus ring");
  assert.match(css, /\.multimedia-coming-soon/, "construction pages have an explicit visual treatment");
  const appScript = html.match(/\/app\.js\?v=(\d+)/)?.[1];
  const styleSheet = html.match(/\/styles\.css\?v=(\d+)/)?.[1];
  assert.ok(Number(appScript) >= 76, "app cache version must advance for phase 2");
  assert.ok(Number(styleSheet) >= 52, "style cache version must advance for phase 2");
  console.log("phase2 performance/media API and source contracts OK");
} finally {
  if (server && server.exitCode === null) { server.kill("SIGTERM"); await new Promise((resolve) => server.once("exit", resolve)); }
  await rm(dataDir, { recursive: true, force: true });
}
