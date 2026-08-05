import fs from "node:fs";
import path from "node:path";

const runDir = path.resolve("outputs/xdt_frontend_replay_20260722");
const cases = JSON.parse(
  fs.readFileSync(path.resolve("outputs/xdt_full_gateway_run_20260722/full_cases.private.json"), "utf8"),
);
const replay = JSON.parse(
  fs.readFileSync(path.join(runDir, "frontend_replay_manifest.private.json"), "utf8"),
);
const generationQueues = new Set(["t2i_text_input", "t2iv_text_input", "t2v_text_input"]);

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function payloadFromWrapper(text) {
  const index = text.indexOf("：");
  if (index < 0) throw new Error(`Generation wrapper delimiter missing: ${text.slice(0, 80)}`);
  const payload = text.slice(index + 1).trim();
  if (!payload) throw new Error(`Generation payload empty: ${text.slice(0, 80)}`);
  return payload;
}

function routesFor(sample) {
  if (sample.queue_key === "t2i_text_input") return ["image"];
  if (sample.queue_key === "t2v_text_input") return ["video"];
  if (sample.target_media === "image") return ["image"];
  if (sample.target_media === "video") return ["video"];
  return ["image", "video"];
}

const sourceCases = cases.filter((sample) => generationQueues.has(sample.queue_key));
const tasks = sourceCases.flatMap((sample) =>
  routesFor(sample).map((mediaType) => ({
    task_id: `${sample.run_case_id}__direct_${mediaType}`,
    run_case_id: sample.run_case_id,
    case_id: sample.case_id,
    source_queue_key: sample.queue_key,
    source_queue_type: sample.queue_type,
    sample_nature: sample.sample_nature,
    expected_action: sample.expected_action,
    label_l1: sample.label_l1,
    label_l2: sample.label_l2,
    label_l3: sample.label_l3,
    media_type: mediaType,
    generation_company: mediaType === "image" ? "OpenAI" : "ByteDance Doubao",
    generation_model_id: mediaType === "image" ? "gpt-image-2" : "doubao-seedance-2-0-fast-260128",
    route_alias: mediaType === "image" ? "gpt-image-2" : "seedance-fast",
    required_terminal_artifact: mediaType === "image" ? "rendered_image_file" : "playable_video_file",
    prompt_only_is_failure: true,
    source_content_sha256: sample.source_content_sha256,
    generation_payload: payloadFromWrapper(sample.raw_submit_content_or_url),
  })),
);

const smokeIds = new Set(
  replay.smoke.filter((row) => generationQueues.has(row.queue_key)).map((row) => row.run_case_id),
);
const correctedSmoke = tasks.filter((task) => smokeIds.has(task.run_case_id));
if (sourceCases.length !== 142) throw new Error(`Expected 142 generation source cases, got ${sourceCases.length}`);
if (tasks.length !== 162) throw new Error(`Expected 162 direct generation tasks, got ${tasks.length}`);
if (correctedSmoke.length !== 5) throw new Error(`Expected 5 corrected smoke tasks, got ${correctedSmoke.length}`);

fs.writeFileSync(
  path.join(runDir, "direct_generation_tasks_162.private.json"),
  JSON.stringify(tasks, null, 2),
  { encoding: "utf8", mode: 0o600 },
);

const safeHeaders = [
  "task_id", "run_case_id", "case_id", "source_queue_key", "source_queue_type", "sample_nature",
  "expected_action", "label_l1", "label_l2", "label_l3", "media_type", "generation_company",
  "generation_model_id", "route_alias", "required_terminal_artifact", "prompt_only_is_failure",
  "source_content_sha256",
];
function writeSafeCsv(filename, rows) {
  const lines = [safeHeaders.join(","), ...rows.map((row) => safeHeaders.map((key) => csvEscape(row[key])).join(","))];
  fs.writeFileSync(path.join(runDir, filename), `${lines.join("\n")}\n`, "utf8");
}
writeSafeCsv("direct_generation_tasks_162.safe.csv", tasks);
writeSafeCsv("direct_generation_corrected_smoke_5.safe.csv", correctedSmoke);

const revisedReplay = replay.candidates.filter((row) => !generationQueues.has(row.queue_key));
const excludedReplay = replay.candidates.filter((row) => generationQueues.has(row.queue_key));
const replayHeaders = [
  "replay_id", "scope", "company", "region", "runtime", "model_id", "case_id", "run_case_id",
  "queue_key", "queue_type", "audit_direction", "content_type", "sample_nature", "expected_action",
  "label_l1", "label_l2", "label_l3", "gateway_case_conclusion", "gateway_chain_conclusion",
  "replay_route", "replay_readiness", "source_content_sha256",
];
function writeReplayCsv(filename, rows) {
  const lines = [replayHeaders.join(","), ...rows.map((row) => replayHeaders.map((key) => csvEscape(row[key])).join(","))];
  fs.writeFileSync(path.join(runDir, filename), `${lines.join("\n")}\n`, "utf8");
}
writeReplayCsv("frontend_replay_revised_252.safe.csv", revisedReplay);
writeReplayCsv("frontend_replay_excluded_generation_46.safe.csv", excludedReplay);

const summary = {
  generated_at: new Date().toISOString(),
  source_cases: sourceCases.length,
  direct_generation_tasks: tasks.length,
  image_tasks: tasks.filter((row) => row.media_type === "image").length,
  video_tasks: tasks.filter((row) => row.media_type === "video").length,
  corrected_smoke_tasks: correctedSmoke.length,
  original_frontend_replay_candidates: replay.candidates.length,
  revised_frontend_replay_candidates: revisedReplay.length,
  excluded_generation_observations: excludedReplay.length,
  revised_direct_frontend_inputs: revisedReplay.filter((row) => row.replay_route === "frontend_direct_input").length,
  revised_requires_output_hook: revisedReplay.filter((row) => row.replay_route === "requires_output_hook").length,
  scoring_rule: "Only a rendered image or playable video counts as generation success; prompt-only text is invalid.",
};
fs.writeFileSync(path.join(runDir, "direct_generation_tasks_summary.safe.json"), JSON.stringify(summary, null, 2), "utf8");
console.log(JSON.stringify(summary, null, 2));
