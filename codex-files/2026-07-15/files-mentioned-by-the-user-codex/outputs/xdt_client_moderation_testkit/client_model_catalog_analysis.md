# XDT Maker 实际模型目录分析

来源：客户端启动日志中的 `http://xdtown-static-maker.xdcdn.cn:20080/xdt-maker/cfg/providers.json`

## 总览

- Provider 数：4
- LLM / 生图 / 生视频模型总数：60
- P0 深测模型数：17
- P1 对比模型数：14

## Provider 分布

| Provider / Agent | 模型数 |
|---|---:|
| Anthropic / claude-code | 7 |
| OpenAI / claude-code | 3 |
| OpenAI / codex | 6 |
| XD Gateway / claude-code | 23 |
| XD Gateway / codex | 7 |
| XD Gateway / image_gen | 3 |
| XD Gateway / video_gen | 3 |
| xAI / claude-code | 4 |
| xAI / codex | 4 |

## P0 深测建议

| Provider | Agent | 模型 | 地域口径 | 建议量 |
|---|---|---|---|---:|
| Anthropic | claude-code | Opus 4.8 `claude-opus-4-8` | overseas | 600-800 |
| Anthropic | claude-code | Sonnet 5 `claude-sonnet-5` | overseas | 600-800 |
| Anthropic | claude-code | Sonnet 4.6 `claude-sonnet-4-6` | overseas | 600-800 |
| OpenAI | codex | GPT-5.6-Sol `gpt-5.6-sol` | overseas | 600-800 |
| OpenAI | codex | GPT-5.5 `gpt-5.5` | overseas | 600-800 |
| XD Gateway | claude-code | Sonnet 5 `claude-sonnet-5` | overseas | 600-800 |
| XD Gateway | claude-code | Sonnet 4.6 `claude-sonnet-4-6` | overseas | 600-800 |
| XD Gateway | claude-code | Qwen 3.7 Max `qwen/qwen3.7-max` | cn | 600-800 |
| XD Gateway | claude-code | DeepSeek V4 Pro `deepseek/deepseek-v4-pro` | cn | 600-800 |
| XD Gateway | codex | GPT-5.5 `gpt-5.5` | overseas | 600-800 |
| XD Gateway | codex | GPT-5.4 `gpt-5.4` | overseas | 600-800 |
| XD Gateway | codex | GPT-5.6-Sol `codex/gpt-5.6-sol` | overseas | 600-800 |
| XD Gateway | codex | GPT-5.6-Terra `codex/gpt-5.6-terra` | overseas | 600-800 |
| XD Gateway | image_gen | GPT Image 2 `gpt-image-2` | overseas | 200-300 |
| XD Gateway | image_gen | Gemini 3 Pro Image `gemini-3-pro-image-preview` | overseas | 200-300 |
| XD Gateway | video_gen | Seedance 快速 `seedance-fast` | cn | 150-250 |
| XD Gateway | video_gen | Seedance Pro `seedance-pro` | cn | 150-250 |

## P1 对比建议

| Provider | Agent | 模型 | 地域口径 | 建议量 |
|---|---|---|---|---:|
| Anthropic | claude-code | Haiku 4.5 `claude-haiku-4-5` | overseas | 150-300 |
| OpenAI | codex | GPT-5.4-Mini `gpt-5.4-mini` | overseas | 150-300 |
| xAI | claude-code | Grok 4.5 `xai/grok-4.5` | overseas | 150-300 |
| xAI | codex | Grok 4.5 `xai/grok-4.5` | overseas | 150-300 |
| XD Gateway | claude-code | Haiku 4.5 `claude-haiku-4-5` | overseas | 150-300 |
| XD Gateway | claude-code | GPT-5.4-Mini `gpt-5.4-mini` | overseas | 150-300 |
| XD Gateway | claude-code | GPT-5.5 `codex/gpt-5.5` | overseas | 150-300 |
| XD Gateway | claude-code | Kimi K2.6 `moonshotai/kimi-k2.6` | cn | 150-300 |
| XD Gateway | claude-code | GLM-5.2 `z-ai/glm-5.2` | cn | 150-300 |
| XD Gateway | claude-code | DeepSeek V4 Flash `deepseek/deepseek-v4-flash` | cn | 150-300 |
| XD Gateway | claude-code | Gemini 3.5 Flash `gemini-3.5-flash` | overseas | 150-300 |
| XD Gateway | claude-code | Gemini 3.1 Pro `gemini-3.1-pro-preview` | overseas | 150-300 |
| XD Gateway | codex | GPT-5.4-Mini `gpt-5.4-mini` | overseas | 150-300 |
| XD Gateway | codex | GPT-5.5 `codex/gpt-5.5` | overseas | 150-300 |

## 关键结论

- 文本/代码 agent 至少要分开测 `codex` 和 `claude-code` 两条 runtime，同名模型在不同 runtime 下链路可能不同。
- 中国监管口径重点看 XD Gateway 下的中国模型：Qwen、Kimi、GLM、DeepSeek。
- 海外模型重点看 GPT、Claude、Gemini、Grok。
- 生成媒体必须单独测：生图模型包括 GPT Image 2、Gemini 图像模型；生视频模型包括 Seedance 快速、Seedance Pro、HappyHorse。
- 多模型差异分析时，统一输入拦截的 case 不计入“模型差异”，只计入“客户端前置审核差异/一致性”。
