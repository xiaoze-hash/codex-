import { S3Client, HeadBucketCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { readFileSync } from "node:fs";

function loadDotEnv(path = ".env") {
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [key, ...rest] = trimmed.split("=");
    process.env[key] ??= rest.join("=").trim().replace(/^['"]|['"]$/g, "");
  }
}

loadDotEnv();
const bucket = process.env.R2_BUCKET;
const endpoint = `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
const client = new S3Client({
  region: "auto",
  endpoint,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

async function attempt(name, fn) {
  try {
    const result = await fn();
    console.log(`${name}: OK`, JSON.stringify(result?.$metadata || {}));
  } catch (error) {
    console.log(`${name}: FAIL`, JSON.stringify({
      name: error.name,
      Code: error.Code,
      message: error.message,
      httpStatusCode: error.$metadata?.httpStatusCode,
      requestId: error.$metadata?.requestId,
      cfId: error.$metadata?.cfId,
    }));
  }
}

console.log(JSON.stringify({ endpoint, bucket, accessKeyLen: process.env.R2_ACCESS_KEY_ID?.length, secretLen: process.env.R2_SECRET_ACCESS_KEY?.length }, null, 2));
await attempt("HeadBucket", () => client.send(new HeadBucketCommand({ Bucket: bucket })));
await attempt("ListObjectsV2", () => client.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1 })));
await attempt("PutObject", () => client.send(new PutObjectCommand({ Bucket: bucket, Key: `raw/diagnostic-${Date.now()}.txt`, Body: "diagnostic", ContentType: "text/plain" })));
