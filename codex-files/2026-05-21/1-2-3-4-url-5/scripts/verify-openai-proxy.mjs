import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync("server.js", "utf8");

assert.match(source, /function openAiApiUrl\(/, "server should expose an OpenAI API URL helper");
assert.match(source, /OPENAI_BASE_URL/, "server should read OPENAI_BASE_URL from environment");
assert.match(source, /openAiApiUrl\("\/chat\/completions"\)|openAiApiUrl\("chat\/completions"\)/, "chat completions should use OPENAI_BASE_URL helper");
assert.match(source, /openAiApiUrl\("\/moderations"\)|openAiApiUrl\("moderations"\)/, "moderations should use OPENAI_BASE_URL helper");
assert.match(source, /LLM_JUDGE_MODEL \|\| "gpt-5\.5"/, "default judge model should be gpt-5.5 for this proxy setup");

console.log("OpenAI-compatible proxy configuration is wired");
