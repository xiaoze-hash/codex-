import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
const js = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");

const module = html.match(/<section[^>]+id="module-candidates"[\s\S]*?<details class="surface current-task-detail-surface"/)?.[0] || "";
assert(module, "应定位图片候选标注模块");

assert.match(module, /candidate-review-workbench/, "候选页应是人工复核工作台布局");
assert.match(module, /candidate-review-filters[\s\S]*candidateSourceFilter[\s\S]*candidateTaskFilter[\s\S]*candidateReviewStatusFilter[\s\S]*candidateThemePackageFilter[\s\S]*candidateSortSelect/, "筛选区应包含来源、任务、状态、主题包、评分排序");
assert.match(module, /candidate-review-main[\s\S]*id="candidateGrid"/, "中间应保留候选网格");
assert.match(module, /candidate-detail-panel[\s\S]*candidateDetailImage[\s\S]*candidateDetailOcr[\s\S]*candidateDetailSourceLink[\s\S]*candidateDetailReasons[\s\S]*candidateDetailPrimaryLabel[\s\S]*candidateRejectReason/, "右侧详情面板应包含大图、OCR、来源链接、模型理由、标签编辑和驳回原因");
for (const id of ["candidateDetailApproveButton", "candidateDetailIgnoreButton", "candidateDetailNeedsReviewButton", "candidateDetailCopyUrlButton"]) {
  assert.match(module, new RegExp(`id="${id}"`), `详情操作按钮缺失：${id}`);
}
assert.match(module, /没有候选样本[\s\S]*下一步建议/, "空状态应有明确说明和下一步建议");

assert.match(css, /\.candidate-review-workbench\s*{[\s\S]*grid-template-columns:[\s\S]*minmax\(360px,\s*440px\)/, "CSS 应定义中间网格+右侧详情面板布局");
assert.match(css, /\.candidate-detail-panel\s*{[\s\S]*position:\s*sticky/, "详情面板应 sticky");
assert.match(css, /\.candidate-detail-image/, "应有详情大图样式");
assert.match(css, /\.candidate-card\.active-detail/, "选中候选卡应有高亮样式");

assert.match(js, /selectedCandidateId/, "state 应记录当前选中候选");
assert.match(js, /candidateTaskFilter:\s*document\.querySelector\("#candidateTaskFilter"\)/, "JS 应注册任务筛选");
assert.match(js, /candidateReviewStatusFilter:\s*document\.querySelector\("#candidateReviewStatusFilter"\)/, "JS 应注册状态筛选");
assert.match(js, /function renderCandidateDetailPanel/, "JS 应渲染右侧详情面板");
assert.match(js, /function selectCandidateForDetail/, "JS 应支持选中候选后刷新详情");
assert.match(js, /confirmBulkApprove/, "批量入库应有选择确认");
assert.match(js, /selectedReadyCandidateIds\(\)[\s\S]*reviewCandidates\(ids, "approved"\)/, "批量入库必须基于已勾选 ready 项");
assert.doesNotMatch(js, /filteredCandidates\([^)]*\)\.map\([^)]*\)[\s\S]*reviewCandidates\([^,]+, "approved"\)/, "不得把当前筛选/全量候选直接批量入库");
assert.match(html, /\/styles\.css\?v=43/);
assert.match(html, /\/app\.js\?v=55/);

console.log("OK candidate review workbench contract verified");
