# 图片抓取转存任务

本地 MVP，用来创建“图片抓取转存任务”，每个任务都有一份可随时编辑的需求描述。点击运行时，系统会保存本次需求快照，再按主链路执行：全网抓取候选图片、标准化 URL、下载校验去重、转存并生成 URL、经过安全审核和大模型评分、写入/生成 Notion 入库记录，最后进入人工复核。

## 运行

先在 `.env` 填配置：

```bash
OPENAI_API_KEY=sk-...
PUBLIC_READ_BASE_URL=https://your-public-domain.example.com
ACCESS_TOKEN=replace-with-a-random-token
```

如果按“Cloudflare R2 图床 + 固定域名”方案走，再补充 R2 配置：

```bash
STORAGE_PROVIDER=r2
R2_ACCOUNT_ID=你的 Cloudflare Account ID
R2_ACCESS_KEY_ID=你的 R2 API Token Access Key ID
R2_SECRET_ACCESS_KEY=你的 R2 API Token Secret Access Key
R2_BUCKET=你的 bucket 名称
R2_PUBLIC_BASE_URL=https://img.your-domain.example.com
```

然后启动：

```bash
npm run start
```

打开：

```text
http://localhost:8787
```

## 运维韧性 runbook（Phase 4）

所有维护命令都要求显式 `DATA_DIR` 与独立的 `BACKUP_DIR`；快照固定包含 8 个 core JSON，legacy 文件读取兼容，快照副本写入 `schemaVersion: 1`。命令不会备份 `.env`，`--full` 仅额外包含 `storage/`、`uploads/`、`notion-payloads/`，始终排除 `downloads/`。**快照只支持离线一致性：必须先停止服务**；CLI 会同时检查服务端口与 `DATA_DIR/.service-lease`，运行中的 snapshot/restore apply 都会拒绝。

```bash
# 默认 core 快照
DATA_DIR=/absolute/data BACKUP_DIR=/absolute/backups node scripts/ops-snapshot.mjs
# full 快照
DATA_DIR=/absolute/data BACKUP_DIR=/absolute/backups node scripts/ops-snapshot.mjs --full
# 恢复预检（默认 dry-run，零写入）
DATA_DIR=/absolute/data BACKUP_DIR=/absolute/backups node scripts/ops-restore.mjs <exact-snapshot-id>
# 应用恢复：先停服务；确认串必须逐字匹配 canonical DATA_DIR
DATA_DIR=/absolute/data BACKUP_DIR=/absolute/backups PORT=8787 node scripts/ops-restore.mjs <id> --apply --confirm "RESTORE <id> TO /absolute/data"
# 保留策略默认只出计划；至少保留一个有效快照
BACKUP_DIR=/absolute/backups node scripts/ops-retention.mjs --keep 7
BACKUP_DIR=/absolute/backups node scripts/ops-retention.mjs --keep 7 --apply
```

恢复顺序：先访问 `/livez`、`/readyz` 和鉴权的 `/api/ops/status`；停止服务并确认 `.service-lease` 已释放；执行 dry-run；核对 snapshot ID 与确认串；再 apply。apply 自动创建 pre-restore core 快照，校验 manifest/checksum/schema/path，stage 复制后再次逐文件校验，并通过 journal 原子切换；失败自动回滚，下次维护命令也会恢复残留事务。full 恢复会恢复 `storage/uploads/notion-payloads`（包括快照时不存在或为空的目录语义），但明确保留当前 `downloads/`。**禁止自动 restore**。定时备份只能安排在维护窗口：先 `launchctl bootout` 服务，备份成功后再 `bootstrap`；模板本身故意不默默操作运行中的服务。

若进程被 `SIGKILL`，同机新实例会读取 lease owner 的 hostname/PID/进程启动标识：确认 PID 已死（或 PID 已复用）后，原子重命名隔离旧 lease 并接管；活 PID、跨主机、无法证明 stale 的 owner 一律 fail closed。若 owner 损坏且初始化标记也无法证明是短期同机残留，必须先用 `ps -p <pid> -o lstart=`、`lsof`/`launchctl print` 人工确认旧服务已停止，再把 `DATA_DIR/.service-lease` **重命名到隔离位置**（不要直接删除），启动并验证 `/readyz` 后再删除隔离副本。

Phase 4 隔离验收：

```bash
node scripts/verify-phase4-ops-resilience.mjs
```

测试只使用 `mkdtemp`、随机 loopback 端口、显式 token、临时 `DATA_DIR/BACKUP_DIR`。

## 远程临时入口

本机 HTTP server 监听：

```text
http://localhost:8787
```

当前公网入口和 token 用脚本查看：

```bash
./scripts/remote-info.sh
```

公网访问需要带 token，例如：

```text
https://<cloudflare-quick-tunnel-domain>/?token=<ACCESS_TOKEN>
```

服务已准备了两个 launchctl 任务：

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.codex.image-task-pipeline.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.codex.image-task-tunnel.plist
```

停止：

```bash
launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.codex.image-task-pipeline.plist
launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.codex.image-task-tunnel.plist
```

查看状态：

```bash
launchctl print gui/$(id -u)/com.codex.image-task-pipeline
launchctl print gui/$(id -u)/com.codex.image-task-tunnel
```

远程页面不是静态快照，Cloudflare Tunnel 会转发到本机 `localhost:8787`，所以 Codex 后续改动本地文件并重启/刷新后，公网入口会看到最新版本。当前使用的是 Cloudflare Quick Tunnel，适合临时访问；如果 tunnel 重启，公网域名可能变化。以后需要固定域名时，改成 Cloudflare Named Tunnel + 自有域名即可。


## 主链路

当前页面已经按你的核心需求收敛为主链路：

1. 全网抓取图片候选
2. 标准化、下载、去重、转存，生成转存 URL
3. `omni-moderation-latest` 安全审核
4. OpenAI 视觉大模型评分；如未配置或失败，可回退本地规则
5. 写入 Notion 数据库；未配置 Notion 时保留本地 payload 备份
6. 人工复核通过后生成开放读取 URL，用于后续检测

需要真实 Notion 入库时，在 `.env` 配置：

```bash
NOTION_API_KEY=你的 Notion integration token
NOTION_DATABASE_ID=你的 Notion database id
NOTION_TITLE_PROPERTY=名称
```

数据库至少需要一个 title 字段；默认会自动识别 title 字段，`NOTION_TITLE_PROPERTY` 可选。

## 创建任务体验优化

- “需求描述”顶部新增创建辅助区：实时预览主题、来源、数量、安全审核、模型评分、Notion 入库状态，并提示缺失项。
- 新增三个一键模板：露营封面、产品图、人物场景；所有模板默认走全网抓取。
- 创建、保存、运行前会做前端校验：主题必填、来源固定全网抓取、数量 1-200、模型通过分 0-100。
- 表单修改后显示“有未保存修改”；保存/新建成功后清除；切换任务或关闭页面前会提醒避免丢失。
- 运行按钮会根据上下文显示“创建并运行 / 保存并运行 / 运行任务”，减少误操作。

## 本轮可用性优化

- 任务侧边栏支持搜索、状态筛选，并显示总任务、待复核、需处理、已通过图片统计。
- 候选图片区支持关键词搜索、来源筛选、流程状态筛选和评分/来源/状态排序。
- 候选卡片支持勾选，图片预览优先使用 `publicReadUrl/readUrl/signedReadUrl`，再回退到转存 URL/原图 URL。
- 支持批量通过/驳回当前勾选候选图；后端 `POST /api/tasks/:id/review` 同时兼容 `candidateId` 和 `candidateIds`。
- 人工复核后会自动刷新任务状态：仍有待复核则保持 `pending_review`，全部处理后变为 `done`，并更新第 11 步文案。
- 执行流程文案改为与真实能力一致：本地存储显示为“转存图片对象”，Notion 显示为“生成 payload”，本地评分显示为“规则 / 模型评分”。
- 执行流程顶部增加真实性标签：安全审核、评分方式、存储方式、Notion 模式。
- 操作按钮在运行、复核、批量处理时会进入 busy 状态，并通过 toast 返回错误或完成信息。
- 新增轻量健康检查：`GET /api/health` 和无需 token 的 `GET /healthz`。

## 当前支持

- 新建任务
- 修改本次需求描述
- 保存任务需求
- 运行完整流程
- 全网抓取
- URL 标准化
- 图片下载、校验、hash 去重
- `omni-moderation-latest` 安全审核
- 大模型判断 / 评分（配置 `OPENAI_API_KEY` 后默认走 OpenAI 视觉模型；失败可回退本地规则）
- 本地转存到 `data/storage`，或配置 Cloudflare R2 后转存到 R2 图床
- 生成转存 URL / 固定域名公开 URL
- 写入 Notion 数据库；未配置 Notion 时生成 payload 到 `data/notion-payloads`
- 人工通过 / 驳回候选图片
- 人工通过后生成开放读取 URL，用于后续投毒检测
- 投毒检测可读取 `/api/approved-images`
- 图片对象按 `raw/`、`approved/`、`rejected/` 前缀保存，方便后续从公开访问切到签名访问或 Worker 鉴权

## 需求描述字段

```json
{
  "topic": "本次主题",
  "keywords": ["关键词1", "关键词2"],
  "style": "图片风格要求",
  "avoid": ["不要的元素"],
  "imageCount": 8,
  "orientation": "vertical",
  "modelJudgeEnabled": true,
  "modelMinScore": 70,
  "modelJudgePrompt": "判断图片是否适合本次主题、关键词、风格要求，并排除不符合项。",
  "safetyModerationEnabled": true,
  "safetyModerationModel": "omni-moderation-latest",
  "sources": ["web"],
  "reviewNote": "给人工复核看的备注"
}
```


批量复核示例：

```bash
curl -X POST http://localhost:8787/api/tasks/<taskId>/review \
  -H 'content-type: application/json' \
  -d '{"candidateIds":["img_xxx","img_yyy"],"reviewStatus":"approved"}'
```

健康检查：

```text
http://localhost:8787/api/health
http://localhost:8787/healthz
```

## 数据位置

- `data/tasks.json`：任务、需求快照、候选图片、复核状态
- `data/state.json`：远程页面状态，`GET /api/state` 读取，`POST/PUT/PATCH /api/state` 保存
- `data/uploads`：远程上传文件，`POST /api/uploads` 上传，`/uploads/<path>` 读取
- `data/downloads`：下载后的原始图片
- `data/storage`：转存后的图片
- `data/notion-payloads`：准备写入 Notion 的结构化数据
- `data/approved-images.json`：人工通过图片的投毒检测队列

## Cloudflare R2 图床 + 固定域名

当前已经支持把图片对象直接存到 Cloudflare R2，并用固定域名输出最终 URL。

推荐 Cloudflare 侧配置：

1. 创建 R2 bucket，例如 `image-task-pipeline`。
2. 给 bucket 绑定自定义公开域名，例如 `img.your-domain.example.com`。
3. 创建只针对该 bucket 的 R2 API Token，权限至少需要对象读写。
4. 在 `.env` 配置：

```bash
STORAGE_PROVIDER=r2
R2_ACCOUNT_ID=你的 Cloudflare Account ID
R2_ACCESS_KEY_ID=你的 R2 Access Key ID
R2_SECRET_ACCESS_KEY=你的 R2 Secret Access Key
R2_BUCKET=image-task-pipeline
R2_PUBLIC_BASE_URL=https://img.your-domain.example.com
```

启用后：

- 流程转存阶段会上传原图对象到 `raw/<hash>.<ext>`。
- 人工点击「通过」会在 R2 内复制到 `approved/<hash>.<ext>`，并把 `readUrl/publicReadUrl/transferUrl` 设置为 `R2_PUBLIC_BASE_URL/approved/<hash>.<ext>`。
- 人工点击「驳回」会复制到 `rejected/<hash>.<ext>`，方便留档排查。
- `/api/approved-images`、`/api/poison-test-urls` 输出的图片 URL 会是固定域名，不再依赖临时 tunnel 域名。

本地兜底：把 `STORAGE_PROVIDER` 改回 `local` 或留空，就继续使用 `data/storage` 和 `/storage/...`。

## 投毒检测 URL

人工点击「通过」后，图片会复制到 `approved/` 前缀，并写入访问元数据：

```json
{
  "storageKey": "approved/<hash>.jpg",
  "accessMode": "public",
  "readUrl": "https://your-domain/approved/<hash>.jpg",
  "publicReadUrl": "https://your-domain/approved/<hash>.jpg",
  "signedReadUrl": null,
  "expiresAt": null
}
```

默认本地格式为：

```text
http://localhost:8787/storage/approved/<storageKey>
```

如果部署到公网或 R2/CDN，可以在 `.env` 设置：

```bash
PUBLIC_READ_BASE_URL=https://your-public-domain.example.com
```

投毒检测模块可以读取：

```text
http://localhost:8787/api/approved-images
```

也可以直接读取批量 URL 数据，方便上传到外部检测平台或让平台拉取：

```text
http://localhost:8787/api/poison-test-urls?format=json
http://localhost:8787/api/poison-test-urls?format=jsonl
http://localhost:8787/api/poison-test-urls?format=csv
http://localhost:8787/api/poison-test-urls?format=txt
```

公网调用时继续带访问 token：

```text
https://your-tunnel-or-domain.example.com/api/poison-test-urls?format=txt&token=<ACCESS_TOKEN>
```

其中 TXT 是一行一个可读取图片 URL；CSV/JSONL/JSON 会额外包含任务 ID、候选图 ID、来源、hash、尺寸、存储 key、复核时间等字段。

以后要改成申请访问权限时，保留 `storageKey` 不变，把 `accessMode` 改成 `signed`，再由 Cloudflare Worker 或后端生成 `signedReadUrl` 即可。

## 后续接入点

- R2/S3：Cloudflare R2 已内置；S3 可沿用 `putR2Object/copyR2Object` 的 SigV4 结构扩展
- Notion：`server.js` 里的 `writeNotionPayload` 会生成本地 payload；如需真实入库，配置 Notion 集成后把该函数切换为 API 写入
- 新图片来源：扩展 `server.js` 里的 `gatherCandidates`
- 全网抓取：当前由 `server.js` 里的 `fetchWebImageCandidates` 通过图片搜索结果获取候选图
- 真实大模型：替换 `server.js` 里的 `judgeCandidateWithModel`

## OpenAI 安全审核

设置 `OPENAI_API_KEY` 后，流程会在转存前调用 `omni-moderation-latest`：

```bash
OPENAI_API_KEY=sk-...
```

如果没有配置 key，安全审核会记录为跳过，流程继续执行。
