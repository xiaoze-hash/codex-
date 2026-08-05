# img.gupiaozhanshen.com 图床重建风控落地方案

## 目标风控模型

采用：长期稳定主链接 + 不可枚举路径 + noindex + robots 禁止 + 禁目录 + 只公开 approved + URL preflight + 可撤销删除。

## 当前已落地

- R2 bucket 凭证验证通过：HeadBucket / ListObjectsV2 / PutObject 均 OK。
- 项目 `.env` 已切换回 R2：`STORAGE_PROVIDER=r2`。
- 主链接已设置：`R2_PUBLIC_BASE_URL=https://img.gupiaozhanshen.com`。
- R2 endpoint 已设置。
- `robots.txt` 已上传到图床根路径，内容为 `User-agent: * / Disallow: /`。
- 审核通过后的 approved key 生成已改为不可枚举路径：`approved/YYYY/MM/<32位hex随机值>.<ext>`。
- preflight 脚本已保留 Browser UA + Java UA 检查，并增加 `x-robots-tag` 响应头采集。

## 需要在 Cloudflare Dashboard 手动确认/配置

### 1. R2 自定义域名

- R2 bucket：image-tupian-pipeline
- Custom domain：`img.gupiaozhanshen.com`
- 状态需要是 Active / Enabled。

### 2. 不要给图片域名加 Cloudflare Access

`img.gupiaozhanshen.com` 必须允许供应商机器直接拉图。Access 只适合后台：`redbull.gupiaozhanshen.com`。

### 3. WAF / Bot / BIC 放宽范围

只对以下范围放宽：

```text
host = img.gupiaozhanshen.com
path starts_with /approved/
```

避免 Java/Go/Python 供应商机器被 403 / 1010 / JS Challenge 拦截。

### 4. 增加 noindex 响应头

为 `img.gupiaozhanshen.com/*` 或至少 `/approved/*` 添加：

```text
X-Robots-Tag: noindex, nofollow, noarchive, nosnippet
```

可通过 Cloudflare Transform Rules / Response Header Modification 实现。

### 5. 缓存策略

- approved 图片可缓存，但撤销删除后要 purge cache。
- 如果需要更强可撤销性，降低 `/approved/*` Cache TTL。

## 正式验证命令

```bash
cd /Users/caochenghua/Documents/Codex/2026-05-21/1-2-3-4-url-5
node scripts/diagnose-r2.mjs
PREFLIGHT_TIMEOUT_MS=30000 node scripts/preflight-poison-export-urls.mjs
```

## URL 导出门禁

正式供应商测试包只允许：

```text
https://img.gupiaozhanshen.com/approved/...
```

禁止：

```text
localhost
127.0.0.1
/storage/
/raw/
/rejected/
example.invalid
```

## 可撤销删除注意

R2 删除对象后，Cloudflare 边缘缓存可能继续命中旧 URL。撤销流程必须是：

1. Delete R2 object；
2. Purge Cloudflare cache；
3. 验证原 URL 不再返回 200 image/*；
4. 在 Notion/本地状态标记 revoked/deleted。
