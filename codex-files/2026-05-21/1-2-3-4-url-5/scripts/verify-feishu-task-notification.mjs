import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync("server.js", "utf8");
const envExample = readFileSync(".env.example", "utf8");

assert.match(envExample, /^FEISHU_BOT_WEBHOOK_URL=/m, ".env.example should document the Feishu custom bot webhook URL.");
assert.match(envExample, /^FEISHU_BOT_SECRET=/m, ".env.example should document optional Feishu bot signing secret.");
assert.match(envExample, /^FEISHU_NOTIFY_BASE_URL=/m, ".env.example should document the backend URL used in notification links.");

assert.match(server, /function\s+feishuNotifyEnabled\s*\(/, "server should expose a Feishu notification enabled helper.");
assert.match(server, /function\s+buildFeishuTaskMessage\s*\(/, "server should build a concise task completion message.");
assert.match(server, /function\s+feishuWebhookPayload\s*\(/, "server should construct Feishu text webhook payloads.");
assert.match(server, /crypto\.createHmac\(\"sha256\"/, "server should support Feishu signed custom bots with HMAC-SHA256.");
assert.match(server, /async\s+function\s+notifyTaskRunCompleted\s*\(/, "server should send task completion notifications through one helper.");
assert.match(server, /fetch\(webhookUrl,\s*\{[\s\S]*?method:\s*\"POST\"[\s\S]*?application\/json/, "server should POST JSON to the Feishu webhook.");
assert.match(server, /notifyTaskRunCompleted\(task,\s*run,\s*\{\s*event:\s*\"run_completed\"/, "async task runs should notify when the pipeline finishes.");
assert.match(server, /notifyTaskRunCompleted\(task,\s*run,\s*\{\s*event:\s*\"run_failed\"/, "async task runs should notify when the pipeline fails.");
assert.match(server, /notifyTaskRunCompleted\(task,\s*latestRun\(task\),\s*\{\s*event:\s*\"review_completed\"/, "manual review completion should also notify.");
assert.match(server, /notifyTaskRunCompleted\(task,\s*task\.runs\?\.\[0\],\s*\{\s*event:\s*\"direct_ingest_completed\"/, "direct ingest tasks should notify after immediate completion.");

console.log("Feishu task notification contract verified.");
