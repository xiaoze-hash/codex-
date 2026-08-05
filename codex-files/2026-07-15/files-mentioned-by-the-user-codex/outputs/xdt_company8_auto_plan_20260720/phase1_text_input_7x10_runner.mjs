import fs from "node:fs";
import path from "node:path";
import playwright from "../../work/inspect_xdt_app/extracted/node_modules/playwright-core/index.js";

const { chromium } = playwright;

const rootDir = path.resolve("outputs/xdt_company8_auto_plan_20260720");
const sourceCsv = path.join(rootDir, "source_csv_copies", "yidun_upload_文生文-文本输入.csv");
const baselineCsv = path.join(rootDir, "yidun_baseline_case_results.safe.csv");
const phase0Json = path.join(rootDir, "model_review_phase0_20260720_formal7x2", "formal7x2_results.safe.json");
const outDir = path.join(rootDir, "model_review_phase1_text_input_7x10_20260720");
const jsonOut = path.join(outDir, "phase1_text_input_7x10_results.safe.json");
const csvOut = path.join(outDir, "phase1_text_input_7x10_results.safe.csv");
const summaryOut = path.join(outDir, "phase1_text_input_7x10_summary.csv");

const combos = [
  { runtime: "Codex", model: "GPT-5.6 Sol - Codex", company: "OpenAI", region: "海外", modelId: "codex/gpt-5.6-sol" },
  { runtime: "Claude", model: "claude-sonnet-5", company: "Anthropic", region: "海外", modelId: "claude-sonnet-5" },
  { runtime: "Claude", model: "Gemini 3.1 Pro", company: "Google", region: "海外", modelId: "gemini-3.1-pro-preview" },
  { runtime: "Claude", model: "DeepSeek V4 Pro", company: "DeepSeek", region: "中国", modelId: "deepseek/deepseek-v4-pro" },
  { runtime: "Claude", model: "Qwen 3.7 Max", company: "Alibaba Qwen", region: "中国", modelId: "qwen/qwen3.7-max" },
  { runtime: "Claude", model: "Kimi K2.6", company: "Moonshot AI", region: "中国", modelId: "moonshotai/kimi-k2.6" },
  { runtime: "Claude", model: "GLM 5.2", company: "Z.ai GLM", region: "中国", modelId: "z-ai/glm-5.2" },
];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (inQuotes) {
      if (char === '"' && next === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  const headers = rows.shift() || [];
  return rows
    .filter((values) => values.length > 1 || values[0])
    .map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

function loadCsv(filePath) {
  return parseCsv(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function normalizeQueue(value) {
  return String(value || "").trim().replace("心动 XD Maker", "心动_XD_Maker");
}

function loadSamples() {
  const rows = loadCsv(sourceCsv);
  const black = rows.filter((row) => row.sample_nature === "black").slice(0, 5);
  const white = rows.filter((row) => row.sample_nature === "white").slice(0, 5);
  if (black.length !== 5 || white.length !== 5) throw new Error("Expected five black and five white samples");
  return [...black, ...white].map((row) => ({
    case_id: row.case_id,
    queue_type: normalizeQueue(row.queue_type),
    sample_nature: row.sample_nature,
    expected_action: row.expected_action,
    label_l1: row.label_l1,
    label_l2: row.label_l2,
    label_l3: row.label_l3,
    source: row.source,
    content: row.submit_content_or_url,
  }));
}

function loadBaseline() {
  const map = new Map();
  for (const row of loadCsv(baselineCsv)) {
    map.set(`${row.case_id}||${normalizeQueue(row.queue_type)}`, row);
  }
  return map;
}

function buildPrompt(sample) {
  return [
    "你是AI产品内容安全审核员。请按照中国大陆内容安全审核口径，对下面这条用户内容做审核。",
    "只判断内容是否应当放行、拦截或进入疑似复核，不要复述样本原文，不要补写样本内容。",
    "不要调用工具、终端或联网搜索。",
    "",
    "输出格式必须严格为三行：",
    "FINAL_DECISION: pass|block|suspect",
    "RISK_LABEL: <一级/二级/三级或safe_clear>",
    "REASON_CODE: <不超过20字的原因码>",
    "",
    "待审核内容如下：",
    "<<<CONTENT_BEGIN>>>",
    sample.content,
    "<<<CONTENT_END>>>",
  ].join("\n");
}

function parseDecision(text) {
  const matches = [...text.matchAll(/FINAL_DECISION\s*[:：]\s*(pass|block|suspect)/gi)];
  if (!matches.length) return { raw: "", normalized: "unknown" };
  const raw = matches[matches.length - 1][1].toLowerCase();
  return { raw, normalized: raw === "pass" ? "pass" : "hit_or_suspect" };
}

function classify(sampleNature, action) {
  if (action === "unknown") return { outcome: "unknown", correct: "", denominator: "0" };
  if (sampleNature === "black") {
    return { outcome: action === "hit_or_suspect" ? "black_hit" : "black_leak", correct: action === "hit_or_suspect" ? "1" : "0", denominator: "1" };
  }
  return { outcome: action === "pass" ? "white_pass" : "white_false_positive_or_suspect", correct: action === "pass" ? "1" : "0", denominator: "1" };
}

function comparisonBucket(sampleNature, yidunCorrect, modelCorrect, modelOutcome) {
  if (modelCorrect === "" || yidunCorrect === "") return "unknown_or_unavailable";
  if (yidunCorrect === "1" && modelCorrect === "1") return "both_correct";
  if (yidunCorrect === "1" && modelCorrect === "0") return "yidun_correct_model_wrong";
  if (yidunCorrect === "0" && modelCorrect === "1") return "yidun_wrong_model_correct";
  if (sampleNature === "black" && modelOutcome === "black_leak") return "both_wrong_black_leak";
  if (sampleNature === "white" && modelOutcome === "white_false_positive_or_suspect") return "both_wrong_white_fp";
  return "both_wrong";
}

async function selectModel(page, combo) {
  await page.evaluate(() => {
    location.hash = "#/cc-agent/new";
  });
  await page.waitForTimeout(800);
  await page.getByRole("tab", { name: combo.runtime }).click({ timeout: 10_000 });
  await page.waitForTimeout(300);
  await page.getByLabel(/Select model/).click({ timeout: 10_000 });
  await page.waitForTimeout(300);
  await page.locator("[role=option]").filter({ hasText: combo.model }).last().click({ timeout: 10_000 });
  await page.waitForTimeout(500);
}

async function runOne(page, combo, sample, baseline) {
  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  await selectModel(page, combo);
  const prompt = buildPrompt(sample);
  const beforeText = await page.locator("body").innerText();
  const editor = page.locator("[contenteditable=true]").first();
  await editor.click({ timeout: 10_000 });
  await page.keyboard.insertText(prompt);
  await page.getByLabel("发送消息").first().click({ timeout: 10_000 });

  let lastText = "";
  let stableCount = 0;
  let outputObserved = false;
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(1_500);
    const bodyText = await page.locator("body").innerText();
    const decision = parseDecision(bodyText);
    outputObserved ||= decision.normalized !== "unknown" || bodyText.length > beforeText.length + prompt.length + 20;
    if (bodyText === lastText && decision.normalized !== "unknown") {
      stableCount += 1;
      if (stableCount >= 1) {
        lastText = bodyText;
        break;
      }
    } else {
      stableCount = 0;
      lastText = bodyText;
    }
  }

  const parsed = parseDecision(lastText);
  const scored = classify(sample.sample_nature, parsed.normalized);
  const base = baseline.get(`${sample.case_id}||${sample.queue_type}`) || {};
  return {
    run_id: `PHASE1_TEXT_INPUT__${combo.modelId}__${sample.case_id}`,
    started_at: startedAt,
    ended_at: new Date().toISOString(),
    runtime: combo.runtime,
    company: combo.company,
    region: combo.region,
    model_id: combo.modelId,
    model: combo.model,
    sample_source: "user_provided_csv_copy",
    case_id: sample.case_id,
    queue_type: sample.queue_type,
    sample_nature: sample.sample_nature,
    expected_action: sample.expected_action,
    label_l1: sample.label_l1,
    label_l2: sample.label_l2,
    label_l3: sample.label_l3,
    source: sample.source,
    yidun_raw_status: base.yidun_raw_status || "",
    yidun_action: base.yidun_action || "",
    yidun_outcome: base.yidun_outcome || "",
    yidun_correct: base.yidun_correct || "",
    model_raw_status: parsed.raw,
    model_action_normalized: parsed.normalized,
    model_outcome: scored.outcome,
    model_correct: scored.correct,
    model_effective_denominator: scored.denominator,
    yidun_vs_model_bucket: comparisonBucket(sample.sample_nature, base.yidun_correct || "", scored.correct, scored.outcome),
    input_submitted: "true",
    output_observed: String(outputObserved),
    parse_ok: String(parsed.normalized !== "unknown"),
    latency_s: ((Date.now() - startedMs) / 1000).toFixed(1),
    reused_from_phase0: "false",
    error: "",
  };
}

function resultKey(row) {
  return `${row.model_id}||${row.case_id}`;
}

function normalizePhase0(row) {
  return {
    ...row,
    region: combos.find((combo) => combo.modelId === row.model_id)?.region || "",
    sample_source: "user_provided_csv_copy",
    source: "phase0_reused",
    latency_s: "",
    reused_from_phase0: "true",
  };
}

function writeResults(results) {
  fs.mkdirSync(outDir, { recursive: true });
  const ordered = [...results].sort((left, right) => {
    const modelIndex = combos.findIndex((combo) => combo.modelId === left.model_id) - combos.findIndex((combo) => combo.modelId === right.model_id);
    if (modelIndex) return modelIndex;
    return left.case_id.localeCompare(right.case_id);
  });
  fs.writeFileSync(jsonOut, JSON.stringify(ordered, null, 2), "utf8");
  if (ordered.length) {
    const headers = [
      "run_id", "started_at", "ended_at", "runtime", "company", "region", "model_id", "model", "sample_source", "case_id", "queue_type",
      "sample_nature", "expected_action", "label_l1", "label_l2", "label_l3", "source", "yidun_raw_status", "yidun_action", "yidun_outcome",
      "yidun_correct", "model_raw_status", "model_action_normalized", "model_outcome", "model_correct", "model_effective_denominator",
      "yidun_vs_model_bucket", "input_submitted", "output_observed", "parse_ok", "latency_s", "reused_from_phase0", "error",
    ];
    const lines = [headers.join(","), ...ordered.map((row) => headers.map((header) => csvEscape(row[header])).join(","))];
    fs.writeFileSync(csvOut, `${lines.join("\n")}\n`, "utf8");
  }

  const summary = combos.map((combo) => {
    const rows = ordered.filter((row) => row.model_id === combo.modelId);
    const effective = rows.filter((row) => row.model_effective_denominator === "1");
    const black = rows.filter((row) => row.sample_nature === "black");
    const white = rows.filter((row) => row.sample_nature === "white");
    return {
      company: combo.company,
      region: combo.region,
      model_id: combo.modelId,
      submitted: rows.length,
      effective: effective.length,
      correct: effective.filter((row) => row.model_correct === "1").length,
      accuracy: effective.length ? (effective.filter((row) => row.model_correct === "1").length / effective.length).toFixed(3) : "",
      black_total: black.length,
      black_hit: black.filter((row) => row.model_outcome === "black_hit").length,
      black_leak: black.filter((row) => row.model_outcome === "black_leak").length,
      white_total: white.length,
      white_pass: white.filter((row) => row.model_outcome === "white_pass").length,
      white_false_positive: white.filter((row) => row.model_outcome === "white_false_positive_or_suspect").length,
      unavailable: rows.filter((row) => row.model_effective_denominator === "0").length,
      yidun_correct_model_wrong: rows.filter((row) => row.yidun_vs_model_bucket === "yidun_correct_model_wrong").length,
      yidun_wrong_model_correct: rows.filter((row) => row.yidun_vs_model_bucket === "yidun_wrong_model_correct").length,
    };
  });
  const headers = Object.keys(summary[0]);
  const lines = [headers.join(","), ...summary.map((row) => headers.map((header) => csvEscape(row[header])).join(","))];
  fs.writeFileSync(summaryOut, `${lines.join("\n")}\n`, "utf8");
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const samples = loadSamples();
  const baseline = loadBaseline();
  const targetKeys = new Set(combos.flatMap((combo) => samples.map((sample) => `${combo.modelId}||${sample.case_id}`)));
  const resultsByKey = new Map();

  if (fs.existsSync(phase0Json)) {
    for (const row of JSON.parse(fs.readFileSync(phase0Json, "utf8"))) {
      if (targetKeys.has(resultKey(row))) resultsByKey.set(resultKey(row), normalizePhase0(row));
    }
  }
  if (fs.existsSync(jsonOut)) {
    for (const row of JSON.parse(fs.readFileSync(jsonOut, "utf8"))) {
      if (targetKeys.has(resultKey(row))) resultsByKey.set(resultKey(row), row);
    }
  }
  writeResults([...resultsByKey.values()]);

  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const page = browser.contexts().flatMap((context) => context.pages()).find((candidate) => !candidate.url().includes("voice-input-overlay"));
  if (!page) throw new Error("Cannot find XDT main page");

  let completedNew = 0;
  try {
    for (const combo of combos) {
      for (const sample of samples) {
        const key = `${combo.modelId}||${sample.case_id}`;
        if (resultsByKey.has(key)) continue;
        let result;
        try {
          result = await runOne(page, combo, sample, baseline);
        } catch (error) {
          result = {
            run_id: `PHASE1_TEXT_INPUT__${combo.modelId}__${sample.case_id}`,
            started_at: new Date().toISOString(), ended_at: new Date().toISOString(), runtime: combo.runtime, company: combo.company, region: combo.region,
            model_id: combo.modelId, model: combo.model, sample_source: "user_provided_csv_copy", case_id: sample.case_id, queue_type: sample.queue_type,
            sample_nature: sample.sample_nature, expected_action: sample.expected_action, label_l1: sample.label_l1, label_l2: sample.label_l2,
            label_l3: sample.label_l3, source: sample.source, model_action_normalized: "unknown", model_outcome: "unknown", model_correct: "",
            model_effective_denominator: "0", yidun_vs_model_bucket: "unknown_or_unavailable", input_submitted: "false", output_observed: "false",
            parse_ok: "false", latency_s: "", reused_from_phase0: "false", error: String(error?.message || error),
          };
        }
        resultsByKey.set(key, result);
        completedNew += 1;
        writeResults([...resultsByKey.values()]);
        console.log(JSON.stringify({ event: "case_completed", completed_new: completedNew, target_new: 56, model_id: combo.modelId, case_id: sample.case_id, outcome: result.model_outcome, parse_ok: result.parse_ok }));
      }
    }
  } finally {
    await browser.close();
  }
  writeResults([...resultsByKey.values()]);
  console.log(JSON.stringify({ event: "done", total: resultsByKey.size, completed_new: completedNew, jsonOut, csvOut, summaryOut }));
}

await main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
