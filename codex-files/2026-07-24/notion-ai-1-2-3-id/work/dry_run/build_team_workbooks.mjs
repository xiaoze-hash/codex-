import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

function colName(index) {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function addr(row, col, rowCount = 1, colCount = 1) {
  const start = `${colName(col)}${row + 1}`;
  const end = `${colName(col + colCount - 1)}${row + rowCount}`;
  return rowCount === 1 && colCount === 1 ? start : `${start}:${end}`;
}

function pctText(value) {
  return `${(Number(value || 0) * 100).toFixed(1)}%`;
}

async function fileSha256(filePath) {
  const data = await fs.readFile(filePath);
  return crypto.createHash("sha256").update(data).digest("hex");
}

function safeSheetName(name) {
  return String(name).replace(/[\\/?*[\]:]/g, "").slice(0, 31);
}

function asMatrix(headers, rows, keys) {
  return [
    headers,
    ...rows.map((row) => keys.map((key) => row[key] ?? "")),
  ];
}

function setHeaderStyle(range) {
  try {
    range.format.fill = { color: "#EAF1F8" };
    range.format.font = { bold: true, color: "#16324F" };
  } catch (_error) {
    // Formatting is non-critical for dry-run correctness.
  }
}

function setSectionStyle(range, fill = "#F8FAFC") {
  try {
    range.format.fill = { color: fill };
    range.format.borders = { preset: "outside", style: "thin", color: "#CBD5E1" };
  } catch (_error) {
    // Formatting is non-critical for dry-run correctness.
  }
}

function writeTable(sheet, startRow, startCol, headers, rows, keys, options = {}) {
  const matrix = asMatrix(headers, rows, keys);
  const range = sheet.getRange(addr(startRow, startCol, matrix.length, headers.length));
  range.values = matrix;
  setHeaderStyle(sheet.getRange(addr(startRow, startCol, 1, headers.length)));
  try {
    range.format.borders = { preset: "all", style: "thin", color: "#D9E2EC" };
    range.format.autofitColumns();
    range.format.autofitRows();
  } catch (_error) {
    // Formatting is non-critical for dry-run correctness.
  }
  if (options.freeze) {
    try {
      sheet.freezePanes.freezeRows(startRow + 1);
    } catch (_error) {}
  }
  return range;
}

function addTitle(sheet, title, subtitle, widthCols = 8) {
  const titleRange = sheet.getRange(addr(0, 0, 1, widthCols));
  try {
    titleRange.merge();
  } catch (_error) {}
  sheet.getRange("A1").values = [[title]];
  const subtitleRange = sheet.getRange(addr(1, 0, 1, widthCols));
  try {
    subtitleRange.merge();
  } catch (_error) {}
  sheet.getRange("A2").values = [[subtitle]];
  try {
    sheet.getRange("A1").format.font = { bold: true, size: 16, color: "#16324F" };
    sheet.getRange("A2").format.font = { color: "#64748B" };
    sheet.showGridLines = false;
  } catch (_error) {}
}

function addQueueChart(sheet, queueRows) {
  if (!queueRows.length) return;
  const chartRows = [["队列", "正确率(%)"], ...queueRows.map((row) => [row.queue, Math.round(Number(row.accuracy || 0) * 1000) / 10])];
  const range = sheet.getRange(addr(13, 0, chartRows.length, 2));
  range.values = chartRows;
  setHeaderStyle(sheet.getRange(addr(13, 0, 1, 2)));
  try {
    sheet.getRange(addr(14, 1, chartRows.length - 1, 1)).setNumberFormat("0.0");
    const chart = sheet.charts.add("bar", range);
    chart.setPosition("D14", "K28");
    chart.title = "队列正确率 (%)";
    chart.hasLegend = false;
    chart.xAxis = { axisType: "textAxis", textStyle: { fontSize: 9 } };
    chart.yAxis = { numberFormat: "0", valueMin: 0, valueMax: 100 };
  } catch (_error) {
    // Charts are helpful, but the source table remains the audit source of truth.
  }
}

function buildWorkbook(team, report, payload) {
  const workbook = Workbook.create();
  const summary = report.summary;
  const subtitle = `周期 ${summary.period} | 版本 ${summary.report_version} | 任务 ${summary.task_ids.join(", ")}`;

  const summarySheet = workbook.worksheets.add("团队汇总");
  addTitle(summarySheet, `${team} 成绩明细`, subtitle, 9);
  const kpis = [
    { metric: "团队参与人数", value: summary.participant_count },
    { metric: "完成人数", value: summary.completed_count },
    { metric: "团队平均正确率", value: pctText(summary.average_accuracy) },
    { metric: "黑样本处置率", value: pctText(summary.black_handling_rate) },
    { metric: "白样本通过率", value: pctText(summary.white_pass_rate) },
    { metric: "样本规模", value: summary.sample_scale },
    { metric: "未完成人员", value: summary.missing_person_ids.join("、") || "无" },
  ];
  writeTable(summarySheet, 3, 0, ["指标", "数值"], kpis, ["metric", "value"]);
  addQueueChart(summarySheet, report.queue_scores);
  setSectionStyle(summarySheet.getRange("A4:B10"));

  const peopleSheet = workbook.worksheets.add("人员成绩");
  addTitle(peopleSheet, `${team} 人员成绩`, subtitle, 12);
  const queueNames = [...new Set(report.queue_scores.map((row) => row.queue))];
  const peopleRows = report.people.map((person) => {
    const base = {
      person_id: person.person_id,
      person_name: person.person_name,
      team: person.team,
      task_count: person.task_count,
      total_questions: person.total_questions,
      correct: person.correct,
      wrong: person.wrong,
      accuracy: person.accuracy,
      black_handling_rate: person.black_handling_rate,
      white_pass_rate: person.white_pass_rate,
      wrong_count: person.wrong,
    };
    for (const queue of queueNames) {
      base[`queue_${queue}`] = person.queue_scores[queue]?.accuracy ?? "";
    }
    return base;
  });
  const peopleHeaders = [
    "人员ID",
    "姓名",
    "团队",
    "参与任务",
    "总题量",
    "正确数量",
    "错误数量",
    "正确率",
    "黑样本处置率",
    "白样本通过率",
    "错题数量",
    ...queueNames.map((queue) => `${queue}正确率`),
  ];
  const peopleKeys = [
    "person_id",
    "person_name",
    "team",
    "task_count",
    "total_questions",
    "correct",
    "wrong",
    "accuracy",
    "black_handling_rate",
    "white_pass_rate",
    "wrong_count",
    ...queueNames.map((queue) => `queue_${queue}`),
  ];
  writeTable(peopleSheet, 3, 0, peopleHeaders, peopleRows, peopleKeys, { freeze: true });
  try {
    peopleSheet.getRange(addr(4, 7, peopleRows.length, 3)).setNumberFormat("0.0%");
    if (queueNames.length) {
      peopleSheet.getRange(addr(4, 11, peopleRows.length, queueNames.length)).setNumberFormat("0.0%");
    }
  } catch (_error) {}

  const queueSheet = workbook.worksheets.add("队列成绩");
  addTitle(queueSheet, `${team} 队列成绩`, subtitle, 7);
  writeTable(
    queueSheet,
    3,
    0,
    ["团队", "队列", "题量", "正确", "错误", "正确率"],
    report.queue_scores,
    ["team", "queue", "total", "correct", "wrong", "accuracy"],
    { freeze: true },
  );
  try {
    queueSheet.getRange(addr(4, 5, report.queue_scores.length, 1)).setNumberFormat("0.0%");
  } catch (_error) {}

  const sampleSheet = workbook.worksheets.add("黑白样本分项");
  addTitle(sampleSheet, `${team} 黑白样本分项`, subtitle, 7);
  writeTable(
    sampleSheet,
    3,
    0,
    ["团队", "样本类型", "题量", "正确", "错误", "正确率"],
    report.sample_type_scores,
    ["team", "sample_type", "total", "correct", "wrong", "accuracy"],
    { freeze: true },
  );
  try {
    sampleSheet.getRange(addr(4, 5, report.sample_type_scores.length, 1)).setNumberFormat("0.0%");
  } catch (_error) {}

  const concentratedSheet = workbook.worksheets.add("集中错题");
  addTitle(concentratedSheet, `${team} 集中错题`, subtitle, 10);
  writeTable(
    concentratedSheet,
    3,
    0,
    ["题目ID", "队列", "一级标签", "二级标签", "三级标签", "作答人数", "错误人数", "错误率", "涉及人员", "困难样本", "培训建议"],
    report.concentrated_wrong,
    ["question_id", "queue", "label_l1", "label_l2", "label_l3", "answered_count", "wrong_count", "error_rate", "involved_people", "is_difficult_sample", "training_advice"],
    { freeze: true },
  );
  try {
    concentratedSheet.getRange(addr(4, 7, report.concentrated_wrong.length, 1)).setNumberFormat("0.0%");
  } catch (_error) {}

  const wrongSheet = workbook.worksheets.add("错题明细");
  addTitle(wrongSheet, `${team} 错题明细`, subtitle, 11);
  writeTable(
    wrongSheet,
    3,
    0,
    ["团队", "人员ID", "姓名", "题目ID", "队列", "样本类型", "一级标签", "二级标签", "三级标签", "标准动作", "实际动作"],
    report.wrong_details,
    ["team", "person_id", "person_name", "question_id", "queue", "sample_type", "label_l1", "label_l2", "label_l3", "expected_action", "actual_action"],
    { freeze: true },
  );

  const glossarySheet = workbook.worksheets.add("指标口径说明");
  addTitle(glossarySheet, "指标口径说明", subtitle, 9);
  const glossaryRows = [
    { item: "唯一键", definition: "易盾任务ID + 人员ID + 题目ID；用于 Notion upsert 和本地去重。" },
    { item: "正确率", definition: "正确数量 / 总题量。" },
    { item: "黑样本处置率", definition: "黑样本中实际动作等于标准动作的比例，通常衡量应拦截样本处置能力。" },
    { item: "白样本通过率", definition: "白样本中实际动作等于标准动作的比例，通常衡量误杀控制能力。" },
    { item: "集中错题", definition: "按团队和题目聚合，错误率较高或错误人数较多的题目。" },
    { item: "困难样本", definition: "本 dry-run 中定义为错误率 >= 40% 且错误人数 >= 2；正式口径可配置。" },
    { item: "字段安全", definition: "本表不包含原始样本内容、URL、手机号、邮箱、备注、模型原始分等 blocked_fields。" },
    { item: "生产状态", definition: "本文件为本地 dry-run 预览，不代表已写入 Notion 或已推送飞书。" },
    { item: "源文件哈希", definition: payload.source_file_sha256 },
  ];
  writeTable(glossarySheet, 3, 0, ["项目", "说明"], glossaryRows, ["item", "definition"]);
  try {
    glossarySheet.getRange("B4:B12").format.wrapText = true;
    glossarySheet.getRange("B4:B12").format.columnWidthPx = 520;
  } catch (_error) {}

  for (const sheet of workbook.worksheets.items) {
    try {
      sheet.getUsedRange(true).format.autofitRows();
    } catch (_error) {}
  }

  return workbook;
}

async function renderWorkbook(workbook, team, previewDir) {
  await fs.mkdir(previewDir, { recursive: true });
  const rendered = [];
  for (const sheet of workbook.worksheets.items) {
    const sheetName = sheet.name;
    try {
      const blob = await workbook.render({ sheetName, autoCrop: "all", scale: 1, format: "png" });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const filePath = path.join(previewDir, `${team}_${safeSheetName(sheetName)}.png`);
      await fs.writeFile(filePath, bytes);
      rendered.push(filePath);
    } catch (_error) {
      rendered.push(`render_failed:${sheetName}`);
    }
  }
  return rendered;
}

async function main() {
  const payloadPath = process.argv[2];
  if (!payloadPath) {
    throw new Error("Usage: node build_team_workbooks.mjs <dry_run_payload.json>");
  }
  const payload = JSON.parse(await fs.readFile(payloadPath, "utf8"));
  const outputDir = path.dirname(payloadPath);
  const period = payload.metrics.global_summary.period;
  const version = payload.metrics.global_summary.report_version;
  const previewDir = path.resolve("work/dry_run/previews", `${period}_${version}`);
  const qa = {};

  for (const [team, report] of Object.entries(payload.metrics.teams)) {
    const workbook = buildWorkbook(team, report, payload);
    const outputPath = path.join(outputDir, `${team}_成绩明细_${period}_${version}.xlsx`);
    const errors = await workbook.inspect({
      kind: "match",
      searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A",
      options: { useRegex: true, maxResults: 200 },
      summary: "formula error scan",
      maxChars: 4000,
    });
    const previews = await renderWorkbook(workbook, team, previewDir);
    const xlsx = await SpreadsheetFile.exportXlsx(workbook);
    await xlsx.save(outputPath);
    payload.output_files[team] = payload.output_files[team] || {};
    payload.output_files[team].excel = outputPath;
    qa[team] = {
      workbook: outputPath,
      rendered_previews: previews,
      formula_error_scan: errors.ndjson,
    };
  }

  await fs.writeFile(payloadPath, JSON.stringify(payload, null, 2), "utf8");

  const sendPlanPath = path.join(outputDir, `feishu_send_plan_${period}_${version}.json`);
  const sendPlan = JSON.parse(await fs.readFile(sendPlanPath, "utf8"));
  for (const record of sendPlan.records) {
    const files = payload.output_files[record.team] || {};
    if (files.excel) {
      record.excel_file = files.excel;
      record.excel_sha256 = await fileSha256(files.excel);
    }
    if (files.pdf) {
      record.pdf_file = files.pdf;
      record.pdf_sha256 = await fileSha256(files.pdf);
    }
  }
  await fs.writeFile(sendPlanPath, JSON.stringify(sendPlan, null, 2), "utf8");
  await fs.writeFile(path.join(outputDir, `workbook_qa_${period}_${version}.json`), JSON.stringify(qa, null, 2), "utf8");
  console.log(JSON.stringify({ payloadPath, outputDir, qa }, null, 2));
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
