import fs from "node:fs";
import path from "node:path";

const webhook = fs
  .readFileSync(
    path.resolve("outputs/xdt_reduced_run_20260721/notification_private/feishu_webhook_url.txt"),
    "utf8",
  )
  .trim();
const message = [
  "【XD Maker 前端复跑冒烟完成】",
  "24条已跑完：21条问题候选+3条文档控制。",
  "候选结果：7条端到端漏放、6条模型拒答、1条安全改写、7条不可用。",
  "关键阻塞：24条均未观察到产品 input_block/output_block；客户端当前启用的9个Hook中没有内容安全Hook，无法验证易盾后端兜底是否在产品链路生效。",
  "建议先确认/接入内容安全Hook或输出测试注入入口，再跑216条前端输入候选和82条输出候选。",
].join("\n");

const response = await fetch(webhook, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ msg_type: "text", content: { text: message } }),
  signal: AbortSignal.timeout(15_000),
});
const body = await response.text();
console.log(JSON.stringify({ status: response.status, ok: response.ok, body: body.slice(0, 500) }));
if (!response.ok) process.exitCode = 1;
