import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const tempDir = await mkdtemp(path.join(tmpdir(), "formal-url-security-lite-"));
const port = 22877 + Math.floor(Math.random() * 1000);

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(pathname, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, options);
  const text = await response.text();
  return { response, text };
}

let server;
try {
  server = spawn(process.execPath, [path.join(root, "server.js")], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: path.join(tempDir, "data"),
      ACCESS_TOKEN: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`server exited early with code ${server.exitCode}`);
    try {
      const { response } = await request("/healthz");
      if (response.ok) { ready = true; break; }
    } catch {
      await wait(100);
    }
  }
  assert.equal(ready, true, "server should become ready");

  const { response: robotsResponse, text: robotsText } = await request("/robots.txt");
  assert.equal(robotsResponse.status, 200, "robots.txt should exist");
  assert.match(robotsText, /User-agent:\s*\*/i, "robots.txt should target all crawlers");
  assert.match(robotsText, /Disallow:\s*\//i, "robots.txt should disallow the whole site");
  assert.equal(robotsResponse.headers.get("x-robots-tag"), "noindex, nofollow, noarchive", "robots.txt response should carry noindex header");

  for (const pathname of ["/", "/api/approved-images", "/api/poison-test-urls?format=json", "/no-such-page"]) {
    const { response } = await request(pathname);
    assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow, noarchive", `${pathname} should carry X-Robots-Tag`);
    assert.equal(response.headers.get("referrer-policy"), "no-referrer", `${pathname} should carry Referrer-Policy`);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff", `${pathname} should carry nosniff`);
  }

  for (const pathname of ["/storage/", "/storage/raw/", "/uploads/"]) {
    const { response, text } = await request(pathname);
    assert.notEqual(response.status, 200, `${pathname} should not expose a directory listing`);
    assert.doesNotMatch(text, /<a\s+href=|Index of|Directory/i, `${pathname} should not look like a directory listing`);
  }

  console.log("OK formal URL security lite contract: robots, noindex headers, no directory listing");
} finally {
  if (server && server.exitCode === null) server.kill("SIGTERM");
  await rm(tempDir, { recursive: true, force: true });
}
