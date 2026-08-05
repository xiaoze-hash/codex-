# 融媒体第一阶段实施计划

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** 建立不污染图片/短文本流水的融媒体独立数据边界，并打通审核学院 24 列 XLSX 的只读预检闭环。

**Architecture:** 使用独立 JSON 存储保存任务、候选和正式样本；使用统一的 current/replied/parent 内容槽表示文本与多媒体；上传 XLSX 后只解析和预检，不直接写正式库。TG/Reddit 连接器及媒体下载、R2 正式化留到后续阶段。

**Tech Stack:** Node.js、现有原生 HTTP 服务、Vanilla JS、Python/openpyxl XLSX 桥接、隔离 DATA_DIR 回归脚本。

---

## Task 1：独立融媒体存储与模型

**Files:**
- Modify: `server.js`
- Create: `scripts/verify-multimedia-phase1.mjs`

**Steps:**
1. 先写隔离验证，要求临时 DATA_DIR 初始化独立 tasks/candidates/samples 文件及 raw/downloads/storage 目录。
2. 运行测试确认 RED。
3. 实现统一内容槽、候选规范化、独立存储读取接口。
4. 运行测试确认 GREEN。

## Task 2：24 列 XLSX 预检

**Files:**
- Modify: `server.js`
- Modify/Create: XLSX 解析桥接脚本（遵循项目现有 Python 解释器选择）
- Test: `scripts/verify-multimedia-phase1.mjs`

**Steps:**
1. 扩展测试：上传模板/fixture 后只返回预检结果，正式样本存储哈希不变。
2. 验证 RED。
3. 实现字段别名、说明行跳过、内容槽映射、状态/分类/标签校验、重复/无内容分类和资源上限。
4. 验证 GREEN。

## Task 3：后台本地上传预检页

**Files:**
- Modify: `public/index.html`
- Modify: `public/app.js`
- Modify: `public/styles.css`
- Test: `scripts/verify-multimedia-phase1-ui.mjs`

**Steps:**
1. 写 UI 合约测试并确认 RED。
2. 将“融媒体本地上传”从占位页改为文件选择、预检按钮、统计摘要、错误/样例列表。
3. 保持采集任务、候选标注、样本库仍明确显示建设中，避免虚假能力。
4. 版本化静态资源并确认 GREEN。

## Task 4：集成验收

1. 隔离 DATA_DIR 上传真实 24 列模板和合成数据 fixture。
2. 证明预检不修改正式样本库及图片/短文本数据。
3. 运行 JS 语法、现有 phase4、图片候选、短文本候选回归。
4. 浏览器检查融媒体本地上传页、顶部模块语义和 console。
5. 服务健康检查。
