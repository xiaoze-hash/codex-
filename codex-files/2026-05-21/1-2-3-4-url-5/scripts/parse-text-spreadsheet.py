#!/usr/bin/env python3
import json
import sys
from pathlib import Path

try:
    from openpyxl import load_workbook
except ImportError:
    print(json.dumps({"error": "缺少 openpyxl，无法解析 XLSX"}, ensure_ascii=False))
    raise SystemExit(2)

path = Path(sys.argv[1])
workbook = load_workbook(path, read_only=True, data_only=True)
sheet = workbook[workbook.sheetnames[0]]
rows = []
for row in sheet.iter_rows(values_only=True):
    rows.append(["" if value is None else str(value) for value in row])
print(json.dumps({"sheet": sheet.title, "rows": rows}, ensure_ascii=False))
