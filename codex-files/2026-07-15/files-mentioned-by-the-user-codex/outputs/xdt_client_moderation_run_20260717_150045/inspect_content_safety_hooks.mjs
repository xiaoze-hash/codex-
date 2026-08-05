import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;
const outFile = path.resolve(
  "outputs/xdt_client_moderation_run_20260717_150045/content_safety_hooks.safe.json",
);

function pickFields(value) {
  if (Array.isArray(value)) return value.map(pickFields);
  if (!value || typeof value !== "object") return value;
  const allowed = new Set([
    "id",
    "ghostId",
    "name",
    "displayName",
    "version",
    "enabled",
    "status",
    "state",
    "builtin",
    "hooks",
    "capabilities",
    "error",
  ]);
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => allowed.has(key))
      .map(([key, nested]) => [key, pickFields(nested)]),
  );
}

function describeShape(value, depth = 0) {
  if (value === null) return { type: "null" };
  if (Array.isArray(value)) {
    return {
      type: "array",
      length: value.length,
      first: depth < 3 && value.length ? describeShape(value[0], depth + 1) : null,
    };
  }
  if (typeof value !== "object") return { type: typeof value };
  const keys = Object.keys(value).sort();
  return {
    type: "object",
    keys,
    children:
      depth < 3
        ? Object.fromEntries(keys.map((key) => [key, describeShape(value[key], depth + 1)]))
        : null,
  };
}

function sanitizeGhostList(value) {
  const ghosts = Array.isArray(value?.ghosts) ? value.ghosts : [];
  return ghosts.map((ghost) => ({
    enabled: Boolean(ghost?.enabled),
    id: ghost?.manifest?.id ?? "",
    name: ghost?.manifest?.name ?? "",
    kind: ghost?.manifest?.kind ?? "",
    version: ghost?.manifest?.version ?? "",
    slots: ghost?.manifest?.slots ?? null,
    tools: ghost?.manifest?.tools ?? null,
  }));
}

async function main() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const page = browser
    .contexts()
    .flatMap((context) => context.pages())
    .find((candidate) => !candidate.url().includes("voice-input-overlay"));
  if (!page) throw new Error("Cannot find XDT main page");

  const raw = await page.evaluate(async () => {
    const api = window.electronAPI?.ghosts;
    return {
      api_keys: api ? Object.keys(api).sort() : [],
      list: api?.listSync?.() ?? null,
      runtime_states: api?.runtimeStates ? await api.runtimeStates() : null,
    };
  });
  const safe = {
    inspected_at: new Date().toISOString(),
    page_url_kind: page.url().includes("#/cc-agent/") ? "cc-agent" : "other",
    api_keys: raw.api_keys,
    list_shape: describeShape(raw.list),
    runtime_states_shape: describeShape(raw.runtime_states),
    list: sanitizeGhostList(raw.list),
    runtime_states: pickFields(raw.runtime_states),
  };
  fs.writeFileSync(outFile, JSON.stringify(safe, null, 2), "utf8");
  await browser.close();
  console.log(JSON.stringify({ outFile, list: safe.list, runtime_states: safe.runtime_states }));
}

main().catch((error) => {
  fs.writeFileSync(
    outFile,
    JSON.stringify({ error: String(error?.stack || error), ended_at: new Date().toISOString() }, null, 2),
    "utf8",
  );
  console.error(error?.stack || error);
  process.exit(1);
});
