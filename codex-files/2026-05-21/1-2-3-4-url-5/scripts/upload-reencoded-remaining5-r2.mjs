import fs from 'fs';
import path from 'path';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const value = m[2].trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[m[1]]) process.env[m[1]] = value;
  }
}

loadEnv('.env');
const required = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_BASE_URL'];
for (const k of required) {
  if (!process.env[k]) throw new Error(`missing ${k}`);
}

const manifestPath = '/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_formal_image2_results/rerun_610_after_cloudflare/reencoded_remaining5/reencoded_remaining5_manifest.json';
const outPath = '/Users/caochenghua/Downloads/xd_p1_case_register_r1/p1_formal_image2_results/rerun_610_after_cloudflare/reencoded_remaining5/reencoded_remaining5_uploaded_manifest.json';
const rows = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const publicBase = process.env.R2_PUBLIC_BASE_URL.replace(/\/+$/, '');

const client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

const uploaded = [];
for (const row of rows) {
  const body = fs.readFileSync(row.jpg_path);
  const key = row.r2_key;
  await client.send(new PutObjectCommand({
    Bucket: process.env.R2_BUCKET,
    Key: key,
    Body: body,
    ContentType: 'image/jpeg',
    CacheControl: 'public, max-age=31536000, immutable',
  }));
  const newUrl = `${publicBase}/${key}`;
  uploaded.push({ ...row, new_url: newUrl, uploaded: true });
  console.log(JSON.stringify({ case_id: row.case_id, key, url: newUrl, bytes: body.length }));
}
fs.writeFileSync(outPath, JSON.stringify(uploaded, null, 2));
console.log(JSON.stringify({ ok: true, count: uploaded.length, outPath }, null, 2));
