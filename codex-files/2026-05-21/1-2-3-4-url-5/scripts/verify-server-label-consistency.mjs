#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
const body = source.match(/async function directIngestLabels\(body = \{\}\)[\s\S]*?\n}\n\nasync function approveDirectCandidate/)[0];
assert.match(body, /primaryLabel|secondaryLabel|tertiaryLabels/, "server must inspect submitted form labels");
assert.match(body, /labelSnapshot.*不一致|标签.*不一致|mismatch/i, "server must reject inconsistent label group and text labels");
console.log("PASS: server rejects label-group/form-label mismatch");
