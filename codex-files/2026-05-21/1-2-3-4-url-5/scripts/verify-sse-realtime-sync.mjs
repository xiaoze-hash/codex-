import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

function includes(source, needle, label) {
  assert.ok(source.includes(needle), `${label}: missing ${needle}`);
}
function matches(source, regex, label) {
  assert.ok(regex.test(source), `${label}: missing ${regex}`);
}

// Backend SSE contract: browser clients can subscribe to server-side change events.
includes(server, 'const sseClients = new Set();', 'backend tracks SSE clients');
includes(server, 'function sendSseEvent(res, event, payload = {})', 'backend sends named SSE events');
includes(server, 'function broadcastDataChanged(payload = {})', 'backend broadcasts data changes');
includes(server, 'function handleSseEvents(req, res)', 'backend exposes SSE handler');
matches(server, /pathname === "\/api\/events"[\s\S]{0,500}handleSseEvents\(req, res\)/, 'GET /api/events is routed before normal API JSON handling');
matches(server, /mutateStore\([\s\S]{0,900}broadcastDataChanged\(/, 'task store mutations broadcast changes');
matches(server, /mutateTextTasksStore\([\s\S]{0,900}broadcastDataChanged\(/, 'text task mutations broadcast changes');
matches(server, /mutateTextSamplesStore\([\s\S]{0,900}broadcastDataChanged\(/, 'text sample mutations broadcast changes');
matches(server, /sendSseEvent\(res, "connected"/, 'SSE sends connected event');
matches(server, /setInterval\([\s\S]{0,500}"ping"/, 'SSE keeps long-lived connection alive');

// Frontend SSE contract: EventSource replaces waiting for the next 15s polling tick.
includes(app, 'let realtimeEventSource = null;', 'frontend stores EventSource handle');
includes(app, 'function handleRealtimeDataChanged(event)', 'frontend handles realtime data_changed events');
includes(app, 'function startRealtimeSync()', 'frontend starts realtime sync');
matches(app, /new EventSource\("\/api\/events"\)/, 'frontend connects to SSE endpoint');
matches(app, /realtimeEventSource\.addEventListener\("data_changed", handleRealtimeDataChanged\)/, 'frontend listens for data_changed');
matches(app, /handleRealtimeDataChanged[\s\S]{0,1400}refreshSharedStateFromServer/, 'SSE event triggers shared refresh or refresh prompt');
matches(app, /async function init\(\)[\s\S]{0,1500}startRealtimeSync\(\)/, 'init starts realtime sync');

// Cache bust for deployed browsers.
matches(html, /\/app\.js\?v=(6[2-9]|[7-9]\d|\d{3,})/, 'index.html app.js cache version bumped for SSE release');

console.log('SSE realtime sync contract OK');
