import { S3Client, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import fs from 'node:fs';
import path from 'node:path';

const project = '/Users/caochenghua/Documents/Codex/2026-05-21/1-2-3-4-url-5';
const envText = fs.readFileSync(path.join(project, '.env'), 'utf8');
const env = {};
for (const line of envText.split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[m[1]] = v;
}
const required = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];
const missing = required.filter((k) => !env[k]);
if (missing.length) throw new Error(`Missing env: ${missing.join(', ')}`);
const endpoint = env.R2_ENDPOINT || `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
const s3 = new S3Client({
  region: 'auto',
  endpoint,
  credentials: {
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  },
});
const Bucket = env.R2_BUCKET;
let token;
let totalListed = 0;
let totalDeleted = 0;
const deletedByPrefix = {};
const sampleKeys = [];
while (true) {
  const listed = await s3.send(new ListObjectsV2Command({ Bucket, ContinuationToken: token, MaxKeys: 1000 }));
  const objects = listed.Contents || [];
  totalListed += objects.length;
  if (objects.length) {
    for (const obj of objects) {
      const key = obj.Key;
      const prefix = key.includes('/') ? key.split('/')[0] + '/' : '(root)';
      deletedByPrefix[prefix] = (deletedByPrefix[prefix] || 0) + 1;
      if (sampleKeys.length < 5) sampleKeys.push(key.replace(/[A-Fa-f0-9]{16,}/g, '<hash>'));
    }
    for (let i = 0; i < objects.length; i += 1000) {
      const batch = objects.slice(i, i + 1000).map((o) => ({ Key: o.Key }));
      const res = await s3.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: batch, Quiet: true } }));
      if (res.Errors && res.Errors.length) {
        console.error('DELETE_ERRORS', JSON.stringify(res.Errors.map(e => ({Key: e.Key, Code: e.Code, Message: e.Message}))));
        process.exitCode = 2;
      }
      totalDeleted += batch.length - ((res.Errors || []).length);
    }
  }
  if (!listed.IsTruncated) break;
  token = listed.NextContinuationToken;
}
const manifest = {
  deletedAt: new Date().toISOString(),
  bucketNameLength: Bucket.length,
  endpointHost: new URL(endpoint).host.replace(env.R2_ACCOUNT_ID, '<account_id>'),
  totalListed,
  totalDeleted,
  deletedByPrefix,
  sampleKeysRedacted: sampleKeys,
};
const outDir = path.join(project, 'purge-artifacts', `r2-delete-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0,14)}`);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest, null, 2));
