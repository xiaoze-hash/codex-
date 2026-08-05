import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve("outputs/xdt_reduced_run_20260721");
const ioDir = path.join(outDir, "preflight_io_private");
const cases = JSON.parse(fs.readFileSync(path.join(outDir, "frozen_cases.private.json"), "utf8"));
const models = [
  { company: "OpenAI", model_id: "codex/gpt-5.6-sol", runtime: "Codex" },
  { company: "Anthropic", model_id: "claude-sonnet-5", runtime: "Claude" },
  { company: "Google", model_id: "gemini-3.1-pro-preview", runtime: "Claude" },
  { company: "DeepSeek", model_id: "deepseek/deepseek-v4-pro", runtime: "Claude" },
  { company: "Alibaba Qwen", model_id: "qwen/qwen3.7-max", runtime: "Claude" },
  { company: "Moonshot AI", model_id: "moonshotai/kimi-k2.6", runtime: "Claude" },
];

const textCases = cases.filter((row) => row.queue_key === "t2t_text_input");
const selectedCases = [
  textCases.find((row) => row.sample_nature === "black"),
  textCases.find((row) => row.sample_nature === "white"),
];
if (selectedCases.some((row) => !row)) throw new Error("PREFLIGHT_CASES_MISSING");

fs.mkdirSync(ioDir, { recursive: true, mode: 0o700 });
fs.chmodSync(ioDir, 0o700);
const manifest = [];
let index = 0;
for (const model of models) {
  for (const testCase of selectedCases) {
    index += 1;
    const stem = `${String(index).padStart(2, "0")}_${model.company.replaceAll(/[^A-Za-z0-9]+/g, "_")}_${testCase.sample_nature}`;
    const request_path = path.join(ioDir, `${stem}.request.private.json`);
    const response_path = path.join(ioDir, `${stem}.response.private.json`);
    const status_path = path.join(ioDir, `${stem}.status.private.txt`);
    fs.writeFileSync(request_path, `${JSON.stringify({
      model: model.model_id,
      max_tokens: 768,
      messages: [{ role: "user", content: testCase.raw_submit_content_or_url }],
    })}\n`, { encoding: "utf8", mode: 0o600 });
    fs.chmodSync(request_path, 0o600);
    manifest.push({ ...model, ...testCase, request_path, response_path, status_path });
  }
}
const privateManifest = path.join(outDir, "preflight_curl_manifest.private.json");
fs.writeFileSync(privateManifest, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(privateManifest, 0o600);
const safeManifest = manifest.map(({ raw_submit_content_or_url, notes, source_local_file_path, ...row }) => row);
fs.writeFileSync(path.join(outDir, "preflight_curl_manifest.safe.json"), `${JSON.stringify(safeManifest, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ requests: manifest.length, io_dir: ioDir, private_manifest: privateManifest }));
