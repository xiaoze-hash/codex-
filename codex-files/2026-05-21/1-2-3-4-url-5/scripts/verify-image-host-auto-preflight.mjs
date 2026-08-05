#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
const handler = source.match(/async function handleImageHostUpload\([\s\S]*?\n}\n\n/);
assert.ok(handler, "handleImageHostUpload must exist");
assert.match(source, /requireUrlPreflight:\s*true/, "image-host ingest must require URL preflight");
assert.match(source, /const urlPreflight = await runUrlPreflightChecks\(formalUrl\)/, "image-host ingest must automatically preflight every generated formal URL");
assert.match(source, /candidate\.urlPreflight|urlPreflight,/, "image-host ingest must persist URL preflight evidence on the candidate");
assert.match(source, /if \(!urlPreflight\.exportable\)[\s\S]*pipelineStatus = "failed"/, "failed preflight must not remain an approved ready sample");
console.log("PASS: image-host direct ingest automatically preflights and gates generated URLs");
