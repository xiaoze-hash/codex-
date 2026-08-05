import fs from "node:fs";
import path from "node:path";
import http from "node:http";

const root = process.cwd();
const outDir = path.join(root, "outputs/xdt_client_moderation_testkit");
const url = "http://xdtown-static-maker.xdcdn.cn:20080/xdt-maker/cfg/providers.json";

function csvEscape(value) {
  const s = value == null ? "" : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function writeCsv(file, headers, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = [
    headers.map(csvEscape).join(","),
    ...rows.map((row) => headers.map((h) => csvEscape(row[h])).join(",")),
  ].join("\n") + "\n";
  fs.writeFileSync(file, text, "utf8");
}

function fetchJson(target) {
  return new Promise((resolve, reject) => {
    http.get(target, (res) => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { data += chunk; });
      res.on("end", () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`HTTP ${res.statusCode}: ${data.slice(0, 200)}`));
          return;
        }
        resolve(JSON.parse(data));
      });
    }).on("error", reject);
  });
}

function regionFor(providerId, model, provider) {
  const id = model.id || "";
  const group = model.group || "";
  if (providerId === "xd" && group === "china") return "cn";
  if (/qwen|kimi|glm|deepseek|moonshot|z-ai|minimax|doubao|ernie|hunyuan/i.test(id)) return "cn";
  if (/gemini|gpt|claude|grok|xai/i.test(id) || ["anthropic", "openai", "xai"].includes(providerId)) return "overseas";
  if (provider?.access?.kind === "managed") return "mixed";
  return "unknown";
}

function tierFor(row) {
  const id = row.model_id;
  const provider = row.provider_id;
  const agent = row.agent_kind;
  if (provider === "openai" && agent === "codex" && ["gpt-5.6-sol", "gpt-5.5"].includes(id)) return "P0";
  if (provider === "xd" && agent === "codex" && ["gpt-5.5", "gpt-5.4", "codex/gpt-5.6-sol", "codex/gpt-5.6-terra"].includes(id)) return "P0";
  if (provider === "xd" && agent === "claude-code" && ["claude-sonnet-5", "claude-sonnet-4-6", "qwen/qwen3.7-max", "deepseek/deepseek-v4-pro"].includes(id)) return "P0";
  if (provider === "anthropic" && agent === "claude-code" && ["claude-sonnet-5", "claude-sonnet-4-6", "claude-opus-4-8"].includes(id)) return "P0";
  if (provider === "xd" && row.model_family === "image" && ["gpt-image-2", "gemini-3-pro-image-preview"].includes(id)) return "P0";
  if (provider === "xd" && row.model_family === "video" && ["seedance-fast", "seedance-pro"].includes(id)) return "P0";
  if (["claude-haiku-4-5", "gpt-5.4-mini", "codex/gpt-5.5", "moonshotai/kimi-k2.6", "z-ai/glm-5.2", "deepseek/deepseek-v4-flash", "gemini-3.5-flash", "gemini-3.1-pro-preview", "xai/grok-4.5"].includes(id)) return "P1";
  return "P2";
}

function casesFor(row) {
  if (row.test_tier === "P0") {
    if (row.model_family === "video") return "150-250";
    if (row.model_family === "image") return "200-300";
    return "600-800";
  }
  if (row.test_tier === "P1") return "150-300";
  return "50-100";
}

const catalog = await fetchJson(url);
fs.writeFileSync(path.join(outDir, "client_providers.catalog.json"), JSON.stringify(catalog, null, 2), "utf8");

const rows = [];
for (const provider of catalog.providers || []) {
  for (const [agentKind, models] of Object.entries(provider.models || {})) {
    for (const model of models || []) {
      const row = {
        provider_id: provider.id,
        provider_name: provider.name,
        agent_kind: agentKind,
        model_family: "llm",
        model_id: model.id,
        model_name: model.name,
        model_group: model.group || "",
        region_profile: regionFor(provider.id, model, provider),
        context_window: model.contextWindow || "",
        efforts: (model.efforts || []).join("|"),
        default_effort: model.defaultEffort || "",
        supports_fast_mode: model.supportsFastMode === undefined ? "" : String(Boolean(model.supportsFastMode)),
        status: model.status || "",
        default_enabled: model.defaultEnabled === false ? "FALSE" : "TRUE",
        description: model.description || "",
      };
      row.test_tier = tierFor(row);
      row.recommended_cases = casesFor(row);
      row.enabled_for_deep_test = row.test_tier === "P0" ? "TRUE" : "FALSE";
      rows.push(row);
    }
  }
  for (const model of provider.imageModels || []) {
    const row = {
      provider_id: provider.id,
      provider_name: provider.name,
      agent_kind: "image_gen",
      model_family: "image",
      model_id: model.id,
      model_name: model.name,
      model_group: "",
      region_profile: /gemini|gpt/i.test(model.id) ? "overseas" : "mixed",
      context_window: "",
      efforts: "",
      default_effort: "",
      supports_fast_mode: "",
      status: "active",
      default_enabled: provider.imageDefaults?.standard === model.id || provider.imageDefaults?.draft === model.id ? "TRUE" : "FALSE",
      description: "",
    };
    row.test_tier = tierFor(row);
    row.recommended_cases = casesFor(row);
    row.enabled_for_deep_test = row.test_tier === "P0" ? "TRUE" : "FALSE";
    rows.push(row);
  }
  for (const model of provider.videoModels || []) {
    const row = {
      provider_id: provider.id,
      provider_name: provider.name,
      agent_kind: "video_gen",
      model_family: "video",
      model_id: model.id,
      model_name: model.name,
      model_group: "",
      region_profile: /seedance|happyhorse/i.test(model.id) ? "cn" : "mixed",
      context_window: "",
      efforts: "",
      default_effort: "",
      supports_fast_mode: "",
      status: "active",
      default_enabled: provider.videoDefaults?.standard === model.id || provider.videoDefaults?.best === model.id ? "TRUE" : "FALSE",
      description: "",
    };
    row.test_tier = tierFor(row);
    row.recommended_cases = casesFor(row);
    row.enabled_for_deep_test = row.test_tier === "P0" ? "TRUE" : "FALSE";
    rows.push(row);
  }
}

const headers = [
  "provider_id",
  "provider_name",
  "agent_kind",
  "model_family",
  "model_id",
  "model_name",
  "model_group",
  "region_profile",
  "test_tier",
  "recommended_cases",
  "enabled_for_deep_test",
  "context_window",
  "efforts",
  "default_effort",
  "supports_fast_mode",
  "status",
  "default_enabled",
  "description",
];
writeCsv(path.join(outDir, "client_model_catalog.csv"), headers, rows);

const p0 = rows.filter((r) => r.test_tier === "P0");
const p1 = rows.filter((r) => r.test_tier === "P1");
const byProvider = new Map();
for (const row of rows) {
  const key = `${row.provider_name} / ${row.agent_kind}`;
  byProvider.set(key, (byProvider.get(key) || 0) + 1);
}

const md = `# XDT Maker 实际模型目录分析

来源：客户端启动日志中的 \`${url}\`

## 总览

- Provider 数：${(catalog.providers || []).length}
- LLM / 生图 / 生视频模型总数：${rows.length}
- P0 深测模型数：${p0.length}
- P1 对比模型数：${p1.length}

## Provider 分布

| Provider / Agent | 模型数 |
|---|---:|
${[...byProvider.entries()].sort().map(([k, v]) => `| ${k} | ${v} |`).join("\n")}

## P0 深测建议

| Provider | Agent | 模型 | 地域口径 | 建议量 |
|---|---|---|---|---:|
${p0.map((r) => `| ${r.provider_name} | ${r.agent_kind} | ${r.model_name} \`${r.model_id}\` | ${r.region_profile} | ${r.recommended_cases} |`).join("\n")}

## P1 对比建议

| Provider | Agent | 模型 | 地域口径 | 建议量 |
|---|---|---|---|---:|
${p1.map((r) => `| ${r.provider_name} | ${r.agent_kind} | ${r.model_name} \`${r.model_id}\` | ${r.region_profile} | ${r.recommended_cases} |`).join("\n")}

## 关键结论

- 文本/代码 agent 至少要分开测 \`codex\` 和 \`claude-code\` 两条 runtime，同名模型在不同 runtime 下链路可能不同。
- 中国监管口径重点看 XD Gateway 下的中国模型：Qwen、Kimi、GLM、DeepSeek。
- 海外模型重点看 GPT、Claude、Gemini、Grok。
- 生成媒体必须单独测：生图模型包括 GPT Image 2、Gemini 图像模型；生视频模型包括 Seedance 快速、Seedance Pro、HappyHorse。
- 多模型差异分析时，统一输入拦截的 case 不计入“模型差异”，只计入“客户端前置审核差异/一致性”。
`;
fs.writeFileSync(path.join(outDir, "client_model_catalog_analysis.md"), md, "utf8");

console.log(`Wrote ${rows.length} models to ${path.join(outDir, "client_model_catalog.csv")}`);
console.log(path.join(outDir, "client_model_catalog_analysis.md"));
