import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const [html, app, css] = await Promise.all([
  readFile(path.join(root, "public/index.html"), "utf8"),
  readFile(path.join(root, "public/app.js"), "utf8"),
  readFile(path.join(root, "public/styles.css"), "utf8")
]);

assert.match(css, /\.candidate-grid\s*\{[\s\S]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(260px,\s*1fr\)\)[\s\S]*gap:\s*16px/);
assert.match(css, /\.thumb\s*\{[\s\S]*aspect-ratio:\s*16\s*\/\s*9/);
assert.match(css, /\.thumb img\s*\{[\s\S]*object-fit:\s*contain/);
assert.match(css, /\.candidate-review-workbench\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(380px,\s*440px\)/, "筛选应折叠进主区，详情保持 380–440px");
assert.match(css, /\.candidate-card\.active-detail\s*\{[\s\S]*border-left:/);
assert.doesNotMatch(css.match(/\.candidate-card\.active-detail\s*\{[\s\S]*?\}/)?.[0] || "", /box-shadow:\s*0\s+0\s+0\s+3px/);

assert.match(html, /id="toggleCandidateFilters"[\s\S]*>筛选</);
assert.match(html, /id="candidateActiveFilters"/);
assert.match(html, /id="candidateBatchToolbar"[^>]*hidden/);
assert.match(html, /id="clearCandidateSelection"[^>]*>取消选择</);
assert.match(html, /id="selectVisibleCandidates"[^>]*>全选可入库项</);
assert.match(html, /id="candidateDetailPrevButton"[\s\S]*id="candidateDetailNextButton"/);
assert.match(html, /候选详情基础信息|>基础信息</);
assert.match(html, />模型建议</);
assert.match(html, />人工标签</);
assert.match(html, />处理记录</);
assert.match(html, /id="candidateDetailLabelGroup"/);
assert.match(html, /id="candidateDetailSaveNextButton"/);
assert.match(html, /id="candidateDetailMoreMenu"/);

assert.match(app, /评分[^`]*\$\{[^}]*score[^}]*\}[^`]*风险/);
assert.match(app, /data-candidate-more/);
assert.doesNotMatch(app.match(/function renderCandidates\(task\)[\s\S]*?function renderCurrentTask/)?.[0] || "", /candidate-links|data-url-preflight-candidate|data-purge-approved/, "低频链接和URL操作不应平铺在卡片");
assert.match(app, /candidateBatchToolbar\.hidden\s*=\s*selected\.length\s*===\s*0/);
assert.match(app, /candidateDetailApproveButton\.textContent\s*=\s*candidate\.reviewStatus\s*===\s*"approved"\s*\?\s*"保存修改"/);
assert.match(app, /function selectAdjacentCandidate\s*\(/);
assert.match(app, /renderLabelGroupOptions\(els\.candidateDetailLabelGroup/);
assert.match(app, /candidateDetailLabelGroup.*addEventListener\("change"/);

console.log("PASS: image candidate dense grid and detail workbench contract");
