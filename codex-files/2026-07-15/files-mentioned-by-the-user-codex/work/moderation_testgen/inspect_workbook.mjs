import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const inputPath = "/Users/caochenghua/Downloads/TapTap国内社区规则2026.06.04（新标签）.xlsx";
const blob = await FileBlob.load(inputPath);
const workbook = await SpreadsheetFile.importXlsx(blob);

const summary = await workbook.inspect({
  kind: "workbook,sheet,table",
  maxChars: 12000,
  tableMaxRows: 8,
  tableMaxCols: 12,
  tableMaxCellChars: 120,
});
console.log(summary.ndjson);

const sheets = await workbook.inspect({
  kind: "sheet",
  include: "id,name",
  maxChars: 12000,
});
console.log("\n--- sheets ---");
console.log(sheets.ndjson);
