import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const storePath = path.join(root, "data", "tasks.json");
const storageDir = path.join(root, "data", "storage");

function loadDotEnv(filePath = path.join(root, ".env")) {
  if (!existsSync(filePath)) return;
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [key, ...rest] = trimmed.split("=");
    process.env[key] ??= rest.join("=").trim().replace(/^['"]|['"]$/g, "");
  }
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`missing ${name}`);
  return value;
}

function contentTypeFor(candidate, filePath) {
  if (candidate.contentType) return candidate.contentType;
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  return "image/jpeg";
}

function localPathFor(candidate) {
  const candidates = [candidate.storageKey, candidate.rawStorageKey, candidate.downloadKey]
    .filter(Boolean)
    .map((key) => path.join(storageDir, key));
  return candidates.find((filePath) => existsSync(filePath)) || "";
}

function destinationKeyFor(candidate, filePath) {
  const existing = String(candidate.storageKey || "");
  if (existing.startsWith("approved/")) return existing;
  const fileName = path.basename(existing || candidate.downloadKey || filePath || `${candidate.hash || candidate.id}.jpg`);
  return `approved/${fileName}`;
}

function publicUrl(baseUrl, key) {
  return `${baseUrl.replace(/\/$/, "")}/${String(key).split("/").map(encodeURIComponent).join("/")}`;
}

function isFormalPublicApproved(candidate, baseUrl) {
  return candidate.pipelineStatus === "ready"
    && candidate.reviewStatus === "approved"
    && candidate.storageProvider === "r2"
    && candidate.accessMode === "public"
    && String(candidate.storageKey || "").startsWith("approved/")
    && String(candidate.publicReadUrl || candidate.readUrl || candidate.transferUrl || "").startsWith(`${baseUrl.replace(/\/$/, "")}/approved/`);
}

loadDotEnv();
const accountId = requiredEnv("R2_ACCOUNT_ID");
const bucket = requiredEnv("R2_BUCKET");
const publicBaseUrl = requiredEnv("R2_PUBLIC_BASE_URL").replace(/\/$/, "");
const client = new S3Client({
  region: "auto",
  endpoint: (process.env.R2_ENDPOINT || `https://${accountId}.r2.cloudflarestorage.com`).replace(/\/$/, ""),
  credentials: {
    accessKeyId: requiredEnv("R2_ACCESS_KEY_ID"),
    secretAccessKey: requiredEnv("R2_SECRET_ACCESS_KEY")
  }
});

const store = JSON.parse(readFileSync(storePath, "utf8"));
const backupPath = `${storePath}.bak-migrate-local-approved-${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)}`;
copyFileSync(storePath, backupPath);

const migrated = [];
const skipped = [];
for (const task of store.tasks || []) {
  for (const candidate of task.candidates || []) {
    if (candidate.pipelineStatus !== "ready" || candidate.reviewStatus !== "approved") continue;
    if (isFormalPublicApproved(candidate, publicBaseUrl)) continue;
    if (candidate.storageProvider !== "local") {
      skipped.push({ taskId: task.id, candidateId: candidate.id, reason: "not-local-nonformal", storageProvider: candidate.storageProvider, storageKey: candidate.storageKey });
      continue;
    }
    const filePath = localPathFor(candidate);
    if (!filePath) {
      skipped.push({ taskId: task.id, candidateId: candidate.id, reason: "local-file-missing", storageKey: candidate.storageKey });
      continue;
    }
    const body = await readFile(filePath);
    const destinationKey = destinationKeyFor(candidate, filePath);
    const contentType = contentTypeFor(candidate, filePath);
    await client.send(new PutObjectCommand({
      Bucket: bucket,
      Key: destinationKey,
      Body: body,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable"
    }));
    const url = publicUrl(publicBaseUrl, destinationKey);
    candidate.storageProvider = "r2";
    candidate.storageKey = destinationKey;
    candidate.accessMode = "public";
    candidate.readUrl = url;
    candidate.publicReadUrl = url;
    candidate.transferUrl = url;
    candidate.signedReadUrl = null;
    candidate.expiresAt = null;
    candidate.contentType = contentType;
    candidate.bytes = candidate.bytes || body.length;
    candidate.hash = candidate.hash || createHash("sha256").update(body).digest("hex");
    candidate.urlStatus = "unchecked";
    candidate.urlCheckedAt = "";
    candidate.urlHttpStatus = "";
    candidate.urlError = "";
    migrated.push({ taskId: task.id, candidateId: candidate.id, key: destinationKey, bytes: body.length, publicUrl: url });
  }
}

writeFileSync(storePath, `${JSON.stringify(store, null, 2)}\n`);
console.log(JSON.stringify({ ok: true, backupPath, migratedCount: migrated.length, skippedCount: skipped.length, migrated, skipped }, null, 2));
