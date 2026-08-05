import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const app = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
const groupsPath = path.join(root, "data/label-groups.json");

assert.match(server, /LABEL_GROUPS_FILE\s*=\s*path\.join\(DATA_DIR,\s*["']label-groups\.json["']\)/, "独立标签组必须有自己的持久化文件");
assert.match(server, /async function loadLabelGroupsConfig\s*\(/, "必须提供标签组加载器");
assert.match(server, /async function resolveLabelGroupSnapshot\s*\(/, "必须通过标签组解析分类快照");
assert.match(server, /pathname\s*===\s*["']\/api\/label-groups["']/, "必须提供标签组集合 API");
assert.match(server, /pathname\.startsWith\(["']\/api\/label-groups\/["']\)/, "必须提供标签组单项 CRUD API");
assert.match(server, /labelGroupId/, "任务和样本链路必须携带 labelGroupId");
assert.match(server, /labelSnapshot/, "任务必须冻结通用标签快照");

assert.ok(fs.existsSync(groupsPath), "必须创建 data/label-groups.json");
const groups = JSON.parse(fs.readFileSync(groupsPath, "utf8"));
assert.ok(Array.isArray(groups.labelGroups) && groups.labelGroups.length > 0, "初始标签组必须由现有主题包标签迁移生成");
for (const group of groups.labelGroups) {
  assert.ok(group.id && group.name && group.primaryLabel && group.secondaryLabel, "标签组必须具有稳定 ID、名称及一级/二级标签");
  assert.ok(Array.isArray(group.tertiaryLabels) && group.tertiaryLabels.length, "标签组必须具有三级标签");
}

const themePackages = JSON.parse(fs.readFileSync(path.join(root, "data/theme-packages.json"), "utf8")).themePackages;
const groupById = new Map(groups.labelGroups.map((group) => [group.id, group]));
for (const pack of themePackages) {
  assert.ok(pack.defaultLabelGroupId, `主题包 ${pack.id} 必须迁移 defaultLabelGroupId`);
  const group = groupById.get(pack.defaultLabelGroupId);
  assert.ok(group?.enabled !== false, `主题包 ${pack.id} 必须绑定真实启用标签组`);
  assert.equal(group.primaryLabel, pack.primaryLabel, `主题包 ${pack.id} 默认标签组一级标签应匹配旧路径`);
  assert.equal(group.secondaryLabel, pack.secondaryLabel, `主题包 ${pack.id} 默认标签组二级标签应匹配旧路径`);
  assert.deepEqual(group.tertiaryLabels, pack.tertiaryLabels, `主题包 ${pack.id} 默认标签组三级标签应匹配旧路径`);
}

assert.match(server, /const labelGroupId = String\(body\.labelGroupId \|\| ""\)\.trim\(\);\s*if \(!labelGroupId\) throw httpError\(400, "labelGroupId is required\."\);/, "短文本 POST 必须显式要求 labelGroupId");
assert.match(server, /labelGroupId is required for historical URL import/, "历史 URL 导入必须显式要求 labelGroupId");
assert.match(server, /labelGroupId or a theme package defaultLabelGroupId is required/, "direct ingest 必须来自真实标签组或主题包默认标签组");
assert.match(server, /let labelGroupsMutationQueue = Promise\.resolve\(\)/, "标签组 CRUD 必须使用串行 mutation queue");
assert.match(server, /async function mutateLabelGroupsConfig\s*\(/, "标签组 CRUD 必须封装串行 mutation");
assert.match(server, /labelSnapshot: structuredClone\(labelSnapshot\)/, "新图片任务根级必须冻结标签快照");

assert.match(html, /id=["']labelGroupEditor["']/, "标签体系页必须提供标签组编辑器");
assert.match(html, /id=["']newLabelGroupButton["']/, "标签体系页必须允许新增标签组");
assert.match(html, /id=["']textTaskLabelGroup["']/, "短文本任务必须独立选择标签组");
assert.match(html, /class=["'][^"']*historicalImportLabelGroup/, "历史 URL 入库必须独立选择标签组");
assert.doesNotMatch(html, /name=["']themePackagePrimaryLabel["']/, "主题包编辑器不应继续编辑一级标签定义");
assert.doesNotMatch(html, /name=["']themePackageSecondaryLabel["']/, "主题包编辑器不应继续编辑二级标签定义");
assert.doesNotMatch(html, /name=["']themePackageTertiaryLabels["']/, "主题包编辑器不应继续编辑三级标签定义");
assert.match(html, /name=["']themePackageDefaultLabelGroupId["']/, "主题包只能引用默认标签组");

assert.match(app, /async function loadLabelGroups\s*\(/, "前端必须加载独立标签组");
assert.match(app, /function renderLabelGroupOptions\s*\(/, "前端必须统一渲染标签组选项");
assert.match(app, /labelGroupId/, "前端入库请求必须提交 labelGroupId");
assert.match(app, /historicalImportLabelGroup/, "历史 URL 前端不得再依赖主题包分类");

console.log("PASS label groups are independent from crawl theme packages");
