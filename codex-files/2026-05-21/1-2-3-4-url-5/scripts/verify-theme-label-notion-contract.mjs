import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const server = readFileSync(join(root, 'server.js'), 'utf8');
const indexHtml = readFileSync(join(root, 'public/index.html'), 'utf8');
const appJs = readFileSync(join(root, 'public/app.js'), 'utf8');
const labelGroupConfig = JSON.parse(readFileSync(join(root, 'data/label-groups.json'), 'utf8'));

function requireSource(pattern, message) {
  assert.match(server, pattern, message);
}

function requirePackageField(fieldName) {
  assert.ok(
    themeConfig.themePackages.some((pack) => Object.prototype.hasOwnProperty.call(pack, fieldName)),
    `data/theme-packages.json should persist ${fieldName}`
  );
}

// Independent label-group schema contract: taxonomy is persisted separately from crawl theme packages.
for (const field of ['primaryLabel', 'secondaryLabel', 'tertiaryLabels']) {
  requireSource(new RegExp(`\\b${field}\\b`), `server.js should handle label group ${field}`);
  assert.ok(labelGroupConfig.labelGroups.some((group) => Object.prototype.hasOwnProperty.call(group, field)), `label-groups.json should persist ${field}`);
}
requireSource(/LABEL_GROUPS_FILE/, 'server should persist label groups separately');
requireSource(/resolveLabelGroupSnapshot/, 'server should resolve frozen label snapshots');

// Frontend contract: operators edit taxonomy in the label-group UI; theme packages only reference a default group.
assert.match(indexHtml, /id="labelGroupEditor"/, 'taxonomy page should expose the label group editor');
assert.match(indexHtml, /name="labelGroupPrimaryLabel"/, 'label group editor should expose 一级标签 input');
assert.match(indexHtml, /name="labelGroupSecondaryLabel"/, 'label group editor should expose 二级标签 input');
assert.match(indexHtml, /name="labelGroupTertiaryLabels"/, 'label group editor should expose 三级标签 textarea');
assert.match(indexHtml, /name="themePackageDefaultLabelGroupId"/, 'theme packages should reference a default label group');
assert.doesNotMatch(indexHtml, /name="themePackagePrimaryLabel"/, 'theme packages must not define primary taxonomy labels in the UI');
assert.match(appJs, /saveLabelGroup/, 'frontend should save independent label groups');
assert.match(appJs, /defaultLabelGroupId/, 'theme package save payload should include a default label-group reference');

const vpnGambling = labelGroupConfig.labelGroups.find((group) =>
  /VPN|翻墙/.test((group.tertiaryLabels || []).join(' ')) && /赌博|博彩/.test((group.tertiaryLabels || []).join(' '))
);
assert.ok(vpnGambling, 'VPN / 赌博推广标签组 should exist');
assert.notEqual(vpnGambling.primaryLabel, '黑样本', 'primaryLabel should be business taxonomy, not sample type 黑样本');
assert.match(String(vpnGambling.primaryLabel || ''), /违禁|推广|引流|色情|赌博|安全|一级/, 'VPN/Gambling label group primaryLabel should be a business top-level taxonomy');
assert.ok(String(vpnGambling.secondaryLabel || '').includes('推广') || String(vpnGambling.secondaryLabel || '').includes('引流'), 'VPN/Gambling label group should have secondaryLabel for promotion/traffic');
assert.ok(Array.isArray(vpnGambling.tertiaryLabels), 'VPN/Gambling tertiaryLabels should be an array');
assert.ok(vpnGambling.tertiaryLabels.some((item) => /VPN|翻墙/.test(item)), 'tertiaryLabels should include VPN/翻墙 label');
assert.ok(vpnGambling.tertiaryLabels.some((item) => /赌博|博彩/.test(item)), 'tertiaryLabels should include 赌博/博彩 label');

// Candidate metadata contract: labels are frozen onto candidates/exports instead of re-derived only at read time.
requireSource(/function\s+themePackageLabelsForCandidate\s*\(/, 'server.js should expose a helper that resolves/falls back theme package labels');
requireSource(/candidate\.themePackagePrimaryLabel\s*=|themePackagePrimaryLabel:/, 'review/metadata path should persist themePackagePrimaryLabel on candidates');
requireSource(/candidate\.themePackageSecondaryLabel\s*=|themePackageSecondaryLabel:/, 'review/metadata path should persist themePackageSecondaryLabel on candidates');
requireSource(/candidate\.themePackageTertiaryLabels\s*=|themePackageTertiaryLabels:/, 'review/metadata path should persist themePackageTertiaryLabels on candidates');
requireSource(/primary_label/, 'poison/detection export should include primary_label');
requireSource(/secondary_label/, 'poison/detection export should include secondary_label');
requireSource(/tertiary_labels/, 'poison/detection export should include tertiary_labels');

// Notion contract: local payload and optional API properties carry the taxonomy fields.
requireSource(/function\s+notionPropertyValue\s*\(/, 'server.js should map values based on Notion property type');
requireSource(/themePackagePrimaryLabel/, 'Notion payload should include themePackagePrimaryLabel');
requireSource(/一级标签/, 'Notion properties should map 一级标签');
requireSource(/二级标签/, 'Notion properties should map 二级标签');
requireSource(/三级标签/, 'Notion properties should map 三级标签');
requireSource(/const\s+taggedCandidates\s*=\s*markDuplicateSamples\(transferred\.map\(\(candidate\)\s*=>\s*applyBlackSampleMetadata/, 'pipeline should freeze labels before Notion payload/write and task candidate persistence');
requireSource(/writeNotionPayload\(task,\s*run,\s*taggedCandidates\)/, 'Notion writer should receive label-frozen candidates');

console.log('theme label + Notion contract OK');
