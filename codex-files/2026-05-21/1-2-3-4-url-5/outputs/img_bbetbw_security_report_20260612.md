# img.bbetbw.com 图床安全措施与风险评估报告

生成时间：2026-06-12 19:50:24 CST  
评估对象：`img.bbetbw.com`  
关联后台：`redbull.bbetbw.com`  
项目定位：黑样本/内容安全样本采集、入库、导出与供应商测试支撑平台

---

## 1. 结论摘要

`img.bbetbw.com` 当前采用的是“长期稳定可访问图床 + 低发现性控制”的安全模型，而不是“登录鉴权私有图床”模型。

当前模型可以概括为：

> 知道完整图片 URL 的人可以长期访问；不知道完整 URL 的人不应容易通过目录、搜索引擎或规律路径发现图片。

从检查结果看，当前已具备以下基础安全措施：

- 图床域名与后台域名分离；
- 后台 `redbull.bbetbw.com` 走 Cloudflare Access；
- 图床 `img.bbetbw.com` 走 Cloudflare 代理；
- 根目录和主要目录前缀不可浏览，返回 404；
- `robots.txt` 已全站禁止搜索引擎抓取；
- `/approved/` 路径已配置 `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`；
- 当前 Cloudflare 对部分非浏览器/Java UA 有拦截能力；
- 项目代码中已有“正式导出只允许 public approved R2 URL”的验证脚本；
- 项目代码中已有 rejected/ignored 不应进入正式导出、不应暴露公开 URL 的校验思路。

当前主要剩余风险是：

- 完整图片 URL 一旦外泄，任何人均可长期访问；
- 检查发现历史数据里存在大量 `https://img.bbetbw.com/raw/...` URL，并且抽样 raw 图片可以公网访问；这符合“长期可访问”目标，但需要确认 raw URL 是否允许外发；
- `X-Robots-Tag` 目前确认覆盖 `/approved/`，但建议扩展到整个图床域名，覆盖 `/raw/`、`/rejected/`、`/vendor-test/` 等路径；
- Cloudflare 缓存可能导致删除 R2 对象后旧 URL 短时间仍可访问，需要配套 purge 流程；
- Java UA 当前被 Cloudflare 1010 拦截，安全上有一定防爬效果，但可能影响易盾、云上等供应商服务端拉图；
- R2 访问密钥已配置，应定期确认最小权限、避免截图或外泄。

---

## 2. 当前安全模型说明

当前图床更适合定义为：

```text
长期稳定样本图床。
完整 URL 持有人可访问。
安全目标不是登录鉴权，而是：
1. 不开放目录浏览；
2. 不被搜索引擎收录；
3. 路径高熵、不可猜；
4. 非正式入库样本不进入正式导出；
5. 支持删除与 Cloudflare cache purge；
6. 管理后台由 Cloudflare Access 单独保护。
```

这与签名 URL 的模型不同。

签名 URL 更适合短期预览、短期外发和临时供应商测试；但如果业务目标是 Notion、CSV、供应商测试包中的图片链接长期可访问，则不建议把签名 URL 作为主 URL。

---

## 3. 已实施的安全措施

### 3.1 后台与图床域名分离

当前架构：

```text
redbull.bbetbw.com  -> 私有后台 / Cloudflare Access 保护
img.bbetbw.com      -> 公开图片图床 / R2 + Cloudflare 代理
```

安全价值：

- 后台管理入口与图片访问入口分离；
- 后台权限、图床访问、供应商拉图可以分别配置；
- 避免把后台 Access 规则误套到供应商图片 URL；
- 避免把公开图片域名误当作后台管理入口。

### 3.2 后台由 Cloudflare Access 保护

`redbull.bbetbw.com` 经 Cloudflare Access 保护。

安全价值：

- 外部访问后台需要通过 Cloudflare Access 身份校验；
- 后台不是裸露的公网 Node 服务；
- 团队成员可通过邮箱/身份策略授权，而不需要共享固定后台 token。

注意事项：

- Cloudflare Access 保护后台，不保护 `img.bbetbw.com` 上的公开图片；
- 图床上的完整图片 URL 仍是公开可访问 URL。

### 3.3 图床走 Cloudflare 代理

检查 DNS 结果显示 `img.bbetbw.com` 解析到 Cloudflare IP：

```text
104.21.72.138
172.67.151.38
```

安全价值：

- 图床访问经过 Cloudflare；
- 可使用 Cloudflare 的缓存、WAF、Bot 管理、Transform Rules、响应头规则；
- 可隐藏后端 R2/S3 访问细节。

### 3.4 不开放目录列表

实测结果：

```text
https://img.bbetbw.com/           -> HTTP 404
https://img.bbetbw.com/approved/  -> HTTP 404
https://img.bbetbw.com/raw/       -> HTTP 404
https://img.bbetbw.com/rejected/  -> HTTP 404
```

安全价值：

- 无法通过打开目录列出图片；
- 降低批量发现样本 URL 的风险；
- 符合“知道完整 URL 才能访问”的安全模型。

### 3.5 robots.txt 全站禁止搜索引擎抓取

实测：

```text
https://img.bbetbw.com/robots.txt -> HTTP 200
```

内容包含：

```txt
User-agent: *
Disallow: /

# img.bbetbw.com is a non-indexable image asset host for approved sample URLs.
```

响应头包含：

```text
cache-control: no-store
```

安全价值：

- 告知合规搜索引擎不要抓取、不要索引图床内容；
- 降低 Google/Bing 等搜索引擎收录样本图片的概率。

限制：

- `robots.txt` 不是访问控制；
- 不阻止知道完整 URL 的人访问；
- 不阻止不遵守 robots 的爬虫访问。

### 3.6 `/approved/` 配置了 X-Robots-Tag

实测 `/approved/` 路径响应头包含：

```text
x-robots-tag: noindex, nofollow, noarchive, nosnippet
```

安全价值：

- 降低图片 URL 被搜索引擎索引的风险；
- 避免搜索引擎缓存摘要、快照和归档；
- 比单纯 robots.txt 更接近对象级别的反索引控制。

建议：

- 将该响应头规则扩展到整个 `img.bbetbw.com` 域名；
- 至少覆盖 `/approved/`、`/raw/`、`/rejected/`、`/vendor-test/`。

### 3.7 Cloudflare 对部分非浏览器 UA 有拦截

使用 Java UA 测试：

```text
User-Agent: Java/1.8.0_202
```

访问 `/approved/` 返回：

```text
HTTP/2 403
error code: 1010
```

安全价值：

- 对部分自动化访问、非浏览器爬虫有拦截效果；
- 可降低低成本批量爬取风险。

业务风险：

- 内容安全供应商可能使用 Java/Go/Python 服务端程序拉图；
- 如果供应商拉图被 Cloudflare 拦截，会表现为“图片下载失败”，而不是模型检测失败；
- 后续供应商测试前必须做 vendor preflight。

### 3.8 本地项目启用 R2 作为存储后端

安全检查中确认 `.env` 里使用 R2 配置：

```text
STORAGE_PROVIDER=r2
R2_PUBLIC_BASE_URL=https://img.bbetbw.com
R2_BUCKET=image-tupian-pipeline
R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
R2_ACCESS_KEY_ID=SET
R2_SECRET_ACCESS_KEY=SET
```

说明：

- 未在报告中展示任何密钥值；
- 密钥应继续只保存在本机 `.env` 或安全 secret store；
- 不应通过截图、Telegram、Notion、Git 提交泄露。

### 3.9 正式导出 URL 有代码级保护思路

项目中存在以下验证脚本：

```text
scripts/verify-poison-export-public-only.mjs
scripts/preflight-poison-export-urls.mjs
scripts/verify-rejected-review-hides-url.mjs
```

这些脚本体现的安全策略包括：

- 正式 vendor/detection 导出只允许 `approved/` URL；
- 排除 `localhost`、`127.0.0.1`、`/storage/`、`/raw/`、`/rejected/`；
- rejected/ignored 不应进入正式样本导出；
- 导出前可检查浏览器 UA 和 Java UA 的实际可访问性。

---

## 4. 当前检查发现

### 4.1 HTTP 检查结果

```text
https://img.bbetbw.com/
状态：HTTP 404
说明：根目录不可浏览

https://img.bbetbw.com/robots.txt
状态：HTTP 200
说明：robots.txt 存在，全站 Disallow

https://img.bbetbw.com/approved/
状态：HTTP 404
响应头：X-Robots-Tag 已存在
说明：approved 目录不可浏览，且有 noindex 控制

https://img.bbetbw.com/raw/
状态：HTTP 404
说明：raw 目录不可浏览

https://img.bbetbw.com/rejected/
状态：HTTP 404
说明：rejected 目录不可浏览
```

### 4.2 raw 图片抽样检查结果

本地历史数据中发现大量 `https://img.bbetbw.com/raw/...` URL。抽样访问一个具体 raw 图片 URL：

```text
HTTP/2 200
content-type: image/png
content-length: 136268
server: cloudflare
cache-control: max-age=14400
cf-cache-status: HIT
```

含义：

- raw 目录本身不可浏览；
- 但知道完整 raw 图片 URL 的人可以访问具体图片；
- 该行为符合“完整 URL 长期可访问”的模型；
- 但 raw URL 不应随意出现在公开页面、外部群、公共 Notion 或正式供应商包中，除非业务明确允许。

### 4.3 本地 URL 分布信号

本地数据扫描发现：

```text
img.bbetbw.com/raw/... URL：约 1388 条
img.bbetbw.com/approved/... URL：本次扫描未发现
img.bbetbw.com/rejected/... URL：本次扫描未发现
```

说明：

- 历史数据里主要保存的是 raw URL；
- 如果正式供应商测试需要 approved URL，需要确认入库/导出流程是否已经把 approved URL 正确生成并写入正式数据集；
- 若当前正式导出仍依赖 raw URL，则应调整为 approved-only。

---

## 5. 剩余风险分析

### 5.1 完整 URL 外泄后的长期访问风险

风险描述：

- 当前设计允许图片 URL 长期可访问；
- 一旦完整 URL 被发到公开群、公开文档、公开网页、供应商外部系统，任何拿到链接的人都可以长期访问；
- noindex/robots 不能阻止直接访问。

风险等级：中到高，取决于样本敏感度和外发范围。

建议：

- 明确内部规范：哪些场景可以外发图片 URL；
- 正式外发只使用 `approved/` URL；
- raw URL 尽量只在内部后台和内部排查中使用；
- 外发文档避免包含 raw/rejected/ignored URL。

### 5.2 raw URL 长期可访问的语义风险

风险描述：

- raw 图片是未经过最终入库确认的候选素材；
- 即使长期访问符合图床设计，也不一定适合对外流转；
- raw 样本可能包含低质量、误采集、版权风险、业务不相关或未确认标签的内容。

风险等级：中。

建议：

- 保留 raw 长期可访问可以接受；
- 但正式样本包、供应商测试包、Notion 正式报告应只使用 `approved/`；
- raw URL 可用于内部追溯，不作为正式样本身份。

### 5.3 搜索引擎反索引覆盖不完整风险

风险描述：

- 当前确认 `/approved/` 有 `X-Robots-Tag`；
- 但建议确认具体图片对象和其他路径如 `/raw/` 是否也带同样响应头；
- 如果 raw 图片对象没有 `X-Robots-Tag`，理论上仍可能被部分搜索引擎或第三方索引系统记录。

风险等级：中。

建议 Cloudflare Transform Rule：

```text
条件：
http.host eq "img.bbetbw.com"

响应头：
X-Robots-Tag: noindex, nofollow, noarchive, nosnippet
```

如需更窄范围：

```text
http.host eq "img.bbetbw.com" and (
  starts_with(http.request.uri.path, "/approved/") or
  starts_with(http.request.uri.path, "/raw/") or
  starts_with(http.request.uri.path, "/rejected/") or
  starts_with(http.request.uri.path, "/vendor-test/")
)
```

### 5.4 Cloudflare 缓存导致删除延迟风险

风险描述：

- 抽样 raw 图片返回 `cf-cache-status: HIT`；
- 如果只删除 R2 源对象，Cloudflare 边缘缓存可能继续短时间提供旧图片；
- 当前 `cache-control: max-age=14400`，代表缓存可能维持一段时间。

风险等级：中。

建议删除流程：

1. 删除 R2 对象；
2. Cloudflare Purge Cache，最好 purge 精确 URL；
3. 用原始 URL 验证不再返回 `200 image/*`；
4. 用 cache-busting URL 验证源站已不可访问：

```text
https://img.bbetbw.com/path/to/image.jpg?v=random
```

判断标准：

```text
原 URL 404 + cache-busting URL 404：删除完成
原 URL 200 + cache-busting URL 404：源站已删，但边缘缓存未清
原 URL 200 + cache-busting URL 200：源对象仍存在或被其他规则继续服务
```

### 5.5 供应商拉图被 Cloudflare 拦截风险

风险描述：

- Java UA 当前访问会触发 `error code: 1010`；
- 如果供应商使用 Java 服务端拉图，可能无法下载图片；
- 这会影响供应商检测结果准确性。

风险等级：中。

建议：

- 做供应商测试前执行 preflight；
- 对正式供应商测试路径仅放行 `/approved/`，不要放行整个图床；
- 如供应商有固定出口 IP，优先使用 IP allowlist；
- 如无固定 IP，可考虑针对 `/approved/` 放宽部分 Bot/WAF 规则；
- 不建议为了供应商拉图放开后台域名 `redbull.bbetbw.com`。

### 5.6 R2 凭证权限风险

风险描述：

- 本地 `.env` 已配置 R2 Access Key 和 Secret；
- 如果该凭证权限过大或泄漏，可能导致 bucket 对象被读取、篡改或删除。

风险等级：高，但取决于凭证管理。

建议：

- R2 key 使用最小权限；
- 尽量限制到指定 bucket；
- 本地 `.env` 不提交 Git；
- 不截图、不粘贴密钥；
- 定期轮换；
- 发生泄漏时立即吊销并重建 key。

### 5.7 历史 payload / Notion 数据残留风险

风险描述：

本地存在多个包含 URL 或样本元数据的文件：

```text
data/notion-payloads/run_*.json
data/tasks.json
outputs/*.md
purge-artifacts/*/manifest.json
```

这些文件本地保存没有问题，但如果被上传到公开 Notion、Git、Telegram 或供应商文档，可能泄漏 raw URL。

风险等级：中。

建议：

- 正式对外文档只保留 approved URL；
- purge-artifacts 中避免保存完整敏感 URL 列表，可只保存统计和路径前缀；
- 对外发送报告前做 URL 脱敏。

---

## 6. 对“长期可访问 URL”的推荐控制标准

由于业务明确需要图片 URL 长期可访问，建议采用以下控制标准。

### 6.1 URL 路径高熵

推荐：

```text
https://img.bbetbw.com/approved/2026/06/<sha256-or-uuid>.jpg
https://img.bbetbw.com/raw/2026/06/<sha256-or-uuid>.jpg
```

不推荐：

```text
/approved/1.jpg
/approved/task-001.jpg
/approved/20260612-001.jpg
/raw/demo.jpg
```

### 6.2 明确路径语义

建议定义：

```text
/approved/    正式入库、可导出、可供应商测试、可长期引用
/raw/         原始候选或内部追溯，长期可访问但不作为正式外发样本
/rejected/    不建议公开外发；如保留，只用于内部审计
/ignored/     不建议公开外发；如保留，只用于内部审计
/vendor-test/ 按供应商测试策略决定，可长期或阶段性保留
```

### 6.3 正式导出 approved-only

正式导出必须满足：

```text
必须包含：
https://img.bbetbw.com/approved/...

必须排除：
localhost
127.0.0.1
/storage/
/raw/
/rejected/
/ignored/
```

### 6.4 全站 noindex

建议整个图床域名统一加：

```text
X-Robots-Tag: noindex, nofollow, noarchive, nosnippet
```

并继续保留：

```txt
User-agent: *
Disallow: /
```

### 6.5 下架能力

长期可访问不等于不可撤回。必须保留：

- R2 删除能力；
- Cloudflare 精确 URL purge 能力；
- 本地元数据 revoked/deleted 标记；
- 删除后双 URL 验证能力。

---

## 7. 签名 URL 的定位

当前业务需要图片 URL 长期稳定，因此签名 URL 不建议作为主 URL。

签名 URL 适合：

- 临时预览；
- 短期供应商测试；
- 临时外发未入库样本；
- 特定高敏样本短期授权访问。

签名 URL 不适合：

- Notion 长期记录；
- CSV 长期样本包；
- 供应商长期复测；
- approved 样本 canonical URL。

推荐定位：

```text
approved：长期稳定公开 URL
raw/pending/rejected：如果未来需要更强控制，可增加签名 URL 作为可选访问方式，但不是必需主方案
```

---

## 8. 建议整改清单

### P0：确认正式导出是否已经 approved-only

目标：确保所有正式供应商测试包只使用：

```text
https://img.bbetbw.com/approved/...
```

执行建议：

- 运行或完善 `scripts/verify-poison-export-public-only.mjs`；
- 检查 `/api/poison-test-urls?format=json`；
- 检查 `/api/approved-images`；
- 排除 raw/local/rejected URL。

### P1：把 X-Robots-Tag 扩展到整个图床域名

Cloudflare Transform Rule 建议：

```text
条件：
http.host eq "img.bbetbw.com"

响应头：
X-Robots-Tag = noindex, nofollow, noarchive, nosnippet
```

### P1：生成完整 URL 清点报告

建议统计：

- approved URL 数量；
- raw URL 数量；
- rejected URL 数量；
- local/storage URL 数量；
- 哪些文件/接口还包含 raw URL；
- 哪些 URL 当前 HTTP 200；
- 哪些 URL 被 Java UA 拦截。

### P1：为供应商测试建立 preflight 标准

供应商测试前，对所有导出 URL 检查：

- 浏览器 UA 可访问；
- Java UA 可访问或明确允许被拦；
- content-type 是 image；
- URL 不含 raw/rejected/storage/local；
- 失败样本单独列出。

### P2：R2 key 权限复查

确认：

- key 只用于必要 bucket；
- 权限为必要读写；
- 无公开泄漏；
- 定期轮换。

### P2：建立删除/purge SOP

建议写入操作流程：

1. 定位对象 key；
2. 删除 R2 object；
3. Cloudflare purge 精确 URL；
4. 原 URL 和 cache-busting URL 双验证；
5. 本地 `tasks.json` / export / Notion payload 标记 revoked。

---

## 9. 风险评级汇总

| 风险项 | 当前状态 | 风险等级 | 建议 |
|---|---|---:|---|
| 完整 URL 外泄后长期可访问 | 符合业务预期 | 中 | 控制外发范围，仅 approved 外发 |
| raw URL 可公网访问 | 抽样确认 200 | 中 | 明确 raw 仅内部追溯，不进入正式导出 |
| 搜索收录风险 | robots 已有，approved 有 noindex | 中 | 全域名加 X-Robots-Tag |
| 目录枚举风险 | 目录 404 | 低 | 继续保持 |
| 文件名可猜测风险 | 需进一步确认 | 中 | 使用 SHA256/UUID 高熵路径 |
| Cloudflare 缓存删除延迟 | 抽样 cf-cache HIT | 中 | 建立 purge SOP |
| 供应商 Java UA 拉图失败 | 当前 1010 | 中 | 供应商测试前 preflight，必要时窄范围放行 approved |
| R2 凭证泄漏 | key 已配置 | 高 | 最小权限、避免外泄、定期轮换 |
| 后台暴露风险 | Cloudflare Access 保护 | 低 | 继续使用 Access，勿与图床规则混用 |

---

## 10. 最终建议

当前 `img.bbetbw.com` 的安全方向是合理的：

```text
长期可访问 + 不易发现 + 不被索引 + 不开放目录 + 可撤回
```

短期最值得补强的是三件事：

1. **全域名加 `X-Robots-Tag`**，覆盖 raw/approved/rejected 所有图片响应；
2. **正式导出严格 approved-only**，不要把 raw/rejected/local URL 放进供应商测试包；
3. **建立 URL 清点 + 删除 purge SOP**，确保未来任何图片都能追踪、下架和验证。

在你的业务预期下，不建议把所有长期 URL 改成签名 URL。签名 URL 可以保留为临时访问能力，但 canonical 样本 URL 应继续使用稳定的 `img.bbetbw.com/approved/...` 高熵长期 URL。
