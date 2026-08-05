import path from "node:path";
import { createFeishuProgressReporter } from "./feishu_progress.mjs";

const reporter = createFeishuProgressReporter({
  runName: "媒体生成下一轮（通知连通性测试）",
  total: 10,
  eventLogFile: path.resolve("outputs/xdt_frontend_replay_20260722/feishu_progress_events.safe.jsonl"),
});

const result = await reporter.send("connection_test", [
  "状态：飞书进度通知已配置成功",
  "本消息仅测试通知链路，尚未启动下一轮样本。",
  "正式运行将推送启动、逐条进度、10 分钟心跳、阻塞告警和完成汇总。",
]);

console.log(JSON.stringify(result));
if (!result.delivered) process.exitCode = 1;
