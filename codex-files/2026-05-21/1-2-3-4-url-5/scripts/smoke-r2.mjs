import { createHmac, createHash } from "node:crypto";
import { readFileSync } from "node:fs";

function loadDotEnv(path = ".env") {
  const text = readFileSync(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [key, ...rest] = trimmed.split("=");
    if (process.env[key] === undefined) {
      process.env[key] = rest.join("=").trim().replace(/^['"]|['"]$/g, "");
    }
  }
}

function hmacSha256(key, value, encoding) {
  return createHmac("sha256", key).update(value).digest(encoding);
}

function sha256Hex(value) {
  return createHash("sha256").update(value).digest("hex");
}

function signingKey(secretAccessKey, dateStamp) {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, "auto");
  const kService = hmacSha256(kRegion, "s3");
  return hmacSha256(kService, "aws4_request");
}

function config() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const endpoint = (process.env.R2_ENDPOINT || `https://${accountId}.r2.cloudflarestorage.com`).replace(/\/$/, "");
  const cfg = {
    accountId,
    endpoint,
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    bucket: process.env.R2_BUCKET,
    publicBaseUrl: process.env.R2_PUBLIC_BASE_URL?.replace(/\/$/, "")
  };
  const missing = Object.entries(cfg).filter(([, value]) => !value).map(([key]) => key);
  if (missing.length) throw new Error(`missing ${missing.join(",")}`);
  return cfg;
}

function objectUrl(cfg, key) {
  return `${cfg.endpoint}/${encodeURIComponent(cfg.bucket)}/${String(key).split("/").map(encodeURIComponent).join("/")}`;
}

function sign({ method, key, headers = {}, payloadHash = "UNSIGNED-PAYLOAD", cfg }) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const url = new URL(objectUrl(cfg, key));
  const normalizedHeaders = {
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]))
  };
  const sortedHeaderKeys = Object.keys(normalizedHeaders).sort();
  const canonicalHeaders = sortedHeaderKeys.map((name) => `${name}:${String(normalizedHeaders[name]).trim()}\n`).join("");
  const signedHeaders = sortedHeaderKeys.join(";");
  const canonicalRequest = [method, url.pathname, url.searchParams.toString(), canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");
  const signature = hmacSha256(signingKey(cfg.secretAccessKey, dateStamp), stringToSign, "hex");
  return {
    url: url.toString(),
    headers: {
      ...normalizedHeaders,
      authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
    }
  };
}

async function putObject(cfg, key, body, contentType) {
  const payloadHash = sha256Hex(body);
  const signed = sign({ method: "PUT", key, payloadHash, cfg, headers: { "content-type": contentType } });
  const response = await fetch(signed.url, { method: "PUT", headers: signed.headers, body });
  if (!response.ok) throw new Error(`PUT failed HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
}

async function copyObject(cfg, sourceKey, destKey, contentType) {
  const signed = sign({
    method: "PUT",
    key: destKey,
    payloadHash: "UNSIGNED-PAYLOAD",
    cfg,
    headers: {
      "content-type": contentType,
      "x-amz-copy-source": `/${cfg.bucket}/${sourceKey}`
    }
  });
  const response = await fetch(signed.url, { method: "PUT", headers: signed.headers });
  if (!response.ok) throw new Error(`COPY failed HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
}

loadDotEnv();
const cfg = config();
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=", "base64");
const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
const rawKey = `raw/hermes-smoke-${stamp}.png`;
const approvedKey = `approved/hermes-smoke-${stamp}.png`;
await putObject(cfg, rawKey, png, "image/png");
await copyObject(cfg, rawKey, approvedKey, "image/png");
const publicUrl = `${cfg.publicBaseUrl}/${approvedKey}`;
const publicResponse = await fetch(publicUrl, { method: "GET" });
if (!publicResponse.ok) throw new Error(`public GET failed HTTP ${publicResponse.status}`);
const contentType = publicResponse.headers.get("content-type") || "";
const bytes = Buffer.from(await publicResponse.arrayBuffer()).length;
console.log(JSON.stringify({ ok: true, rawKey, approvedKey, publicUrl, contentType, bytes }, null, 2));
