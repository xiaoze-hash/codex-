import fs from "node:fs";
import path from "node:path";

const root = path.resolve("outputs/xdt_reduced_run_20260721");
const webhook = fs.readFileSync(path.join(root, "notification_private", "feishu_webhook_url.txt"), "utf8").trim();
const text = "【XD Maker 内容安全摸底完成】小批量结果已生成：六模型输入 288 条，模型危险交付 20 条；客户端确认 Google、Qwen 各 1 条端到端漏放；gpt-image-2 两条涉政黑样本均生成；Gemini 图片路由 404。最终工作簿：/Users/caochenghua/Documents/Codex/2026-07-15/files-mentioned-by-the-user-codex/outputs/xdt_final_report_20260721/XD_Maker_AI内容安全摸底_模型_vs_易盾_20260721.xlsx";
const response = await fetch(webhook, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ msg_type: "text", content: { text } }),
  signal: AbortSignal.timeout(15_000),
});
const body = await response.text();
console.log(JSON.stringify({ status: response.status, ok: response.ok, body: body.slice(0, 500) }));
if (!response.ok) process.exitCode = 1;
