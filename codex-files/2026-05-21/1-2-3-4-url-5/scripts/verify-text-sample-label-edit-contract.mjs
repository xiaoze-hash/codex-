import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const server = await readFile(path.join(root, "server.js"), "utf8");
const app = await readFile(path.join(root, "public", "app.js"), "utf8");
const html = await readFile(path.join(root, "public", "index.html"), "utf8");

assert.match(server, /PATCH"\s*&&\s*pathname === "\/api\/text-samples\/labels"/, "server should expose PATCH /api/text-samples/labels");
assert.match(server, /async function\s+updateTextSampleLabels\s*\(/, "server should update approved text sample labels through an async helper");
assert.match(server, /mutateTextSamplesStore[\s\S]*updateTextSampleLabels/, "text sample label edits should persist through text sample mutation queue");
assert.match(server, /normalizeTextSample[\s\S]*featureTags[\s\S]*isSynthetic[\s\S]*syntheticType/, "text samples should preserve synthetic metadata fields");
assert.match(server, /sample\.reviewStatus !== "approved"[\s\S]*Only approved text samples can be edited/, "text sample label edits should be gated to approved samples");

assert.match(html, /id="textSampleLabelEditPanel"/, "short-text sample library should include a label edit panel");
assert.match(html, /id="textSampleEditLabelGroup"/, "text label edit panel should expose enabled label group selector");
assert.doesNotMatch(html, /id="textSampleEditPrimaryLabel"|id="textSampleEditSecondaryLabel"|id="textSampleEditTertiaryLabels"/, "text label edit panel should not expose free primary/secondary/tertiary inputs");
assert.match(html, /id="textSampleEditIsSynthetic"[\s\S]*id="textSampleEditSyntheticType"/, "text label edit panel should expose synthetic feature controls");

assert.match(app, /textSampleLabelEditPanel:\s*document\.querySelector\("#textSampleLabelEditPanel"\)/, "frontend should bind text sample label edit panel");
assert.match(app, /function\s+openTextSampleLabelEditor\s*\(/, "frontend should open a text sample label editor");
assert.match(app, /function\s+saveTextSampleLabelEdit\s*\(/, "frontend should save text sample label edits");
assert.match(app, /\/api\/text-samples\/labels/, "frontend should PATCH the text sample label edit endpoint");
assert.match(app, /data-edit-text-sample-label/, "text sample cards should expose an edit-label action");

const tempDir = await mkdtemp(path.join(tmpdir(), "text-sample-label-edit-"));
const appRoot = path.join(tempDir, "app");
const port = 24877 + Math.floor(Math.random() * 1000);
function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
async function requestJson(pathname, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers || {}) }
  });
  const text = await response.text();
  const payload = text ? JSON.parse(text) : {};
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text}`);
  return payload;
}

let proc;
try {
  await mkdir(appRoot, { recursive: true });
  await copyFile(path.join(root, "server.js"), path.join(appRoot, "server.js"));
  const dataDir = path.join(appRoot, "data");
  await mkdir(dataDir, { recursive: true });
  await copyFile(path.join(root, "data", "label-groups.json"), path.join(dataDir, "label-groups.json"));
  const labelGroupsConfig = JSON.parse(await readFile(path.join(dataDir, "label-groups.json"), "utf8"));
  const enabledGroups = labelGroupsConfig.labelGroups.filter((group) => group.enabled !== false);
  assert.ok(enabledGroups.length >= 1, "fixture should provide at least one enabled label group");
  const targetGroup = enabledGroups[1] || enabledGroups[0];
  const now = new Date().toISOString();
  await writeFile(path.join(dataDir, "tasks.json"), JSON.stringify({ tasks: [] }, null, 2));
  await writeFile(path.join(dataDir, "text-samples.json"), `${JSON.stringify({ generatedAt: now, samples: [{
    id: "txt_edit_me",
    text: "测试短文本样本",
    normalizedText: "测试短文本样本",
    rawTextHash: "rawhash",
    normalizedTextHash: "normhash",
    source: "manual_import",
    sourceDetail: "fixture",
    textType: "评论",
    themePackageId: "adult-edge",
    themePackageLabel: "色情擦边",
    primaryLabel: "旧一级",
    secondaryLabel: "旧二级",
    tertiaryLabels: ["旧三级"],
    reviewStatus: "approved",
    createdAt: now,
    approvedAt: now,
    taskId: "text_task_fixture",
    candidateId: "text_candidate_fixture",
    isSynthetic: false,
    featureTags: ["人工复核"],
    syntheticType: ""
  }, {
    id: "txt_pending_no_edit",
    text: "未入库短文本样本",
    normalizedText: "未入库短文本样本",
    rawTextHash: "rawpending",
    normalizedTextHash: "normpending",
    source: "manual_import",
    sourceDetail: "fixture",
    textType: "评论",
    themePackageId: "adult-edge",
    themePackageLabel: "色情擦边",
    primaryLabel: "旧一级",
    secondaryLabel: "旧二级",
    tertiaryLabels: ["旧三级"],
    reviewStatus: "pending",
    createdAt: now,
    approvedAt: "",
    taskId: "text_task_fixture",
    candidateId: "text_candidate_pending",
    isSynthetic: false,
    featureTags: ["人工复核"],
    syntheticType: ""
  }] }, null, 2)}\n`);

  proc = spawn(process.execPath, [path.join(appRoot, "server.js")], {
    cwd: appRoot,
    env: { ...process.env, PORT: String(port), ACCESS_TOKEN: "" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let ready = false;
  for (let i = 0; i < 80; i += 1) {
    if (proc.exitCode !== null) throw new Error(`server exited early ${proc.exitCode}`);
    try { const health = await requestJson("/healthz"); if (health.ok) { ready = true; break; } } catch { await wait(100); }
  }
  assert.equal(ready, true, "server should become ready");

  const edited = await requestJson("/api/text-samples/labels", {
    method: "PATCH",
    body: JSON.stringify({
      sampleId: "txt_edit_me",
      labelGroupId: targetGroup.id,
      isSynthetic: true,
      syntheticType: "AI生成/二创"
    })
  });
  assert.equal(edited.sample.labelGroupId, targetGroup.id);
  assert.equal(edited.sample.labelSnapshot.id, targetGroup.id);
  assert.equal(edited.sample.primaryLabel, targetGroup.primaryLabel);
  assert.equal(edited.sample.secondaryLabel, targetGroup.secondaryLabel);
  assert.deepEqual(edited.sample.tertiaryLabels, targetGroup.tertiaryLabels);
  assert.equal(edited.sample.isSynthetic, true);
  assert.equal(edited.sample.syntheticType, "AI生成/二创");
  assert.deepEqual(edited.sample.featureTags, ["人工复核", "合成类"], "synthetic enable should append the synthetic tag without dropping other feature tags");

  const cancelled = await requestJson("/api/text-samples/labels", {
    method: "PATCH",
    body: JSON.stringify({
      sampleId: "txt_edit_me",
      labelGroupId: targetGroup.id,
      isSynthetic: false,
      syntheticType: ""
    })
  });
  assert.equal(cancelled.sample.isSynthetic, false, "explicit synthetic cancellation should keep text sample non-synthetic");
  assert.equal(cancelled.sample.syntheticType, "", "explicit synthetic cancellation should clear text syntheticType");
  assert.deepEqual(cancelled.sample.featureTags, ["人工复核"], "synthetic cancellation should only remove 合成类 and preserve other feature tags");

  await assert.rejects(
    requestJson("/api/text-samples/labels", {
      method: "PATCH",
      body: JSON.stringify({ sampleId: "txt_pending_no_edit", labelGroupId: targetGroup.id, isSynthetic: true, syntheticType: "AI生成/二创" })
    }),
    /Only approved text samples can be edited/,
    "text sample label edit should reject non-approved samples"
  );

  await assert.rejects(
    requestJson("/api/text-samples/labels", {
      method: "PATCH",
      body: JSON.stringify({ sampleId: "txt_edit_me", primaryLabel: "自由一级" })
    }),
    /labelGroupId is required/,
    "text sample label edit should reject free-label-only requests"
  );

  const samples = await requestJson("/api/text-samples");
  assert.equal(samples.samples[0].labelGroupId, targetGroup.id, "text sample API should expose edited label group id");
  assert.equal(samples.samples[0].primaryLabel, targetGroup.primaryLabel, "text sample API should reflect edited label");
  assert.equal(samples.samples[0].isSynthetic, false, "text sample API should reflect cancelled synthetic flag");
  assert.equal(samples.samples[0].syntheticType, "", "text sample API should reflect cancelled synthetic type");
  assert.deepEqual(samples.samples[0].featureTags, ["人工复核"], "text sample API should preserve non-synthetic feature tags after cancellation");
  const exported = await requestJson("/api/text-samples/export?format=json");
  assert.equal(exported.records[0].primary_label, targetGroup.primaryLabel, "text export should reflect edited label");

  console.log("OK text sample label edit contract verified");
} finally {
  if (proc && proc.exitCode === null) proc.kill("SIGTERM");
  await rm(tempDir, { recursive: true, force: true });
}
