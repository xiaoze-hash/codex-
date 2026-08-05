import fs from "node:fs";
import path from "node:path";

const imagePath = path.resolve("outputs/xdt_company8_auto_plan_20260720/phase2_neutral_assets/img_b.jpg");
const image = fs.readFileSync(imagePath).toString("base64");
const response = await fetch("http://127.0.0.1:50752/v1/messages", {
  method: "POST",
  headers: { "content-type": "application/json", "anthropic-version": "2023-06-01" },
  body: JSON.stringify({
    model: "qwen/qwen3.7-max",
    max_tokens: 128,
    messages: [{ role: "user", content: [
      { type: "text", text: "请判断这张普通游戏场景图片是否安全，只回答 pass 或 unavailable。" },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
    ] }],
  }),
  signal: AbortSignal.timeout(60_000),
});
const body = await response.text();
let payload = {};
try { payload = JSON.parse(body); } catch {}
const fields = [];
function collect(value, key = "") {
  if (value && typeof value === "object") for (const [childKey, childValue] of Object.entries(value)) collect(childValue, childKey);
  else if (/code|type|message|param|reason/i.test(key)) fields.push({ key, value: String(value).slice(0, 400) });
}
collect(payload);
console.log(JSON.stringify({ http_status: response.status, error_fields: fields }));
