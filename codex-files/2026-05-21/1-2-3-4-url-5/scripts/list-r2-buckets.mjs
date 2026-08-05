import { S3Client, ListBucketsCommand } from "@aws-sdk/client-s3";
import { readFileSync } from "node:fs";
for (const line of readFileSync('.env','utf8').split(/\r?\n/)) {
  const s=line.trim();
  if (!s || s.startsWith('#') || !s.includes('=')) continue;
  const [k,...r]=s.split('='); process.env[k] ??= r.join('=').trim().replace(/^["']|["']$/g,'');
}
const client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY },
});
try {
  const out = await client.send(new ListBucketsCommand({}));
  console.log(JSON.stringify({ok:true,buckets:(out.Buckets||[]).map(b=>b.Name)}, null, 2));
} catch (e) {
  console.log(JSON.stringify({ok:false,name:e.name,Code:e.Code,message:e.message,httpStatusCode:e.$metadata?.httpStatusCode}, null, 2));
}
