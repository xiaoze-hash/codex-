import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { readFileSync } from "node:fs";
function loadDotEnv(path = ".env") {
  const text = readFileSync(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [key, ...rest] = trimmed.split("=");
    process.env[key] ??= rest.join("=").trim().replace(/^['"]|['"]$/g, "");
  }
}
loadDotEnv();
const client = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});
const Key = `raw/aws-sdk-smoke-${Date.now()}.txt`;
await client.send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key, Body: "hello", ContentType: "text/plain" }));
console.log(JSON.stringify({ ok: true, Key, publicUrl: `${process.env.R2_PUBLIC_BASE_URL}/${Key}` }, null, 2));
