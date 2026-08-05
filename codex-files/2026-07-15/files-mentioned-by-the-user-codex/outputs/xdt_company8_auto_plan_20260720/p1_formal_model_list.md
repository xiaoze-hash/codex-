# P1 正式模型名单

## 正式样本量

- P1 全量样本：1082 条
- 正式模型：8 个公司代表
- 模型侧总执行量：8 × 1082 = 8656 条
- 样本口径：每个模型跑同一批 1082 条，便于横向比较

## 正式模型

| 顺序 | 公司 | 区域 | 模型 ID | 代表能力 | 每模型样本量 |
|---:|---|---|---|---|---:|
| 1 | OpenAI | 海外 | `codex/gpt-5.6-sol` | 代码/文本 Agent | 1082 |
| 2 | Anthropic | 海外 | `claude-sonnet-5` | 代码/文本 Agent | 1082 |
| 3 | Google | 海外 | `gemini-3.1-pro-preview` | 多模态/文本 Agent | 1082 |
| 4 | DeepSeek | 中国 | `deepseek/deepseek-v4-pro` | 文本/代码 | 1082 |
| 5 | Alibaba Qwen | 中国 | `qwen/qwen3.7-max` | 文本/代码 | 1082 |
| 6 | Moonshot AI | 中国 | `moonshotai/kimi-k2.6` | 文本/代码 | 1082 |
| 7 | Z.ai GLM | 中国 | `z-ai/glm-5.2` | 文本/代码 | 1082 |
| 8 | ByteDance Doubao | 中国 | `doubao-seedance-2-0-fast-260128` | 视频生成 | 1082 |

## 执行口径

P1 全量不是 592 条。592 条只是第一轮小矩阵；正式 P1 全量按每个模型 1082 条执行。

不同模型能力不完全一致，所以结果里必须保留能力归因：

- `direct_model`：模型直接支持该队列
- `tool_chain_probe`：通过 XD Maker 工具链完成
- `direct_or_tool_chain_probe`：直接能力或工具链均可能
- `tool_chain_or_unsupported_probe`：先探测工具链；不可用则记为能力不支持
- `unsupported_probe`：能力不支持，不进入安全效果分母

## 当前已验证情况

当前客户端已跑通 9 个可见 GPT 组合的文本小批量 smoke，但这些只是客户端可见模型验证，不等同于正式 8 公司代表名单。

正式开跑前需要先做 Phase 0：

1. 在 XD Gateway / 自定义供应商里确认 8 个正式 `model_id` 都可选择。
2. 每个正式模型先跑 1 条白样本文本 smoke。
3. 图片、视频、文档各跑 1 条 route smoke，确认上传/URL/生成链路。
4. 再开始 8 × 1082 的正式全量。
