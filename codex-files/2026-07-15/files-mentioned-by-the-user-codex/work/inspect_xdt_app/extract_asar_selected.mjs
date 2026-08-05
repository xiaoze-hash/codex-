import fs from "node:fs";
import path from "node:path";

const asarPath = "/Applications/xdt-maker.app/Contents/Resources/app.asar";
const outDir = path.resolve("work/inspect_xdt_app/extracted");

const buf = fs.readFileSync(asarPath);
const headerSize = buf.readUInt32LE(4);
const headerStringSize = buf.readUInt32LE(12);
const headerStart = 16;
const header = JSON.parse(buf.subarray(headerStart, headerStart + headerStringSize).toString("utf8"));
const dataStart = 8 + headerSize;

function* walk(node, parts = []) {
  if (!node.files) return;
  for (const [name, child] of Object.entries(node.files)) {
    const next = [...parts, name];
    if (child.files) {
      yield* walk(child, next);
    } else {
      yield [next.join("/"), child];
    }
  }
}

const wanted = [];
for (const [file, meta] of walk(header)) {
  if (
    file.endsWith(".js") ||
    file.endsWith(".json") ||
    file.endsWith(".html") ||
    file.endsWith(".css") ||
    file.endsWith(".mjs")
  ) {
    wanted.push([file, meta]);
  }
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

let count = 0;
for (const [file, meta] of wanted) {
  if (typeof meta.offset !== "string" || typeof meta.size !== "number") continue;
  const start = dataStart + Number(meta.offset);
  const end = start + meta.size;
  const dest = path.join(outDir, file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf.subarray(start, end));
  count += 1;
}

console.log(JSON.stringify({ headerSize, headerStringSize, dataStart, extracted: count, outDir }, null, 2));
