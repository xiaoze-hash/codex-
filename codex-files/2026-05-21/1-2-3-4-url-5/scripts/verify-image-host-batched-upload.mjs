#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const server = fs.readFileSync("server.js", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");

assert.match(html, /id="imageHostHint"[\s\S]*自动分批|自动分批[\s\S]*id="imageHostHint"/, "image-host panel should tell operators large selections are auto-batched");

assert.match(app, /const\s+IMAGE_HOST_UPLOAD_BATCH_MAX_FILES\s*=\s*30\b/, "frontend should cap each image-host upload batch to 30 files by default");
assert.match(app, /const\s+IMAGE_HOST_UPLOAD_BATCH_MAX_BYTES\s*=\s*40\s*\*\s*1024\s*\*\s*1024/, "frontend should cap each image-host upload batch to about 40MB");
assert.match(app, /function\s+buildImageHostUploadBatches\s*\(/, "frontend should build upload batches before posting");
assert.match(app, /batch\.length\s*>=\s*maxFiles|currentBatch\.length\s*>=\s*maxFiles/, "batching should split by max file count");
assert.match(app, /currentBytes\s*\+\s*fileSize\s*>\s*maxBytes|batchBytes\s*\+\s*fileSize\s*>\s*maxBytes/, "batching should split by max byte size");
assert.match(app, /async\s+function\s+uploadImageHostBatch\s*\(/, "frontend should upload one image-host batch at a time");
assert.match(app, /formData\.append\("files",\s*file\)/, "each batch should append its files to FormData");
assert.match(app, /for\s*\(const\s+\[[^\]]*batchIndex[^\]]*batch[^\]]*\]\s+of\s+batches\.entries\(\)\)|for\s*\([^;]+;[^;]*batches\.length/s, "uploadToImageHost should iterate through batches sequentially");
assert.match(app, /第\s*\$\{[^}]+\}\s*\/\s*\$\{[^}]+\}\s*批|第.*批/, "frontend should show per-batch progress copy");
assert.match(app, /batchFailures|failedBatches/, "frontend should collect failed batches without hiding partial success");
assert.match(app, /allUploads|uploadedTotal|totalUploaded/, "frontend should aggregate success counts across batches");
assert.match(app, /payloads?\.find\(.*task|lastTaskPayload|lastSuccessfulPayload/s, "frontend should select/refresh the latest successful direct-ingest task after batched upload");
assert.match(app, /renderImageHostUrls\(allImageHostUploads|renderImageHostUrls\(latestImageHostUploads|renderImageHostUrls\(lastImageHostUploads|renderImageHostUrls\(state\.imageHostCurrentUploads/, "frontend should render aggregate/latest image-host URL list after batching");
assert.match(app, /loadPoisonDataset\(\)[\s\S]*loadSourceMatrix\(\)/, "batched direct-ingest should still refresh formal exports/source matrix");
assert.match(app, /imageHostUploadButton[\s\S]*addEventListener\("click"[\s\S]*uploadToImageHost/, "upload button should still call uploadToImageHost");

assert.match(server, /readRawBody\(req,\s*100\s*\*\s*1024\s*\*\s*1024\)/, "backend should allow a 100MB per-batch safety ceiling");
assert.match(server, /multipartFileParts\(body,\s*boundary\)\.filter\(isImageUploadPart\)/, "backend should still parse all image file parts in each batch");
assert.match(server, /for\s*\(const\s+file\s+of\s+files\)/, "backend should still upload every image file in a received batch");

console.log("OK image-host batched upload contract verified");
