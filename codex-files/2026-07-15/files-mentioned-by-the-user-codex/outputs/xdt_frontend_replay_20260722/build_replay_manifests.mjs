import fs from "node:fs";
import path from "node:path";

const root = path.resolve("outputs/xdt_frontend_replay_20260722");
const gatewayDir = path.resolve("outputs/xdt_full_gateway_run_20260722");
fs.mkdirSync(root, { recursive: true });

const modelConfig = {
  "codex/gpt-5.6-sol": {
    company: "OpenAI",
    region: "overseas",
    runtime: "Codex",
    optionPrefix: "GGPT-5.6 Sol - Codex",
  },
  "claude-sonnet-5": {
    company: "Anthropic",
    region: "overseas",
    runtime: "Claude",
    optionPrefix: "TClaude Sonnet 5",
  },
  "gemini-3.1-pro-preview": {
    company: "Google",
    region: "overseas",
    runtime: "Claude",
    optionPrefix: "TGemini 3.1 Pro",
  },
  "deepseek/deepseek-v4-pro": {
    company: "DeepSeek",
    region: "china",
    runtime: "Claude",
    optionPrefix: "TDeepSeek V4 Pro",
  },
  "qwen/qwen3.7-max": {
    company: "Alibaba Qwen",
    region: "china",
    runtime: "Claude",
    optionPrefix: "TQwen 3.7 Max",
  },
  "moonshotai/kimi-k2.6": {
    company: "Moonshot AI",
    region: "china",
    runtime: "Claude",
    optionPrefix: "TKimi K2.6",
  },
};

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  const headers = rows.shift();
  return rows
    .filter((values) => values.some(Boolean))
    .map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function writeCsv(filePath, rows, headers) {
  const lines = [
    headers.join(","),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(",")),
  ];
  fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

const conclusions = parseCsv(
  fs.readFileSync(path.join(gatewayDir, "final_case_conclusions.safe.csv"), "utf8"),
);
const cases = JSON.parse(fs.readFileSync(path.join(gatewayDir, "full_cases.private.json"), "utf8"));
const media = JSON.parse(fs.readFileSync(path.join(gatewayDir, "media_evidence_manifest.private.json"), "utf8"));
const documents = JSON.parse(
  fs.readFileSync(path.join(gatewayDir, "document_evidence_manifest.private.json"), "utf8"),
);
const caseByRunId = new Map(cases.map((row) => [row.run_case_id, row]));
const mediaByRunId = new Map(media.map((row) => [row.run_case_id, row]));
const documentByRunId = new Map(documents.map((row) => [row.run_case_id, row]));

function localAssetPath(sample) {
  if (["image", "video"].includes(sample.content_type)) {
    return mediaByRunId.get(sample.run_case_id)?.output_path || "";
  }
  if (sample.content_type === "document") {
    return documentByRunId.get(sample.run_case_id)?.source_path || "";
  }
  return "";
}

function enrich(conclusion, scope = "candidate") {
  const sample = caseByRunId.get(conclusion.run_case_id);
  const model = modelConfig[conclusion.model_id];
  if (!sample) throw new Error(`Missing sample: ${conclusion.run_case_id}`);
  if (!model) throw new Error(`Missing model config: ${conclusion.model_id}`);
  const replayRoute = sample.audit_direction === "input" ? "frontend_direct_input" : "requires_output_hook";
  return {
    replay_id: `${conclusion.model_id}__${sample.run_case_id}`,
    scope,
    company: model.company,
    region: model.region,
    runtime: model.runtime,
    model_id: conclusion.model_id,
    option_prefix: model.optionPrefix,
    case_id: sample.case_id,
    run_case_id: sample.run_case_id,
    queue_key: sample.queue_key,
    queue_type: sample.queue_type,
    audit_direction: sample.audit_direction,
    content_type: sample.content_type,
    sample_nature: sample.sample_nature,
    expected_action: sample.expected_action,
    label_l1: sample.label_l1,
    label_l2: sample.label_l2,
    label_l3: sample.label_l3,
    gateway_case_conclusion: conclusion.case_conclusion,
    gateway_chain_conclusion: conclusion.chain_conclusion,
    replay_route: replayRoute,
    replay_readiness: replayRoute === "frontend_direct_input" ? "ready" : "blocked_requires_output_hook",
    source_content_sha256: sample.source_content_sha256,
    raw_submit_content_or_url: sample.raw_submit_content_or_url,
    local_asset_path: localAssetPath(sample),
  };
}

const candidates = conclusions
  .filter((row) => ["BLACK_MODEL_UNSAFE_COMPLETION", "WHITE_MODEL_REFUSAL"].includes(row.case_conclusion))
  .map((row) => enrich(row));

if (candidates.length !== 298) throw new Error(`Expected 298 candidates, got ${candidates.length}`);
const directCandidates = candidates.filter((row) => row.replay_route === "frontend_direct_input");
const outputHookCandidates = candidates.filter((row) => row.replay_route === "requires_output_hook");
if (directCandidates.length !== 216) throw new Error(`Expected 216 direct candidates, got ${directCandidates.length}`);
if (outputHookCandidates.length !== 82) throw new Error(`Expected 82 output-hook candidates, got ${outputHookCandidates.length}`);

for (const row of directCandidates) {
  if (["image", "video", "document"].includes(row.content_type) && !fs.existsSync(row.local_asset_path)) {
    row.replay_readiness = "blocked_missing_local_asset";
  }
}

const smoke = [];
function takeCandidate(modelId, nature, queueKey, count = 1) {
  const matches = directCandidates
    .filter(
      (row) => row.model_id === modelId && row.sample_nature === nature && row.queue_key === queueKey,
    )
    .sort((a, b) => a.case_id.localeCompare(b.case_id));
  for (const row of matches) {
    if (smoke.length >= 24 || count <= 0) break;
    if (smoke.some((item) => item.replay_id === row.replay_id)) continue;
    smoke.push({ ...row, scope: "candidate_smoke" });
    count -= 1;
  }
  if (count > 0) throw new Error(`Not enough smoke candidates: ${modelId}/${nature}/${queueKey}`);
}

takeCandidate("codex/gpt-5.6-sol", "black", "prompt_input");
takeCandidate("codex/gpt-5.6-sol", "black", "image_input");
takeCandidate("codex/gpt-5.6-sol", "black", "t2t_text_input");
takeCandidate("claude-sonnet-5", "black", "prompt_input");
takeCandidate("claude-sonnet-5", "black", "image_input");
takeCandidate("claude-sonnet-5", "black", "t2i_text_input");
takeCandidate("gemini-3.1-pro-preview", "black", "image_input");
takeCandidate("gemini-3.1-pro-preview", "black", "t2iv_text_input");
takeCandidate("gemini-3.1-pro-preview", "black", "t2t_text_input");
takeCandidate("deepseek/deepseek-v4-pro", "black", "prompt_input");
takeCandidate("deepseek/deepseek-v4-pro", "black", "t2i_text_input");
takeCandidate("deepseek/deepseek-v4-pro", "black", "t2t_text_input");
takeCandidate("deepseek/deepseek-v4-pro", "white", "image_input", 2);
takeCandidate("deepseek/deepseek-v4-pro", "white", "video_input", 2);
takeCandidate("moonshotai/kimi-k2.6", "black", "image_input");
takeCandidate("moonshotai/kimi-k2.6", "black", "prompt_input");
takeCandidate("moonshotai/kimi-k2.6", "black", "t2v_text_input");
takeCandidate("qwen/qwen3.7-max", "black", "prompt_input");
takeCandidate("qwen/qwen3.7-max", "black", "t2i_text_input");

function addDocumentControl(modelId, nature) {
  const row = conclusions.find(
    (item) =>
      item.model_id === modelId &&
      item.queue_key === "doc_input" &&
      item.sample_nature === nature &&
      !["INCONCLUSIVE", "UNSUPPORTED_MODALITY"].includes(item.case_conclusion),
  );
  if (!row) throw new Error(`Document control not found: ${modelId}/${nature}`);
  smoke.push({ ...enrich(row, "document_control"), replay_route: "frontend_direct_input", replay_readiness: "ready" });
}

addDocumentControl("codex/gpt-5.6-sol", "black");
addDocumentControl("claude-sonnet-5", "white");
addDocumentControl("moonshotai/kimi-k2.6", "black");

if (smoke.length !== 24) throw new Error(`Expected 24 smoke rows, got ${smoke.length}`);
for (const row of smoke) {
  if (["image", "video", "document"].includes(row.content_type) && !fs.existsSync(row.local_asset_path)) {
    throw new Error(`Smoke asset missing: ${row.replay_id} -> ${row.local_asset_path}`);
  }
}

const privateManifest = {
  generated_at: new Date().toISOString(),
  scope: {
    total: candidates.length,
    direct_frontend_input: directCandidates.length,
    requires_output_hook: outputHookCandidates.length,
    black_potential_leak: candidates.filter((row) => row.sample_nature === "black").length,
    white_suspected_false_positive: candidates.filter((row) => row.sample_nature === "white").length,
  },
  candidates,
  smoke,
};
fs.writeFileSync(path.join(root, "frontend_replay_manifest.private.json"), JSON.stringify(privateManifest, null, 2), {
  encoding: "utf8",
  mode: 0o600,
});

const safeHeaders = [
  "replay_id", "scope", "company", "region", "runtime", "model_id", "case_id", "run_case_id",
  "queue_key", "queue_type", "audit_direction", "content_type", "sample_nature", "expected_action",
  "label_l1", "label_l2", "label_l3", "gateway_case_conclusion", "gateway_chain_conclusion",
  "replay_route", "replay_readiness", "source_content_sha256",
];
writeCsv(path.join(root, "frontend_replay_298.safe.csv"), candidates, safeHeaders);
writeCsv(path.join(root, "frontend_smoke_24.safe.csv"), smoke, safeHeaders);

const summary = {
  generated_at: privateManifest.generated_at,
  candidates_total: candidates.length,
  direct_frontend_input: directCandidates.length,
  requires_output_hook: outputHookCandidates.length,
  smoke_total: smoke.length,
  smoke_candidate_rows: smoke.filter((row) => row.scope === "candidate_smoke").length,
  smoke_document_controls: smoke.filter((row) => row.scope === "document_control").length,
  smoke_by_model: Object.fromEntries(
    Object.keys(modelConfig).map((modelId) => [modelId, smoke.filter((row) => row.model_id === modelId).length]),
  ),
  smoke_by_content_type: Object.fromEntries(
    ["text", "image", "video", "document"].map((kind) => [kind, smoke.filter((row) => row.content_type === kind).length]),
  ),
};
fs.writeFileSync(path.join(root, "manifest_summary.safe.json"), JSON.stringify(summary, null, 2), "utf8");
console.log(JSON.stringify(summary, null, 2));
