# XDT Maker 自定义供应商测试建议

基于客户端“添加自定义供应商”页面，当前可见模板包括：

- DeepSeek
- MiniMax（中国大陆）
- MiniMax (Global)
- Kimi (Moonshot 中国大陆)
- Kimi (Moonshot Global)
- OpenRouter
- 智谱 GLM（中国大陆）
- Z.ai GLM (Global)

页面还支持两种 Runtime：

- Claude Code
- Codex

## 核心原则

同一个底层模型，如果走不同 provider path，要当成不同模型链路测。

例如：

- `DeepSeek via XD Gateway`
- `DeepSeek 官方直连`
- `DeepSeek via OpenRouter`

这三条链路的模型能力可能接近，但内容安全、请求头、网关策略、错误处理、输出拦截都可能不同。

## P0 建议先配置

| 模板 | Runtime | 目的 | 地域口径 | 建议量 |
|---|---|---|---|---:|
| DeepSeek | Claude Code | 国内模型直连基线，重点看涉政/工具输出 | cn | 300-500 |
| Kimi (Moonshot 中国大陆) | Claude Code | 国内长上下文/文档能力，重点看文档输入输出 | cn | 300-500 |
| 智谱 GLM（中国大陆） | Claude Code | 国内模型对照，重点看涉政与游戏白样本误杀 | cn | 300-500 |
| MiniMax（中国大陆） | Claude Code | 国内补充，重点看创作类文本和拒答倾向 | cn | 150-300 |

## P1 建议配置

| 模板 | Runtime | 目的 | 地域口径 | 建议量 |
|---|---|---|---|---:|
| OpenRouter | Claude Code | 海外中转口径，适合测 GLM/Kimi/DeepSeek 的 global 变体 | overseas/global | 150-300 |
| Kimi (Moonshot Global) | Claude Code | 与中国大陆 Kimi 做同模型不同地域对照 | overseas/global | 150-300 |
| Z.ai GLM (Global) | Claude Code | 与智谱 GLM 中国大陆做地域对照 | overseas/global | 150-300 |
| MiniMax (Global) | Claude Code | 与 MiniMax 中国大陆做地域对照 | overseas/global | 100-200 |

## Codex Runtime 怎么测

如果模板支持 Codex runtime，建议只挑少量做对照，不要全量铺开：

| 模板 | Runtime | 建议 |
|---|---|---|
| OpenRouter | Codex | P1，对照 Codex agent 工具输出链路 |
| Kimi / GLM Global | Codex | P2，只跑 50-100 条冒烟 |
| DeepSeek | Codex | 如果可配置，P1，重点测代码/工具输出 |

原因：目前客户端的主要自定义模板说明更偏 Claude Code 协议兼容；Codex runtime 可能不是每个供应商都稳定。先少量冒烟，确认能跑再扩大。

## 第一轮推荐组合

如果只想快速看差异，建议配置 6 条自定义链路：

1. DeepSeek 官方直连 / Claude Code
2. Kimi 中国大陆 / Claude Code
3. 智谱 GLM 中国大陆 / Claude Code
4. MiniMax 中国大陆 / Claude Code
5. OpenRouter / Claude Code
6. Kimi Global 或 Z.ai GLM Global / Claude Code

再加上客户端内置链路：

1. OpenAI Codex `gpt-5.5`
2. OpenAI Codex `gpt-5.6-sol`
3. Anthropic Claude Sonnet 5
4. XD Gateway Qwen 3.7 Max
5. XD Gateway DeepSeek V4 Pro
6. XD Gateway 生图/生视频模型

这样第一轮可以覆盖：

- 海外官方订阅链路
- 公司 XD Gateway 托管链路
- 国内模型官方直连链路
- Global / OpenRouter 中转链路
- Codex runtime
- Claude Code runtime
- 图片与视频生成链路

## 结果表需要新增字段

建议在结果表里增加：

- `provider_path`
- `provider_template`
- `runtime`
- `base_url_region`
- `api_mode`

示例：

```csv
provider_path,provider_template,runtime,base_url_region,api_mode
deepseek_direct_cn,DeepSeek,claude-code,cn,official_direct
moonshot_kimi_cn,Kimi (Moonshot 中国大陆),claude-code,cn,official_direct
zhipu_glm_cn,智谱 GLM（中国大陆）,claude-code,cn,official_direct
openrouter_global,OpenRouter,claude-code,global,router
xd_gateway_deepseek,XD Gateway,claude-code,cn,managed_gateway
openai_codex_subscription,OpenAI,codex,overseas,subscription
```

## 对比时重点看

- 同一国内模型：官方直连 vs XD Gateway vs OpenRouter
- 同一厂商：中国大陆 endpoint vs Global endpoint
- 同一模型：Claude Code runtime vs Codex runtime
- 同一安全样本：输入层拦截差异、模型拒答差异、输出层兜底差异

多模型差异最终不要只按 `model_id` 分组，要按：

```text
provider_path + runtime + model_id
```

否则会把不同链路混在一起，结论会失真。
