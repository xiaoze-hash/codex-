import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");
const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");

function getFunctionSource(source, name) {
  const start = source.indexOf(`function ${name}`);
  assert.notEqual(start, -1, `${name} must exist`);
  const signatureEnd = source.indexOf(")", start);
  const bodyStart = source.indexOf("{", signatureEnd);
  let depth = 0;
  for (let i = bodyStart; i < source.length; i += 1) {
    const char = source[i];
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`could not parse ${name}`);
}

const normalizeRequirement = getFunctionSource(server, "normalizeRequirement");
const defaultTemplate = getFunctionSource(server, "defaultThemePackageTemplate");
const defaultRequirement = getFunctionSource(server, "defaultRequirement");
const judgeWithOpenAI = getFunctionSource(server, "judgeCandidateWithOpenAI");
const judgeWithModel = getFunctionSource(server, "judgeCandidateWithModel");
const chooseJudgeModelPair = getFunctionSource(server, "chooseJudgeModelPair");
const fetchProxyModelIds = getFunctionSource(server, "fetchProxyModelIds");
const taskForResponse = getFunctionSource(server, "taskForResponse");
const readRequirementForm = getFunctionSource(app, "readRequirementForm");
const loadLlmModels = getFunctionSource(app, "loadLlmModels");
const renderCandidateGrid = getFunctionSource(app, "renderCandidates");

assert.doesNotMatch(normalizeRequirement, /safetyModerationEnabled|safetyModerationModel/, "需求配置不应再包含独立安全审核开关或模型");
assert.doesNotMatch(defaultTemplate, /omni-moderation-latest|safetyModerationEnabled|safetyModerationModel/, "主题包默认模板不能依赖 omni 或安全审核配置");
assert.doesNotMatch(defaultRequirement, /omni-moderation-latest|safetyModerationEnabled|safetyModerationModel/, "默认任务不能依赖 omni 或安全审核配置");
assert.doesNotMatch(app, /omni-moderation-latest|safetyModerationEnabled|safetyModerationModel/, "前端不能内置 omni 或独立安全审核配置");
assert.doesNotMatch(server, /openAiApiUrl\("\/moderations"\)|moderateCandidateWithSafetyModel|SAFETY_MODERATION_MODEL/, "后端不能保留独立 moderation endpoint 调用链路");

assert.match(normalizeRequirement, /primaryJudgeModel/, "需求配置必须包含主判断模型 primaryJudgeModel");
assert.match(normalizeRequirement, /reviewJudgeModel/, "需求配置必须包含复核模型 reviewJudgeModel");
assert.match(readRequirementForm, /primaryJudgeModel/, "创建/编辑 UI 必须提交主判断模型");
assert.match(readRequirementForm, /reviewJudgeModel/, "创建/编辑 UI 必须提交复核模型");
assert.match(server, /GET"\s*&&\s*pathname === "\/api\/llm-models"/, "后端必须提供代理模型清单 API");
assert.match(fetchProxyModelIds, /openAiApiUrl\("\/models"\)/, "模型清单必须来自代理地址 /models");
assert.match(chooseJudgeModelPair, /models\.filter\(\(model\) => model !== primary\)/, "主判和复核默认必须优先选择不同模型");
assert.doesNotMatch(app, /primaryJudgeModel:\s*"gpt-4o-mini"/, "前端不能把主判断模型硬编码成 gpt-4o-mini");
assert.doesNotMatch(app, /reviewJudgeModel:\s*"gpt-4o-mini"/, "前端不能把复核模型硬编码成 gpt-4o-mini");
assert.match(loadLlmModels, /\/api\/llm-models/, "前端必须加载代理模型清单");
assert.match(judgeWithOpenAI, /modelName/, "模型调用应允许按配置传入模型名");
assert.match(judgeWithModel, /primaryJudgeModel/, "主判必须使用 primaryJudgeModel");
assert.match(judgeWithModel, /reviewJudgeModel/, "二次复核必须使用 reviewJudgeModel");

assert.match(judgeWithModel, /55/, "模型评分复核区间下限必须包含 55");
assert.match(judgeWithModel, /80/, "模型评分复核区间上限必须包含 80");
assert.match(judgeWithModel, /reviewJudgment/, "候选样本必须保存复核模型判断 reviewJudgment");
assert.match(judgeWithModel, /secondary_review/, "55-80 分样本必须进入二次复核状态/记录");

assert.match(taskForResponse, /finalDecision/, "响应中必须给出 finalDecision");
assert.match(taskForResponse, /manualLabel/, "响应中必须给出 manualLabel，最终以人工标注为准");
assert.match(renderCandidateGrid, /主判/, "候选卡片必须显示主判状态");
assert.match(renderCandidateGrid, /复核/, "候选卡片必须显示复核状态");
assert.match(renderCandidateGrid, /人工标注/, "候选卡片必须显示人工标注状态");

console.log("ok: two-stage review contract is implemented");
