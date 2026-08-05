# 自建图床风险评估汇报版

## 一句话结论

自建图床适合长期样本资产和供应商测试，但它不是天然私有。当前建议采用：**长期稳定 URL + 长随机路径 + noindex + robots 禁止 + 禁目录 + 只公开 approved + 可撤销删除 + URL preflight**。

## 风险评估表

| 风险项 | 风险等级 | 主要风险 | 影响 | 推荐控制措施 | 汇报口径 |
|---|---:|---|---|---|---|
| 链接泄露 | 中高 | 完整公网 URL 被转发、截图、写入日志、Excel、Notion 或供应商系统 | 拿到链接的人都能访问图片 | 长随机 URL；只公开 approved；敏感链接不公开分享；泄露后删除对象/清缓存 | 自建图床不是私有鉴权，而是“知道完整链接才能访问”的半公开模型 |
| 搜索引擎收录 | 中 | URL 出现在公开页面、公开 Notion、公开频道、外部网站引用后被 Google/Bing 发现 | 图片可能被搜索引擎索引 | `X-Robots-Tag: noindex,nofollow,noarchive,nosnippet`；`robots.txt Disallow:/`；不建 sitemap/公开图库 | 通过 noindex 和禁目录降低正规搜索引擎收录风险 |
| 目录枚举/路径可猜 | 高 | 使用 1.jpg、2.jpg、task-123.jpg 等可枚举路径 | 陌生人可批量扫图 | 32 位以上随机 hash；按年月分层但文件名随机；禁止目录列表 | URL 设计必须不可枚举，这是长期直链安全的核心 |
| 中国大陆访问不稳定 | 中 | Cloudflare/R2 跨境访问受地区、运营商、企业网络影响 | 供应商或大陆用户偶发拉图失败 | 使用稳定自定义域名；放宽图片路径 WAF；测试多 UA；预检 30s 超时 | 大陆可拉图需要实际 preflight，浏览器能打开不代表供应商能拉 |
| 供应商机器拉图失败 | 中高 | Java/Go/Python UA、无 Referer、TLS、WAF、Bot Challenge 导致 403/超时 | 供应商结果失真，被误判为通过/失败 | 不对图片域名加 Access；关闭 JS Challenge；Browser/Java UA 双预检；检查 content-type | 正式导出前必须做供应商视角的 URL 可访问性检查 |
| 长期 URL 被覆盖 | 中 | 同一个 URL 后续图片内容变化 | 历史测试结果失真，不可追溯 | 一图一 URL；不覆盖对象；内容变更生成新 URL | 长期样本 URL 必须不可变，保证历史评测可信 |
| Notion/Excel 泄露 | 中 | 长期 URL 存在 Notion、CSV、Excel、报告、聊天记录中 | 链接扩散后难以控制 | Notion 不公开分享；报告最小范围流转；供应商签名 URL 脱敏；可撤销删除 | Notion 是资产沉淀层，不是公开图库 |
| Cloudflare/R2 合规风控 | 中 | 灰黑样本、敏感样本可能触发平台规则或投诉 | 域名/对象/账号受限制 | 只存必要 approved；raw/rejected 不公开；保留删除能力；不做公开 gallery | 自建可控不等于无平台风险，需要最小公开面 |

## 推荐方案对比表

| 方案 | 适合程度 | 优点 | 缺点 | 结论 |
|---|---:|---|---|---|
| postimg.cc 第三方图床 | 低 | 快速、免费、临时分享方便 | 不可控、可能删图/限流、无法配置 noindex/robots、机器拉图不稳定、不适合灰黑样本 | 只适合临时分享，不适合正式样本源 |
| 完全公开自建图床 | 低 | 访问最简单 | 可被收录、可被枚举、陌生人可访问 | 不推荐 |
| 短期签名 URL | 中 | 泄露后自动过期，安全性更强 | 不适合长期写入 Notion/CSV/历史报告 | 可用于临时 vendor-test，不适合作为主链接 |
| Cloudflare Access 保护图片域名 | 中低 | 鉴权强，陌生人打不开 | 供应商 API/机器通常无法登录拉图 | 适合后台，不适合图片直链 |
| 长期稳定 URL + 不可枚举 + noindex + 可撤销 | 高 | 长期可存、供应商可拉、Google 不易收录、泄露后可删 | 拿到完整 URL 的人仍可访问 | 当前阶段最佳折中方案 |

## 推荐目录与权限设计

| 目录 | 是否公开 | 用途 | 规则 |
|---|---:|---|---|
| `/approved/` | 是，公网直链 | 长期样本 URL、供应商测试 | 长随机文件名；noindex；禁目录；可删除撤销 |
| `/vendor-test/` | 可选，短期公开 | 临时供应商测试 | 可设置 7-30 天清理，不进入长期样本库 |
| `/raw/` | 否 | 原始候选图 | 不生成公网 URL |
| `/pending/` | 否 | 待审核图 | 不公开 |
| `/rejected/` | 否 | 拒绝/忽略样本 | 不公开 |
| `/internal/` | 否 | 内部文件 | 不公开 |

## 正式导出检查清单

- URL 必须以 `https://img.gupiaozhanshen.com/approved/` 开头
- 禁止 `localhost`、`127.0.0.1`、`/storage/`、`/raw/`、`/rejected/`
- 禁止 `example.invalid`
- HTTP 状态必须是 200
- `Content-Type` 必须是 `image/*`
- 文件大小必须大于 0
- Browser UA 可访问
- Java UA 可访问
- 响应头包含 `X-Robots-Tag: noindex`
- 不返回 HTML 错误页
- 不要求登录
- URL 不可枚举

## 思维导图

```mermaid
mindmap
  root((自建图床风险评估))
    目标
      长期存储URL
      大陆/供应商可拉图
      不想陌生人访问
      不想被Google收录
      不使用大陆平台/CDN
    核心结论
      不是天然私有
      知道完整URL即可访问
      采用半公开不可枚举模型
      泄露后可撤销删除
    主要风险
      链接泄露
      搜索引擎收录
      目录枚举
      大陆访问不稳定
      供应商机器拉图失败
      历史URL被覆盖
      Notion/Excel泄露
      Cloudflare/R2风控
    控制措施
      长随机hash路径
      X-Robots-Tag noindex
      robots.txt Disallow
      禁止目录列表
      只公开approved
      URL preflight
      一图一URL不覆盖
      删除撤销机制
    不推荐
      postimg正式使用
      完全公开图库
      短期签名作为主链接
      图片域名加Cloudflare Access
    推荐方案
      长期稳定URL
      不可枚举路径
      noindex
      禁目录
      可撤销
      供应商可直接拉
```

## 流程图

```mermaid
flowchart TD
  A["图片进入平台<br>候选图 / 人工入库 / approved"] --> B{"是否进入长期图床？"}
  B -- "否" --> B1["raw / pending / rejected<br>不公开，不生成公网URL"]
  B -- "是" --> C["生成长期稳定URL<br>img.gupiaozhanshen.com/approved/长随机hash.jpg"]

  C --> D["安全控制"]
  D --> D1["长随机路径<br>不可枚举"]
  D --> D2["X-Robots-Tag noindex<br>robots.txt Disallow"]
  D --> D3["禁止目录列表<br>根路径/目录返回404或403"]
  D --> D4["一图一URL<br>不覆盖对象"]
  D --> D5["可撤销删除<br>泄露后404"]

  C --> E["供应商测试前预检"]
  E --> E1["Browser UA HTTP 200"]
  E --> E2["Java UA HTTP 200"]
  E --> E3["Content-Type=image/*"]
  E --> E4["非HTML错误页"]
  E --> E5["30s超时复测"]

  E --> F{"预检是否通过？"}
  F -- "通过" --> G["进入正式导出包<br>Notion/CSV/供应商测试"]
  F -- "失败" --> H["进入异常清单<br>修URL / 修WAF / 重新转存"]

  G --> I["长期沉淀"]
  I --> I1["Notion样本库"]
  I --> I2["供应商结果对比"]
  I --> I3["共同放过/漏判复盘"]

  G --> J{"链接是否泄露或需下线？"}
  J -- "是" --> K["删除对象 / 清缓存 / 标记revoked"]
  J -- "否" --> L["继续长期可用"]
```

## 汇报总结

> 自建图床适合作为长期样本资产和供应商测试图片源，但安全模型不是“完全私有”，而是“知道完整链接才能访问”。因此需要用长随机 URL、noindex、robots 禁止、禁目录、只公开 approved、URL preflight 和可撤销删除机制，把陌生人发现、搜索引擎收录、供应商拉图失败和历史结果失真的风险降到最低。
