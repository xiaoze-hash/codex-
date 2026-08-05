import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");
const envExample = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

assert.match(server, /function r2Config\(/, "server should expose r2Config() for Cloudflare R2 settings");
assert.match(server, /async function putR2Object\(/, "server should upload image objects to R2");
assert.match(server, /async function copyR2Object\(/, "server should copy raw objects to approved/rejected prefixes in R2");
assert.match(server, /function r2PublicUrl\(/, "server should generate fixed-domain R2 public URLs");
assert.match(server, /storageProvider:\s*"r2"/, "R2 candidates should be marked with storageProvider: r2");
assert.match(server, /R2_PUBLIC_BASE_URL/, "server should use R2_PUBLIC_BASE_URL for final image URLs");
assert.match(server, /STORAGE_PROVIDER\s*===\s*"r2"/, "server should switch behavior when STORAGE_PROVIDER=r2");

for (const key of [
  "STORAGE_PROVIDER=r2",
  "R2_ACCOUNT_ID=",
  "R2_ACCESS_KEY_ID=",
  "R2_SECRET_ACCESS_KEY=",
  "R2_BUCKET=",
  "R2_PUBLIC_BASE_URL="
]) {
  assert.ok(envExample.includes(key), `.env.example should include ${key}`);
}

assert.match(readme, /Cloudflare R2 图床 \+ 固定域名/, "README should document R2 fixed-domain image hosting");
assert.match(readme, /R2_PUBLIC_BASE_URL/, "README should document R2_PUBLIC_BASE_URL");

console.log("R2 storage integration is wired");
