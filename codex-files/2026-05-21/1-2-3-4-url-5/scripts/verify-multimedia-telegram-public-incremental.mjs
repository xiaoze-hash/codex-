#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "tg-public-incremental-"));
const dataDir = path.join(tempRoot, "data");
let generation = 22;
const tinyJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const tinyVideo = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x00, 0x00, 0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x32]);
const htmlPayload = Buffer.from("<!doctype html><script>alert(1)</script>");
const svgPayload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
let fixtureMediaRequests = 0;
let fixtureVideoRequests = 0;

function page(maxId) {
  const messages = [];
  for (let id = 1; id <= maxId; id++) messages.push(`
    <div class="tgme_widget_message_wrap">
      <div data-post="Fixture_Channel/${id}" aria-label="fixture" class="extra tgme_widget_message">
        ${id === 22 ? '<div class="tgme_widget_message_reply"><div data-post="Fixture_Channel/999"><div class="tgme_widget_message_text">reply mirror must not split</div></div></div>' : ""}
        <div data-x="1" class="js-message_text tgme_widget_message_text"><b>Message &amp; ${id}</b><br><span>line</span></div>
        ${id === 21 ? `<a style="background-image:url('&quot;http://media.telegram-cdn.org:FIXTURE_PORT/media/ok.jpg?x=secret&amp;y=2&quot;')" data-x="1" class="x tgme_widget_message_photo_wrap"></a>` : ""}
        ${id === 22 ? `<video class="valid reordered" preload="none" src="http://media.telegram-cdn.org:FIXTURE_PORT/media/ok.mp4?token=first"></video><video data-video="http://media.telegram-cdn.org:FIXTURE_PORT/media/ok.mp4?token=second"></video><a class="tgme_widget_message_photo_wrap" style="background-image:url('http://media.telegram-cdn.org:FIXTURE_PORT/media/fail.jpg?token=hidden')"></a>` : ""}
        ${id === 23 ? `<video data-video="http://media.telegram-cdn.org:FIXTURE_PORT/media/huge.mp4?token=secret"></video>` : ""}
        ${id === 24 ? `<a style="background-image:url('http://media.telegram-cdn.org:FIXTURE_PORT/media/medium-a.jpg')" class="tgme_widget_message_photo_wrap"></a><a class="tgme_widget_message_photo_wrap" style="background-image:url('http://media.telegram-cdn.org:FIXTURE_PORT/media/medium-b.jpg')"></a>` : ""}
        ${id === 25 ? `<a class="tgme_widget_message_photo_wrap" style="background-image:url('http://127.0.0.1:FIXTURE_PORT/media/ok.jpg?metadata=secret')"></a>` : ""}
        ${id === 26 ? `<a class="tgme_widget_message_photo_wrap" style="background-image:url('http://media.telegram-cdn.org:FIXTURE_PORT/media/fake.jpg')"></a>` : ""}
        ${id === 27 ? `<a class="tgme_widget_message_photo_wrap" style="background-image:url('http://media.telegram-cdn.org:FIXTURE_PORT/media/active.svg')"></a>` : ""}
        ${id === 28 ? `<a class="tgme_widget_message_photo_wrap" style="background-image:url('http://media.telegram-cdn.org:FIXTURE_PORT/media/wrong-mime.jpg')"></a>` : ""}
        ${id === 29 ? `<video src="http://media.telegram-cdn.org:FIXTURE_PORT/media/image-in-video.mp4"></video>` : ""}
        <a class="tgme_widget_message_date" href="https://t.me/Fixture_Channel/${id}"><time datetime="2026-07-30T00:${String(id).padStart(2, "0")}:00+00:00"></time></a>
      </div>
    </div>`);
  return `<!doctype html><html><body>${messages.join("")}</body></html>`;
}

const fixture = http.createServer((req, res) => {
  if (req.url?.startsWith("/s/Fixture_Channel")) {
    const body = page(generation).replaceAll("FIXTURE_PORT", String(fixture.address().port));
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-length": Buffer.byteLength(body) }); res.end(body); return;
  }
  fixtureMediaRequests += 1;
  if (req.url?.startsWith("/media/ok.jpg")) { res.writeHead(200, { "content-type": "image/jpeg", "content-length": tinyJpeg.length }); res.end(tinyJpeg); return; }
  if (req.url?.startsWith("/media/ok.mp4")) { fixtureVideoRequests += 1; res.writeHead(200, { "content-type": "video/mp4" }); res.end(tinyVideo); return; }
  if (req.url?.startsWith("/media/huge.mp4")) { res.writeHead(200, { "content-type": "video/mp4", "content-length": 1000 }); res.end(Buffer.alloc(1000)); return; }
  if (req.url?.startsWith("/media/medium-")) { const body = Buffer.concat([tinyJpeg, Buffer.alloc(80 - tinyJpeg.length, 7)]); res.writeHead(200, { "content-type": "image/jpeg", "content-length": body.length }); res.end(body); return; }
  if (req.url?.startsWith("/media/fake.jpg")) { res.writeHead(200, { "content-type": "image/jpeg" }); res.end(htmlPayload); return; }
  if (req.url?.startsWith("/media/active.svg")) { res.writeHead(200, { "content-type": "image/svg+xml" }); res.end(svgPayload); return; }
  if (req.url?.startsWith("/media/wrong-mime.jpg")) { res.writeHead(200, { "content-type": "text/html" }); res.end(tinyJpeg); return; }
  if (req.url?.startsWith("/media/image-in-video.mp4")) { res.writeHead(200, { "content-type": "video/mp4" }); res.end(tinyJpeg); return; }
  res.writeHead(503); res.end("failed fixture");
});
await new Promise((resolve) => fixture.listen(0, "127.0.0.1", resolve));

function requestJson(port, method, pathname, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({ hostname: "127.0.0.1", port, path: pathname, method, headers: payload ? { "content-type": "application/json", "content-length": payload.length } : {} }, (res) => {
      let text = ""; res.setEncoding("utf8"); res.on("data", c => text += c); res.on("end", () => {
        let data; try { data = JSON.parse(text || "{}"); } catch { data = { raw: text }; }
        if (res.statusCode < 200 || res.statusCode >= 300) reject(new Error(`${method} ${pathname}: ${res.statusCode} ${text}`)); else resolve(data);
      });
    }); req.on("error", reject); if (payload) req.end(payload); else req.end();
  });
}
function requestBytes(port, pathname) { return new Promise((resolve, reject) => { http.get({ hostname: "127.0.0.1", port, path: pathname }, res => { const chunks = []; res.on("data", c => chunks.push(c)); res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks), type: res.headers["content-type"], headers: res.headers })); }).on("error", reject); }); }
async function assertProductionRejectsTestEnv() {
  const before = fixtureMediaRequests;
  const child = spawn(process.execPath, [path.join(ROOT, "server.js")], { cwd: ROOT, env: { PATH: process.env.PATH || "", HOME: tempRoot, PORT: "0", DATA_DIR: path.join(tempRoot, "production-negative"), NODE_ENV: "production", TG_TEST_MODE: "1", TG_TEST_ALLOW_HTTP: "1", TG_TEST_MEDIA_HOST_MAP: "media.telegram-cdn.org=127.0.0.1", TG_PUBLIC_BASE_URL: `http://127.0.0.1:${fixture.address().port}/s` }, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = ""; child.stderr.on("data", chunk => stderr += chunk);
  const code = await Promise.race([new Promise(resolve => child.once("exit", resolve)), new Promise(resolve => setTimeout(() => { child.kill("SIGKILL"); resolve(null); }, 1500))]);
  assert.notEqual(code, null, "production with TG test switches must refuse startup"); assert.notEqual(code, 0, "production test-switch startup must fail"); assert.match(stderr, /TG_TEST_MODE|test env|production/i);
  assert.equal(fixtureMediaRequests, before, "production must never reach a local fixture through test configuration");
}
async function startServer() {
  const reservation = http.createServer(); await new Promise(r => reservation.listen(0, "127.0.0.1", r)); const port = reservation.address().port; await new Promise(r => reservation.close(r));
  const child = spawn(process.execPath, [path.join(ROOT, "server.js")], { cwd: ROOT, env: { PATH: process.env.PATH || "", HOME: tempRoot, PORT: String(port), DATA_DIR: dataDir, ACCESS_TOKEN: "", REMOTE_ACCESS_TOKEN: "", TG_TEST_MODE: "1", TG_TEST_ALLOW_HTTP: "1", TG_TEST_MEDIA_HOST_MAP: `media.telegram-cdn.org=127.0.0.1`, TG_PUBLIC_BASE_URL: `http://127.0.0.1:${fixture.address().port}/s`, MULTIMEDIA_MEDIA_MAX_BYTES: "100", MULTIMEDIA_CHECK_MAX_BYTES: "150" }, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = ""; child.stderr.on("data", c => stderr += c);
  for (let i = 0; i < 80; i++) { try { await requestJson(port, "GET", "/api/health"); return { port, child, stderr: () => stderr }; } catch { if (child.exitCode !== null) throw new Error(stderr); await new Promise(r => setTimeout(r, 100)); } }
  throw new Error(`server startup timeout ${stderr}`);
}
async function stop(server) { server.child.kill("SIGTERM"); await new Promise(r => server.child.once("exit", r)); }

let server;
try {
  await assertProductionRejectsTestEnv();
  server = await startServer();
  const created = await requestJson(server.port, "POST", "/api/multimedia-tasks", { title: "TG fixture", platform: "telegram", sourceMode: "public_channel", channel: "@Fixture_Channel", downloadMedia: true, initialLimit: 99 });
  assert.equal(created.task.initialLimit, 20, "initial limit must be capped at 20");
  assert.equal(created.task.sourceUrl, "https://t.me/s/Fixture_Channel");
  assert.equal(created.task.status, "enabled");

  const first = await requestJson(server.port, "POST", `/api/multimedia-tasks/${created.task.id}/check`);
  assert.deepEqual({ added: first.added, skipped: first.skipped, failedMedia: first.failedMedia, lastSeenMessageId: first.lastSeenMessageId }, { added: 20, skipped: 0, failedMedia: 1, lastSeenMessageId: "22" });
  let candidates = (await requestJson(server.port, "GET", "/api/multimedia-candidates")).candidates;
  assert.equal(candidates.length, 20); assert.deepEqual(candidates.map(c => Number(c.messageId)), Array.from({ length: 20 }, (_, i) => i + 3), "latest 20 must retain ascending page order");
  const c21 = candidates.find(c => c.messageId === "21"), c22 = candidates.find(c => c.messageId === "22");
  assert.equal(c21.currentContent.text, "Message & 21\nline");
  assert.equal(c21.currentContent.images.length, 1); assert.equal(c21.currentContent.images[0].status, "downloaded");
  assert.match(c21.currentContent.images[0].relativePath, /^multimedia\/downloads\/telegram\/Fixture_Channel\/21\//);
  assert.equal(c21.currentContent.images[0].size, tinyJpeg.length); assert.match(c21.currentContent.images[0].sha256, /^[a-f0-9]{64}$/);
  assert.equal(c21.currentContent.images[0].mime, c21.currentContent.images[0].mimeType); assert.equal(c21.currentContent.images[0].sha, c21.currentContent.images[0].sha256);
  const localPreview = await requestBytes(server.port, `/api/multimedia-candidates/${encodeURIComponent(c21.id)}/media/images/0`); assert.equal(localPreview.status, 200); assert.deepEqual(localPreview.body, tinyJpeg); assert.equal(localPreview.type, "image/jpeg");
  assert.equal(localPreview.headers["content-disposition"], "inline"); assert.equal(localPreview.headers["x-content-type-options"], "nosniff"); assert.match(localPreview.headers["content-security-policy"] || "", /sandbox|default-src 'none'/);
  assert.equal((await requestBytes(server.port, `/api/multimedia-candidates/${encodeURIComponent(c21.id)}/media/images/99`)).status, 404);
  assert.equal(c22.currentContent.videos[0].status, "downloaded"); assert.doesNotMatch(JSON.stringify(candidates), /secret|[?&](?:x|y|token)=/, "temporary media query tokens must never persist or be returned");
  assert.equal(c22.currentContent.videos.length, 1, "duplicate video tags with the same normalized source URL must persist once");
  assert.equal(fixtureVideoRequests, 1, "duplicate video tags must download the media once");
  assert.equal(c22.currentContent.images[0].status, "failed"); assert.ok(c22.currentContent.images[0].error);
  for (const c of candidates) { assert.equal(c.platform, "telegram"); assert.equal(c.channel, "Fixture_Channel"); assert.equal(c.sourceContentId, `Fixture_Channel/${c.messageId}`); assert.equal(c.reviewStatus, "pending"); assert.deepEqual(c.repliedContent, { text: "", images: [], videos: [], audios: [], documents: [], audiovisuals: [] }); }
  assert.equal(candidates.some(c => c.messageId === "999"), false, "nested reply mirrors are not messages");

  const concurrentCreates = await Promise.all(Array.from({ length: 8 }, (_, i) => requestJson(server.port, "POST", "/api/multimedia-tasks", { title: `Concurrent ${i}`, channel: `Channel_${i}x` })));
  const concurrentCheck = requestJson(server.port, "POST", `/api/multimedia-tasks/${created.task.id}/check`);
  await Promise.all([concurrentCheck, requestJson(server.port, "POST", "/api/multimedia-tasks", { title: "During check", channel: "During_Check" })]);
  const taskIds = new Set((await requestJson(server.port, "GET", "/api/multimedia-tasks")).tasks.map(t => t.id));
  for (const item of concurrentCreates) assert.ok(taskIds.has(item.task.id), "concurrent create must not be lost by check writeback");

  const duplicate = await requestJson(server.port, "POST", `/api/multimedia-tasks/${created.task.id}/check`);
  assert.equal(duplicate.added, 0); assert.equal(duplicate.skipped, 22, "all already-seen page messages are reported skipped");
  generation = 23;
  const incremental = await requestJson(server.port, "POST", `/api/multimedia-tasks/${created.task.id}/check`);
  assert.equal(incremental.added, 1); assert.equal(incremental.failedMedia, 1, "Content-Length over per-file limit is failed without dropping candidate"); assert.equal(incremental.lastSeenMessageId, "23");
  candidates = (await requestJson(server.port, "GET", "/api/multimedia-candidates")).candidates; assert.equal(candidates.length, 21); assert.equal(candidates.at(-1).messageId, "23"); assert.equal(candidates.at(-1).currentContent.videos[0].status, "failed");

  generation = 24;
  const totalLimited = await requestJson(server.port, "POST", `/api/multimedia-tasks/${created.task.id}/check`);
  assert.equal(totalLimited.added, 1); assert.equal(totalLimited.failedMedia, 1, "per-check total limit must fail the second medium file"); assert.equal(totalLimited.lastSeenMessageId, "24");
  candidates = (await requestJson(server.port, "GET", "/api/multimedia-candidates")).candidates;
  const c24 = candidates.find(c => c.messageId === "24"); assert.deepEqual(c24.currentContent.images.map(m => m.status), ["downloaded", "failed"]);

  generation = 25;
  const ssrfNegative = await requestJson(server.port, "POST", `/api/multimedia-tasks/${created.task.id}/check`);
  assert.equal(ssrfNegative.added, 1); assert.equal(ssrfNegative.failedMedia, 1, "loopback media URL must be rejected without fetching");
  candidates = (await requestJson(server.port, "GET", "/api/multimedia-candidates")).candidates;
  const c25 = candidates.find(c => c.messageId === "25"); assert.match(c25.currentContent.images[0].error, /untrusted|https|forbidden/i); assert.doesNotMatch(JSON.stringify(c25), /metadata=secret/);
  for (const [id, expected] of [[26, "failed"], [27, "failed"], [28, "downloaded"], [29, "failed"]]) {
    generation = id; await requestJson(server.port, "POST", `/api/multimedia-tasks/${created.task.id}/check`);
    candidates = (await requestJson(server.port, "GET", "/api/multimedia-candidates")).candidates;
    const item = candidates.find(c => c.messageId === String(id)); const media = id === 29 ? item.currentContent.videos[0] : item.currentContent.images[0]; assert.equal(media.status, expected, `media signature policy for fixture ${id}`);
    if (expected === "failed") { assert.equal(media.relativePath, ""); assert.match(media.error, /type|signature|media/i); }
  }
  const c28 = candidates.find(c => c.messageId === "28"); assert.equal(c28.currentContent.images[0].mimeType, "image/jpeg", "detected type wins over incorrect HTTP MIME");
  const c28Preview = await requestBytes(server.port, `/api/multimedia-candidates/${encodeURIComponent(c28.id)}/media/images/0`); assert.equal(c28Preview.type, "image/jpeg"); assert.notEqual(c28Preview.type, "text/html");
  const allFiles = fs.readdirSync(path.join(dataDir, "multimedia", "downloads", "telegram"), { recursive: true }).map(String); assert.equal(allFiles.some(name => name.endsWith(".tmp")), false, "rejected downloads must be deleted");
  for (const channel of ["abc", "a".repeat(33), "_starts_bad"]) await assert.rejects(requestJson(server.port, "POST", "/api/multimedia-tasks", { title: "bad", channel }), /400/);

  const samplesBefore = fs.readFileSync(path.join(dataDir, "multimedia-samples.json"), "utf8");
  assert.equal(fs.existsSync(path.join(dataDir, "tasks.json")) && JSON.parse(fs.readFileSync(path.join(dataDir, "tasks.json"))).tasks.length, 0, "image task data untouched");
  assert.equal(fs.existsSync(path.join(dataDir, "text-samples.json")) && JSON.parse(fs.readFileSync(path.join(dataDir, "text-samples.json"))).samples.length, 0, "text sample data untouched");
  await stop(server); server = await startServer();
  const afterRestart = await requestJson(server.port, "POST", `/api/multimedia-tasks/${created.task.id}/check`);
  assert.equal(afterRestart.added, 0, "persisted cursor/dedupe survives restart"); assert.equal(afterRestart.lastSeenMessageId, "29");
  assert.equal(fs.readFileSync(path.join(dataDir, "multimedia-samples.json"), "utf8"), samplesBefore, "collector never writes formal samples");
  console.log(JSON.stringify({ ok: true, contract: "telegram public incremental multimedia backend", first, duplicate, incremental, totalLimited, afterRestart }));
} finally {
  if (server?.child.exitCode === null) await stop(server).catch(() => {});
  await new Promise(r => fixture.close(r));
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
