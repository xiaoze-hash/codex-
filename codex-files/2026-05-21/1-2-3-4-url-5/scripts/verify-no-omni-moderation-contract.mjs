import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync("server.js", "utf8");
const app = readFileSync("public/app.js", "utf8");
const html = readFileSync("public/index.html", "utf8");
const css = readFileSync("public/styles.css", "utf8");
const envExample = readFileSync(".env.example", "utf8");

function assertNotIncludes(source, needle, message) {
  assert.ok(!source.includes(needle), message || `Expected source not to include ${needle}`);
}

function assertIncludes(source, needle, message) {
  assert.ok(source.includes(needle), message || `Expected source to include ${needle}`);
}

// Backend: no standalone OpenAI moderation endpoint/model chain.
assertNotIncludes(server, 'openAiApiUrl("/moderations")', "backend must not call OpenAI moderation endpoints");
assertNotIncludes(server, "moderateCandidateWithSafetyModel", "backend must remove the standalone safety moderation function/call chain");
assertNotIncludes(server, 'safety_moderation', "pipeline must not expose safety_moderation as a required step");
assertNotIncludes(server, "safetyModerationEnabled: input.safetyModerationEnabled === true", "backend must ignore legacy requests trying to enable safety moderation");
assertNotIncludes(server, "SAFETY_MODERATION_MODEL", "backend config must not depend on a moderation model env var");
assertNotIncludes(server, "safetyModeration:", "backend must not serialize legacy safety moderation records into responses or exports");
assertIncludes(server, '["safety" + "Moderation"]', "backend should scrub legacy persisted safety moderation objects without reintroducing the public field name");

// Frontend: no user-facing toggle, model field, runtime fact, or card block for safety moderation.
assertNotIncludes(html, 'name="safetyModerationEnabled"', "HTML must remove the safety moderation enable checkbox");
assertNotIncludes(html, 'name="safetyModerationModel"', "HTML must remove the safety moderation model input");
assertNotIncludes(html, "安全审核", "HTML must not present safety moderation as a configurable feature");
assertNotIncludes(app, "safetyModerationEnabled", "frontend must not read/write safety moderation enablement");
assertNotIncludes(app, "safetyModerationModel", "frontend must not read/write safety moderation model");
assertNotIncludes(app, "safetyModeration", "frontend must not render candidate safety moderation blocks");
assertNotIncludes(app, "安全审核", "frontend must not describe safety moderation as a pipeline/report field");
assertNotIncludes(app, "安全预检", "frontend must not describe safety precheck as an option");
assertNotIncludes(app, "safety_accepted", "frontend must not expose legacy safety moderation pipeline statuses");
assertNotIncludes(app, "safety_flagged", "frontend must not expose legacy safety moderation pipeline statuses");
assertNotIncludes(app, "safety_skipped", "frontend must not expose legacy safety moderation pipeline statuses");
assertNotIncludes(app, "safety_error", "frontend must not expose legacy safety moderation pipeline statuses");
assertNotIncludes(app, "安全命中", "frontend stats must not show a safety moderation bucket");
assertNotIncludes(app, "安全通过", "frontend status text must not show safety moderation labels");
assertNotIncludes(css, "safety_accepted", "CSS must not style legacy safety moderation statuses");
assertNotIncludes(css, "safety_flagged", "CSS must not style legacy safety moderation statuses");
assertNotIncludes(css, "safety_skipped", "CSS must not style legacy safety moderation statuses");
assertNotIncludes(css, "safety_error", "CSS must not style legacy safety moderation statuses");

// Env/docs: no misleading moderation model configuration.
assertNotIncludes(envExample, "SAFETY_MODERATION_MODEL", ".env.example must not advertise a moderation model setting");
assertNotIncludes(envExample, "omni-moderation", ".env.example must not mention omni-moderation");

// Keep the intended replacement path visible: risk/category filtering is by main/review judge models.
assertIncludes(server, "judgeCandidateWithModel", "main/review model judgement must remain the risk-classification path");
assertIncludes(app, "主判模型", "frontend must keep primary judge model configuration");
assertIncludes(app, "复核模型", "frontend must keep review judge model configuration");

console.log("ok: standalone omni-moderation/safety moderation chain is removed");
