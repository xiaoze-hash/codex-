import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

const resetMatch = app.match(/function resetCandidateWorkspace\(\) \{[\s\S]*?\n\}/);
assert(resetMatch, 'resetCandidateWorkspace function should exist');
assert(!/createImageRemixTaskButton[\s\S]{0,120}addEventListener/.test(resetMatch[0]), 'resetCandidateWorkspace must not bind remix create click handlers repeatedly');

assert(/remixTaskSubmitting:\s*false/.test(app), 'front-end state should include remixTaskSubmitting guard');
assert(/if \(state\.remixTaskSubmitting\)/.test(app), 'createImageRemixTask should short-circuit while a remix submission is in flight');
assert(/state\.remixTaskSubmitting\s*=\s*true/.test(app), 'createImageRemixTask should set submitting guard before POST');
assert(/state\.remixTaskSubmitting\s*=\s*false/.test(app), 'createImageRemixTask should clear submitting guard after POST');

const remixServerMatch = server.match(/async function createImageRemixTask\(body = \{\}\) \{[\s\S]*?\n\}/);
assert(remixServerMatch, 'server createImageRemixTask function should exist');
assert(/safetyModerationEnabled:\s*false/.test(remixServerMatch[0]), 'server remix task normalization should force safety moderation off');
assert(!/safetyModerationEnabled:\s*body\.requirement\?\.safetyModerationEnabled === true/.test(remixServerMatch[0]), 'server remix task must not preserve theme package safety moderation flag');

console.log('OK remix duplicate guards and safety-off contract verified');
