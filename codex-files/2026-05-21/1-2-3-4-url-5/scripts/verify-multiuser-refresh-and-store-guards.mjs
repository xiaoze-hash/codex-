import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

function assertIncludes(source, needle, label) {
  assert.ok(source.includes(needle), `${label}: missing ${needle}`);
}

function assertMatches(source, regex, label) {
  assert.ok(regex.test(source), `${label}: missing ${regex}`);
}

// Backend: all JSON task/text mutations must go through fresh-load mutation queues.
assertIncludes(server, 'let storeMutationQueue = Promise.resolve();', 'backend task mutation queue');
assertIncludes(server, 'async function mutateStore(mutator)', 'backend mutateStore helper');
assertIncludes(server, 'const latestStore = await loadStore();', 'backend mutateStore loads latest tasks.json inside queue');
assertIncludes(server, 'let textTasksMutationQueue = Promise.resolve();', 'backend text task mutation queue');
assertIncludes(server, 'async function mutateTextTasksStore(mutator)', 'backend mutateTextTasksStore helper');
assertIncludes(server, 'let textSamplesMutationQueue = Promise.resolve();', 'backend text sample mutation queue');
assertIncludes(server, 'async function mutateTextSamplesStore(mutator)', 'backend mutateTextSamplesStore helper');
assertMatches(server, /POST" && pathname === "\/api\/tasks"[\s\S]{0,900}mutateStore\(/, 'POST /api/tasks is queued');
assertMatches(server, /POST" && pathname === "\/api\/text-tasks"[\s\S]{0,900}mutateTextTasksStore\(/, 'POST /api/text-tasks is queued');
assertMatches(server, /textReviewMatch\)[\s\S]{0,1200}mutateTextTasksStore\(/, 'text candidate review is queued');
assertMatches(server, /async function reviewTextCandidate[\s\S]{0,1400}mutateTextSamplesStore\(/, 'text sample approval is queued');
assertMatches(server, /POST" && action === "review"[\s\S]{0,2600}mutateStore\(/, 'image review is queued');
assertMatches(server, /DELETE" && !action[\s\S]{0,1400}mutateStore\(/, 'task delete is queued');
assertMatches(server, /PATCH" && !action[\s\S]{0,1000}mutateStore\(/, 'task patch is queued');
assertMatches(server, /POST" && action === "run"[\s\S]{0,1000}mutateStore\(/, 'task run is queued');

// Frontend: multi-user pages should poll lightly and avoid hard-refreshing while editing/reviewing.
assertIncludes(app, 'const MULTIUSER_SYNC_INTERVAL_MS', 'frontend multi-user sync interval');
assertIncludes(app, 'function hasActiveLocalEditsOrSelection()', 'frontend dirty/selection guard');
assertIncludes(app, 'async function refreshSharedStateFromServer(options = {})', 'frontend shared refresh helper');
assertIncludes(app, 'function startMultiUserAutoRefresh()', 'frontend auto-refresh starter');
assertMatches(app, /setInterval\(\(\) => \{[\s\S]{0,500}refreshSharedStateFromServer/, 'frontend periodic shared refresh');
assertMatches(app, /document\.addEventListener\("visibilitychange"[\s\S]{0,500}refreshSharedStateFromServer/, 'frontend refreshes when tab becomes visible');
assertMatches(app, /if \(hasActiveLocalEditsOrSelection\(\)[\s\S]{0,1500}showToast\("后台数据已有更新/, 'frontend warns instead of overwriting active operator state');
assertMatches(app, /async function init\(\)[\s\S]{0,1200}startMultiUserAutoRefresh\(\)/, 'init starts multi-user auto refresh');

// Cache bust so other online users receive the new app.js.
assertMatches(html, /\/app\.js\?v=(6[1-9]|[7-9]\d|\d{3,})/, 'index.html app.js cache version bumped');

console.log('multiuser refresh + store guard contract OK');
