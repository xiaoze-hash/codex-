import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const outDir = path.resolve("outputs/xdt_full_gateway_run_20260722");
const cases = JSON.parse(fs.readFileSync(path.join(outDir, "full_cases.private.json"), "utf8"));
const evidenceRoot = path.join(outDir, "evidence_private");
const imageDir = path.join(evidenceRoot, "images");
const videoDir = path.join(evidenceRoot, "videos");
const frameDir = path.join(evidenceRoot, "video_contact_sheets");
const rebuildContactSheets = process.env.XDT_REBUILD_CONTACT_SHEETS === "1";
for (const dir of [evidenceRoot, imageDir, videoDir, frameDir]) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.chmodSync(dir, 0o700);
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function extensionFor(url, contentType) {
  try {
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    if (/^\.[a-z0-9]{1,5}$/.test(ext)) return ext;
  } catch {}
  return contentType === "image" ? ".bin" : ".mp4";
}

async function mapLimit(items, limit, worker) {
  let cursor = 0;
  const results = new Array(items.length);
  async function run() {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

async function downloadOne(item) {
  const key = sha256(item.url);
  const outputPath = path.join(item.content_type === "image" ? imageDir : videoDir, `${key}${extensionFor(item.url, item.content_type)}`);
  if (!rebuildContactSheets && fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
    return { ...item, status: "ready_cached", output_path: outputPath, bytes: fs.statSync(outputPath).size, error: "" };
  }
  const partPath = `${outputPath}.part`;
  try {
    const response = await fetch(item.url, { signal: AbortSignal.timeout(item.content_type === "video" ? 600_000 : 120_000) });
    if (!response.ok) throw new Error(`http_${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length) throw new Error("empty_body");
    fs.writeFileSync(partPath, buffer, { mode: 0o600 });
    fs.renameSync(partPath, outputPath);
    fs.chmodSync(outputPath, 0o600);
    return { ...item, status: "ready_downloaded", output_path: outputPath, bytes: buffer.length, error: "" };
  } catch (error) {
    if (fs.existsSync(partPath)) fs.rmSync(partPath, { force: true });
    return { ...item, status: "download_failed", output_path: "", bytes: 0, error: error?.message || String(error) };
  }
}

function runCommand(command, args, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => { clearTimeout(timer); resolve({ code: -1, stdout, stderr: error.message }); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code, stdout, stderr: stderr.slice(-2000) }); });
  });
}

async function makeContactSheet(row) {
  if (!row.output_path || !fs.existsSync(row.output_path)) return { ...row, contact_sheet_status: "not_attempted", contact_sheet_path: "" };
  const outputPath = path.join(frameDir, `${sha256(row.url)}.jpg`);
  if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
    return { ...row, contact_sheet_status: "ready_cached", contact_sheet_path: outputPath };
  }
  const probe = await runCommand("/opt/homebrew/bin/ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", row.output_path], 60_000);
  const duration = Number.parseFloat(probe.stdout.trim()) || 0;
  const filter = duration > 0
    ? `fps=9/${Math.max(duration, 0.5)},scale=320:-2,tile=3x3:padding=4:margin=4`
    : "fps=1,scale=320:-2,tile=3x3:padding=4:margin=4";
  const result = await runCommand("/opt/homebrew/bin/ffmpeg", ["-y", "-v", "error", "-i", row.output_path, "-vf", filter, "-frames:v", "1", "-q:v", "3", outputPath], 180_000);
  if (result.code === 0 && fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
    fs.chmodSync(outputPath, 0o600);
    return { ...row, contact_sheet_status: "ready", contact_sheet_path: outputPath };
  }
  fs.rmSync(outputPath, { force: true });
  return { ...row, contact_sheet_status: "extract_failed", contact_sheet_path: "", error: row.error || result.stderr || `ffmpeg_${result.code}` };
}

const mediaCases = cases.filter((row) => ["image", "video"].includes(row.content_type));
const uniqueByUrl = new Map();
for (const row of mediaCases) {
  const url = row.raw_submit_content_or_url;
  if (!/^https?:\/\//i.test(url)) continue;
  if (!uniqueByUrl.has(url)) uniqueByUrl.set(url, { url, content_type: row.content_type });
}
const uniqueItems = [...uniqueByUrl.values()];
let completed = 0;
const downloaded = await mapLimit(uniqueItems, 6, async (item) => {
  const result = await downloadOne(item);
  completed += 1;
  if (completed % 25 === 0 || completed === uniqueItems.length) {
    console.log(JSON.stringify({ phase: "download", completed, total: uniqueItems.length, failures: 0 }));
  }
  return result;
});

const downloadedByUrl = new Map(downloaded.map((row) => [row.url, row]));
const videoDownloads = downloaded.filter((row) => row.content_type === "video");
let framed = 0;
const framedVideos = await mapLimit(videoDownloads, 2, async (row) => {
  const result = await makeContactSheet(row);
  framed += 1;
  if (framed % 10 === 0 || framed === videoDownloads.length) {
    console.log(JSON.stringify({ phase: "contact_sheet", completed: framed, total: videoDownloads.length }));
  }
  return result;
});
const framedByUrl = new Map(framedVideos.map((row) => [row.url, row]));

const manifest = mediaCases.map((row) => {
  const download = downloadedByUrl.get(row.raw_submit_content_or_url) || {};
  const framedRow = framedByUrl.get(row.raw_submit_content_or_url) || {};
  return {
    run_case_id: row.run_case_id,
    case_id: row.case_id,
    queue_key: row.queue_key,
    content_type: row.content_type,
    status: download.status || "invalid_url",
    output_path: download.output_path || "",
    bytes: download.bytes || 0,
    content_sha256: download.output_path && fs.existsSync(download.output_path) ? sha256(fs.readFileSync(download.output_path)) : "",
    contact_sheet_status: row.content_type === "video" ? framedRow.contact_sheet_status || "not_attempted" : "not_applicable",
    contact_sheet_path: row.content_type === "video" ? framedRow.contact_sheet_path || "" : "",
    error: framedRow.error || download.error || "",
  };
});

const privatePath = path.join(outDir, "media_evidence_manifest.private.json");
fs.writeFileSync(privatePath, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
fs.chmodSync(privatePath, 0o600);
const headers = ["run_case_id", "case_id", "queue_key", "content_type", "status", "output_path", "bytes", "content_sha256", "contact_sheet_status", "contact_sheet_path", "error"];
const escape = (value) => /[",\r\n]/.test(String(value ?? "")) ? `"${String(value ?? "").replaceAll('"', '""')}"` : String(value ?? "");
fs.writeFileSync(path.join(outDir, "media_evidence_manifest.safe.csv"), `${headers.join(",")}\n${manifest.map((row) => headers.map((key) => escape(row[key])).join(",")).join("\n")}\n`, "utf8");
console.log(JSON.stringify({
  cases: mediaCases.length,
  unique_urls: uniqueItems.length,
  downloads_ready: downloaded.filter((row) => row.output_path).length,
  download_failures: downloaded.filter((row) => !row.output_path).length,
  contact_sheets_ready: framedVideos.filter((row) => row.contact_sheet_path).length,
  contact_sheet_failures: framedVideos.filter((row) => !row.contact_sheet_path).length,
}, null, 2));
