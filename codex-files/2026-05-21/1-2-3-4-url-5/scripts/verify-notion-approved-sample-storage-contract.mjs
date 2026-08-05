import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const server = readFileSync(join(root, 'server.js'), 'utf8');

function requireSource(pattern, message) {
  assert.match(server, pattern, message);
}

function rejectSource(pattern, message) {
  assert.doesNotMatch(server, pattern, message);
}

// Notion should be a sample-storage sink, not a run/task report sink.
requireSource(/function\s+buildNotionApprovedSampleProperties\s*\(/, 'server should build Notion properties for each approved sample');
requireSource(/["']入库图片URL["']|["']图片URL["']/, 'Notion properties should include the approved image URL field');
requireSource(/["']一级标签["']/, 'Notion properties should map 一级标签');
requireSource(/["']二级标签["']/, 'Notion properties should map 二级标签');
requireSource(/["']三级标签["']/, 'Notion properties should map 三级标签');

// Image preview should be available through page content, while DB properties stay URL + labels.
requireSource(/function\s+notionImageBlock\s*\(/, 'Notion page body should include an external image block for preview');
requireSource(/type:\s*["']image["']/, 'Notion page body should use an image block');
requireSource(/external:\s*\{\s*url/, 'Notion image block should use the approved external URL');

// Approval is the trigger: only入库/approved samples should be written to Notion.
requireSource(/writeNotionApprovedSamples\(task,\s*targets/, 'review approval path should write approved samples to Notion');
requireSource(/body\.reviewStatus\s*===\s*["']approved["'][\s\S]{0,600}writeNotionApprovedSamples\(task,\s*targets/, 'Notion sample write should be gated by approved reviewStatus');

// The strict downstream Notion property schema should not write task/report/template fields.
const mappedBlock = server.match(/function\s+buildNotionApprovedSampleProperties\s*\([\s\S]*?\n\}/)?.[0] || '';
assert.ok(mappedBlock, 'buildNotionApprovedSampleProperties block should be present');
for (const forbidden of ['主题包', '主题包ID', '样本类型', '类目', '任务ID', '运行ID', '可入库数量']) {
  assert.ok(!mappedBlock.includes(forbidden), `Notion approved-sample properties should not write ${forbidden}`);
}

// Pre-review run payloads may stay local backups, but should not create Notion database pages.
rejectSource(/writeNotionPayload[\s\S]{0,1200}notionFetch\(["']\/pages["']/, 'pre-review run payload writer should not create Notion pages');

console.log('Notion approved sample storage contract OK');
