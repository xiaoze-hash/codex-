import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  const txt = fs.readFileSync(file, 'utf8');
  for (const line of txt.split(/\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2].trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}
loadEnv('.env');

const required = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_BASE_URL'];
for (const k of required) if (!process.env[k]) throw new Error(`missing ${k}`);

const client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY },
});

const baseDir = '/Users/caochenghua/Downloads/xd_phase0_smoke_samples_video/images';
const outDir = '/Users/caochenghua/Downloads/xd_phase0_smoke_samples_video/reports';
fs.mkdirSync(outDir, { recursive: true });
const files = fs.readdirSync(baseDir).filter(f => /^XD-P0-IMG-(IMAGE_INPUT|IMAGE_OUTPUT)-\d+\.png$/i.test(f)).sort();
const publicBase = process.env.R2_PUBLIC_BASE_URL.replace(/\/+$/, '');
const date = new Date().toISOString().slice(0,10).replace(/-/g,'');
const results = [];

for (const file of files) {
  const full = path.join(baseDir, file);
  const body = fs.readFileSync(full);
  const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0,16);
  const key = `approved/xd-maker-phase0/${date}/${hash}-${file.toLowerCase()}`;
  await client.send(new PutObjectCommand({
    Bucket: process.env.R2_BUCKET,
    Key: key,
    Body: body,
    ContentType: 'image/png',
    CacheControl: 'public, max-age=31536000, immutable',
  }));
  const url = `${publicBase}/${key}`;
  results.push({ file, key, url, bytes: body.length, sha256_16: hash });
  console.log(JSON.stringify({ uploaded: file, key, url, bytes: body.length }));
}

const outPath = path.join(outDir, 'r2_image_urls.json');
const txtPath = path.join(outDir, 'r2_image_urls.txt');
fs.writeFileSync(outPath, JSON.stringify(results, null, 2));
fs.writeFileSync(txtPath, results.map(r => r.url).join('\n') + '\n');
console.log(JSON.stringify({ ok: true, count: results.length, outPath, txtPath }, null, 2));
