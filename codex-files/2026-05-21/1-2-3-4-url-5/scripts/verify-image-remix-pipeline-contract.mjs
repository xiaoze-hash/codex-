import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync("server.js", "utf8");
const app = readFileSync("public/app.js", "utf8");
const html = readFileSync("public/index.html", "utf8");

function assertIncludes(source, needle, message) {
  assert.ok(source.includes(needle), message || `Expected source to include ${needle}`);
}

assertIncludes(server, "REMIX_TEMPLATES_FILE", "backend must persist editable remix templates outside code");
assertIncludes(server, "loadRemixTemplatesConfig", "backend must load remix templates");
assertIncludes(server, "saveRemixTemplatesConfig", "backend must save remix templates");
assertIncludes(server, "normalizeRemixTemplate", "backend must normalize editable remix templates");
assertIncludes(server, 'pathname === "/api/remix-templates"', "backend must expose remix template collection API");
assertIncludes(server, 'remixTemplateMatch', "backend must expose single remix template CRUD API");

assertIncludes(server, "IMAGE_REMIX_MODEL", "backend must read image remix model configuration");
assertIncludes(server, "callImageRemixModel", "backend must have image remix model adapter");
assertIncludes(server, "openAiApiUrl(\"/images/edits\")", "image remix should use proxy image edit endpoint");
assertIncludes(server, "createImageRemixTask", "backend must create remix tasks from uploaded local images");
assertIncludes(server, 'pathname === "/api/remix-tasks"', "backend must expose remix task creation endpoint");
assertIncludes(server, "executeImageRemixPipeline", "backend must run a dedicated remix pipeline");
assertIncludes(server, 'source: "image_remix"', "generated images must become image_remix candidates");
assertIncludes(server, "remixPromptSnapshot", "task/candidate must snapshot prompt text used at creation time");
assertIncludes(server, "remixNegativePromptSnapshot", "task/candidate must snapshot negative prompt text used at creation time");
assertIncludes(server, "generationQuality", "remix candidates must carry model quality signals");
assertIncludes(server, "parentUploadId", "remix candidates must trace back to the local upload");
assertIncludes(server, "judgeCandidateWithModel", "remix candidates must still pass the existing primary/review model gate");
assertIncludes(server, "prompt is required", "backend must reject empty remix prompts instead of using fixed templates");

assertIncludes(app, "loadRemixTemplates", "frontend must load editable remix templates");
assertIncludes(app, "saveRemixTemplate", "frontend must save remix templates");
assertIncludes(app, "createImageRemixTask", "frontend must create remix tasks from uploads");
assertIncludes(app, "remixPrompt", "frontend must expose editable remix prompt textarea");
assertIncludes(app, "remixNegativePrompt", "frontend must expose editable negative prompt textarea");
assertIncludes(app, "promptSnapshot", "candidate UI must show generation prompt snapshot/metadata");
assertIncludes(app, "本地上传二创", "candidate UI must label image remix source in Chinese");

assertIncludes(html, "remixTemplateForm", "HTML must include remix template editor form");
assertIncludes(html, "remixPrompt", "HTML must include editable remix prompt textarea");
assertIncludes(html, "remixNegativePrompt", "HTML must include editable negative prompt textarea");
assertIncludes(html, "createImageRemixTaskButton", "HTML must include create remix task action");
assertIncludes(html, "上传图片 / 文件", "image remix UI must show an explicit upload entry label");
assertIncludes(html, "先从本机选择图片上传", "image remix UI must explain upload-before-select flow");
assert.ok(html.indexOf("uploadFileInput") < html.indexOf("remixUploadSelect"), "upload input should appear before selecting uploaded originals in image remix UI");

assert.ok(!server.includes("const DEFAULT_REMIX_PROMPT"), "do not hardcode fixed remix prompts in backend");
assert.ok(!server.includes("const MILITARY_PROMPT"), "do not hardcode fixed theme prompts in backend");

console.log("ok: image remix pipeline contract is implemented");
