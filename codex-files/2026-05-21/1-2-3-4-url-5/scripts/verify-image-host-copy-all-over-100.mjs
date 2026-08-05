#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const server = fs.readFileSync("server.js", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");

assert.match(
  server,
  /const\s+IMAGE_HOST_UPLOAD_HISTORY_LIMIT\s*=\s*(?:[1-9]\d{3,}|[2-9]\d{2})\b/,
  "image-host URL history must retain well over 100 rows so a 150-image upload can be copied in full"
);
assert.doesNotMatch(
  server,
  /imageHostUploads\s*=\s*\[[^;]+\]\.slice\(0,\s*100\)/s,
  "image-host URL persistence must not silently truncate the copy-all source to 100"
);
assert.match(
  server,
  /imageHostUploads\s*=\s*\[[^;]+\]\.slice\(0,\s*IMAGE_HOST_UPLOAD_HISTORY_LIMIT\)/s,
  "image-host URL persistence should use the explicit history limit"
);
assert.match(
  app,
  /copyAllImageHostUrls[\s\S]*imageHostCurrentUploads[\s\S]*remoteState\?\.imageHostUploads/s,
  "copy-all should prefer every URL from the current upload, then fall back to persisted history"
);

console.log("OK image-host copy-all supports uploads over 100 images");
