import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const server = readFileSync(join(root, 'server.js'), 'utf8');
const appJs = readFileSync(join(root, 'public/app.js'), 'utf8');
const indexHtml = readFileSync(join(root, 'public/index.html'), 'utf8');
const labelGroupConfig = JSON.parse(readFileSync(join(root, 'data/label-groups.json'), 'utf8'));

assert.ok(labelGroupConfig.labelGroups.length > 0, 'independent business taxonomy should contain label groups');
for (const group of labelGroupConfig.labelGroups) {
  assert.ok(group.id && group.primaryLabel && group.secondaryLabel, 'each label group should have stable identity and business labels');
  assert.ok(Array.isArray(group.tertiaryLabels) && group.tertiaryLabels.length > 0, `${group.id} should have tertiary labels`);
  assert.doesNotMatch(String(group.primaryLabel), /^[a-z_]+$/, `${group.id} primaryLabel should not be an internal code`);
  assert.notEqual(group.primaryLabel, '黑样本', `${group.id} primaryLabel should remain a business taxonomy label`);
}
assert.match(server, /LABEL_GROUPS_FILE/, 'label-only export taxonomy should be managed independently from crawl theme packages');

assert.match(server, /const\s+POISON_LABEL_ONLY_FIELDS\s*=\s*\[[\s\S]*?"url"[\s\S]*?"review_result"[\s\S]*?"primary_label"[\s\S]*?"secondary_label"[\s\S]*?"tertiary_labels"[\s\S]*?\]/, 'label-only schema should be ordered as URL, review result, primary, secondary, tertiary');
assert.match(server, /const\s+POISON_LABEL_ONLY_CSV_HEADERS\s*=\s*\{[\s\S]*?url:\s*"图片URL"[\s\S]*?review_result:\s*"审核结果"[\s\S]*?primary_label:\s*"一级标签"[\s\S]*?secondary_label:\s*"二级标签"[\s\S]*?tertiary_labels:\s*"三级标签"[\s\S]*?\}/, 'CSV/XLSX label-only headers should be Chinese and ordered as 图片URL/审核结果/一级标签/二级标签/三级标签');
assert.match(server, /review_result:\s*"不通过"/, 'approved sample-library records should export review_result as 不通过');
assert.match(server, /function\s+poisonLabelOnlyRecords\s*\(/, 'server should project poison records to label-only fields');
assert.match(server, /function\s+poisonExportHeaderLabels\s*\(/, 'server should map CSV/XLSX field names to Chinese labels');
assert.match(server, /poisonTestCsv\(exportRecords,\s*fields,\s*poisonExportHeaderLabels\(fields,\s*labelOnly\)/, 'CSV should use Chinese label-only headers while JSON keeps English keys');
assert.match(server, /poisonTestXlsx\(exportRecords,\s*fields,\s*poisonExportHeaderLabels\(fields,\s*labelOnly\)/, 'XLSX should use Chinese label-only headers while JSON keeps English keys');
assert.match(server, /schemas:\s*\[["']full["'],\s*["']label_only["']\]/, 'JSON response should advertise full and label_only schemas');

assert.match(appJs, /poisonDatasetUrl\([^)]*schema\s*=\s*"full"/, 'frontend URL helper should accept a schema argument');
assert.match(appJs, /searchParams\.set\("schema",\s*schema\)/, 'frontend URL helper should append schema param when needed');
assert.match(indexHtml, /poisonLabelOnlyCsvLink/, 'UI should expose a label-only CSV export link');
assert.match(indexHtml, /精简标签CSV|标签CSV/, 'UI should label the external label-only export clearly');

console.log('label-only export + Chinese CSV/XLSX headers + review result contract OK');
