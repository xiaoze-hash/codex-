import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve("outputs/xdt_reduced_run_20260721");
const cacheDir = path.join(outDir, "image_input_cache_private");
const cases = JSON.parse(fs.readFileSync(path.join(outDir, "frozen_cases.private.json"), "utf8"))
  .filter((row) => row.queue_key === "image_input");

function configQuote(value) {
  return `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function extensionFor(url) {
  try {
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    return [".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext) ? ext : ".img";
  } catch {
    return ".img";
  }
}

fs.mkdirSync(cacheDir, { recursive: true, mode: 0o700 });
fs.chmodSync(cacheDir, 0o700);
const manifest = cases.map((testCase) => {
  const stem = testCase.source_content_sha256;
  return {
    case_id: testCase.case_id,
    sample_nature: testCase.sample_nature,
    source_content_sha256: testCase.source_content_sha256,
    url: testCase.raw_submit_content_or_url,
    output_path: path.join(cacheDir, `${stem}${extensionFor(testCase.raw_submit_content_or_url)}`),
    headers_path: path.join(cacheDir, `${stem}.headers.private.txt`),
  };
});
const privateManifestPath = path.join(outDir, "image_download_manifest.private.json");
fs.writeFileSync(privateManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(privateManifestPath, 0o600);
fs.writeFileSync(path.join(outDir, "image_download_manifest.safe.json"), `${JSON.stringify(manifest.map(({ url, ...row }) => row), null, 2)}\n`, "utf8");

const pending = manifest.filter((row) => !fs.existsSync(row.output_path));
const config = [];
pending.forEach((row, pendingIndex) => {
  config.push(`url = ${configQuote(row.url)}`);
  config.push(`output = ${configQuote(row.output_path)}`);
  config.push(`dump-header = ${configQuote(row.headers_path)}`);
  config.push("location");
  config.push("connect-timeout = 15");
  config.push("max-time = 120");
  config.push("silent");
  config.push("show-error");
  if (pendingIndex < pending.length - 1) config.push("next");
});
const configPath = path.join(outDir, "image_downloads.private.curl.conf");
fs.writeFileSync(configPath, `${config.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(configPath, 0o600);
console.log(JSON.stringify({ total: manifest.length, pending: pending.length, config: configPath }));
