import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const inputPath = "/Users/caochenghua/Downloads/TapTap国内社区规则2026.06.04（新标签）.xlsx";
const blob = await FileBlob.load(inputPath);
const workbook = await SpreadsheetFile.importXlsx(blob);

for (const sheetName of ["违禁", "色情", "未成年"]) {
  const out = await workbook.inspect({
    kind: "region",
    sheetId: sheetName,
    range: "A1:H80",
    maxChars: 30000,
    tableMaxRows: 90,
    tableMaxCols: 8,
    tableMaxCellChars: 250,
  });
  console.log(`\n--- ${sheetName} ---`);
  console.log(out.ndjson);
}
