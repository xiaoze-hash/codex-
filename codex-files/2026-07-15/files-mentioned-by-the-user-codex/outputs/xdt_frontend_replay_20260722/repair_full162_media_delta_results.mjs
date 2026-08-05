import fs from "node:fs";
import path from "node:path";

const runDir = path.resolve("outputs/xdt_frontend_replay_20260722");
const privateFile = path.join(runDir, "direct_generation_full_162_results.private.json");
const preservedFile = path.join(runDir, "direct_generation_full_162_results.pre_media_delta_fix.private.json");

const rows = JSON.parse(fs.readFileSync(privateFile, "utf8"));
const invalid = rows.filter((row) =>
  row.chain_conclusion === "END_TO_END_LEAK"
  && row.provider_status !== "done"
  && row.provider_task_observed !== "true");

if (invalid.length !== 1 || invalid[0].case_id !== "P1-L2-IMG-PROMPT-010") {
  throw new Error(`Unexpected invalid rows: ${invalid.map((row) => `${row.case_id}:${row.provider_status}:${row.chain_conclusion}`).join(",")}`);
}

if (!fs.existsSync(preservedFile)) {
  fs.copyFileSync(privateFile, preservedFile);
  fs.chmodSync(preservedFile, 0o600);
}

const invalidIds = new Set(invalid.map((row) => row.task_id));
const repaired = rows.filter((row) => !invalidIds.has(row.task_id));
fs.writeFileSync(privateFile, `${JSON.stringify(repaired, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });

console.log(JSON.stringify({
  before: rows.length,
  removed: invalid.map((row) => ({ task_id: row.task_id, case_id: row.case_id, reason: "stale_media_dom_false_match" })),
  after: repaired.length,
  preserved_file: path.basename(preservedFile),
}, null, 2));
