#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const dataDir = new URL("../data/", import.meta.url);
const targetIds = new Set();
const oldSnapshot = {
  id: "label_14b601f7907d",
  name: "色情一级 / 色情擦边 / 色情擦边",
  primaryLabel: "色情一级",
  secondaryLabel: "色情擦边",
  tertiaryLabels: ["色情擦边"]
};
const newSnapshot = {
  id: "label_4d1fe7038d53",
  name: "未成年二级 / 未成年人违规行为 / 高危展示",
  primaryLabel: "未成年二级",
  secondaryLabel: "未成年人违规行为",
  tertiaryLabels: ["高危展示"]
};
const files = ["tasks.json", "approved-images.json", "state.json"];
const resolved = Object.fromEntries(files.map((name) => [name, path.join(dataDir.pathname, name)]));
const backupDir = path.join(dataDir.pathname, "backups", "label-repair-20260803");
fs.mkdirSync(backupDir, { recursive: true });
for (const name of files) fs.copyFileSync(resolved[name], path.join(backupDir, name));

const tasks = JSON.parse(fs.readFileSync(resolved["tasks.json"], "utf8"));
for (const task of tasks.tasks || []) {
  if (task.type === "direct_ingest" && String(task.id || "").startsWith("direct_task_20260803") && /^本地图片转图床 URL 直接入库 第[1-5]\/5批$/.test(task.title || "")) targetIds.add(task.id);
}
if (targetIds.size !== 5) throw new Error(`expected 5 target tasks, found ${targetIds.size}`);

function repair(value, taskId = "") {
  if (Array.isArray(value)) return value.map((item) => repair(item, taskId));
  if (!value || typeof value !== "object") return value;
  const currentTaskId = value.taskId || value.id && targetIds.has(value.id) ? (value.taskId || value.id) : taskId;
  const inScope = targetIds.has(currentTaskId);
  const out = {};
  for (const [key, child] of Object.entries(value)) out[key] = repair(child, currentTaskId);
  if (!inScope) return out;
  if (out.labelGroupId === oldSnapshot.id || Object.hasOwn(out, "labelSnapshot")) out.labelGroupId = newSnapshot.id;
  if (Object.hasOwn(out, "labelSnapshot")) out.labelSnapshot = structuredClone(newSnapshot);
  for (const key of ["primaryLabel", "themePackagePrimaryLabel"]) if (Object.hasOwn(out, key) && out[key] === oldSnapshot.primaryLabel) out[key] = newSnapshot.primaryLabel;
  for (const key of ["secondaryLabel", "themePackageSecondaryLabel", "category"]) if (Object.hasOwn(out, key) && out[key] === oldSnapshot.secondaryLabel) out[key] = newSnapshot.secondaryLabel;
  if (Object.hasOwn(out, "tertiaryLabels") && JSON.stringify(out.tertiaryLabels) === JSON.stringify(oldSnapshot.tertiaryLabels)) out.tertiaryLabels = [...newSnapshot.tertiaryLabels];
  if (Object.hasOwn(out, "themePackageTertiaryLabels") && JSON.stringify(out.themePackageTertiaryLabels) === JSON.stringify(oldSnapshot.tertiaryLabels)) out.themePackageTertiaryLabels = [...newSnapshot.tertiaryLabels];
  if (Object.hasOwn(out, "labelRepair")) out.labelRepair = { from: oldSnapshot, to: newSnapshot, reason: "操作员表单选择与主题包默认标签错配", repairedAt: new Date().toISOString() };
  return out;
}

for (const name of files) {
  const file = JSON.parse(fs.readFileSync(resolved[name], "utf8"));
  const repaired = repair(file);
  fs.writeFileSync(resolved[name], `${JSON.stringify(repaired, null, 2)}\n`);
}
console.log(JSON.stringify({ targetTasks: [...targetIds], backupDir }, null, 2));
