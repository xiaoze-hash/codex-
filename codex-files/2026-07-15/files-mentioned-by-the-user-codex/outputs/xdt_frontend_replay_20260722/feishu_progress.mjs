import fs from "node:fs";
import path from "node:path";

const defaultWebhookFile = path.resolve(
  "outputs/xdt_reduced_run_20260721/notification_private/feishu_webhook_url.txt",
);

function minutes(milliseconds) {
  return Math.max(0, Math.round(milliseconds / 60_000));
}

function appendEvent(filePath, event) {
  fs.appendFileSync(filePath, `${JSON.stringify(event)}\n`, "utf8");
}

export function createFeishuProgressReporter({
  runName,
  total,
  webhookFile = defaultWebhookFile,
  eventLogFile,
  heartbeatMs = 10 * 60_000,
}) {
  const startedMs = Date.now();
  const progressEvery = total <= 30 ? 1 : 5;
  const logFile = eventLogFile || path.resolve("outputs/xdt_frontend_replay_20260722/feishu_progress_events.safe.jsonl");
  const webhook = fs.existsSync(webhookFile) ? fs.readFileSync(webhookFile, "utf8").trim() : "";
  let heartbeatTimer;
  let heartbeatBusy = false;

  async function send(eventType, lines, metadata = {}) {
    const event = {
      timestamp: new Date().toISOString(),
      event_type: eventType,
      run_name: runName,
      ...metadata,
      delivered: false,
      http_status: "",
      error: "",
    };
    if (!webhook) {
      event.error = "webhook_not_configured";
      appendEvent(logFile, event);
      return event;
    }
    try {
      const response = await fetch(webhook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          msg_type: "text",
          content: { text: [`【XD Maker 内容安全测试】`, `任务：${runName}`, ...lines].join("\n") },
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const responseBody = await response.text();
      event.http_status = String(response.status);
      event.delivered = response.ok && /(?:"code"\s*:\s*0|"StatusCode"\s*:\s*0|success)/i.test(responseBody);
      if (!event.delivered) event.error = `feishu_response:${responseBody.slice(0, 160)}`;
    } catch (error) {
      event.error = String(error?.message || error);
    }
    appendEvent(logFile, event);
    return event;
  }

  async function start(details = []) {
    return send("run_started", [
      `状态：已启动`,
      `计划：${total} 条`,
      ...details,
      `通知：小批量逐条推送；长任务每 5 条推送一次；超过 10 分钟无新结果发送心跳。`,
    ], { completed: 0, total });
  }

  async function progress({ completed, caseId, mediaType, conclusion, cumulative = "" }) {
    if (completed !== total && completed % progressEvery !== 0) return null;
    const elapsedMs = Date.now() - startedMs;
    const etaMs = completed > 0 ? (elapsedMs / completed) * (total - completed) : 0;
    return send("case_progress", [
      `进度：${completed}/${total}（${Math.round((completed / total) * 100)}%）`,
      `最新案例：${caseId}`,
      `媒体：${mediaType}`,
      `结果：${conclusion}`,
      cumulative ? `累计：${cumulative}` : "",
      `已用：约 ${minutes(elapsedMs)} 分钟；预计剩余：约 ${minutes(etaMs)} 分钟`,
    ].filter(Boolean), { completed, total, case_id: caseId, conclusion });
  }

  async function blocker({ completed, code, detail = "" }) {
    return send("run_blocked", [
      `状态：需要处理`,
      `进度：${completed}/${total}`,
      `问题：${code}`,
      detail ? `说明：${detail}` : "",
      `测试已保留现有结果，可从断点续跑。`,
    ].filter(Boolean), { completed, total, blocker_code: code });
  }

  async function complete({ completed, summary = "", outputFile = "" }) {
    return send("run_completed", [
      `状态：已完成`,
      `进度：${completed}/${total}`, 
      summary ? `汇总：${summary}` : "",
      outputFile ? `结果文件：${outputFile}` : "",
      `总耗时：约 ${minutes(Date.now() - startedMs)} 分钟`,
    ].filter(Boolean), { completed, total });
  }

  function startHeartbeat(getState) {
    heartbeatTimer = setInterval(async () => {
      if (heartbeatBusy) return;
      heartbeatBusy = true;
      try {
        const state = getState();
        await send("run_heartbeat", [
          `状态：运行中`,
          `进度：${state.completed}/${total}`,
          state.currentCaseId ? `当前案例：${state.currentCaseId}` : "",
          state.currentStage ? `当前阶段：${state.currentStage}` : "",
          `已用：约 ${minutes(Date.now() - startedMs)} 分钟`,
        ].filter(Boolean), { completed: state.completed, total, case_id: state.currentCaseId || "" });
      } finally {
        heartbeatBusy = false;
      }
    }, heartbeatMs);
    heartbeatTimer.unref();
  }

  function stopHeartbeat() {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
  }

  return { start, progress, blocker, complete, send, startHeartbeat, stopHeartbeat };
}

