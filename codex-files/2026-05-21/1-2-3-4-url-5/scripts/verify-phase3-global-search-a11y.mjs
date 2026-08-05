#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dataDir = await mkdtemp(path.join(tmpdir(), "phase3-global-search-"));
const port = 20000 + Math.floor(Math.random() * 20000);
const token = `phase3-${Math.random().toString(36).slice(2)}`;
const base = `http://127.0.0.1:${port}`;
const headers = { authorization: `Bearer ${token}` };
const iso = (i) => new Date(1750000000000 + i * 1000).toISOString();

function image(i) {
  const approved = i < 125;
  const late = i === 100;
  return {
    id: `image-${i}`, title: late ? "late-image-needle" : `image fixture ${i}`, source: i % 2 ? "web" : "telegram",
    originalUrl: `https://cdn.example.test/${approved ? "approved" : "raw"}/${i}.jpg`, normalizedUrl: `https://cdn.example.test/${approved ? "approved" : "raw"}/${i}.jpg`,
    publicReadUrl: `https://cdn.example.test/${approved ? "approved" : "raw"}/${i}.jpg`, readUrl: `https://cdn.example.test/${approved ? "approved" : "raw"}/${i}.jpg`, transferUrl: `https://cdn.example.test/${approved ? "approved" : "raw"}/${i}.jpg`,
    storageKey: `${approved ? "approved" : "raw"}/${i}.jpg`, accessMode: "public", pipelineStatus: "ready",
    reviewStatus: approved ? "approved" : "pending", finalDecision: approved ? "approved" : "pending", validSample: approved,
    hash: `image-hash-${i}`, contentType: "image/jpeg", reviewedAt: iso(i), createdAt: iso(i),
    primaryLabel: late ? "LatePrimary" : "Primary", secondaryLabel: late ? "LateSecondary" : `Secondary${i % 2}`,
    tertiaryLabels: late ? ["LateTertiary"] : [`Tertiary${i % 3}`],
    themePackagePrimaryLabel: late ? "LatePrimary" : "Primary", themePackageSecondaryLabel: late ? "LateSecondary" : `Secondary${i % 2}`,
    themePackageTertiaryLabels: late ? ["LateTertiary"] : [`Tertiary${i % 3}`], themePackage: late ? "late-theme" : "theme-main",
    isSynthetic: i % 3 === 0, syntheticType: i % 3 === 0 ? "AI生成/二创" : "",
    poisonDetectionStatus: "queued", formalUrl: `https://cdn.example.test/approved/${i}.jpg`,
    urlPreflight: { status: "pass", exportable: true, url: `https://cdn.example.test/approved/${i}.jpg`, checkedAt: iso(i), javaUa: { status: 200 }, failReasons: [] }
  };
}
const tasks = [{ id: "task-phase3", title: "phase3 fixture", requirement: { themePackage: "theme-main" }, candidates: Array.from({ length: 205 }, (_, i) => image(i)), runs: [] }];
const texts = Array.from({ length: 125 }, (_, i) => {
  const late = i === 100;
  return {
    id: `text-${i}`, taskId: late ? "late-text-task" : "text-task", text: late ? "late-text-needle" : `text fixture ${i}`,
    normalizedText: late ? "late-text-needle" : `text fixture ${i}`, reviewStatus: "approved", source: i % 2 ? "manual" : "sheet",
    textType: i % 2 ? "短句" : "段落", themePackageId: late ? "late-theme" : "theme-main",
    primaryLabel: late ? "LateTextPrimary" : "TextPrimary", secondaryLabel: late ? "LateTextSecondary" : `TextSecondary${i % 2}`,
    tertiaryLabels: late ? ["LateTextTertiary"] : [`TextTertiary${i % 3}`], synthetic: i % 4 === 0,
    isSynthetic: i % 4 === 0, syntheticType: i % 4 === 0 ? "AI生成/二创" : "", createdAt: iso(i), approvedAt: iso(i)
  };
});
async function get(pathname) {
  const response = await fetch(`${base}${pathname}`, { headers });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}
async function collect(pathname, key, cursorName = "cursor") {
  const ids = []; let cursor = "";
  do {
    const join = pathname.includes("?") ? "&" : "?";
    const { response, body } = await get(`${pathname}${cursor ? `${join}${cursorName}=${encodeURIComponent(cursor)}` : ""}`);
    assert.equal(response.status, 200);
    ids.push(...body[key].map((row) => row.id || row.candidateId));
    cursor = body.pageInfo?.nextCursor || "";
  } while (cursor);
  return ids;
}
let server;
try {
  await writeFile(path.join(dataDir, "tasks.json"), JSON.stringify({ tasks }));
  await writeFile(path.join(dataDir, "text-samples.json"), JSON.stringify({ samples: texts }));
  await writeFile(path.join(dataDir, "state.json"), JSON.stringify({ imageHostUploads: [] }));
  server = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), ACCESS_TOKEN: token, PUBLIC_BASE_URL: base, PUBLIC_READ_BASE_URL: "https://cdn.example.test" }, stdio: ["ignore", "pipe", "pipe"] });
  let ready = false;
  for (let i = 0; i < 100; i++) { try { if ((await get("/api/health")).response.ok) { ready = true; break; } } catch {} await new Promise((r) => setTimeout(r, 50)); }
  assert.ok(ready, "fixture server starts");

  const lateImage = await get("/api/unified-samples?sampleType=image&limit=60&q=late-image-needle");
  assert.equal(lateImage.body.imageTotal, 1, "server search reaches image beyond first screen");
  assert.equal(lateImage.body.imageSamples[0].taskId, "task-phase3");
  assert.equal(lateImage.body.imageSamples[0].primaryLabel, "LatePrimary");
  assert.deepEqual(lateImage.body.imageSamples[0].tertiaryLabels, ["LateTertiary"]);
  const lateLabel = await get("/api/unified-samples?sampleType=image&limit=60&tertiaryLabel=LateTertiary");
  assert.equal(lateLabel.body.imageTotal, 1, "all image label levels are server-filtered");
  assert.equal((await get("/api/unified-samples?sampleType=image&limit=60&label=LateSecondary")).body.imageTotal, 1, "any-level image label is server-filtered");
  assert.equal((await get("/api/unified-samples?sampleType=image&limit=60&taskId=task-phase3")).body.imageTotal, 125, "image task scope is server-filtered");

  const lateText = await get("/api/unified-samples?sampleType=text&limit=60&q=late-text-needle");
  assert.equal(lateText.body.textTotal, 1, "server search reaches text beyond first screen");
  assert.equal(lateText.body.textSamples[0].taskId, "late-text-task");
  assert.equal(typeof lateText.body.textSamples[0].synthetic, "boolean");
  assert.equal(lateText.body.textSamples[0].syntheticType, "AI生成/二创");
  assert.equal((await get("/api/unified-samples?sampleType=text&limit=60&synthetic=yes")).body.textTotal, 32, "text synthetic filter is server-side");
  assert.equal((await get("/api/unified-samples?sampleType=text&limit=60&label=LateTextSecondary")).body.textTotal, 1, "any-level text label is server-filtered");
  assert.equal((await get("/api/unified-samples?sampleType=text&limit=60&taskId=late-text-task")).body.textTotal, 1, "text task scope is server-filtered");

  const imageIds = await collect("/api/unified-samples?sampleType=image&limit=37", "imageSamples");
  assert.equal(imageIds.length, 125); assert.equal(new Set(imageIds).size, 125, "image pagination has no duplicates/gaps");
  const staleImageFirst = await get("/api/unified-samples?sampleType=image&limit=37");
  tasks[0].candidates.push(image(-1));
  await writeFile(path.join(dataDir, "tasks.json"), JSON.stringify({ tasks }));
  const staleImageNext = await get(`/api/unified-samples?sampleType=image&limit=37&cursor=${encodeURIComponent(staleImageFirst.body.pageInfo.nextCursor)}`);
  assert.equal(staleImageNext.response.status, 409, "cursor is rejected when its stable result revision changed");
  assert.equal(staleImageNext.body.code, "STALE_CURSOR");
  tasks[0].candidates.pop();
  await writeFile(path.join(dataDir, "tasks.json"), JSON.stringify({ tasks }));
  const textIds = await collect("/api/unified-samples?sampleType=text&limit=37", "textSamples");
  assert.equal(textIds.length, 125); assert.equal(new Set(textIds).size, 125, "text pagination has no duplicates/gaps");
  const facets = (await get("/api/unified-samples?sampleType=all&imageLimit=10&textLimit=10")).body.facets;
  assert.equal(facets.tertiaryLabels.LateTertiary, 1); assert.equal(facets.tertiaryLabels.LateTextTertiary, 1, "facets are computed over full matches");

  const assetsNeedle = await get("/api/image-assets?limit=100&q=image%20fixture%20200");
  assert.equal(assetsNeedle.body.filteredTotal, 1, "asset server search reaches beyond first screen");
  const assetIds = await collect("/api/image-assets?limit=47", "assets");
  assert.equal(assetIds.length, 205); assert.equal(new Set(assetIds).size, 205, "asset pagination has no duplicates/gaps");
  const allAssets = await get("/api/image-assets?limit=47");
  assert.equal(Object.values(allAssets.body.assetStatus).reduce((sum, n) => sum + n, 0), 205, "asset facets count the full set");

  const [app, html, css] = await Promise.all(["public/app.js", "public/index.html", "public/styles.css"].map((file) => readFile(path.join(root, file), "utf8")));
  for (const id of ["sampleLibraryImageLoadMoreButton", "sampleLibraryTextLoadMoreButton", "imageAssetLoadMoreButton"]) assert.match(html, new RegExp(`id="${id}"`));
  assert.match(app, /AbortController/); assert.match(app, /requestSeq/); assert.match(app, /queryKey/); assert.match(app, /SEARCH_DEBOUNCE_MS/);
  assert.match(app, /method\s*===\s*"GET"\s*&&\s*!options\.signal/, "GET requests carrying a signal bypass single-flight");
  assert.match(app, /error\.status\s*=\s*response\.status/, "API errors preserve HTTP status for stale cursor recovery");
  assert.match(app, /STALE_CURSOR|error\.status\s*===\s*409/, "load-more stale cursors trigger a clean first-page refresh");
  assert.match(app, /facets/); assert.match(app, /loadMoreUnifiedSamples/); assert.match(app, /loadMoreImageAssets/);
  assert.doesNotMatch(app, /items\.slice\(0,\s*(80|120)\)/, "no second client truncation");
  assert.match(app, /复制当前已加载.*图片 URL/); assert.match(app, /匹配.*已加载/);
  assert.match(app, /hasExtendedPagedResults/);
  assert.match(app, /数据有更新，点击刷新/);
  assert.match(app, /refreshForScope[\s\S]{0,2200}scopes\.has\("dataset"\)[\s\S]{0,500}loadUnifiedSamples/, "SSE reloads server result unless loaded pages must be preserved");
  assert.match(app, /modalManager/); assert.match(app, /focusable/); assert.match(app, /aria-pressed/);
  assert.match(app, /parentElement[\s\S]{0,500}(children|siblings)/, "modal inerts siblings along its ancestor chain");
  assert.match(app, /focusin[\s\S]{0,500}\.contains\(event\.target\)/, "escaped dialog focus is pulled back");
  assert.match(app, /samples:\s*\{[\s\S]{0,300}image:[\s\S]{0,200}text:/, "image/text pagination use independent request sequences");
  assert.match(app, /appendLocks|loadMoreLocks/, "load-more actions are locked against double clicks");
  assert.match(app, /action\s*\?[^\n]*null|if\s*\(!action\)/, "action toast does not auto-dismiss");
  assert.match(html, /id="sampleLibrarySearchInput"[^>]*aria-label=/); assert.match(html, /id="imageAssetSearchInput"[^>]*aria-label=/);
  for (const id of ["imagePreviewOverlay", "sampleLabelEditPanel", "textSampleLabelEditPanel", "historicalTextImportPanel"]) {
    const tag = html.match(new RegExp(`<[^>]+id="${id}"[^>]*>`))?.[0] || "";
    assert.match(tag, /role="dialog"/); assert.match(tag, /aria-modal="true"/); assert.match(tag, /aria-labelledby=/);
  }
  assert.match(html, /id="manageThemePackagesButton"[^>]*aria-expanded=/); assert.match(html, /id="manageThemePackagesButton"[^>]*aria-controls="themePackageManagementPanel"/);
  assert.match(css, /:focus-visible/); assert.match(css, /\[inert\]/);
  assert.doesNotMatch(html, /cdn\.tailwindcss\.com|tailwind\.config/);
  assert.match(css, /\.px-4/); assert.match(css, /\.md\\:grid-cols-2/);
  assert.ok(Number(html.match(/\/app\.js\?v=(\d+)/)?.[1]) >= 77); assert.ok(Number(html.match(/\/styles\.css\?v=(\d+)/)?.[1]) >= 53);
  console.log("phase3 global search/a11y contracts OK");
} finally {
  if (server && server.exitCode === null) { server.kill("SIGTERM"); await new Promise((resolve) => server.once("exit", resolve)); }
  await rm(dataDir, { recursive: true, force: true });
}
