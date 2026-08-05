import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const server = await readFile(path.join(root, "server.js"), "utf8");
const app = await readFile(path.join(root, "public", "app.js"), "utf8");
const html = await readFile(path.join(root, "public", "index.html"), "utf8");

assert.match(server, /PATCH"\s*&&\s*pathname === "\/api\/approved-images\/labels"/, "server should expose PATCH /api/approved-images/labels");
assert.match(server, /async function\s+updateApprovedImageLabels\s*\(/, "server should update labels on approved image candidates through an async helper");
assert.match(server, /writeApprovedImagesIndex\(latestStore,\s*req\)/, "label edits should refresh approved-images index");
assert.match(server, /themePackagePrimaryLabel[\s\S]*themePackageSecondaryLabel[\s\S]*themePackageTertiaryLabels/, "label edit should persist primary/secondary/tertiary labels from label groups");
assert.match(server, /featureTags[\s\S]*isSynthetic[\s\S]*syntheticType/, "label edit should preserve/edit synthetic metadata too");

assert.match(html, /id="sampleLabelEditPanel"/, "unified sample library should include a label edit panel");
assert.match(html, /id="sampleEditLabelGroup"/, "label edit panel should expose enabled label group selector");
assert.doesNotMatch(html, /id="sampleEditPrimaryLabel"|id="sampleEditSecondaryLabel"|id="sampleEditTertiaryLabels"/, "label edit panel should not expose free primary/secondary/tertiary inputs");
assert.match(html, /id="sampleEditIsSynthetic"[\s\S]*id="sampleEditSyntheticType"/, "label edit panel should expose synthetic feature controls");

assert.match(app, /sampleLabelEditPanel:\s*document\.querySelector\("#sampleLabelEditPanel"\)/, "frontend should bind sample label edit panel");
assert.match(app, /function\s+openSampleLabelEditor\s*\(/, "frontend should open a sample label editor from a card");
assert.match(app, /function\s+saveSampleLabelEdit\s*\(/, "frontend should save sample label edits");
assert.match(app, /\/api\/approved-images\/labels/, "frontend should PATCH the approved image label edit endpoint");
assert.match(app, /data-edit-sample-label/, "sample cards should expose an edit-label action");

const tempDir = await mkdtemp(path.join(tmpdir(), "sample-label-edit-"));
const appRoot = path.join(tempDir, "app");
const port = 23877 + Math.floor(Math.random() * 1000);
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
  await writeFile(path.join(dataDir, "tasks.json"), `${JSON.stringify({ tasks: [{
    id: "task_label_edit",
    title: "label edit fixture",
    status: "done",
    requirement: { topic: "label edit", themePackage: "adult-edge", sampleType: "black" },
    candidates: [{
      id: "img_edit_me",
      title: "editable sample",
      source: "manual",
      sourcePage: "https://source.example/edit",
      originalUrl: "https://source.example/edit.jpg",
      normalizedUrl: "https://source.example/edit.jpg",
      pipelineStatus: "ready",
      reviewStatus: "approved",
      hash: "editmehash",
      storageKey: "approved/aa/bb/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg",
      storageProvider: "r2",
      accessMode: "public",
      publicReadUrl: "https://img.bbetbw.com/approved/aa/bb/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg",
      readUrl: "https://img.bbetbw.com/approved/aa/bb/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg",
      transferUrl: "https://img.bbetbw.com/approved/aa/bb/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg",
      contentType: "image/jpeg",
      themePackagePrimaryLabel: "旧一级",
      themePackageSecondaryLabel: "旧二级",
      themePackageTertiaryLabels: ["旧三级"],
      isSynthetic: false,
      featureTags: ["人工复核"],
      syntheticType: "",
      reviewedAt: now
    }],
    runs: [],
    createdAt: now,
    updatedAt: now
  }] }, null, 2)}\n`);

  proc = spawn(process.execPath, [path.join(appRoot, "server.js")], {
    cwd: appRoot,
    env: { ...process.env, PORT: String(port), STORAGE_PROVIDER: "r2", R2_PUBLIC_BASE_URL: "https://img.bbetbw.com", PUBLIC_READ_BASE_URL: "https://img.bbetbw.com", ACCESS_TOKEN: "" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let ready = false;
  for (let i = 0; i < 80; i += 1) {
    if (proc.exitCode !== null) throw new Error(`server exited early ${proc.exitCode}`);
    try { const health = await requestJson("/healthz"); if (health.ok) { ready = true; break; } } catch { await wait(100); }
  }
  assert.equal(ready, true, "server should become ready");

  const edited = await requestJson("/api/approved-images/labels", {
    method: "PATCH",
    body: JSON.stringify({
      taskId: "task_label_edit",
      candidateId: "img_edit_me",
      labelGroupId: targetGroup.id,
      isSynthetic: true,
      syntheticType: "截图/凭证伪造"
    })
  });
  assert.equal(edited.image.labelGroupId, targetGroup.id);
  assert.equal(edited.image.labelSnapshot.id, targetGroup.id);
  assert.equal(edited.image.themePackagePrimaryLabel, targetGroup.primaryLabel);
  assert.equal(edited.image.themePackageSecondaryLabel, targetGroup.secondaryLabel);
  assert.deepEqual(edited.image.themePackageTertiaryLabels, targetGroup.tertiaryLabels);
  assert.equal(edited.image.isSynthetic, true);
  assert.equal(edited.image.syntheticType, "截图/凭证伪造");
  assert.deepEqual(edited.image.featureTags, ["人工复核", "合成类"], "synthetic enable should append the synthetic tag without dropping other feature tags");

  const cancelled = await requestJson("/api/approved-images/labels", {
    method: "PATCH",
    body: JSON.stringify({
      taskId: "task_label_edit",
      candidateId: "img_edit_me",
      labelGroupId: targetGroup.id,
      isSynthetic: false,
      syntheticType: ""
    })
  });
  assert.equal(cancelled.image.isSynthetic, false, "explicit synthetic cancellation should keep image sample non-synthetic");
  assert.equal(cancelled.image.syntheticType, "", "explicit synthetic cancellation should clear image syntheticType");
  assert.deepEqual(cancelled.image.featureTags, ["人工复核"], "synthetic cancellation should only remove 合成类 and preserve other feature tags");

  await assert.rejects(
    requestJson("/api/approved-images/labels", {
      method: "PATCH",
      body: JSON.stringify({ taskId: "task_label_edit", candidateId: "img_edit_me", primaryLabel: "自由一级" })
    }),
    /labelGroupId is required/,
    "approved image label edit should reject free-label-only requests"
  );

  const approved = await requestJson("/api/approved-images");
  assert.equal(approved.images[0].labelGroupId, targetGroup.id, "approved library should expose edited label group id");
  assert.equal(approved.images[0].themePackagePrimaryLabel, targetGroup.primaryLabel, "approved library should reflect edited label");
  assert.equal(approved.images[0].isSynthetic, false, "approved library should reflect cancelled image synthetic flag");
  assert.equal(approved.images[0].syntheticType, "", "approved library should reflect cancelled image synthetic type");
  assert.deepEqual(approved.images[0].featureTags, ["人工复核"], "approved library should preserve non-synthetic feature tags after cancellation");
  const poison = await requestJson("/api/poison-test-urls?format=json");
  assert.equal(poison.records[0].primary_label, targetGroup.primaryLabel, "full export should reflect edited label");
  assert.equal(poison.records[0].synthetic_type, "", "full export should reflect cancelled synthetic type");

  console.log("OK sample label edit contract verified");
} finally {
  if (proc && proc.exitCode === null) proc.kill("SIGTERM");
  await rm(tempDir, { recursive: true, force: true });
}
