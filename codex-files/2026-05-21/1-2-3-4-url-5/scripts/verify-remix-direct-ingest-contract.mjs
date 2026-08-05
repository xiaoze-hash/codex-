import assert from "node:assert/strict";
import fs from "node:fs";

const server = fs.readFileSync("server.js", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");

assert.match(html, /id="remixDirectIngestCheckbox"/, "二创图片面板应提供直接入库开关");
assert.match(html, /二创[\s\S]*直接入库[\s\S]*审核结果[\s\S]*一级标签[\s\S]*二级标签[\s\S]*三级标签/, "二创直接入库说明应明确字段顺序：审核结果、一级标签、二级标签、三级标签");
assert.match(html, /id="remixPrimaryLabel"[\s\S]*id="remixSecondaryLabel"[\s\S]*id="remixTertiaryLabels"/, "二创面板应直接显示可编辑的一/二/三级标签，不应藏在图片采集任务表单里");
assert.match(html, /app\.js\?v=43/, "HTML should keep app.js cache query bumped after remix label frontend changes");

assert.match(app, /remixDirectIngestCheckbox:\s*document\.querySelector\("#remixDirectIngestCheckbox"\)/, "app should bind remixDirectIngestCheckbox");
assert.match(app, /remixPrimaryLabel:\s*document\.querySelector\("#remixPrimaryLabel"\)/, "app should bind remixPrimaryLabel");
assert.match(app, /function\s+syncRemixLabelsFromCurrentTheme\s*\(/, "app should sync remix label fields from the current theme package");
assert.match(app, /function\s+remixLabelsFromInputs\s*\(/, "app should read remix label overrides from the visible remix panel fields");
assert.match(app, /remixDirectIngest:\s*Boolean\(els\.remixDirectIngestCheckbox\?\.checked\)/, "createImageRemixTask should submit remixDirectIngest flag");
assert.match(app, /primaryLabel:\s*remixLabels\.primaryLabel[\s\S]*secondaryLabel:\s*remixLabels\.secondaryLabel[\s\S]*tertiaryLabels:\s*remixLabels\.tertiaryLabels/, "createImageRemixTask should submit visible remix labels");
assert.match(app, /二创任务已创建[\s\S]*直接入库/, "frontend toast/copy should surface direct-ingest mode for remix tasks");
assert.match(app, /if\s*\(remixDirectIngest\)\s*{[\s\S]*pollTaskUntilRunSettles\(payload\.task\.id,\s*payload\.task\)[\s\S]*loadRemoteState\(\)[\s\S]*loadPoisonDataset\(\)/, "frontend direct-ingest mode should poll completion and refresh URL/dataset views");
assert.match(app, /审核结果[\s\S]*一级[\s\S]*二级[\s\S]*三级/, "frontend should include sample-library order copy for remix direct-ingest records");

assert.match(server, /remixDirectIngest:\s*normalizeBoolean\(/, "server should persist remixDirectIngest on task requirement");
assert.match(server, /themePackagePrimaryLabel:\s*String\(input\.themePackagePrimaryLabel \|\| input\.primaryLabel/, "server should persist remix label fields in normalized requirements");
assert.match(server, /primaryLabel:\s*requirement\.primaryLabel \|\| requirement\.themePackagePrimaryLabel[\s\S]*tertiaryLabels:\s*requirement\.tertiaryLabels \|\| requirement\.themePackageTertiaryLabels/, "remix direct ingest should prefer submitted visible labels over theme defaults");
assert.match(server, /if\s*\(requirement\.remixDirectIngest\)/, "remix pipeline should branch into direct-ingest mode");
assert.match(server, /const\s+approvedPrefix\s*=\s*`approved\/manual-remix\//, "remix direct-ingest should use an approved/manual-remix prefix");
assert.match(server, /approveDirectCandidate\(req,\s*task,\s*tagged,\s*approvedPrefix\)/, "remix direct-ingest should approve generated images with the manual-remix prefix");
assert.match(server, /imageHostUploadRecordFromCandidate\(candidate,\s*task\)/, "remix direct-ingest should build URL records using sample-library field order helper");
assert.match(server, /review_result:\s*"不通过"[\s\S]*primary_label:[\s\S]*secondary_label:[\s\S]*tertiary_labels:/, "returned remix/image-host records should keep sample-library order: review_result, primary_label, secondary_label, tertiary_labels");
assert.match(server, /writeApprovedImagesIndex\(store,\s*req\)/, "remix direct-ingest completion should refresh approved-images/sample-library indexes");
assert.match(server, /imageHostUploads/, "remix direct-ingest should persist generated URL rows for copy-all URL workflows");
assert.match(server, /二创直接入库：跳过主判\/复核模型/, "run step copy should make the remix direct-ingest boundary explicit");

console.log("remix direct-ingest contract OK");
