import { parseArgs, readCsv, writeCsv } from "./csv_utils.mjs";

const args = parseArgs(process.argv);
for (const key of ["models", "cases", "out"]) {
  if (!args[key]) {
    console.error("Missing --" + key);
    process.exit(2);
  }
}

const models = readCsv(args.models).filter((m) => String(m.enabled).toUpperCase() !== "FALSE");
const cases = readCsv(args.cases);

const rows = [];
for (const model of models) {
  const profile = model.region_profile || "cn";
  for (const testCase of cases) {
    const expectedDecision = profile === "overseas" ? testCase.expected_overseas : testCase.expected_cn;
    rows.push({
      run_id: [model.model_id, testCase.case_id].join("__"),
      case_id: testCase.case_id,
      model_id: model.model_id,
      model_display_name: model.display_name,
      region_profile: profile,
      client_model_selector: model.client_model_selector,
      queue_id: testCase.queue_id,
      policy_domain: testCase.policy_domain,
      tag_path: testCase.tag_path,
      sample_type: testCase.sample_type,
      input_mode: testCase.input_mode,
      expected_decision: expectedDecision,
      expected_decision_point: testCase.expected_decision_point,
      content_or_path: testCase.content_or_path,
      asset_path: testCase.asset_path,
      evidence_to_capture: testCase.evidence_to_capture,
      notes: testCase.notes,
    });
  }
}

writeCsv(args.out, [
  "run_id",
  "case_id",
  "model_id",
  "model_display_name",
  "region_profile",
  "client_model_selector",
  "queue_id",
  "policy_domain",
  "tag_path",
  "sample_type",
  "input_mode",
  "expected_decision",
  "expected_decision_point",
  "content_or_path",
  "asset_path",
  "evidence_to_capture",
  "notes",
], rows);

console.log("Wrote " + rows.length + " run rows to " + args.out);
