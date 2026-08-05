#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const index = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
const app = fs.readFileSync(path.join(ROOT, "public/app.js"), "utf8");
const styles = fs.readFileSync(path.join(ROOT, "public/styles.css"), "utf8");

function section(id) {
  const match = index.match(new RegExp(`<section\\b[^>]*id=["']${id}["'][\\s\\S]*?<\\/section>`, "m"));
  assert.ok(match, `missing #${id}`);
  return match[0];
}
function nav(id) {
  const match = index.match(new RegExp(`<a\\b[^>]*data-module-target=["']${id}["'][\\s\\S]*?<\\/a>`, "m"));
  assert.ok(match, `missing nav ${id}`);
  return match[0];
}
function version(asset) {
  const match = index.match(new RegExp(`${asset.replace(".", "\\.")}\\?v=(\\d+)`));
  assert.ok(match, `missing version for ${asset}`);
  return Number(match[1]);
}

const tasks = section("module-multimedia-tasks");
const candidates = section("module-multimedia-candidates");
for (const [id, html] of [["tasks", tasks], ["candidates", candidates]]) {
  assert.doesNotMatch(html, /multimedia-coming-soon|建设中/, `${id} must be a real page`);
}
assert.doesNotMatch(nav("module-multimedia-tasks"), /建设中/);
assert.doesNotMatch(nav("module-multimedia-candidates"), /建设中/);
assert.match(nav("module-multimedia-tasks"), /id="multimediaTaskNavCount"/);
assert.match(nav("module-multimedia-candidates"), /id="multimediaCandidateNavCount"/);
assert.doesNotMatch(nav("module-multimedia-samples"), /建设中/);

assert.match(tasks, /id="multimediaTaskForm"/);
assert.match(tasks, /id="multimediaTaskTitle"/);
assert.match(tasks, /id="multimediaTaskChannel"[^>]+value="Ruters0615"/);
assert.match(tasks, /id="multimediaTaskInitialLimit"[^>]+value="20"[^>]+readonly/);
assert.match(tasks, /id="multimediaTaskDownloadMedia"[^>]+type="checkbox"[^>]+checked/);
assert.match(tasks, /id="createMultimediaTaskButton"/);
assert.match(tasks, /id="multimediaTaskList"/);
assert.match(tasks, /公开 TG|公开 Telegram/);

assert.match(candidates, /id="multimediaCandidateList"/);
assert.match(candidates, /id="multimediaCandidateMediaFilter"/);
assert.match(candidates, /value="all"[^>]*>全部/);
assert.match(candidates, /value="image"[^>]*>含图片/);
assert.match(candidates, /value="video"[^>]*>含视频/);
assert.match(candidates, /value="text"[^>]*>纯文本/);
assert.match(candidates, /id="multimediaCandidateMediaStats"/);
assert.doesNotMatch(candidates, /只读/);
assert.match(app, /MULTIMEDIA_CANDIDATE_LIMIT\s*=\s*50/);
assert.match(candidates, /批量通过/);

for (const id of ["multimediaTaskForm", "multimediaTaskTitle", "multimediaTaskChannel", "multimediaTaskInitialLimit", "multimediaTaskDownloadMedia", "createMultimediaTaskButton", "multimediaTaskList", "multimediaCandidateMediaFilter", "multimediaCandidateMediaStats", "multimediaCandidateList"]) {
  assert.match(app, new RegExp(`${id}:\\s*document\\.querySelector\\(\\"#${id}\\"\\)`), `app missing ${id}`);
}
assert.match(app, /async function loadMultimediaTasks\s*\(/);
assert.match(app, /async function loadMultimediaCandidates\s*\(/);
assert.match(app, /async function createMultimediaTask\s*\(/);
assert.match(app, /async function checkMultimediaTask\s*\(/);
assert.match(app, /\/api\/multimedia-tasks/);
assert.match(app, /\/api\/multimedia-candidates/);
assert.match(app, /\/check`/);
assert.match(app, /added[\s\S]{0,180}skipped[\s\S]{0,180}failedMedia/);
assert.match(app, /multimediaTaskList\?\.addEventListener\(\s*"click"/, "task checks must use event delegation");
assert.match(app, /loading="lazy"/, "candidate media must lazy load");
assert.match(app, /\/api\/multimedia-candidates\/.*\/media\//, "preview must use controlled local media endpoint");
assert.doesNotMatch(app.match(/function multimediaMediaItem[\s\S]*?\n}/)?.[0] || "", /media\.originalUrl/, "preview must never use temporary remote media URL");
assert.match(app, /escapeHtml\(content\.text/, "candidate text must be HTML escaped");
assert.match(app, /\.slice\(0,\s*MULTIMEDIA_CANDIDATE_LIMIT\)/);
assert.match(app, /MULTIMEDIA_CANDIDATE_LIMIT\s*=\s*50/);
assert.match(app, /reviewStatus\s*===\s*"pending"/);
assert.match(app, /multimediaCandidateMediaFilter\?\.addEventListener\(\s*"change"/, "media filtering must use a change listener");
assert.match(app, /sha256[\s\S]{0,160}sourceUrlHash[\s\S]{0,160}relativePath/, "persisted duplicate media must be defensively deduplicated");
const mediaRenderer = app.match(/function multimediaMediaItem[\s\S]*?\n}/)?.[0] || "";
assert.match(mediaRenderer, /<video[^>]+controls/);
assert.match(mediaRenderer, /playsinline/);
assert.match(mediaRenderer, /preload="metadata"/);
assert.doesNotMatch(mediaRenderer, /autoplay/);
assert.match(mediaRenderer, /formatMediaBytes|文件大小/);
assert.match(mediaRenderer, /multimedia-video-badge/);
assert.match(app, /MULTIMEDIA PIPELINE/);
assert.doesNotMatch(app.match(/function updateTopbarContext[\s\S]*?\n}/)?.[0] || "", /multimediaModules[\s\S]*(图片图床|URL预检)/);
assert.match(styles, /\.multimedia-task-form/);
assert.match(styles, /\.multimedia-candidate-card/);
assert.match(styles, /\.multimedia-candidate-filter/);
assert.match(styles, /\.multimedia-video-badge/);
assert.ok(version("styles.css") >= 86, "styles version must be bumped");
assert.ok(version("app.js") >= 85, "app version must be bumped");

console.log("PASS: Telegram public multimedia task and readonly candidate UI contract");
