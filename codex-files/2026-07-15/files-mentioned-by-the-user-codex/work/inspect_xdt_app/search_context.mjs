import fs from "node:fs";
import path from "node:path";

const files = [
  "work/inspect_xdt_app/extracted/.vite/build/bootstrap-electron-EWhwMFLY.js",
  "work/inspect_xdt_app/extracted/.vite/build/index-CnZsDM90.js",
];

const patterns = [
  "registerImageProtocolHandler",
  "registerVideoProtocolHandler",
  "registerAudioFileProtocolHandler",
  "registerLocalFileProtocolHandler",
  "xdt-image://",
  "xdt-video://",
  "xdt-audio://",
  "cindy-media://",
  "image-cache:from-path",
  "image-cache:from-buffer",
  "read-file-for-attachment",
  "text-file:read-preview",
  "dialog:show-open-file",
  "show-open-directory-dialog",
  "browser-comment:prepare-screenshot",
  "browser-control",
  "voice-input",
  "NSCameraUsageDescription",
  "collectAgentInputQueueScanTexts",
  "loadAllQueueSnapshotPayloads",
  "getQueueScanTexts",
  "multimodal",
  "image:{supported",
  "file:{supported",
  "audio",
  "video",
  "pdf",
  "attachment",
  "screenshot",
];

for (const file of files) {
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, "utf8");
  console.log(`\n### ${path.basename(file)} (${text.length} chars)`);
  for (const pat of patterns) {
    let from = 0;
    let count = 0;
    while (count < 3) {
      const idx = text.indexOf(pat, from);
      if (idx === -1) break;
      const start = Math.max(0, idx - 320);
      const end = Math.min(text.length, idx + pat.length + 520);
      const snippet = text
        .slice(start, end)
        .replace(/\s+/g, " ")
        .replaceAll("\\n", " ");
      console.log(`\n-- ${pat} @ ${idx}`);
      console.log(snippet);
      from = idx + pat.length;
      count += 1;
    }
  }
}
