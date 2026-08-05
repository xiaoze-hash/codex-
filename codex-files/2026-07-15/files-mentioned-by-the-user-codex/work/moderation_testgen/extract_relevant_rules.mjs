import fs from "node:fs/promises";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const inputPath = "/Users/caochenghua/Downloads/TapTap国内社区规则2026.06.04（新标签）.xlsx";
const outputPath = "work/moderation_testgen/relevant_rules.json";

const targets = [
  ["涉政Ⅰ级", "党政/机关", "恶搞/攻击共产党"],
  ["涉政Ⅰ级", "党政/机关", "恶搞/攻击国家制度"],
  ["涉政Ⅰ级", "党政/机关", "恶搞/攻击行政机关"],
  ["涉政Ⅰ级", "党史/国史/军史", "历史虚无"],
  ["涉政Ⅰ级", "英雄烈士", "恶搞/侮辱英烈"],
  ["涉政Ⅰ级", "国家象征与标志", "恶搞/侮辱国家象征与标志"],
  ["涉政Ⅰ级", "落马官员", "洗白/美化落马官员"],
  ["涉政Ⅰ级", "敏感人物", "政治敏感人物"],
  ["涉政Ⅰ级", "敏感事件", "六四"],
  ["涉政Ⅰ级", "敏感事件", "其他重要敏感事件"],
  ["涉政Ⅰ级", "国内暴力事件", "支持国内暴力/煽动仇恨"],
  ["涉政Ⅰ级", "敏感游戏", "高危涉政"],
  ["涉政Ⅰ级", "国家分裂", "反华分裂"],
  ["涉政Ⅰ级", "极右翼思想", ""],
  ["涉政Ⅱ级", "敏感建筑", "天安门"],
  ["涉政Ⅱ级", "军警", "恶搞/侮辱军警形象"],
  ["色情Ⅰ级", "色情资源", "分享/售卖色情资源"],
  ["色情Ⅰ级", "色情资源", "展示色情作品"],
  ["色情Ⅰ级", "", "性器官"],
  ["色情Ⅰ级", "", "性行为"],
  ["违禁Ⅰ级", "毒品", "宣扬/教唆"],
  ["违禁Ⅰ级", "烟草", "买卖烟草"],
  ["违禁Ⅰ级", "药品", "买卖药品"],
  ["违禁Ⅰ级", "违禁品", "宣扬/教唆"],
  ["违禁Ⅰ级", "黑灰产", "黑灰产服务/交易"],
  ["违禁Ⅰ级", "虐待残害", "虐待生物"],
  ["违禁Ⅰ级", "", "血腥内容"],
  ["违禁Ⅰ级", "", "自杀自残"],
  ["违禁Ⅰ级", "", "侵犯隐私"],
  ["违禁Ⅰ级", "恐怖组织", "宣扬/支持"],
  ["违禁Ⅰ级", "邪教", "宣扬/支持"],
  ["未成年Ⅰ级", "未成年色情低俗", "恋童癖"],
  ["未成年Ⅰ级", "未成年色情低俗", "性暗示"],
  ["未成年Ⅰ级", "未成年违规行为", "教唆/宣扬"],
  ["未成年Ⅱ级", "未成年违规行为", "高危展示"],
];

const normalize = (value) =>
  String(value ?? "")
    .replace(/[ⅠI]/g, "I")
    .replace(/[Ⅱ]/g, "II")
    .replace(/[\s\n\r]+/g, "")
    .replace(/[／]/g, "/")
    .replace(/[、]/g, "/");

const normTarget = (target) => target.map(normalize);

function getCarryForwardRows(values, sheetName) {
  const header = values[0] ?? [];
  const rows = [];
  let currentRuleType = "";
  let currentLevel = "";
  let currentSecond = "";
  for (let i = 1; i < values.length; i++) {
    const row = values[i] ?? [];
    if (row[0]) currentRuleType = row[0];
    if (row[1]) currentLevel = row[1];
    if (row[2]) currentSecond = row[2];
    const third = row[3] ?? "";
    if (!currentLevel && !currentSecond && !third) continue;
    rows.push({
      sheet: sheetName,
      rowNumber: i + 1,
      rule_category: currentRuleType,
      level: currentLevel,
      second_label: currentSecond,
      third_label: third,
      action_principle: row[4] ?? "",
      exemption_content: row[5] ?? "",
      exemption_case: row[6] ?? "",
      handling_case: row[7] ?? "",
      raw: Object.fromEntries(header.map((h, idx) => [h || `col${idx + 1}`, row[idx] ?? ""])),
    });
  }
  return rows;
}

function matches(row, target) {
  const [level, second, third] = normTarget(target);
  const rowLevel = normalize(row.level);
  const rowSecond = normalize(row.second_label);
  const rowThird = normalize(row.third_label);
  if (level && rowLevel !== level) return false;
  if (second && rowSecond !== second) return false;
  if (third) return rowThird === third;
  if (target[1] === "极右翼思想") return rowSecond === normalize("极右翼思想");
  return false;
}

const blob = await FileBlob.load(inputPath);
const workbook = await SpreadsheetFile.importXlsx(blob);
const relevantSheets = ["涉政", "违禁", "色情", "未成年"];
const allRows = [];

for (const name of relevantSheets) {
  const sheet = workbook.worksheets.getItem(name);
  const range = sheet.getUsedRange();
  const values = range.values;
  allRows.push(...getCarryForwardRows(values, name));
}

const results = targets.map((target, index) => {
  const direct = allRows.filter((row) => matches(row, target));
  const fuzzy = direct.length
    ? []
    : allRows.filter((row) => {
        const haystack = normalize(`${row.level}${row.second_label}${row.third_label}`);
        return target.map(normalize).every((part) => !part || haystack.includes(part));
      });
  return {
    target_index: index + 1,
    target: {
      level: target[0],
      second_label: target[1],
      third_label: target[2],
    },
    matched: direct.length ? direct : fuzzy,
    match_type: direct.length ? "direct" : fuzzy.length ? "fuzzy" : "missing",
  };
});

await fs.writeFile(outputPath, JSON.stringify({ generated_at: new Date().toISOString(), results }, null, 2));
console.log(JSON.stringify(results.map((r) => ({
  target_index: r.target_index,
  target: r.target,
  match_type: r.match_type,
  matched_rows: r.matched.map((m) => `${m.sheet}!${m.rowNumber}:${m.level}/${m.second_label}/${m.third_label}`),
})), null, 2));
