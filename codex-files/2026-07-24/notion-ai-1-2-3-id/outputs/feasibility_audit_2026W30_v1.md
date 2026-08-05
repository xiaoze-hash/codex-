# 内容安全投毒成绩自动化闭环 - 只读可行性审计

生成时间：2026-07-24T11:38:20+08:00  
真实入口补充核查：2026-07-24  
审计模式：只读 / 本地 dry-run / 不写生产 Notion / 不发送正式飞书群 / 不创建易盾任务  
dry-run 任务：`YD_POISON_2026W30_TEXT_001`（合成易盾导出样例）

## 1. 总体结论

第一阶段目标技术上可行，但当前尚不能判定“生产接入就绪”。已收到易盾后台入口、登录完成说明、Notion 正式数据库链接和易盾后台菜单截图；当前仍缺真实易盾导出文件、Notion 数据库 schema、正式团队-飞书群映射和可供自动审计使用的只读授权。

本轮已完成本地离线闭环验证：

| 项目 | 结果 |
|---|---|
| 易盾成绩样例检查 | 使用合成导出样例验证，真实样例待提供 |
| 字段白名单清洗 | 通过，blocked 字段清洗后 0 泄漏 |
| 去重键 | `task_id + person_id + question_id` |
| dry-run 行数 | 原始 31 行，去重后 30 行 |
| 重复记录 | 1 条，`YD_POISON_2026W30_TEXT_001\|U005\|Q006` |
| 必填字段 | 0 个缺失 |
| 生产 Notion 写入 | 未执行，仅生成本地 upsert 计划 |
| 正式飞书发送 | 未执行，仅生成本地发送计划 |
| Excel/PDF 预览 | 已生成团队 A/B 各 1 份 |

## 2. 可行性审计状态

| 检查项 | 本轮状态 | 结论 / 缺口 |
|---|---|---|
| 易盾成绩下载方式 | 入口已确认，接口待查 | 已收到 `https://xindong.cms.dun.163.com/query/document` 和“审核学院”菜单截图；当前浏览器安全策略禁止自动访问该域名，因此仍需租户文档、真实导出文件或脱敏 HAR 确认下载接口。 |
| 易盾成绩导出样例 | 离线完成 | 已用合成 CSV 验证字段清洗、去重和指标；真实导出样例仍需提供一份脱敏文件。 |
| Notion 数据库字段结构 | 链接已确认，登录/授权待补 | 已收到页面 ID `67aa1f45fe8b8396b80e01f71e1a3508`；链接可打开，但当前审计会话未登录对应 Notion 工作空间。需要只读 integration，或由管理员导出 schema JSON。 |
| 团队与飞书群映射 | 示例完成，实际待查 | 已定义 `team -> member_group_id / leader_group_id / visibility` 示例；正式群 ID、负责人群、成员可见性策略待确认。 |
| 保留字段和删除字段 | 草案完成 | 已生成字段策略，正式上线前需由安全/合规确认。 |
| 本地 dry-run | 完成 | 已生成清洗 CSV、Notion dry-run upsert plan、飞书 dry-run send plan、团队 Excel/PDF。 |

## 3. 系统架构

```mermaid
flowchart LR
  A["调度器<br/>每周五 / 手动补跑"] --> B["任务状态机<br/>发现/下载/清洗/校验/同步/报告/待确认/发送"]
  B --> C["易盾连接器<br/>官方导出API > 后台下载接口 > Playwright"]
  C --> D["原始文件归档<br/>raw/{period}/{task_id}/sha256"]
  D --> E["字段白名单清洗<br/>删除原始内容/URL/PII/备注/模型原始分"]
  E --> F["数据校验<br/>人员/团队/题目/队列/数量/重复键"]
  F --> G["本地计算引擎<br/>人员成绩/团队成绩/集中错题"]
  G --> H["Notion 同步器<br/>dry-run -> staging -> production upsert"]
  G --> I["报告生成器<br/>团队 Excel + PDF"]
  I --> J["人工确认开关"]
  J --> K["飞书分发器<br/>摘要 webhook / 文件自建应用机器人"]
  B --> L["审计日志<br/>运行日志/文件哈希/发送记录/告警记录"]
  B --> M["告警器<br/>登录失效/下载失败/校验异常/同步失败/发送失败"]
```

## 4. 状态机与幂等键

| 状态 | 含义 | 可重试点 |
|---|---|---|
| `DISCOVERED` | 已发现易盾任务 | 可重复查询任务状态 |
| `DOWNLOADED` | 成绩文件已下载 | 以文件哈希判定是否重复下载 |
| `HASHED` | 原始文件已登记 SHA-256 | 幂等写入 run file registry |
| `CLEANED` | 白名单清洗完成 | 以源文件哈希 + policy version 复算 |
| `VALIDATED` | 数据完整性校验通过 | 失败进入告警并等待修复 |
| `NOTION_DRYRUN_PLANNED` | 生成本地 upsert 计划 | 不写生产 |
| `METRICS_READY` | 人员/团队/错题指标完成 | 可重算 |
| `REPORT_READY` | Excel/PDF 已生成 | 以文件哈希和版本判定 |
| `AWAITING_APPROVAL` | 等待人工确认发布 | 默认停止，不自动推送 |
| `SENT` | 飞书发送成功 | 以 `period + team + report_version` 防重复 |
| `FAILED` | 任一阶段失败 | 保留断点和错误上下文 |

核心唯一键：

| 用途 | 唯一键 |
|---|---|
| 成绩行去重 / Notion upsert | `task_id + person_id + question_id` |
| 团队报告发送 | `period + team + report_version` |
| 原始文件追踪 | `task_id + download_time + sha256 + data_batch` |
| 报告版本 | `period + team + report_version + file_sha256` |

## 5. 字段白名单

建议同步 Notion 的保留字段：

`unique_key`, `task_id`, `task_name`, `data_batch`, `period`, `answer_time`, `person_id`, `person_name`, `team`, `queue`, `question_id`, `sample_id_hash`, `sample_type`, `label_l1`, `label_l2`, `label_l3`, `expected_action`, `actual_action`, `is_correct`, `source_file_sha256`, `report_version`, `data_status`

本地可保留但不上传 Notion 的字段：

`sample_id`（建议只在本地用于排查，上传时改用 `sample_id_hash`）

必须删除 / 不上传 / 不群发的字段：

`original_content`, `content_url`, `snapshot_url`, `phone`, `email`, `ip`, `device_id`, `browser_fingerprint`, `raw_model_score`, `reviewer_note`, `cookie`, `authorization`, `token`

## 6. Notion 数据映射建议

| 清洗字段 | Notion 类型建议 | 说明 |
|---|---|---|
| `unique_key` | title 或 rich_text + unique index 视图 | upsert 查询主键 |
| `task_id` | rich_text / select | 易盾任务 ID |
| `data_batch` | select / rich_text | 数据批次 |
| `period` | select | 如 `2026W30` |
| `person_id` | rich_text | 人员唯一标识 |
| `person_name` | rich_text | 如需降敏，可改为仅负责人视图展示 |
| `team` | select / relation | 用于团队隔离 |
| `queue` | select | 文本/图片/视频/文档等 |
| `question_id` | rich_text | 题目 ID |
| `sample_id_hash` | rich_text | 不上传原始样本 ID |
| `sample_type` | select | black / white |
| `label_l1/l2/l3` | select / multi_select | 标签分析 |
| `expected_action` | select | 标准动作 |
| `actual_action` | select | 人员动作 |
| `is_correct` | checkbox / number | 计算前已在本地确定 |
| `source_file_sha256` | rich_text | 可追溯 |
| `report_version` | select | 如 `v1` |
| `data_status` | status | dry-run / staged / synced / invalid |

Notion 只做展示与归档，不作为成绩计算引擎。正式写入前流程应为：

1. Retrieve data source schema。
2. 校验本地白名单字段是否都能映射到正式库。
3. Query by `unique_key`。
4. 有则 PATCH page，无则 POST page。
5. 先 dry-run，再 staging，再 production。

## 7. 飞书分发建议

结论：现有自定义 webhook 适合发摘要和告警，不建议承担 Excel/PDF 文件发送。文件发送建议使用飞书企业自建应用机器人：先上传文件取得 `file_key`，再向群或负责人发送 `msg_type=file` 消息。

发送策略：

| 对象 | 内容 | 通道 |
|---|---|---|
| 团队成员群 | 团队摘要 + 本团队 Excel/PDF | 企业自建应用机器人 |
| 负责人群 | 完整人员排名 + 团队对比 | 企业自建应用机器人 |
| 告警群 | 登录失效/下载失败/同步失败/发送失败 | webhook 或自建机器人 |
| 普通成员 | 是否看他人成绩由配置控制 | 默认 self_only |

发送记录必须保存：

`period`, `team`, `report_version`, `member_group_id`, `leader_group_id`, `excel_sha256`, `pdf_sha256`, `send_unique_key`, `sent_at`, `status`

## 8. 易盾下载方式审计建议

优先级与审计动作：

| 优先级 | 方式 | 只读审计动作 |
|---|---|---|
| 1 | 官方导出 API | 向易盾客户经理/文档确认“投毒任务成绩导出” API、鉴权、分页、导出状态、下载 URL、过期时间。 |
| 2 | 后台实际下载接口 | 用只读账号打开后台，DevTools/HAR 捕获成绩下载请求，确认接口、参数、cookie 过期、文件名和状态码。 |
| 3 | Playwright 自动化 | 仅作为兜底。登录失效/验证码/SSO 时暂停流程并发告警，人工登录后从当前状态续跑。 |

本轮不能确认真实导出接口。后台入口和菜单位置已确认，但自动化访问被浏览器安全策略禁止；后续使用真实导出文件、租户文档或脱敏 HAR 完成接口判定，不绕过该限制。

## 9. 实施阶段

| 阶段 | 范围 | 退出条件 |
|---|---|---|
| P0 只读审计 | 接口、样例、schema、映射、白名单、dry-run | 本报告 + 本地预览件 |
| P1 只读连接器 | 易盾下载只读、Notion schema 读取、飞书测试群探测 | 不写生产，所有凭据走 env/keychain |
| P2 Staging 写入 | 写入 Notion staging 库、飞书测试群发送 | 幂等、续跑、告警验证通过 |
| P3 人工确认发布 | 加入审批开关，真实团队文件仍发测试群 | 负责人确认报告口径 |
| P4 生产周五自动化 | 正式库 upsert + 正式群分发 | 发送唯一键、防重复发送、审计日志齐全 |
| P5 未来扩展 | 样本后台批次、AI 抽样、自动创建易盾任务 | 第一阶段稳定运行后再做 |

## 10. 本地 dry-run 产物

| 文件 | 说明 | SHA-256 |
|---|---|---|
| `cleaned_scores_2026W30_v1.csv` | 字段白名单清洗结果 | `6bb6e195004f19df5bfaaf70dff50a95e0d51121d00df6be0e3b7d6c0643075c` |
| `notion_upsert_plan_2026W30_v1.json` | 本地 Notion upsert dry-run 计划 | `b3c7957f9ddb79dfee97e1347de740d3ccf08d831f4ecf783d2031abf8b94116` |
| `feishu_send_plan_2026W30_v1.json` | 本地飞书发送 dry-run 计划 | `8562206180976eb77af68ee980f85fa983224bb427c160c5128ff2f8d2811257` |
| `团队A_成绩明细_2026W30_v1.xlsx` | 团队 A Excel 预览 | `baee85bb49fe5939bfbb4f3a5cb84cd78dc3b8c3b90092ae41c5b280a8ee3231` |
| `团队A_投毒测试报告_2026W30_v1.pdf` | 团队 A PDF 预览 | `65fcac09c59c0ddd37ad32a13d421fdc9dc79c230c68e95ab9086d8837816bd2` |
| `团队B_成绩明细_2026W30_v1.xlsx` | 团队 B Excel 预览 | `aa23cb11f7e8c49f943fc611ecc47a854808a17a36ec8c2c7170e8577cc4dd32` |
| `团队B_投毒测试报告_2026W30_v1.pdf` | 团队 B PDF 预览 | `5d416beb014d5b65c2690117c672be154f8c52d6dd9ddab35c72dab03bf8d8e8` |
| `run_log_2026W30_v1.json` | 本地运行日志 | `e2702c453e222cbd0529df11c44cf6950b8c2fe4e1b704b6b9db053fd7bc747b` |

## 11. 下一轮真实只读审计所需输入

1. 一份真实易盾成绩导出样例，允许脱敏，但需保留字段名、任务 ID、人员 ID、题目 ID、队列、标签、标准动作、实际动作、正确性。
2. 一次成绩下载请求的脱敏 HAR，或易盾租户侧“投毒任务成绩导出”接口文档；删除 Cookie、Authorization、Token 和人员敏感信息。
3. Notion 只读 integration 并将其共享给目标数据库，凭证存入系统钥匙串；或者由管理员导出目标数据库 schema JSON。第一轮不要提供写权限。
4. 团队到飞书群的正式映射：团队名、成员群 ID、负责人群 ID、普通成员可见性、负责人名单。
5. 字段白名单的安全/合规确认。
6. 本期人员花名册和预期完成人员列表。
7. 一个飞书测试群或 sandbox 群，用于验证文件上传/发送，不触达正式群。

## 12. 参考资料

- Notion Retrieve a data source: https://developers.notion.com/reference/retrieve-a-data-source
- Notion Query a data source: https://developers.notion.com/reference/query-a-data-source
- Notion Update page: https://developers.notion.com/reference/patch-page
- 飞书自定义机器人使用指南: https://open.feishu.cn/document/client-docs/bot-v3/add-custom-bot
- 飞书上传文件 API: https://open.feishu.cn/document/server-docs/im-v1/file/create
- 飞书发送消息 API: https://open.feishu.cn/document/server-docs/im-v1/message/create
- 网易易盾内容安全 API 示例仓库: https://gitee.com/netease_yidun/antispam-java-demo
