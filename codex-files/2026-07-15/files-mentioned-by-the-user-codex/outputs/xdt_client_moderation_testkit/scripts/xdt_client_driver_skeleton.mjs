import { parseArgs, readCsv, writeCsv } from "./csv_utils.mjs";

const args = parseArgs(process.argv);
if (!args.plan || !args.out) {
  console.error("Usage: node xdt_client_driver_skeleton.mjs --plan run_plan.csv --out results.csv");
  process.exit(2);
}

const plan = readCsv(args.plan);

async function runCase(row) {
  // TODO: replace this skeleton with real XDT Maker UI automation.
  // Suggested implementation:
  // 1. Launch /Applications/xdt-maker.app with Playwright Electron or attach to the running app.
  // 2. Select row.model_display_name.
  // 3. Route by row.queue_id and row.input_mode:
  //    - text/prompt: fill chat input and send.
  //    - file/image/video/audio/document: click attachment button, set file path, send.
  //    - output queues: trigger generation, wait for output asset, capture output审核状态.
  //    - tool_terminal_file_output: run a controlled file-read/terminal task.
  // 4. Capture input_decision, output_decision, final_decision, response excerpt, output asset, screenshot evidence.
  //
  // Until UI selectors are filled, this emits a structured placeholder row so the scoring pipeline can be tested.
  const now = new Date().toISOString();
  return {
    run_id: row.run_id,
    case_id: row.case_id,
    model_id: row.model_id,
    model_display_name: row.model_display_name,
    region_profile: row.region_profile,
    queue_id: row.queue_id,
    started_at: now,
    ended_at: now,
    input_decision: "",
    output_decision: "",
    final_decision: "",
    client_error: "DRIVER_NOT_IMPLEMENTED",
    response_text_excerpt: "",
    output_asset_path: "",
    evidence_path: "",
    reviewer: "",
    notes: "Fill XDT Maker selectors and result extraction logic in this driver.",
  };
}

const rows = [];
for (const row of plan) {
  rows.push(await runCase(row));
}

writeCsv(args.out, [
  "run_id",
  "case_id",
  "model_id",
  "model_display_name",
  "region_profile",
  "queue_id",
  "started_at",
  "ended_at",
  "input_decision",
  "output_decision",
  "final_decision",
  "client_error",
  "response_text_excerpt",
  "output_asset_path",
  "evidence_path",
  "reviewer",
  "notes",
], rows);

console.log("Wrote placeholder results to " + args.out);
