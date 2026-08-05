import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

function columnName(index) {
  let n = index + 1;
  let result = "";
  while (n > 0) {
    const remainder = (n - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function address(row, col, rowCount = 1, colCount = 1) {
  const start = `${columnName(col)}${row + 1}`;
  const end = `${columnName(col + colCount - 1)}${row + rowCount}`;
  return rowCount === 1 && colCount === 1 ? start : `${start}:${end}`;
}

function safeName(value) {
  return String(value).replace(/[\\/?*[\]:]/g, "").slice(0, 31);
}

function matrix(headers, rows, keys) {
  return [headers, ...rows.map((row) => keys.map((key) => row[key] ?? ""))];
}

function applyHeaderStyle(range) {
  range.format.fill = { color: "#EAF1F8" };
  range.format.font = { bold: true, color: "#16324F" };
  range.format.borders = {
    preset: "outside",
    style: "thin",
    color: "#9FB3C8",
  };
}

function addTitle(sheet, title, subtitle, widthCols) {
  const titleRange = sheet.getRange(address(0, 0, 1, widthCols));
  titleRange.merge();
  sheet.getRange("A1").values = [[title]];
  const subtitleRange = sheet.getRange(address(1, 0, 1, widthCols));
  subtitleRange.merge();
  sheet.getRange("A2").values = [[subtitle]];
  sheet.getRange("A1").format.font = {
    bold: true,
    size: 16,
    color: "#16324F",
  };
  sheet.getRange("A2").format.font = { color: "#52616B" };
  sheet.getRange("A2").format.wrapText = true;
  sheet.showGridLines = false;
}

function writeTable(sheet, startRow, startCol, headers, rows, keys, freeze = false) {
  const values = matrix(headers, rows, keys);
  const range = sheet.getRange(
    address(startRow, startCol, values.length, headers.length),
  );
  range.values = values;
  applyHeaderStyle(sheet.getRange(address(startRow, startCol, 1, headers.length)));
  range.format.borders = {
    preset: "all",
    style: "thin",
    color: "#D9E2EC",
  };
  range.format.autofitColumns();
  range.format.autofitRows();
  if (freeze) sheet.freezePanes.freezeRows(startRow + 1);
  return range;
}

function setColumnWidths(sheet, specs) {
  for (const [column, widthPx] of specs) {
    sheet.getRange(`${column}:${column}`).format.columnWidthPx = widthPx;
  }
}

function addSummaryChart(sheet, report) {
  const queueCount = report.queue_scores.length;
  if (queueCount < 2) return;
  sheet.getRange(`H4:I${4 + queueCount}`).values = [
    ["队列", "综合正确率"],
    ...report.queue_scores.map((row) => [row.queue, row.accuracy]),
  ];
  applyHeaderStyle(sheet.getRange("H4:I4"));
  sheet.getRange(`I5:I${4 + queueCount}`).setNumberFormat("0.0%");
  const chartRange = sheet.getRange(`H4:I${4 + queueCount}`);
  const chart = sheet.charts.add("bar", chartRange);
  chart.setPosition("D4", "K17");
  chart.title = "队列综合正确率";
  chart.hasLegend = false;
  chart.xAxis = { axisType: "textAxis", textStyle: { fontSize: 9 } };
  chart.yAxis = {
    numberFormatCode: "0%",
    min: 0,
    max: 1,
  };
}

function addCountChart(sheet, sourceRange, startCell, endCell, title) {
  const chart = sheet.charts.add("bar", sourceRange);
  chart.setPosition(startCell, endCell);
  chart.title = title;
  chart.hasLegend = false;
  chart.xAxis = { axisType: "textAxis", textStyle: { fontSize: 8 } };
  chart.yAxis = {
    numberFormatCode: "#,##0.0",
    min: 0,
  };
}

function buildWorkbook(group, report, payload) {
  const workbook = Workbook.create();
  const summary = report.summary;
  const subtitle = `周期 ${summary.source_period} | ${summary.period} | 版本 ${summary.report_version} | 本地 dry-run`;

  const summarySheet = workbook.worksheets.add("团队汇总");
  addTitle(summarySheet, `${group} 成绩明细`, subtitle, 11);
  const summaryRows = [
    ["参与人数", summary.participant_count],
    ["任务分配数", summary.assignment_count],
    ["完成任务数", summary.completed_assignment_count],
    ["题库规模", summary.sample_scale],
    ["综合正确率", summary.average_accuracy],
    ["黑样本处置率", summary.black_handling_rate],
    ["白样本通过率", summary.white_pass_rate],
    [
      "集中错题数",
      report.wrong_distribution.summary.concentrated_question_count,
    ],
    ["角色", summary.team_roles.join("、")],
  ];
  summarySheet.getRange("A4:B13").values = [["指标", "数值"], ...summaryRows];
  applyHeaderStyle(summarySheet.getRange("A4:B4"));
  summarySheet.getRange("A4:B13").format.borders = {
    preset: "all",
    style: "thin",
    color: "#D9E2EC",
  };
  summarySheet.getRange("B9:B11").setNumberFormat("0.0%");
  setColumnWidths(summarySheet, [
    ["A", 150],
    ["B", 230],
  ]);
  addSummaryChart(summarySheet, report);
  const noteRow = report.queue_scores.length >= 2 ? 19 : 14;
  summarySheet.getRange(`A${noteRow}:K${noteRow}`).merge();
  summarySheet.getRange(`A${noteRow}`).values = [[
    `说明：${summary.person_black_white_status}；${summary.roster_validation_status}。`,
  ]];
  summarySheet.getRange(`A${noteRow}`).format.wrapText = true;
  summarySheet.getRange(`A${noteRow}:K${noteRow}`).format.rowHeightPx = 42;
  summarySheet.getRange(`A${noteRow}`).format.fill = { color: "#FFF7E6" };
  summarySheet.getRange(`A${noteRow}`).format.font = { color: "#7A4E00" };

  const peopleSheet = workbook.worksheets.add("人员成绩");
  const queueNames = [...new Set(report.queue_scores.map((row) => row.queue))];
  addTitle(peopleSheet, `${group} 人员成绩`, subtitle, 13 + queueNames.length);
  const peopleRows = report.people.map((person) => {
    const row = {
      person_id: person.person_id,
      person_name: person.person_name,
      team: person.team,
      task_count: person.task_count,
      total_questions: person.total_questions,
      correct: person.correct,
      wrong: person.wrong,
      accuracy: person.accuracy,
      wrong_count: person.wrong_count,
      black_rate: "",
      white_rate: "",
      completed: person.all_assignments_completed ? "是" : "否",
      limitation: person.black_white_status,
    };
    for (const queue of queueNames) {
      row[`queue_${queue}`] = person.queue_scores[queue]?.accuracy ?? "";
    }
    return row;
  });
  const peopleHeaders = [
    "人员账号",
    "考试人员",
    "角色名称",
    "参与任务",
    "完成题量",
    "综合正确量",
    "综合错误量",
    "综合正确率",
    "错题数量",
    "黑样本处置率",
    "白样本通过率",
    "任务全部完成",
    "限制说明",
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
    "wrong_count",
    "black_rate",
    "white_rate",
    "completed",
    "limitation",
    ...queueNames.map((queue) => `queue_${queue}`),
  ];
  writeTable(
    peopleSheet,
    3,
    0,
    peopleHeaders,
    peopleRows,
    peopleKeys,
    true,
  );
  if (peopleRows.length) {
    peopleSheet
      .getRange(address(4, 7, peopleRows.length, 1))
      .setNumberFormat("0.0%");
    if (queueNames.length) {
      peopleSheet
        .getRange(address(4, 13, peopleRows.length, queueNames.length))
        .setNumberFormat("0.0%");
    }
  }
  peopleSheet.getRange(`M5:M${4 + peopleRows.length}`).format.wrapText = true;
  setColumnWidths(peopleSheet, [
    ["A", 150],
    ["B", 110],
    ["C", 120],
    ["M", 300],
  ]);

  const queueSheet = workbook.worksheets.add("队列成绩");
  addTitle(queueSheet, `${group} 队列成绩`, subtitle, 7);
  writeTable(
    queueSheet,
    3,
    0,
    ["业务分组", "队列", "作答量", "正确", "错误", "综合正确率"],
    report.queue_scores,
    ["team", "queue", "total", "correct", "wrong", "accuracy"],
    true,
  );
  if (report.queue_scores.length) {
    queueSheet
      .getRange(address(4, 5, report.queue_scores.length, 1))
      .setNumberFormat("0.0%");
  }

  const sampleSheet = workbook.worksheets.add("黑白样本分项");
  addTitle(sampleSheet, `${group} 黑白样本分项`, subtitle, 8);
  writeTable(
    sampleSheet,
    3,
    0,
    ["业务分组", "样本类型", "题目数", "作答量", "正确", "错误", "正确率"],
    report.sample_type_scores,
    [
      "team",
      "sample_type",
      "question_count",
      "total",
      "correct",
      "wrong",
      "accuracy",
    ],
    true,
  );
  sampleSheet.getRange("G5:G6").setNumberFormat("0.0%");
  sampleSheet.getRange("A9:G10").merge();
  sampleSheet.getRange("A9").values = [[summary.person_black_white_status]];
  sampleSheet.getRange("A9").format.wrapText = true;
  sampleSheet.getRange("A9").format.fill = { color: "#FFF7E6" };

  const distribution = report.wrong_distribution;
  const distributionSheet = workbook.worksheets.add("错题分布");
  addTitle(distributionSheet, `${group} 错题分布`, subtitle, 20);
  const distributionSummaryRows = [
    ["错题记录数", distribution.summary.wrong_record_count],
    ["涉及题目数", distribution.summary.question_count],
    ["涉及人员数", distribution.summary.person_count],
    ["集中错题数", distribution.summary.concentrated_question_count],
    ["困难样本数", distribution.summary.difficult_question_count],
  ];
  distributionSheet.getRange("A4:B9").values = [
    ["指标", "数量"],
    ...distributionSummaryRows,
  ];
  applyHeaderStyle(distributionSheet.getRange("A4:B4"));
  distributionSheet.getRange("A4:B9").format.borders = {
    preset: "all",
    style: "thin",
    color: "#D9E2EC",
  };

  writeTable(
    distributionSheet,
    10,
    0,
    ["队列", "错题记录", "涉及题目", "涉及人员", "占比"],
    distribution.by_queue,
    ["category", "wrong_records", "question_count", "person_count", "share"],
  );
  writeTable(
    distributionSheet,
    10,
    6,
    ["样本类型", "错题记录", "涉及题目", "涉及人员", "占比"],
    distribution.by_sample_type,
    ["category", "wrong_records", "question_count", "person_count", "share"],
  );
  if (distribution.by_queue.length) {
    distributionSheet
      .getRange(address(11, 4, distribution.by_queue.length, 1))
      .setNumberFormat("0.0%");
  }
  if (distribution.by_sample_type.length) {
    distributionSheet
      .getRange(address(11, 10, distribution.by_sample_type.length, 1))
      .setNumberFormat("0.0%");
  }

  const labelTop = distribution.by_label.slice(0, 10);
  const personTop = distribution.by_person.slice(0, 10);
  writeTable(
    distributionSheet,
    16,
    0,
    ["标签路径", "错题记录", "涉及题目", "涉及人员", "占比"],
    labelTop,
    ["category", "wrong_records", "question_count", "person_count", "share"],
  );
  writeTable(
    distributionSheet,
    16,
    6,
    ["人员账号", "考试人员", "错题记录", "涉及题目", "占比"],
    personTop,
    ["person_id", "person_name", "wrong_records", "question_count", "share"],
  );
  if (labelTop.length) {
    distributionSheet
      .getRange(address(17, 4, labelTop.length, 1))
      .setNumberFormat("0.0%");
  }
  if (personTop.length) {
    distributionSheet
      .getRange(address(17, 10, personTop.length, 1))
      .setNumberFormat("0.0%");
  }
  writeTable(
    distributionSheet,
    30,
    0,
    ["错误类型", "错题记录", "涉及题目", "涉及人员", "占比"],
    distribution.by_error_type,
    ["category", "wrong_records", "question_count", "person_count", "share"],
  );
  if (distribution.by_error_type.length) {
    distributionSheet
      .getRange(address(31, 4, distribution.by_error_type.length, 1))
      .setNumberFormat("0.0%");
  }
  if (distribution.by_queue.length) {
    addCountChart(
      distributionSheet,
      distributionSheet.getRange(
        `A11:B${11 + distribution.by_queue.length}`,
      ),
      "M4",
      "T16",
      "错题按队列分布",
    );
  }
  if (labelTop.length) {
    addCountChart(
      distributionSheet,
      distributionSheet.getRange(`A17:B${17 + labelTop.length}`),
      "M18",
      "T32",
      "错题标签 Top 10",
    );
  }
  setColumnWidths(distributionSheet, [
    ["A", 260],
    ["B", 95],
    ["C", 95],
    ["D", 95],
    ["E", 80],
    ["G", 150],
    ["H", 120],
    ["I", 95],
    ["J", 95],
    ["K", 80],
  ]);
  distributionSheet.getRange("A17:A27").format.wrapText = true;
  distributionSheet.freezePanes.freezeRows(3);

  const wrongSummarySheet = workbook.worksheets.add("集中错题");
  addTitle(wrongSummarySheet, `${group} 集中错题`, subtitle, 18);
  const concentratedSummaryRows = [
    ["集中错题数", report.concentrated_wrong.length],
    [
      "困难样本数",
      report.concentrated_wrong.filter((row) => row.is_difficult_sample).length,
    ],
    [
      "最高单题错误率",
      report.concentrated_wrong.length
        ? Math.max(...report.concentrated_wrong.map((row) => row.error_rate))
        : 0,
    ],
  ];
  wrongSummarySheet.getRange("A4:B7").values = [
    ["指标", "数值"],
    ...concentratedSummaryRows,
  ];
  applyHeaderStyle(wrongSummarySheet.getRange("A4:B4"));
  wrongSummarySheet.getRange("A4:B7").format.borders = {
    preset: "all",
    style: "thin",
    color: "#D9E2EC",
  };
  wrongSummarySheet.getRange("B7").setNumberFormat("0.0%");
  writeTable(
    wrongSummarySheet,
    9,
    0,
    [
      "题目ID",
      "队列",
      "一级标签",
      "二级标签",
      "三级标签",
      "作答人数",
      "错误人数",
      "错误率",
      "涉及人员",
      "困难样本",
      "培训建议",
    ],
    report.concentrated_wrong,
    [
      "question_id",
      "queue",
      "label_l1",
      "label_l2",
      "label_l3",
      "answered_count",
      "wrong_count",
      "error_rate",
      "involved_people",
      "is_difficult_sample",
      "training_advice",
    ],
    true,
  );
  if (report.concentrated_wrong.length) {
    wrongSummarySheet
      .getRange(address(10, 7, report.concentrated_wrong.length, 1))
      .setNumberFormat("0.0%");
    const concentratedTop = report.concentrated_wrong.slice(0, 10);
    wrongSummarySheet.getRange(`M21:N${21 + concentratedTop.length}`).values = [
      ["题目ID", "错误人数"],
      ...concentratedTop.map((row) => [row.question_id, row.wrong_count]),
    ];
    applyHeaderStyle(wrongSummarySheet.getRange("M21:N21"));
    addCountChart(
      wrongSummarySheet,
      wrongSummarySheet.getRange(`M21:N${21 + concentratedTop.length}`),
      "M4",
      "T18",
      "集中错题 Top 10",
    );
  }
  setColumnWidths(wrongSummarySheet, [
    ["A", 150],
    ["B", 95],
    ["C", 180],
    ["D", 180],
    ["E", 180],
    ["I", 230],
    ["K", 320],
  ]);
  wrongSummarySheet
    .getRange(`C11:K${10 + report.concentrated_wrong.length}`)
    .format.wrapText = true;

  const wrongSheet = workbook.worksheets.add("错题明细");
  addTitle(wrongSheet, `${group} 错题明细`, subtitle, 14);
  writeTable(
    wrongSheet,
    3,
    0,
    [
      "人员账号",
      "考试人员",
      "题目ID",
      "队列",
      "样本类型",
      "一级标签",
      "二级标签",
      "三级标签",
      "正确结果",
      "审核结果",
      "正确标签",
      "标签结果",
      "错误类型",
      "题目内容SHA256",
    ],
    report.wrong_details,
    [
      "person_id",
      "person_name",
      "question_id",
      "queue",
      "sample_type",
      "label_l1",
      "label_l2",
      "label_l3",
      "correct_result",
      "actual_result",
      "correct_label",
      "actual_label",
      "error_type",
      "question_content_sha256",
    ],
    true,
  );
  setColumnWidths(wrongSheet, [
    ["A", 150],
    ["B", 110],
    ["F", 170],
    ["G", 170],
    ["H", 170],
    ["K", 260],
    ["L", 260],
    ["N", 390],
  ]);
  wrongSheet
    .getRange(`F5:N${4 + report.wrong_details.length}`)
    .format.wrapText = true;

  const glossarySheet = workbook.worksheets.add("指标口径说明");
  addTitle(glossarySheet, "指标口径说明", subtitle, 8);
  const glossaryRows = [
    {
      item: "成绩唯一键",
      definition: "本地任务键 + 人员账号。正式生产应使用易盾任务ID + 人员账号。",
    },
    {
      item: "错题唯一键",
      definition: "本地任务键 + 人员账号 + 题目ID。正式生产应补录易盾任务ID。",
    },
    {
      item: "综合正确率",
      definition: "得分统计导出的综合正确量 /（综合正确量 + 综合错误量）。",
    },
    {
      item: "黑白样本指标",
      definition: "由题目统计中每题正确人数/作答人数聚合；通过为白样本，其余结果为黑样本。",
    },
    {
      item: "个人黑白样本",
      definition: "不可完整计算。随机抽题导出仅列错题人员，不列个人正确题集合。",
    },
    {
      item: "集中错题",
      definition: "错误人数至少 2 人，或单题错误率至少 40% 的题目。",
    },
    {
      item: "题目内容",
      definition: "原始题目文本和媒体URL已删除，仅保留题目ID与内容SHA256。",
    },
    {
      item: "Notion 状态",
      definition: "本文件为 dry-run；未写入正式数据库。正式 upsert 前需增加人员账号和唯一键字段。",
    },
    {
      item: "花名册校验",
      definition: "本轮未提供应参与花名册，无法识别完全未参与人员。",
    },
    {
      item: "源数据",
      definition: `8 组成绩/题目文件；清洗记录 ${payload.metrics.global_summary.score_record_count} 条成绩、${payload.metrics.global_summary.wrong_record_count} 条错题。`,
    },
  ];
  writeTable(
    glossarySheet,
    3,
    0,
    ["项目", "说明"],
    glossaryRows,
    ["item", "definition"],
  );
  setColumnWidths(glossarySheet, [
    ["A", 170],
    ["B", 590],
  ]);
  glossarySheet.getRange("B5:B14").format.wrapText = true;

  for (const sheet of workbook.worksheets.items) {
    const used = sheet.getUsedRange(true);
    used.format.autofitRows();
  }
  return workbook;
}

async function sha256(filePath) {
  const bytes = await fs.readFile(filePath);
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

async function renderWorkbook(workbook, group, previewDir) {
  await fs.mkdir(previewDir, { recursive: true });
  const files = [];
  for (const sheet of workbook.worksheets.items) {
    const blob = await workbook.render({
      sheetName: sheet.name,
      autoCrop: "all",
      scale: 1,
      format: "png",
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const outputPath = path.join(
      previewDir,
      `${safeName(group)}_${safeName(sheet.name)}.png`,
    );
    await fs.writeFile(outputPath, bytes);
    files.push(outputPath);
  }
  return files;
}

async function main() {
  const payloadPath = process.argv[2];
  if (!payloadPath) {
    throw new Error("Usage: node build_real_workbooks.mjs <payload.json>");
  }
  const payload = JSON.parse(await fs.readFile(payloadPath, "utf8"));
  const outputDir = path.dirname(payloadPath);
  const xlsxDir = path.join(outputDir, "xlsx");
  const previewDir = path.resolve(
    "work/real_audit/previews",
    `${payload.iso_week}_${payload.report_version}`,
  );
  await fs.mkdir(xlsxDir, { recursive: true });
  const qa = {};

  for (const [group, report] of Object.entries(payload.metrics.teams)) {
    const workbook = buildWorkbook(group, report, payload);
    const outputPath = path.join(
      xlsxDir,
      `${group}_成绩明细_${payload.iso_week}_${payload.report_version}.xlsx`,
    );
    const formulaErrors = await workbook.inspect({
      kind: "match",
      searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A",
      options: { useRegex: true, maxResults: 300 },
      summary: "final formula error scan",
      maxChars: 4000,
    });
    const previews = await renderWorkbook(workbook, group, previewDir);
    const exported = await SpreadsheetFile.exportXlsx(workbook);
    await exported.save(outputPath);
    payload.output_files[group] = payload.output_files[group] || {};
    payload.output_files[group].excel = outputPath;
    payload.output_files[group].excel_sha256 = await sha256(outputPath);
    qa[group] = {
      workbook: outputPath,
      rendered_previews: previews,
      formula_error_scan: formulaErrors.ndjson,
    };
  }

  await fs.writeFile(payloadPath, JSON.stringify(payload, null, 2), "utf8");
  await fs.writeFile(
    path.join(
      outputDir,
      `workbook_qa_${payload.iso_week}_${payload.report_version}.json`,
    ),
    JSON.stringify(qa, null, 2),
    "utf8",
  );
  console.log(
    JSON.stringify(
      {
        outputDir,
        workbookCount: Object.keys(qa).length,
        qa,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
