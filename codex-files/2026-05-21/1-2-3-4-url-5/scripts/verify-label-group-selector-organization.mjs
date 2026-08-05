import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync("public/app.js", "utf8");

assert.match(app, /function\s+sortedLabelGroups\s*\(/, "标签组下拉应使用统一排序函数");
assert.match(app, /localeCompare\([\s\S]*?["']zh-CN["']/, "标签路径应使用中文自然排序");
assert.match(app, /<optgroup label=/, "标签组下拉应按一级标签分组");
assert.match(app, /labelGroupOptionText\s*\(/, "标签组选项应使用统一可读文案");
assert.match(app, /function\s+labelPrimarySortParts\s*\(/, "一级/二级标签组应按业务域和级别排序");
assert.match(app, /const\s+levelRank[\s\S]*一级[\s\S]*二级/, "一级标签应排在二级标签之前");
assert.match(app, /label-group-search/, "每个标签组选择器应提供搜索框");
assert.match(app, /filterLabelGroups\s*\(/, "搜索应过滤名称和一二三级标签");
assert.match(app, /selectedId[\s\S]*includeDisabled/, "当前已选停用标签应仍能回显");

console.log("OK label-group selector organization verified");
