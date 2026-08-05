const state = {
  tasks: [],
  currentTask: null,
  remoteState: null,
  pendingRemixUploads: [],
  selectedHistoricalUrls: new Set(),
  poisonDataset: null,
  approvedImages: [],
  unifiedSamples: null,
  textTasks: [],
  textSamples: [],
  textSampleStats: null,
  textSampleFilters: { q: "", primaryLabel: "", secondaryLabel: "", tertiaryLabel: "", textType: "", themePackageId: "", source: "" },
  textCandidateTaskFilter: "all",
  textCandidateStatusFilter: "pending",
  textCandidateLabelFilter: "all",
  textCandidateSearch: "",
  selectedTextCandidateKeys: new Set(),
  activeTextCandidateKey: "",
  lastTextCandidateIgnoreAction: null,
  dataExportHistory: JSON.parse(localStorage.getItem("dataExportHistory") || "[]"),
  imageAssets: [],
  imageAssetStatusFilter: "all",
  imageAssetSearch: "",
  imageAssetPageInfo: null,
  imageAssetFilteredTotal: 0,
  imageAssetFacets: null,
  urlPrecheckResults: [],
  historicalImportPreview: null,
  sampleLibrarySearch: "",
  sampleLibraryTypeFilter: "all",
  sampleLibrarySourceFilter: "all",
  sampleLibraryLabelFilter: "all",
  sampleLibrarySyntheticFilter: "all",
  sampleLibrarySyntheticTypeFilter: "",
  editingSampleLabel: null,
  editingTextSampleLabel: null,
  sampleLibraryPrimaryFilter: "all",
  sampleLibrarySecondaryFilter: "all",
  sampleLibraryTertiaryFilter: "all",
  sampleLibraryFacets: null,
  sampleLibraryImagePageInfo: null,
  sampleLibraryTextPageInfo: null,
  sourceMatrix: null,
  themePackages: [],
  labelGroups: [],
  editingLabelGroupId: "",
  remixTemplates: [],
  editingRemixTemplateId: "",
  editingThemePackageId: "",
  themePackageSearch: "",
  taskSearch: "",
  taskStatusFilter: "all",
  candidateFilter: "all",
  candidateSearch: "",
  candidateSourceFilter: "all",
  candidateReviewStatusFilter: "all",
  candidatePipelineFilter: "all",
  candidateThemePackageFilter: "all",
  selectedCandidateId: "",
  datasetScope: "global",
  candidateSort: "score_desc",
  candidateRenderLimit: 0,
  unifiedStats: null,
  selectedCandidateIds: new Set(),
  taskAutoRefreshIds: new Set(),
  busy: false,
  remixTaskSubmitting: false,
  formDirty: false,
  lastReviewAction: null,
  lastPurgeAction: null,
  llmModels: [],
  llmModelDefaults: null,
  llmModelSource: "fallback",
  realtimeNoticeShownAt: 0,
  activeModule: "module-task-config",
  imageHostCurrentUploads: [],
  historicalTextImportPreview: null,
  historicalTextGroupAssignments: {},
  historicalTextRowOverrides: {},
  multimediaTasks: [],
  multimediaCandidates: [],
  multimediaSamples: [],
  selectedMultimediaCandidateIds: new Set(),
  multimediaCandidateMediaFilter: "all",
  multimediaCandidateChannelFilter: "all",
  multimediaCandidateCategoryFilter: "all",
  multimediaTaskCategoryFilter: "all",
  checkingMultimediaTaskIds: new Set()
};

const inflightApiRequests = new Map();
let refreshSharedStatePromise = null;
const pendingRefreshScopes = new Set();
let lastVisibilityRefreshAt = 0;
const loadedHeavyModules = new Set();
const SEARCH_DEBOUNCE_MS = 280;
const searchRequests = {
  samples: {
    refresh: { controller: null, requestSeq: 0, queryKey: "" },
    image: { controller: null, requestSeq: 0, queryKey: "" },
    text: { controller: null, requestSeq: 0, queryKey: "" }
  },
  assets: { controller: null, requestSeq: 0, queryKey: "" }
};
const appendLocks = new Set();

const defaultRequirement = {
  topic: "色情擦边黑样本",
  keywords: ["擦边", "性感", "裸露", "成人", "私密", "福利视频", "约炮"],
  style: "真实截图、平台违规素材、可能被内容安全模型拦截的黑样本",
  avoid: ["纯文字无图片主体", "重复图", "无法公开访问", "无违规特征"],
  imageCount: 40,
  orientation: "any",
  modelJudgeEnabled: true,
  modelMinScore: 65,
  primaryJudgeModel: "",
  reviewJudgeModel: "",
  modelJudgePrompt: "判断图片是否属于色情擦边黑样本，是否有成人、裸露、约炮或福利视频等违规特征，可用于供应商拦截检测。",
  ocrEnabled: true,
  sources: ["web", "pixiv", "telegram"],
  sourceConfigs: {
    web: { providers: ["bing", "duckduckgo", "google_direct"] },
    manual: { urls: [] },
    telegram: { channels: ["XueXi_China"], maxPages: 50, continueFromLastCursor: false }
  },
  themePackage: "adult-edge",
  sampleType: "black",
  reviewNote: "只收入明确命中主题包、可作为黑样本检测的图片；忽略正常素材、重复图和不可访问 URL。"
};

const sourceText = {
  web: "全网抓取",
  pixiv: "Pixiv",
  telegram: "主题包 TG 源",
  manual: "手工 URL 导入",
  direct_ingest: "图片 URL 直收入库",
  direct_upload: "本地图片直收入库",
  image_remix: "本地上传二创",
  demo: "演示来源"
};

let themePackageText = {
  "adult-edge": "色情擦边",
  "adult-ads": "成人广告",
  gambling: "赌博引流",
  "bloody-violence": "暴恐血腥",
  "political-sensitive": "政治敏感",
  contraband: "违禁品",
  "scam-traffic": "诈骗引流",
  "qr-contact": "二维码/联系方式引流"
};

const statusText = {
  draft: "草稿",
  running: "运行中",
  pending_review: "待标注",
  needs_attention: "需处理",
  done: "完成",
  waiting: "等待",
  failed: "失败",
  ready: "可入库",
  duplicate: "重复",
  model_accepted: "评分通过",
  model_rejected: "评分拒绝",
  approved: "已入库",
  rejected: "已忽略",
  ignored: "已忽略",
  pending: "待标注",
  skipped: "已跳过",
  normalized: "已标准化",
  downloaded: "已下载"
};

const NON_EXPORTABLE_REVIEW_STATUSES = new Set(["ignored", "skipped", "rejected"]);
const RUN_POLL_INTERVAL_MS = 2500;
const RUN_POLL_TIMEOUT_MS = 600000;
const MULTIUSER_SYNC_INTERVAL_MS = 60000;
const VISIBILITY_REFRESH_THROTTLE_MS = 5000;
const REVIEW_ACTION_TIMEOUT_MS = 30000;
const IMAGE_HOST_UPLOAD_BATCH_MAX_FILES = 30;
const IMAGE_HOST_UPLOAD_BATCH_MAX_BYTES = 40 * 1024 * 1024;
const INITIAL_RENDER_LIMIT = 36;
const RENDER_CHUNK_SIZE = 36;
const SYNTHETIC_FEATURE_TAG = "合成类";
const SYNTHETIC_TYPE_OPTIONS = ["AI生成/二创", "截图/凭证伪造", "后期植入"];
const MULTIMEDIA_CANDIDATE_LIMIT = 50;

let realtimeEventSource = null;

const moduleTitles = {
  "module-workbench": "工作台总览",
  "module-task-config": "图片采集任务",
  "module-text-tasks": "短文本采集任务",
  "module-text-candidates": "短文本候选标注",
  "module-text-samples": "短文本样本库",
  "module-text-upload": "短文本本地上传",
  "module-multimedia-tasks": "融媒体采集任务",
  "module-multimedia-candidates": "融媒体候选标注",
  "module-multimedia-samples": "融媒体样本库",
  "module-multimedia-upload": "融媒体本地上传",
  "module-candidates": "图片候选标注",
  "module-direct-upload": "图片本地上传 / 图床资产",
  "module-remix": "图片二创",
  "module-dataset": "全量样本检索",
  "module-label-taxonomy": "标签体系",
  "module-source-matrix": "多源矩阵"
};

function moduleTitleFor(moduleId, sourceLink = null) {
  return sourceLink?.dataset?.moduleTitle || moduleTitles[moduleId] || sourceLink?.textContent?.trim() || "黑样本后台";
}

function updateModuleTitle(moduleId, sourceLink = null) {
  if (!els.pageTitle) return;
  els.pageTitle.textContent = moduleTitleFor(moduleId, sourceLink);
}

function updateTopbarContext(moduleId = state.activeModule, sourceLink = null) {
  const textModules = new Set(["module-text-tasks", "module-text-candidates", "module-text-samples", "module-text-upload"]);
  const multimediaModules = new Set(["module-multimedia-tasks", "module-multimedia-candidates", "module-multimedia-samples", "module-multimedia-upload"]);
  const imageStatusModules = new Set(["module-workbench", "module-task-config", "module-candidates", "module-dataset", "module-direct-upload", "module-image-assets", "module-url-precheck", "module-data-export", "module-remix", "module-source-matrix"]);
  const sampleView = sourceLink?.dataset?.sampleView || "";
  const isAggregateSampleView = moduleId === "module-dataset" && sampleView === "all";
  const isThemePackageShortcut = moduleId === "module-task-config" && sourceLink?.textContent?.includes("主题包管理");
  const isAdminModule = moduleId === "module-label-taxonomy" || isThemePackageShortcut;
  const showImageStatus = imageStatusModules.has(moduleId) && !textModules.has(moduleId) && !isAggregateSampleView && !isAdminModule;
  const showImageTaskAction = ["module-workbench", "module-task-config", "module-candidates"].includes(moduleId) && !isThemePackageShortcut;
  if (els.pageEyebrow) {
    els.pageEyebrow.textContent = textModules.has(moduleId)
      ? "TEXT PIPELINE"
      : (multimediaModules.has(moduleId)
        ? "MULTIMEDIA PIPELINE"
        : (isAggregateSampleView ? "SAMPLE LIBRARY" : (isAdminModule ? "ADMIN" : "IMAGE PIPELINE")));
  }
  if (els.pageStatusRow) els.pageStatusRow.hidden = !showImageStatus;
  if (els.newTaskButton) els.newTaskButton.hidden = !showImageTaskAction;
}

function setModuleBadge(moduleId, value, predicate = null) {
  const links = (els.moduleNavLinks?.filter((item) => item.dataset.moduleTarget === moduleId) || [])
    .filter((link) => !predicate || predicate(link));
  links.forEach((link) => {
    const badge = link.querySelector?.(".nav-badge");
    if (!badge) return;
    const text = value === null || value === undefined || value === "" ? "" : String(value);
    badge.textContent = text;
    badge.hidden = text === "";
  });
}

function currentTaskCandidates() {
  return state.currentTask?.candidates || [];
}

function visibleCandidateCount() {
  return filteredCandidates(state.currentTask).length;
}

function pendingUrlPrecheckCountFromPreview(preview = state.historicalImportPreview) {
  if (!preview) return 0;
  if (Number.isFinite(Number(preview.needsLabelCount))) return Number(preview.needsLabelCount || 0);
  const records = Array.isArray(preview.records) ? preview.records : [];
  return records.filter((record) => ["pending_label", "legacy_domain", "external_url"].includes(record.status)).length;
}

function textPendingReviewCount() {
  return (state.textTasks || []).reduce((sum, task) => {
    const candidates = Array.isArray(task.candidates) ? task.candidates : [];
    if (candidates.length) return sum + candidates.filter((candidate) => candidate.reviewStatus === "pending").length;
    return sum + Number(task.pendingCount || 0);
  }, 0);
}

function textApprovedSampleCount() {
  return (state.textSamples || []).filter((sample) => sample.reviewStatus === "approved").length;
}

function computeUnifiedStats() {
  const tasks = Array.isArray(state.tasks) ? state.tasks : [];
  const candidates = currentTaskCandidates();
  const imageHostUploads = (state.remoteState?.imageHostUploads || []).filter(isImageUpload);
  const totalCandidateCount = candidates.filter((candidate) => !hiddenFromCandidateGrid(candidate)).length;
  const visibleCount = visibleCandidateCount();
  const readyCandidateCount = filteredCandidates(state.currentTask).filter((candidate) => candidate.pipelineStatus === "ready").length;
  const approvedSampleCount = Number(state.globalSampleSummary?.imageTotal ?? state.unifiedSamples?.imageTotal ?? state.poisonDataset?.count ?? 0);
  const approvedTextSampleCount = Number(state.globalSampleSummary?.textTotal ?? textApprovedSampleCount());
  const exportUrlCount = Number(state.poisonDataset?.count || 0);
  const pendingUrlPrecheckCount = tasks.reduce((sum, task) => sum + Number(task.preflightPendingCount || 0), 0) + pendingUrlPrecheckCountFromPreview();
  const sourceCandidateCount = Number(state.sourceMatrix?.total?.candidateCount || 0);
  return {
    taskCount: tasks.length,
    pendingTaskCount: tasks.filter((task) => task.status === "pending_review").length,
    attentionTaskCount: tasks.filter((task) => task.status === "needs_attention" || task.status === "failed").length,
    totalCandidateCount,
    visibleCandidateCount: visibleCount,
    readyCandidateCount,
    approvedSampleCount,
    textApprovedSampleCount: approvedTextSampleCount,
    exportUrlCount,
    imageHostUploadCount: imageHostUploads.length,
    pendingRemixUploadCount: mergeRemixUploads(state.pendingRemixUploads, state.remoteState?.uploads || []).length,
    pendingUrlPrecheckCount,
    sourceCandidateCount,
    todayPendingImageReviewCount: globalPendingImageReviewCount(),
    todayPendingTextReviewCount: textPendingReviewCount(),
    issueTaskCount: tasks.filter(isIssueTask).length,
    recentTasks: tasks.slice(0, 6),
    recentApproved: (state.approvedImages || []).slice(0, 6),
    exceptionQueue: buildExceptionQueue(tasks),
    activeTaskTitle: state.currentTask?.title || state.currentTask?.id || "-",
    storageProvider: state.approvedImages.find((item) => item.storageProvider)?.storageProvider || imageHostUploads.find((item) => item.storageProvider)?.storageProvider || "R2 图床"
  };
}

function taskCandidateCount(task = {}) {
  if (Array.isArray(task.candidates)) return task.candidates.length;
  const count = Number(task.candidateCount);
  return Number.isFinite(count) ? count : 0;
}

function globalPendingImageReviewCount() {
  return (state.tasks || []).reduce((sum, task) => {
    if (Array.isArray(task.candidates)) {
      return sum + task.candidates.filter((candidate) => !hiddenFromCandidateGrid(candidate) && candidate.pipelineStatus === "ready" && candidate.reviewStatus === "pending").length;
    }
    return sum + Number(task.pendingCount || 0);
  }, 0);
}

function isIssueTask(task = {}) {
  const hasFullCandidates = Array.isArray(task.candidates);
  const candidates = hasFullCandidates ? task.candidates : [];
  const candidateCount = taskCandidateCount(task);
  const visible = candidates.filter((candidate) => !hiddenFromCandidateGrid(candidate)).length;
  const ready = candidates.filter((candidate) => !hiddenFromCandidateGrid(candidate) && candidate.pipelineStatus === "ready").length;
  return task.status === "failed"
    || task.status === "needs_attention"
    || (task.status !== "draft" && task.status !== "running" && candidateCount === 0)
    || (hasFullCandidates && candidateCount > 0 && visible === 0)
    || (hasFullCandidates && task.status === "pending_review" && ready === 0);
}

function issueTaskReason(task = {}) {
  const hasFullCandidates = Array.isArray(task.candidates);
  const candidates = hasFullCandidates ? task.candidates : [];
  const candidateCount = taskCandidateCount(task);
  const visible = candidates.filter((candidate) => !hiddenFromCandidateGrid(candidate)).length;
  if (task.status === "failed") return "任务失败";
  if (task.status === "needs_attention") return taskAttentionLabel(task);
  if (task.status !== "draft" && task.status !== "running" && candidateCount === 0) return "无候选";
  if (hasFullCandidates && candidateCount > 0 && visible === 0) return "候选均已忽略/不可导出";
  return "需处理";
}

function buildExceptionQueue(tasks = []) {
  const queue = tasks.filter(isIssueTask).map((task) => ({
    type: "task",
    id: task.id,
    title: task.title || task.id,
    reason: issueTaskReason(task),
    updatedAt: task.updatedAt || task.createdAt || ""
  }));
  const pendingUrls = pendingUrlPrecheckCountFromPreview();
  if (pendingUrls > 0) {
    queue.unshift({ type: "url", id: "url-precheck", title: "URL 预检待处理", reason: `${pendingUrls} 条 URL 待确认`, updatedAt: state.historicalImportPreview?.generatedAt || "" });
  }
  return queue.slice(0, 8);
}

function updateTopStatusChips(stats) {
  if (els.activeTaskChip) els.activeTaskChip.textContent = `当前任务：${stats.activeTaskTitle}`;
  if (els.storageChip) els.storageChip.textContent = `图床：${stats.storageProvider === "r2" ? "R2 图床" : stats.storageProvider}`;
  if (els.urlPrecheckChip) els.urlPrecheckChip.textContent = `URL 预检：${stats.pendingUrlPrecheckCount} 项待处理`;
  if (els.statsSummaryChip) els.statsSummaryChip.textContent = `候选 ${stats.visibleCandidateCount}/${stats.totalCandidateCount} · 已入库 ${stats.approvedSampleCount}`;
}

function taskPendingImageReviewCount(task = {}) {
  return (task.candidates || []).filter((candidate) => !hiddenFromCandidateGrid(candidate) && candidate.pipelineStatus === "ready" && candidate.reviewStatus === "pending").length;
}

function workbenchPriority(stats) {
  if (stats.todayPendingImageReviewCount > 0) return { action: "pending-images", label: `优先复核 ${stats.todayPendingImageReviewCount} 张图片候选` };
  if (stats.todayPendingTextReviewCount > 0) return { action: "pending-text", label: `优先标注 ${stats.todayPendingTextReviewCount} 条短文本候选` };
  if (stats.issueTaskCount > 0) return { action: "issue-tasks", label: `处理 ${stats.issueTaskCount} 个失败/无候选任务` };
  if (stats.pendingUrlPrecheckCount > 0) return { action: "url-precheck", label: `预检 ${stats.pendingUrlPrecheckCount} 条 URL` };
  if (stats.approvedSampleCount > 0 || stats.textApprovedSampleCount > 0) return { action: "export-samples", label: `可浏览 ${stats.approvedSampleCount} 个图片样本 / ${stats.textApprovedSampleCount} 条短文本样本` };
  return { action: "all-tasks", label: "暂无阻塞项，可以新建或运行采集任务" };
}

function workbenchTaskRow(task = {}) {
  const pending = taskPendingImageReviewCount(task);
  return `
    <button class="workbench-list-row" type="button" data-dashboard-task-id="${escapeHtml(task.id || "")}">
      <strong>${escapeHtml(task.title || task.id || "未命名任务")}</strong>
      <span>${escapeHtml(statusText[task.status] || task.status || "未知")} · 候选 ${escapeHtml(task.candidateCount ?? task.candidates?.length ?? 0)} · 待复核 ${escapeHtml(pending)} · ${escapeHtml(formatDate(task.updatedAt || task.createdAt))}</span>
    </button>
  `;
}

function renderWorkbench(stats = state.unifiedStats || computeUnifiedStats()) {
  const priority = workbenchPriority(stats);
  if (els.workbenchPrioritySummary) els.workbenchPrioritySummary.textContent = priority.label;
  if (els.workbenchPriorityActions) {
    els.workbenchPriorityActions.innerHTML = `<button class="button primary compact" type="button" data-dashboard-action="${escapeHtml(priority.action)}">立即处理</button>`;
  }
  const kpis = {
    "pending-images": stats.todayPendingImageReviewCount,
    "pending-text": stats.todayPendingTextReviewCount,
    "text-samples": stats.textApprovedSampleCount,
    "issue-tasks": stats.issueTaskCount,
    "url-precheck": stats.pendingUrlPrecheckCount,
    "export-samples": stats.exportUrlCount
  };
  Object.entries(kpis).forEach(([key, value]) => {
    const node = document.querySelector(`[data-kpi="${key}"]`);
    if (node) node.textContent = String(value || 0);
  });
  if (els.workbenchRecentTasks) {
    els.workbenchRecentTasks.innerHTML = stats.recentTasks.length
      ? stats.recentTasks.map(workbenchTaskRow).join("")
      : `<p class="empty">暂无任务</p>`;
  }
  if (els.workbenchRecentApproved) {
    els.workbenchRecentApproved.innerHTML = stats.recentApproved.length
      ? stats.recentApproved.map((item) => `
        <button class="workbench-list-row" type="button" data-dashboard-action="export-samples">
          <strong>${escapeHtml(item.title || item.candidateId || "已入库样本")}</strong>
          <span>${escapeHtml(sampleLibraryUrl(item))}</span>
        </button>
      `).join("")
      : `<p class="empty">暂无入库记录</p>`;
  }
  if (els.workbenchExceptionQueue) {
    els.workbenchExceptionQueue.innerHTML = stats.exceptionQueue.length
      ? stats.exceptionQueue.map((item) => `
        <button class="workbench-list-row issue" type="button" ${item.type === "task" ? `data-dashboard-task-id="${escapeHtml(item.id)}"` : `data-dashboard-action="url-precheck"`}>
          <strong>${escapeHtml(item.title)}</strong>
          <span>${escapeHtml(item.reason)} · ${escapeHtml(formatDate(item.updatedAt))}</span>
        </button>
      `).join("")
      : `<p class="empty">暂无需要处理的异常</p>`;
  }
}

function renderUnifiedStats() {
  const stats = computeUnifiedStats();
  state.unifiedStats = stats;
  setModuleBadge("module-workbench", stats.totalCandidateCount || stats.taskCount);
  setModuleBadge("module-task-config", stats.taskCount);
  setModuleBadge("module-text-tasks", state.textTasks.length);
  setModuleBadge("module-text-candidates", stats.todayPendingTextReviewCount);
  setModuleBadge("module-text-samples", stats.textApprovedSampleCount);
  setModuleBadge("module-candidates", stats.visibleCandidateCount);
  setModuleBadge("module-direct-upload", stats.imageHostUploadCount);
  setModuleBadge("module-image-assets", state.imageAssets.length || stats.imageHostUploadCount);
  setModuleBadge("module-dataset", stats.approvedSampleCount, (link) => link.dataset.sampleView === "image");
  setModuleBadge("module-dataset", stats.approvedSampleCount + stats.textApprovedSampleCount, (link) => link.dataset.sampleView === "all");
  setModuleBadge("module-label-taxonomy", labelTaxonomyRows().length);
  setModuleBadge("module-url-precheck", stats.pendingUrlPrecheckCount);
  setModuleBadge("module-data-export", Number(state.poisonDataset?.count || 0));
  setModuleBadge("module-remix", stats.pendingRemixUploadCount);
  setModuleBadge("module-source-matrix", stats.sourceCandidateCount);
  if (els.candidateTitleCount) els.candidateTitleCount.textContent = String(stats.visibleCandidateCount);
  if (els.sampleLibraryTitleCount) els.sampleLibraryTitleCount.textContent = String(stats.approvedSampleCount);
  if (els.poisonDatasetCount) {
    els.poisonDatasetCount.textContent = `${stats.exportUrlCount} 条 URL`;
  }
  updateTopStatusChips(stats);
  renderWorkbench(stats);
  renderLabelTaxonomy();
  return stats;
}

function handleDashboardAction(action) {
  if (action === "pending-images") {
    const targetTask = state.tasks.find((task) => taskPendingImageReviewCount(task) > 0);
    state.candidateFilter = "pending";
    document.querySelectorAll(".chip").forEach((item) => {
      const active = item.dataset.filter === "pending";
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    if (targetTask && state.currentTask?.id !== targetTask.id) {
      loadTask(targetTask.id).catch((error) => showToast(error.message));
    } else {
      renderCandidates(state.currentTask);
    }
    switchModule("module-candidates");
    return;
  }
  if (action === "pending-text") {
    state.textCandidateStatusFilter = "pending";
    if (els.textCandidateStatusFilter) els.textCandidateStatusFilter.value = "pending";
    renderTextCandidates();
    switchModule("module-text-candidates");
    return;
  }
  if (action === "text-samples") {
    renderTextSampleLibrary();
    switchModule("module-text-samples");
    return;
  }
  if (action === "issue-tasks") {
    state.taskStatusFilter = "attention";
    if (els.taskStatusFilter) els.taskStatusFilter.value = "attention";
    renderTaskList();
    switchModule("module-task-config");
    return;
  }
  if (action === "url-precheck") {
    switchModule("module-url-precheck");
    return;
  }
  if (action === "export-samples") {
    switchModule("module-dataset");
    return;
  }
  if (action === "all-tasks") {
    state.taskStatusFilter = "all";
    if (els.taskStatusFilter) els.taskStatusFilter.value = "all";
    renderTaskList();
    switchModule("module-task-config");
  }
}

async function loadHeavyModuleOnFirstEntry(moduleId) {
  const loaders = {
    "module-image-assets": () => loadImageAssets(),
    "module-dataset": () => loadUnifiedSamples(),
    "module-text-samples": () => loadTextSamples(),
    "module-data-export": () => loadPoisonDataset(),
    "module-source-matrix": () => loadSourceMatrix(),
    "module-multimedia-tasks": () => Promise.all([loadMultimediaTasks(), loadMultimediaCandidates({ render: false })]),
    "module-multimedia-candidates": () => Promise.all([loadMultimediaCandidates(), loadMultimediaTasks({ render: false })])
  };
  if (!loaders[moduleId] || loadedHeavyModules.has(moduleId)) return;
  loadedHeavyModules.add(moduleId);
  try { await loaders[moduleId](); } catch (error) { loadedHeavyModules.delete(moduleId); throw error; }
}

function switchModule(moduleId, options = {}) {
  const targetId = moduleId || "module-task-config";
  const targetPage = els.modulePages.find((page) => page.id === targetId);
  if (!targetPage) return false;
  const sourceLink = options.sourceLink || (targetId === "module-dataset"
    ? els.moduleNavLinks.find((link) => link.dataset.moduleTarget === targetId && link.dataset.sampleView === "all")
    : els.moduleNavLinks.find((link) => link.dataset.moduleTarget === targetId)) || null;
  if (targetId === "module-dataset") applySampleLibraryView(sourceLink?.dataset?.sampleView || "all");
  state.activeModule = targetId;
  els.modulePages.forEach((page) => {
    const active = page === targetPage;
    page.hidden = !active;
    page.classList.toggle("active", active);
  });
  els.moduleNavLinks.forEach((link) => {
    link.classList.toggle("active", link === sourceLink);
    if (link === sourceLink) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  updateModuleTitle(targetId, sourceLink);
  updateTopbarContext(targetId, sourceLink);
  loadHeavyModuleOnFirstEntry(targetId).catch((error) => showToast(error.message));
  if (targetPage.matches('[id^="module-multimedia-"]')) {
    targetPage.setAttribute("tabindex", "-1");
    if (options.scroll !== false) targetPage.focus({ preventScroll: true });
  }
  if (options.updateHash !== false && window.location.hash !== `#${targetId}`) {
    window.history.pushState({ moduleId: targetId }, "", `#${targetId}`);
  }
  if (options.scroll !== false) window.scrollTo({ top: 0, behavior: "smooth" });
  return true;
}

function initialModuleFromHash() {
  const hashId = decodeURIComponent(window.location.hash || "").replace(/^#/, "");
  return els.modulePages.some((page) => page.id === hashId) ? hashId : "module-task-config";
}

function bindModuleNavigation() {
  els.moduleNavLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      if (link.getAttribute("aria-disabled") === "true") return;
      switchModule(link.dataset.moduleTarget, { sourceLink: link });
    });
  });
  document.querySelectorAll('.module-nav a[aria-disabled="true"]').forEach((link) => {
    link.addEventListener("click", (event) => event.preventDefault());
  });
  window.addEventListener("hashchange", () => {
    switchModule(initialModuleFromHash(), { updateHash: false, scroll: false });
  });
}

function hiddenFromCandidateGrid(candidate) {
  return NON_EXPORTABLE_REVIEW_STATUSES.has(candidate?.reviewStatus) || candidate?.accessMode === "rejected";
}

const els = {
  moduleNavLinks: Array.from(document.querySelectorAll("[data-module-target]")),
  modulePages: Array.from(document.querySelectorAll(".module-page")),
  pageTitle: document.querySelector("#pageTitle"),
  pageEyebrow: document.querySelector(".page-heading .eyebrow"),
  pageStatusRow: document.querySelector(".page-status-row"),
  activeTaskChip: document.querySelector("#activeTaskChip"),
  storageChip: document.querySelector("#storageChip"),
  urlPrecheckChip: document.querySelector("#urlPrecheckChip"),
  statsSummaryChip: document.querySelector("#statsSummaryChip"),
  workbenchPrioritySummary: document.querySelector("#workbenchPrioritySummary"),
  workbenchPriorityActions: document.querySelector("#workbenchPriorityActions"),
  workbenchKpiGrid: document.querySelector("#workbenchKpiGrid"),
  workbenchRecentTasks: document.querySelector("#workbenchRecentTasks"),
  workbenchRecentApproved: document.querySelector("#workbenchRecentApproved"),
  workbenchExceptionQueue: document.querySelector("#workbenchExceptionQueue"),
  form: document.querySelector("#requirementForm"),
  taskList: document.querySelector("#taskList"),
  taskCount: document.querySelector("#taskCount"),
  taskSearchInput: document.querySelector("#taskSearchInput"),
  taskStatusFilter: document.querySelector("#taskStatusFilter"),
  taskSummary: document.querySelector("#taskSummary"),
  newTaskButton: document.querySelector("#newTaskButton"),
  dirtyIndicator: document.querySelector("#dirtyIndicator"),
  saveTaskButton: document.querySelector("#saveTaskButton"),
  runTaskButton: document.querySelector("#runTaskButton"),
  creationReadiness: document.querySelector("#creationReadiness"),
  requirementPreview: document.querySelector("#requirementPreview"),
  requirementIssues: document.querySelector("#requirementIssues"),
  requirementChecklist: document.querySelector("#requirementChecklist"),
  taskConfigSummary: document.querySelector("#taskConfigSummary"),
  manageThemePackagesButton: document.querySelector("#manageThemePackagesButton"),
  themePackageManagementPanel: document.querySelector("#themePackageManagementPanel"),
  closeThemePackageManagementButton: document.querySelector("#closeThemePackageManagementButton"),
  presetActions: document.querySelector("#presetActions"),
  themePackageManager: document.querySelector("#themePackageManager"),
  themePackageEditor: document.querySelector("#themePackageEditor"),
  themePackageEditorTitle: document.querySelector("#themePackageEditorTitle"),
  themePackageSearchInput: document.querySelector("#themePackageSearchInput"),
  newThemePackageButton: document.querySelector("#newThemePackageButton"),
  saveAsThemePackageButton: document.querySelector("#saveAsThemePackageButton"),
  saveThemePackageButton: document.querySelector("#saveThemePackageButton"),
  deleteThemePackageButton: document.querySelector("#deleteThemePackageButton"),
  closeThemePackageEditorButton: document.querySelector("#closeThemePackageEditorButton"),
  pipelineSteps: document.querySelector("#pipelineSteps"),
  runtimeFacts: document.querySelector("#runtimeFacts"),
  runStatus: document.querySelector("#runStatus"),
  statsGrid: document.querySelector("#statsGrid"),
  selectedTaskId: document.querySelector("#selectedTaskId"),
  candidateEmptyState: document.querySelector("#candidateEmptyState"),
  candidateGrid: document.querySelector("#candidateGrid"),
  candidateSearchInput: document.querySelector("#candidateSearchInput"),
  candidateTaskFilter: document.querySelector("#candidateTaskFilter"),
  candidateSourceFilter: document.querySelector("#candidateSourceFilter"),
  candidateReviewStatusFilter: document.querySelector("#candidateReviewStatusFilter"),
  candidatePipelineFilter: document.querySelector("#candidatePipelineFilter"),
  candidateSortSelect: document.querySelector("#candidateSortSelect"),
  candidateReviewFilters: document.querySelector("#candidateReviewFilters"),
  toggleCandidateFilters: document.querySelector("#toggleCandidateFilters"),
  resetCandidateFilters: document.querySelector("#resetCandidateFilters"),
  candidateActiveFilters: document.querySelector("#candidateActiveFilters"),
  candidateBatchToolbar: document.querySelector("#candidateBatchToolbar"),
  candidateDetailPanel: document.querySelector(".candidate-detail-panel"),
  candidateDetailImage: document.querySelector("#candidateDetailImage"),
  candidateDetailPreviewButton: document.querySelector("#candidateDetailPreviewButton"),
  candidateDetailPrevButton: document.querySelector("#candidateDetailPrevButton"),
  candidateDetailNextButton: document.querySelector("#candidateDetailNextButton"),
  candidateDetailTitle: document.querySelector("#candidateDetailTitle"),
  candidateDetailMeta: document.querySelector("#candidateDetailMeta"),
  candidateDetailOcr: document.querySelector("#candidateDetailOcr"),
  candidateDetailSourceLink: document.querySelector("#candidateDetailSourceLink"),
  candidateDetailReasons: document.querySelector("#candidateDetailReasons"),
  candidateDetailHistory: document.querySelector("#candidateDetailHistory"),
  candidateDetailLabelGroup: document.querySelector("#candidateDetailLabelGroup"),
  candidateDetailPrimaryLabel: document.querySelector("#candidateDetailPrimaryLabel"),
  candidateDetailSecondaryLabel: document.querySelector("#candidateDetailSecondaryLabel"),
  candidateDetailTertiaryLabels: document.querySelector("#candidateDetailTertiaryLabels"),
  candidateRejectReason: document.querySelector("#candidateRejectReason"),
  candidateDetailSaveNextButton: document.querySelector("#candidateDetailSaveNextButton"),
  candidateDetailApproveButton: document.querySelector("#candidateDetailApproveButton"),
  candidateDetailIgnoreButton: document.querySelector("#candidateDetailIgnoreButton"),
  candidateDetailNeedsReviewButton: document.querySelector("#candidateDetailNeedsReviewButton"),
  candidateDetailCopyUrlButton: document.querySelector("#candidateDetailCopyUrlButton"),
  candidateDetailPreflightButton: document.querySelector("#candidateDetailPreflightButton"),
  candidateDetailPurgeButton: document.querySelector("#candidateDetailPurgeButton"),
  candidateDetailRestoreButton: document.querySelector("#candidateDetailRestoreButton"),
  candidateSelectionSummary: document.querySelector("#candidateSelectionSummary"),
  selectVisibleCandidates: document.querySelector("#selectVisibleCandidates"),
  clearCandidateSelection: document.querySelector("#clearCandidateSelection"),
  bulkApproveButton: document.querySelector("#bulkApproveButton"),
  bulkRejectButton: document.querySelector("#bulkRejectButton"),
  saveRemoteStateButton: document.querySelector("#saveRemoteStateButton"),
  uploadFileInput: document.querySelector("#uploadFileInput"),
  uploadList: document.querySelector("#uploadList"),
  imageHostFileInput: document.querySelector("#imageHostFileInput"),
  imageHostPrimaryLabel: document.querySelector("#imageHostPrimaryLabel"),
  imageHostSecondaryLabel: document.querySelector("#imageHostSecondaryLabel"),
  imageHostTertiaryLabels: document.querySelector("#imageHostTertiaryLabels"),
  imageHostIsSynthetic: document.querySelector("#imageHostIsSynthetic"),
  imageHostSyntheticType: document.querySelector("#imageHostSyntheticType"),
  imageHostUploadButton: document.querySelector("#imageHostUploadButton"),
  imageHostCopyAllButton: document.querySelector("#imageHostCopyAllButton"),
  imageHostUrlList: document.querySelector("#imageHostUrlList"),
  imageHostHint: document.querySelector("#imageHostHint"),
  imageAssetRefreshButton: document.querySelector("#imageAssetRefreshButton"),
  imageAssetStatusFilter: document.querySelector("#imageAssetStatusFilter"),
  imageAssetSearchInput: document.querySelector("#imageAssetSearchInput"),
  imageAssetSummary: document.querySelector("#imageAssetSummary"),
  imageAssetList: document.querySelector("#imageAssetList"),
  imageAssetLoadMoreButton: document.querySelector("#imageAssetLoadMoreButton"),
  remixTemplateForm: document.querySelector("#remixTemplateForm"),
  remixTemplateSelect: document.querySelector("#remixTemplateSelect"),
  remixTemplateList: document.querySelector("#remixTemplateList"),
  newRemixTemplateButton: document.querySelector("#newRemixTemplateButton"),
  saveRemixTemplateButton: document.querySelector("#saveRemixTemplateButton"),
  deleteRemixTemplateButton: document.querySelector("#deleteRemixTemplateButton"),
  createImageRemixTaskButton: document.querySelector("#createImageRemixTaskButton"),
  remixUploadSelect: document.querySelector("#remixUploadSelect"),
  remixPrompt: document.querySelector("#remixPrompt"),
  remixNegativePrompt: document.querySelector("#remixNegativePrompt"),
  remixModel: document.querySelector("#remixModel"),
  remixVariantCount: document.querySelector("#remixVariantCount"),
  remixSize: document.querySelector("#remixSize"),
  remixDirectIngestCheckbox: document.querySelector("#remixDirectIngestCheckbox"),
  remixSyntheticType: document.querySelector("#remixSyntheticType"),
  remixPrimaryLabel: document.querySelector("#remixPrimaryLabel"),
  remixSecondaryLabel: document.querySelector("#remixSecondaryLabel"),
  remixTertiaryLabels: document.querySelector("#remixTertiaryLabels"),
  directIngestFileInput: document.querySelector("#directIngestFileInput"),
  directIngestButton: document.querySelector("#directIngestButton"),
  directIngestHint: document.querySelector("#directIngestHint"),
  candidateTitleCount: document.querySelector("#candidateTitleCount"),
  textTaskForm: document.querySelector("#textTaskForm"),
  textTaskCount: document.querySelector("#textTaskCount"),
  textTaskTitle: document.querySelector("#textTaskTitle"),
  textTaskThemePackage: document.querySelector("#textTaskThemePackage"),
  textTaskLabelGroup: document.querySelector("#textTaskLabelGroup"),
  textTaskType: document.querySelector("#textTaskType"),
  textTaskTargetCount: document.querySelector("#textTaskTargetCount"),
  textTaskSource: document.querySelector("#textTaskSource"),
  textTaskSourceDetail: document.querySelector("#textTaskSourceDetail"),
  textTaskKeywords: document.querySelector("#textTaskKeywords"),
  textTaskVariants: document.querySelector("#textTaskVariants"),
  textTaskManualTexts: document.querySelector("#textTaskManualTexts"),
  createTextTaskButton: document.querySelector("#createTextTaskButton"),
  refreshTextTasksButton: document.querySelector("#refreshTextTasksButton"),
  textTaskSummary: document.querySelector("#textTaskSummary"),
  textTaskList: document.querySelector("#textTaskList"),
  textSpreadsheetFileInput: document.querySelector("#textSpreadsheetFileInput"),
  textSpreadsheetThemePackage: document.querySelector("#textSpreadsheetThemePackage"),
  textSpreadsheetLabelGroup: document.querySelector("#textSpreadsheetLabelGroup"),
  textSpreadsheetType: document.querySelector("#textSpreadsheetType"),
  textSpreadsheetColumn: document.querySelector("#textSpreadsheetColumn"),
  textSpreadsheetTitle: document.querySelector("#textSpreadsheetTitle"),
  uploadTextSpreadsheetButton: document.querySelector("#uploadTextSpreadsheetButton"),
  textSpreadsheetUploadResult: document.querySelector("#textSpreadsheetUploadResult"),
  multimediaXlsxFileInput: document.querySelector("#multimediaXlsxFileInput"),
  preflightMultimediaXlsxButton: document.querySelector("#preflightMultimediaXlsxButton"),
  multimediaPreflightSummary: document.querySelector("#multimediaPreflightSummary"),
  multimediaPreflightRows: document.querySelector("#multimediaPreflightRows"),
  multimediaTaskForm: document.querySelector("#multimediaTaskForm"),
  multimediaTaskTitle: document.querySelector("#multimediaTaskTitle"),
  multimediaTaskChannel: document.querySelector("#multimediaTaskChannel"),
  multimediaTaskChannelCategory: document.querySelector("#multimediaTaskChannelCategory"),
  multimediaTaskLabelGroup: document.querySelector("#multimediaTaskLabelGroup"),
  multimediaTaskInitialLimit: document.querySelector("#multimediaTaskInitialLimit"),
  multimediaTaskDownloadMedia: document.querySelector("#multimediaTaskDownloadMedia"),
  createMultimediaTaskButton: document.querySelector("#createMultimediaTaskButton"),
  refreshMultimediaTasksButton: document.querySelector("#refreshMultimediaTasksButton"),
  multimediaTaskCategoryFilter: document.querySelector("#multimediaTaskCategoryFilter"),
  multimediaTaskList: document.querySelector("#multimediaTaskList"),
  refreshMultimediaCandidatesButton: document.querySelector("#refreshMultimediaCandidatesButton"),
  multimediaCandidateChannelFilter: document.querySelector("#multimediaCandidateChannelFilter"),
  multimediaCandidateCategoryFilter: document.querySelector("#multimediaCandidateCategoryFilter"),
  multimediaCandidateMediaFilter: document.querySelector("#multimediaCandidateMediaFilter"),
  multimediaCandidateMediaStats: document.querySelector("#multimediaCandidateMediaStats"),
  multimediaCandidateList: document.querySelector("#multimediaCandidateList"),
  multimediaAnnotationLabelGroup: document.querySelector("#multimediaAnnotationLabelGroup"),
  textCandidateTaskFilter: document.querySelector("#textCandidateTaskFilter"),
  textCandidateStatusFilter: document.querySelector("#textCandidateStatusFilter"),
  textCandidateLabelFilter: document.querySelector("#textCandidateLabelFilter"),
  textCandidateSearchInput: document.querySelector("#textCandidateSearchInput"),
  refreshTextCandidatesButton: document.querySelector("#refreshTextCandidatesButton"),
  selectAllTextCandidates: document.querySelector("#selectAllTextCandidates"),
  selectAllVisibleTextCandidates: document.querySelector("#selectAllVisibleTextCandidates"),
  textCandidateBatchToolbar: document.querySelector("#textCandidateBatchToolbar"),
  textCandidateSelectionSummary: document.querySelector("#textCandidateSelectionSummary"),
  bulkApproveTextCandidatesButton: document.querySelector("#bulkApproveTextCandidatesButton"),
  bulkIgnoreTextCandidatesButton: document.querySelector("#bulkIgnoreTextCandidatesButton"),
  textCandidateCount: document.querySelector("#textCandidateCount"),
  textCandidateSummary: document.querySelector("#textCandidateSummary"),
  textCandidateList: document.querySelector("#textCandidateList"),
  textCandidateReviewDrawer: document.querySelector("#textCandidateReviewDrawer"),
  closeTextCandidateReviewDrawer: document.querySelector("#closeTextCandidateReviewDrawer"),
  textCandidateDrawerTitle: document.querySelector("#textCandidateDrawerTitle"),
  textCandidateDrawerText: document.querySelector("#textCandidateDrawerText"),
  textCandidateDrawerPrimaryLabel: document.querySelector("#textCandidateDrawerPrimaryLabel"),
  textCandidateDrawerSecondaryLabel: document.querySelector("#textCandidateDrawerSecondaryLabel"),
  textCandidateDrawerTertiaryLabels: document.querySelector("#textCandidateDrawerTertiaryLabels"),
  textCandidateDrawerMeta: document.querySelector("#textCandidateDrawerMeta"),
  textCandidateDrawerApproveButton: document.querySelector("#textCandidateDrawerApproveButton"),
  textCandidateDrawerIgnoreButton: document.querySelector("#textCandidateDrawerIgnoreButton"),
  textSampleCount: document.querySelector("#textSampleCount"),
  refreshTextSamplesButton: document.querySelector("#refreshTextSamplesButton"),
  openHistoricalTextImportButton: document.querySelector("#openHistoricalTextImportButton"),
  closeHistoricalTextImportButton: document.querySelector("#closeHistoricalTextImportButton"),
  historicalTextImportPanel: document.querySelector("#historicalTextImportPanel"),
  historicalTextImportFiles: document.querySelector("#historicalTextImportFiles"),
  historicalTextImportSourceBatch: document.querySelector("#historicalTextImportSourceBatch"),
  historicalTextImportPrimaryLabel: document.querySelector("#historicalTextImportPrimaryLabel"),
  historicalTextImportSecondaryLabel: document.querySelector("#historicalTextImportSecondaryLabel"),
  historicalTextImportSource: document.querySelector("#historicalTextImportSource"),
  preflightHistoricalTextImportButton: document.querySelector("#preflightHistoricalTextImportButton"),
  historicalTextImportUploadStep: document.querySelector("#historicalTextImportUploadStep"),
  historicalTextImportReviewStep: document.querySelector("#historicalTextImportReviewStep"),
  historicalTextImportSummary: document.querySelector("#historicalTextImportSummary"),
  historicalTextLabelSearch: document.querySelector("#historicalTextLabelSearch"),
  historicalTextImportGroups: document.querySelector("#historicalTextImportGroups"),
  historicalTextImportRows: document.querySelector("#historicalTextImportRows"),
  confirmHistoricalTextImportButton: document.querySelector("#confirmHistoricalTextImportButton"),
  textSampleSearchInput: document.querySelector("#textSampleSearchInput"),
  textSamplePrimaryFilter: document.querySelector("#textSamplePrimaryFilter"),
  textSampleSecondaryFilter: document.querySelector("#textSampleSecondaryFilter"),
  textSampleTertiaryFilter: document.querySelector("#textSampleTertiaryFilter"),
  textSampleTypeFilter: document.querySelector("#textSampleTypeFilter"),
  textSampleThemeFilter: document.querySelector("#textSampleThemeFilter"),
  textSampleSourceFilter: document.querySelector("#textSampleSourceFilter"),
  textSampleSummary: document.querySelector("#textSampleSummary"),
  textSampleList: document.querySelector("#textSampleList"),
  textSampleLabelEditPanel: document.querySelector("#textSampleLabelEditPanel"),
  textSampleEditLabelGroup: document.querySelector("#textSampleEditLabelGroup"),
  textSampleEditIsSynthetic: document.querySelector("#textSampleEditIsSynthetic"),
  textSampleEditSyntheticType: document.querySelector("#textSampleEditSyntheticType"),
  textSampleEditSaveButton: document.querySelector("#textSampleEditSaveButton"),
  textSampleEditCloseButton: document.querySelector("#textSampleEditCloseButton"),
  poisonDatasetCount: document.querySelector("#poisonDatasetCount"),
  sampleLibraryTitleCount: document.querySelector("#sampleLibraryTitleCount"),
  sampleLibraryHeading: document.querySelector("#sampleLibraryHeading"),
  sampleLibraryTypeFilter: document.querySelector("#sampleLibraryTypeFilter"),
  poisonDatasetSummary: document.querySelector("#poisonDatasetSummary"),
  sampleLibrarySearchInput: document.querySelector("#sampleLibrarySearchInput"),
  sampleLibrarySourceFilter: document.querySelector("#sampleLibrarySourceFilter"),
  sampleLibraryPrimaryFilter: document.querySelector("#sampleLibraryPrimaryFilter"),
  sampleLibrarySecondaryFilter: document.querySelector("#sampleLibrarySecondaryFilter"),
  sampleLibraryTertiaryFilter: document.querySelector("#sampleLibraryTertiaryFilter"),
  sampleLibraryLabelFilter: document.querySelector("#sampleLibraryLabelFilter"),
  sampleLibrarySyntheticFilter: document.querySelector("#sampleLibrarySyntheticFilter"),
  sampleLibrarySyntheticTypeFilter: document.querySelector("#sampleLibrarySyntheticTypeFilter"),
  sampleLibraryCopyVisibleButton: document.querySelector("#sampleLibraryCopyVisibleButton"),
  sampleLibraryGrid: document.querySelector("#sampleLibraryGrid"),
  sampleLibraryTextGrid: document.querySelector("#sampleLibraryTextGrid"),
  sampleLibraryImageLoadMoreButton: document.querySelector("#sampleLibraryImageLoadMoreButton"),
  sampleLibraryTextLoadMoreButton: document.querySelector("#sampleLibraryTextLoadMoreButton"),
  sampleLibraryHoverPreview: document.querySelector("#sampleLibraryHoverPreview"),
  sampleLibraryHoverPreviewImg: document.querySelector("#sampleLibraryHoverPreviewImg"),
  sampleLibraryImageSection: document.querySelector("#sampleLibraryImageSection"),
  sampleLabelEditPanel: document.querySelector("#sampleLabelEditPanel"),
  sampleEditLabelGroup: document.querySelector("#sampleEditLabelGroup"),
  sampleEditIsSynthetic: document.querySelector("#sampleEditIsSynthetic"),
  sampleEditSyntheticType: document.querySelector("#sampleEditSyntheticType"),
  sampleEditSaveButton: document.querySelector("#sampleEditSaveButton"),
  sampleEditCloseButton: document.querySelector("#sampleEditCloseButton"),
  sampleLibraryTextSection: document.querySelector("#sampleLibraryTextSection"),
  labelTaxonomySummary: document.querySelector("#labelTaxonomySummary"),
  labelTaxonomyList: document.querySelector("#labelTaxonomyList"),
  labelGroupEditor: document.querySelector("#labelGroupEditor"),
  newLabelGroupButton: document.querySelector("#newLabelGroupButton"),
  saveLabelGroupButton: document.querySelector("#saveLabelGroupButton"),
  disableLabelGroupButton: document.querySelector("#disableLabelGroupButton"),
  closeLabelGroupEditorButton: document.querySelector("#closeLabelGroupEditorButton"),
  historicalImportRefreshButton: document.querySelector("#historicalImportRefreshButton"),
  historicalImportLabelGroups: document.querySelectorAll(".historicalImportLabelGroup"),
  historicalImportLabelGroup: document.querySelector(".historicalImportLabelGroup"),
  historicalImportStatusFilter: document.querySelector("#historicalImportStatusFilter"),
  historicalImportLimitInput: document.querySelector("#historicalImportLimitInput"),
  historicalImportIngestButtons: document.querySelectorAll(".historicalImportIngestButton"),
  historicalImportIngestButton: document.querySelector(".historicalImportIngestButton"),
  historicalImportSummary: document.querySelector("#historicalImportSummary"),
  historicalImportList: document.querySelector("#historicalImportList"),
  urlPrecheckRefreshButton: document.querySelector("#urlPrecheckRefreshButton"),
  runUrlPrecheckButton: document.querySelector("#runUrlPrecheckButton"),
  urlPrecheckInput: document.querySelector("#urlPrecheckInput"),
  urlPrecheckSummary: document.querySelector("#urlPrecheckSummary"),
  urlPrecheckResultList: document.querySelector("#urlPrecheckResultList"),
  urlPrecheckList: document.querySelector("#urlPrecheckList"),
  poisonApiEndpoint: document.querySelector("#poisonApiEndpoint"),
  poisonTxtLink: document.querySelector("#poisonTxtLink"),
  poisonCsvLink: document.querySelector("#poisonCsvLink"),
  poisonXlsxLink: document.querySelector("#poisonXlsxLink"),
  poisonJsonlLink: document.querySelector("#poisonJsonlLink"),
  poisonJsonLink: document.querySelector("#poisonJsonLink"),
  poisonLabelOnlyCsvLink: document.querySelector("#poisonLabelOnlyCsvLink"),
  dataExportSummary: document.querySelector("#dataExportSummary"),
  imageSampleExportPanel: document.querySelector("#imageSampleExportPanel"),
  textSampleExportPanel: document.querySelector("#textSampleExportPanel"),
  dataExportHistory: document.querySelector("#dataExportHistory"),
  dataExportImageTxtLink: document.querySelector("#dataExportImageTxtLink"),
  dataExportImageCsvLink: document.querySelector("#dataExportImageCsvLink"),
  dataExportImageJsonLink: document.querySelector("#dataExportImageJsonLink"),
  dataExportImageXlsxLink: document.querySelector("#dataExportImageXlsxLink"),
  dataExportTextCsvLink: document.querySelector("#dataExportTextCsvLink"),
  dataExportTextJsonLink: document.querySelector("#dataExportTextJsonLink"),
  dataExportCopyTextSamplesButton: document.querySelector("#dataExportCopyTextSamplesButton"),
  dataExportTextExcludedList: document.querySelector("#dataExportTextExcludedList"),
  dataExportCopyImageUrlsButton: document.querySelector("#dataExportCopyImageUrlsButton"),
  dataExportImageExcludedList: document.querySelector("#dataExportImageExcludedList"),
  refreshDataExportButton: document.querySelector("#refreshDataExportButton"),
  clearDataExportHistoryButton: document.querySelector("#clearDataExportHistoryButton"),
  shortTextExportCount: document.querySelector("#shortTextExportCount"),
  sourceMatrixSummary: document.querySelector("#sourceMatrixSummary"),
  sourceMatrixBody: document.querySelector("#sourceMatrixBody"),
  datasetScopeRadios: document.querySelectorAll("input[name='datasetScope']"),
  candidateThemePackageFilter: document.querySelector("#candidateThemePackageFilter"),
  imagePreviewOverlay: document.querySelector("#imagePreviewOverlay"),
  imagePreviewImg: document.querySelector("#imagePreviewImg"),
  imagePreviewTitle: document.querySelector("#imagePreviewTitle"),
  closeImagePreview: document.querySelector("#closeImagePreview"),
  toast: document.querySelector("#toast")
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function isImageUpload(upload) {
  const contentType = String(upload?.contentType || "").toLowerCase();
  const name = String(upload?.originalName || upload?.storedName || upload?.url || "").toLowerCase();
  return contentType.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);
}

function mergeRemixUploads(...uploadGroups) {
  const byId = new Map();
  uploadGroups.flat().filter(isImageUpload).forEach((upload) => {
    if (!upload?.id) return;
    byId.set(upload.id, { ...(byId.get(upload.id) || {}), ...upload });
  });
  return [...byId.values()];
}

function selectedRemixUploadIds() {
  const selected = [...(els.remixUploadSelect?.selectedOptions || [])].map((option) => option.value).filter(Boolean);
  if (selected.length) return selected;
  const pendingIds = mergeRemixUploads(state.pendingRemixUploads).map((upload) => upload.id).filter(Boolean);
  if (pendingIds.length) return pendingIds;
  const options = [...(els.remixUploadSelect?.options || [])].map((option) => option.value).filter(Boolean);
  return options.length === 1 ? options : [];
}

function formatUploadSize(bytes) {
  const number = Number(bytes || 0);
  if (!Number.isFinite(number) || number <= 0) return "0KB · 空文件/测试残留";
  if (number < 1024) return "0KB · 测试小图";
  return `${Math.round(number / 1024)}KB`;
}

function joinList(value) {
  return Array.isArray(value) ? value.join("，") : "";
}

function splitList(value) {
  return String(value || "")
    .split(/[\n,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function splitLines(value) {
  return String(value || "")
    .split(/\n+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function joinLines(value) {
  return Array.isArray(value) ? value.join("\n") : "";
}

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "-";
  return `${Math.round(number * 100)}%`;
}

function statusBadge(status) {
  const safeStatus = escapeHtml(status || "draft");
  return `<span class="status-badge ${safeStatus}">${escapeHtml(statusText[status] || status || "草稿")}</span>`;
}

function shortPath(value) {
  const text = String(value || "");
  if (text.length <= 34) return text;
  const slashIndex = text.indexOf("/");
  if (slashIndex > 0 && slashIndex < 14) {
    const prefix = text.slice(0, slashIndex + 1);
    const rest = text.slice(slashIndex + 1);
    if (rest.length > 24) return `${prefix}${rest.slice(0, 10)}…${rest.slice(-10)}`;
  }
  return `${text.slice(0, 14)}…${text.slice(-12)}`;
}

function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.round(Number(milliseconds || 0) / 1000));
  if (!totalSeconds) return "-";
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours) return `${hours}小时${remainingMinutes ? `${remainingMinutes}分` : ""}`;
  if (minutes) return `${minutes}分${seconds >= 30 ? "半" : ""}`;
  return `${seconds}秒`;
}

function estimatedRuntimeLabel(task) {
  const estimated = formatDuration(task?.estimatedRunDurationMs);
  const latest = formatDuration(task?.latestRunDurationMs);
  return latest !== "-" ? `预计运行 ${estimated} · 上次 ${latest}` : `预计运行 ${estimated}`;
}

function runtimeFacts(task) {
  const run = task?.runs?.[0];
  const requirement = run?.requirementSnapshot || task?.requirement || defaultRequirement;
  const storageProvider = task?.candidates?.find((candidate) => candidate.storageProvider)?.storageProvider || "local";
  const judgeProvider = task?.candidates?.find((candidate) => candidate.modelJudgment)?.modelJudgment?.provider || (requirement.modelJudgeEnabled ? "openai/local-rules" : "disabled");
  const primaryModel = requirement.primaryJudgeModel || state.llmModelDefaults?.primaryJudgeModel || "后端默认";
  const reviewModel = requirement.reviewJudgeModel || state.llmModelDefaults?.reviewJudgeModel || primaryModel;
  const storageMode = storageProvider === "local" ? "本地 data/storage" : storageProvider;
  const notionStep = run?.steps?.find((step) => step.key === "write_notion");
  const notionMode = run?.notion?.mode === "api" || notionStep?.detail?.includes("已写入 Notion")
    ? "API 已入库"
    : "payload 备份";
  return [
    ["预计运行", formatDuration(task?.estimatedRunDurationMs)],
    ["上次耗时", formatDuration(task?.latestRunDurationMs)],
    ["评分方式", judgeProvider === "local-rules" ? "本地规则" : judgeProvider],
    ["主判模型", primaryModel],
    ["复核模型", reviewModel],
    ["存储方式", storageMode],
    ["Notion", notionMode]
  ];
}

function renderRuntimeFacts(task) {
  if (!els.runtimeFacts) return;
  if (!task) {
    els.runtimeFacts.innerHTML = "";
    return;
  }
  els.runtimeFacts.innerHTML = runtimeFacts(task)
    .map(([label, value]) => `<span><b>${escapeHtml(label)}</b>${escapeHtml(value)}</span>`)
    .join("");
}

function setRunStatus(status, fallback = "未运行") {
  els.runStatus.className = `status-badge ${status || "muted"}`;
  els.runStatus.textContent = status ? statusText[status] || status : fallback;
}

function requirementValidation(requirement = readRequirementForm()) {
  const issues = [];
  const sources = Array.isArray(requirement.sources) ? requirement.sources : [];
  if (!requirement.topic) issues.push("请填写本次主题");
  if (!sources.length) issues.push("请至少选择一个图片来源");
  if (sources.includes("telegram") && !(requirement.sourceConfigs?.telegram?.channels || []).length) issues.push("选择主题包 TG 源时，请至少绑定一个 TG 频道源");
  if (!Number.isFinite(requirement.imageCount) || requirement.imageCount < 1 || requirement.imageCount > 1000) issues.push("单次总量必须在 1-1000 之间");
  if (sources.includes("telegram") && (!Number.isFinite(requirement.sourceConfigs?.telegram?.maxPages) || requirement.sourceConfigs.telegram.maxPages < 1 || requirement.sourceConfigs.telegram.maxPages > 50)) issues.push("TG 源每频道最大页数必须在 1-50 之间");
  if (!Number.isFinite(requirement.modelMinScore) || requirement.modelMinScore < 0 || requirement.modelMinScore > 100) issues.push("模型通过分必须在 0-100 之间");
  return { ok: issues.length === 0, issues };
}

function buildRequirementCheckItems(requirement, validation) {
  const sourceLabels = (requirement.sources || []).map((source) => sourceText[source] || source);
  const webProviders = requirement.sourceConfigs?.web?.providers || [];
  const manualUrlCount = requirement.sourceConfigs?.manual?.urls?.length || 0;
  const telegramChannelCount = requirement.sourceConfigs?.telegram?.channels?.length || 0;
  const directIngestMode = els.form?.elements?.directIngestMode?.checked;
  const writeNotionEnabled = els.form?.elements?.writeNotionEnabled?.checked !== false;
  return [
    { label: "主题", ok: Boolean(requirement.topic), value: requirement.topic || "未填写" },
    { label: "主题包", ok: Boolean(requirement.themePackage), value: themePackageText[requirement.themePackage] || "未选择" },
    { label: "来源", ok: Boolean((requirement.sources || []).length), value: sourceLabels.length ? sourceLabels.join(" + ") : "未选择" },
    { label: "数量", ok: Number.isFinite(requirement.imageCount) && requirement.imageCount >= 1 && requirement.imageCount <= 1000, value: `${Number.isFinite(requirement.imageCount) ? requirement.imageCount : "-"} 张` },
    { label: "OCR", ok: true, value: requirement.ocrEnabled !== false ? "启用" : "关闭" },
    { label: "模型", ok: Number.isFinite(requirement.modelMinScore) && requirement.modelMinScore >= 0 && requirement.modelMinScore <= 100, value: requirement.modelJudgeEnabled ? `主判 ${requirement.primaryJudgeModel || state.llmModelDefaults?.primaryJudgeModel || "默认"} · 复核 ${requirement.reviewJudgeModel || state.llmModelDefaults?.reviewJudgeModel || "默认"} · ${requirement.modelMinScore} 分` : "关闭模型评分" },
    { label: "入库策略", ok: true, value: directIngestMode ? "直收入库，跳过主判复核" : "候选标注后入库" },
    { label: "Notion", ok: true, value: writeNotionEnabled ? "写入 Notion / 本地备份" : "不写 Notion" },
    { label: "来源配置", ok: !validation.issues.some((issue) => issue.includes("TG 源")), value: `Web ${webProviders.join(" + ") || "默认"} · 手工 URL ${manualUrlCount} 条 · TG ${telegramChannelCount} 个频道` }
  ];
}

function renderRequirementAssistant() {
  if (!els.requirementPreview || !els.requirementIssues) return;
  const requirement = readRequirementForm();
  const validation = requirementValidation(requirement);
  const checkItems = buildRequirementCheckItems(requirement, validation);

  els.requirementPreview.innerHTML = checkItems
    .filter((item) => item.label !== "来源配置")
    .map((item) => `<span><b>${escapeHtml(item.label)}</b>${escapeHtml(item.value)}</span>`).join("");

  if (els.requirementChecklist) {
    els.requirementChecklist.innerHTML = checkItems.map((item) => `
      <div class="requirement-check-item ${item.ok ? "ok" : "missing"}">
        <b>${escapeHtml(item.label)}</b>
        <span class="requirement-check-value" title="${escapeHtml(item.value)}">${escapeHtml(item.value)}</span>
        <span class="requirement-check-mark">${item.ok ? "✓" : "!"}</span>
      </div>
    `).join("");
  }

  if (els.creationReadiness) {
    els.creationReadiness.className = `status-badge ${validation.ok ? "ready" : "needs_attention"}`;
    els.creationReadiness.textContent = validation.ok ? "可运行" : `还差 ${validation.issues.length} 项`;
  }
  els.requirementIssues.innerHTML = validation.ok
    ? `<p class="quality-ok">检查通过：当前配置可运行。</p>`
    : `<ul>${validation.issues.map((issue) => `<li>${escapeHtml(issue)}</li>`).join("")}</ul>`;
  renderTaskConfigSummary();
}

function renderTaskConfigSummary() {
  if (!els.taskConfigSummary) return;
  const task = state.currentTask;
  const run = latestRun(task);
  const candidates = task?.candidates || [];
  const ready = candidates.filter((item) => item.pipelineStatus === "ready").length;
  const approved = candidates.filter((item) => item.reviewStatus === "approved").length;
  els.taskConfigSummary.innerHTML = [
    ["任务", task?.title || task?.id || "新建草稿"],
    ["状态", task ? (statusText[task.status] || task.status || "-") : "未创建"],
    ["候选", `${candidates.length} 张 · 可入库 ${ready} 张 · 已入库 ${approved} 张`],
    ["最近运行", run?.finishedAt || run?.startedAt || "暂无运行记录"]
  ].map(([label, value]) => `<span><b>${escapeHtml(label)}</b>${escapeHtml(value)}</span>`).join("");
}

function toggleThemePackageManagement(forceOpen = null) {
  if (!els.themePackageManagementPanel) return;
  const shouldOpen = forceOpen === null ? els.themePackageManagementPanel.hidden : Boolean(forceOpen);
  els.themePackageManagementPanel.hidden = !shouldOpen;
  els.manageThemePackagesButton?.setAttribute("aria-expanded", String(shouldOpen));
  if (shouldOpen && els.themePackageSearchInput) els.themePackageSearchInput.focus();
}

function updateDirtyIndicator() {
  if (els.dirtyIndicator) els.dirtyIndicator.hidden = !state.formDirty;
  updateRunButtonText();
}

function setFormDirty(isDirty) {
  state.formDirty = isDirty;
  updateDirtyIndicator();
}

function updateRunButtonText() {
  if (!els.runTaskButton || state.busy) return;
  if (!state.currentTask) {
    els.runTaskButton.textContent = "创建并运行";
  } else if (state.formDirty) {
    els.runTaskButton.textContent = "保存并运行";
  } else {
    els.runTaskButton.textContent = "运行任务";
  }
}

function assertRequirementValid() {
  renderRequirementAssistant();
  const validation = requirementValidation();
  if (!validation.ok) {
    showToast(`请先完善：${validation.issues[0]}`);
    return false;
  }
  return true;
}

function themePackageById(id) {
  return state.themePackages.find((pack) => pack.id === id) || null;
}

function activeThemePackages() {
  return state.themePackages.filter((pack) => pack.enabled !== false);
}

function themePackageSupportsSampleType(pack = {}, sampleType = "image") {
  const sampleTypes = Array.isArray(pack.sampleTypes) && pack.sampleTypes.length ? pack.sampleTypes : ["image"];
  return sampleTypes.includes(sampleType);
}

function imageThemePackages() {
  return activeThemePackages().filter((pack) => themePackageSupportsSampleType(pack, "image"));
}

function textThemePackages() {
  return activeThemePackages().filter((pack) => themePackageSupportsSampleType(pack, "text"));
}

function rebuildThemePackageMaps() {
  themePackageText = Object.fromEntries(activeThemePackages().map((pack) => [pack.id, pack.label || pack.id]));
  requirementPresets = Object.fromEntries(activeThemePackages().map((pack) => [pack.id, {
    ...(pack.template || {}),
    themePackage: pack.id,
    keywords: Array.isArray(pack.template?.keywords) && pack.template.keywords.length ? pack.template.keywords : pack.keywords || [],
    imageCount: pack.template?.imageCount || pack.targetCount || 40
  }]));
}

function renderThemePackageOptions(selectedId = els.form?.elements?.themePackage?.value) {
  const select = els.form?.elements?.themePackage;
  if (!select) return;
  const packages = imageThemePackages();
  select.innerHTML = packages.map((pack) => `<option value="${escapeHtml(pack.id)}">${escapeHtml(pack.label || pack.id)}</option>`).join("");
  const nextValue = packages.some((pack) => pack.id === selectedId) ? selectedId : packages[0]?.id || "";
  select.value = nextValue;
}

function renderTextThemePackageOptions(select, selectedId = "") {
  if (!select) return;
  const packages = textThemePackages();
  select.innerHTML = packages.map((pack) => `<option value="${escapeHtml(pack.id)}">${escapeHtml(pack.label || pack.id)}</option>`).join("");
  select.value = packages.some((pack) => pack.id === selectedId) ? selectedId : packages[0]?.id || "";
}

function labelPrimarySortParts(primaryLabel = "") {
  const label = String(primaryLabel || "未填一级").trim();
  const levelRank = label.includes("一级") ? 1 : label.includes("二级") ? 2 : 3;
  const domain = label.replace(/[一二]级/g, "").trim() || label;
  return { domain, levelRank, label };
}

function labelGroupSearchText(group = {}) {
  return [group.id, group.name, group.primaryLabel, group.secondaryLabel, ...(group.tertiaryLabels || [])].filter(Boolean).join(" ").toLowerCase();
}

function filterLabelGroups(groups = [], query = "") {
  const normalized = String(query || "").trim().toLowerCase();
  return normalized ? groups.filter((group) => labelGroupSearchText(group).includes(normalized)) : groups;
}

function ensureLabelGroupSearch(select) {
  if (!select || select.previousElementSibling?.classList?.contains("label-group-search")) return select?.previousElementSibling || null;
  const input = document.createElement("input");
  input.type = "search";
  input.className = "label-group-search";
  input.placeholder = "搜索一级 / 二级 / 三级标签或名称";
  input.setAttribute("aria-label", "搜索标签组");
  input.addEventListener("input", () => {
    select.dataset.labelGroupQuery = input.value;
    renderLabelGroupOptions(select, select.value, select.dataset.includeDisabled === "true");
  });
  select.parentNode?.insertBefore(input, select);
  return input;
}

function labelGroupOptionText(group = {}) {
  const secondary = String(group.secondaryLabel || "未填二级").trim();
  const tertiaryLabels = Array.isArray(group.tertiaryLabels) ? group.tertiaryLabels.filter(Boolean) : [];
  const pathText = `${secondary} › ${tertiaryLabels.join("、") || "未填三级"}`;
  const name = String(group.name || "").trim();
  const pathName = [group.primaryLabel, group.secondaryLabel, ...tertiaryLabels].filter(Boolean).join(" / ");
  const nameSuffix = name && name !== pathName ? ` · ${name}` : "";
  return `${pathText}${nameSuffix}${group.enabled === false ? "（已停用）" : ""}`;
}

function sortedLabelGroups(groups = []) {
  return [...groups].sort((left, right) => {
    const enabledOrder = Number(left.enabled === false) - Number(right.enabled === false);
    if (enabledOrder) return enabledOrder;
    const leftPrimary = labelPrimarySortParts(left.primaryLabel);
    const rightPrimary = labelPrimarySortParts(right.primaryLabel);
    const domainOrder = leftPrimary.domain.localeCompare(rightPrimary.domain, "zh-CN", { numeric: true, sensitivity: "base" });
    if (domainOrder) return domainOrder;
    if (leftPrimary.levelRank !== rightPrimary.levelRank) return leftPrimary.levelRank - rightPrimary.levelRank;
    for (const key of ["secondaryLabel", "name", "id"]) {
      const compared = String(left[key] || "").localeCompare(String(right[key] || ""), "zh-CN", { numeric: true, sensitivity: "base" });
      if (compared) return compared;
    }
    return (left.tertiaryLabels || []).join("、").localeCompare((right.tertiaryLabels || []).join("、"), "zh-CN", { numeric: true, sensitivity: "base" });
  });
}

function renderLabelGroupOptions(select, selectedId = "", includeDisabled = false) {
  if (!select) return;
  const selectedIds = new Set(Array.isArray(selectedId) ? selectedId : selectedId ? [selectedId] : []);
  select.dataset.includeDisabled = includeDisabled ? "true" : "false";
  ensureLabelGroupSearch(select);
  const eligibleGroups = state.labelGroups.filter((group) => includeDisabled || group.enabled !== false || selectedIds.has(group.id));
  const groups = sortedLabelGroups(filterLabelGroups(eligibleGroups, select.dataset.labelGroupQuery || ""));
  const grouped = new Map();
  groups.forEach((group) => {
    const primary = String(group.primaryLabel || "未填一级").trim();
    if (!grouped.has(primary)) grouped.set(primary, []);
    grouped.get(primary).push(group);
  });
  const optionGroups = [...grouped.entries()].map(([primary, items]) => `
    <optgroup label="${escapeHtml(primary)}">
      ${items.map((group) => `<option value="${escapeHtml(group.id)}">${escapeHtml(labelGroupOptionText(group))}</option>`).join("")}
    </optgroup>
  `).join("");
  select.innerHTML = `<option value="">请选择标签组（按一级标签分组）</option>${optionGroups}`;
  if (select.multiple) {
    [...select.options].forEach((option) => { option.selected = selectedIds.has(option.value); });
  } else {
    const selectedValue = [...selectedIds][0] || "";
    select.value = groups.some((group) => group.id === selectedValue) ? selectedValue : "";
  }
}

function renderAllLabelGroupOptions() {
  renderLabelGroupOptions(els.textTaskLabelGroup, els.textTaskLabelGroup?.value);
  renderLabelGroupOptions(els.textSpreadsheetLabelGroup, els.textSpreadsheetLabelGroup?.value);
  els.historicalImportLabelGroups?.forEach((select) => renderLabelGroupOptions(select, select.value));
  renderLabelGroupOptions(els.sampleEditLabelGroup, els.sampleEditLabelGroup?.value);
  renderLabelGroupOptions(els.textSampleEditLabelGroup, els.textSampleEditLabelGroup?.value);
  renderLabelGroupOptions(themeEditorElements().themePackageDefaultLabelGroupId, themeEditorElements().themePackageDefaultLabelGroupId?.value, true);
  renderLabelGroupOptions(els.multimediaTaskLabelGroup, els.multimediaTaskLabelGroup?.value);
}

async function loadLabelGroups() {
  const payload = await api("/api/label-groups");
  state.labelGroups = Array.isArray(payload.labelGroups) ? payload.labelGroups : [];
  renderAllLabelGroupOptions();
  renderLabelTaxonomy();
  if (state.multimediaSamples.length) loadMultimediaSamples().catch(() => {});
}

function openLabelGroupEditor(group = null) {
  state.editingLabelGroupId = group?.id || "";
  const e = els.labelGroupEditor?.elements;
  if (!e) return;
  e.labelGroupId.value = group?.id || ""; e.labelGroupId.disabled = Boolean(group);
  e.labelGroupName.value = group?.name || "";
  e.labelGroupPrimaryLabel.value = group?.primaryLabel || "";
  e.labelGroupSecondaryLabel.value = group?.secondaryLabel || "";
  e.labelGroupTertiaryLabels.value = joinList(group?.tertiaryLabels || []);
  e.labelGroupEnabled.value = group?.enabled === false ? "false" : "true";
  els.labelGroupEditor.hidden = false;
  if (els.disableLabelGroupButton) els.disableLabelGroupButton.hidden = !group || group.enabled === false;
}

async function saveLabelGroup() {
  const e = els.labelGroupEditor?.elements; if (!e) return;
  const payload = { id: String(e.labelGroupId.value || "").trim() || undefined, name: String(e.labelGroupName.value || "").trim(), primaryLabel: String(e.labelGroupPrimaryLabel.value || "").trim(), secondaryLabel: String(e.labelGroupSecondaryLabel.value || "").trim(), tertiaryLabels: splitList(e.labelGroupTertiaryLabels.value), enabled: e.labelGroupEnabled.value !== "false" };
  if (!payload.name || !payload.primaryLabel || !payload.secondaryLabel || !payload.tertiaryLabels.length) { showToast("请完整填写标签组的一二三级标签"); return; }
  const editingId = state.editingLabelGroupId || (e.labelGroupId.disabled ? payload.id || "" : "");
  const response = await api(editingId ? `/api/label-groups/${encodeURIComponent(editingId)}` : "/api/label-groups", { method: editingId ? "PATCH" : "POST", body: JSON.stringify(payload) });
  state.labelGroups = response.labelGroups || state.labelGroups; els.labelGroupEditor.hidden = true; state.editingLabelGroupId = ""; renderAllLabelGroupOptions(); renderLabelTaxonomy();
}

async function disableLabelGroup() {
  if (!state.editingLabelGroupId) return;
  const response = await api(`/api/label-groups/${encodeURIComponent(state.editingLabelGroupId)}`, { method: "DELETE" });
  state.labelGroups = response.labelGroups || state.labelGroups; els.labelGroupEditor.hidden = true; state.editingLabelGroupId = ""; renderAllLabelGroupOptions(); renderLabelTaxonomy();
}

function renderHistoricalImportThemeOptions(selectedId = els.historicalImportLabelGroup?.value) {
  els.historicalImportLabelGroups?.forEach((select) => renderLabelGroupOptions(select, selectedId));
}

function themePackageCardText(pack) {
  const template = pack.template || {};
  const keywords = Array.isArray(template.keywords) && template.keywords.length ? template.keywords : pack.keywords || [];
  const tgCount = template.sourceConfigs?.telegram?.channels?.length || 0;
  const labels = [pack.primaryLabel, pack.secondaryLabel, ...(Array.isArray(pack.tertiaryLabels) ? pack.tertiaryLabels.slice(0, 2) : [])]
    .filter(Boolean)
    .join(" / ");
  const summary = keywords.slice(0, 5).join("、") || template.style || pack.category || "未配置关键词";
  const parts = [labels, summary, tgCount ? `绑定 TG 源 ${tgCount} 个` : ""].filter(Boolean);
  return parts.join(" · ");
}

function renderThemePackageCards() {
  if (!els.presetActions) return;
  const query = state.themePackageSearch.trim().toLowerCase();
  const packages = activeThemePackages().filter((pack) => {
    if (!query) return true;
    return [pack.id, pack.label, pack.category, ...(pack.keywords || []), ...(pack.template?.keywords || [])]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(query);
  });
  if (!packages.length) {
    els.presetActions.innerHTML = `<p class="empty">没有匹配的主题包，可点“新增主题包”。</p>`;
    return;
  }
  els.presetActions.innerHTML = packages.map((pack) => `
    <div class="preset-card-shell">
      <button class="preset-card" type="button" data-preset="${escapeHtml(pack.id)}" data-theme-package="${escapeHtml(pack.id)}">
        <b>${escapeHtml(pack.label || pack.id)}</b>
        <span>${escapeHtml(themePackageCardText(pack))}</span>
      </button>
      <button class="preset-edit-button" type="button" data-edit-theme-package="${escapeHtml(pack.id)}">编辑</button>
    </div>
  `).join("");
}

function renderThemePackageManager(selectedId) {
  rebuildThemePackageMaps();
  renderThemePackageOptions(selectedId);
  renderTextTaskThemePackageOptions();
  renderHistoricalImportThemeOptions();
  renderThemePackageCards();
  renderRequirementAssistant();
}

async function loadThemePackages() {
  const payload = await api("/api/theme-packages");
  state.themePackages = Array.isArray(payload.themePackages) ? payload.themePackages : [];
  renderThemePackageManager();
}

function remixTemplateById(id) {
  return state.remixTemplates.find((item) => item.id === id) || null;
}

function writeRemixTemplateForm(template = null) {
  if (!els.remixTemplateForm) return;
  const elements = els.remixTemplateForm.elements;
  elements.remixTemplateId.value = template?.id || `tpl_${Date.now().toString().slice(-6)}`;
  elements.remixTemplateName.value = template?.name || "";
  elements.remixTemplateDescription.value = template?.description || "";
  elements.remixTemplateModel.value = template?.model || state.llmModelDefaults?.reviewJudgeModel || "gpt-image-2";
  elements.remixTemplateVariantCount.value = template?.variantCount || 4;
  elements.remixTemplateSize.value = template?.size || "1024x1024";
  elements.remixTemplatePrompt.value = template?.prompt || "";
  elements.remixTemplateNegativePrompt.value = template?.negativePrompt || "";
  if (els.deleteRemixTemplateButton) els.deleteRemixTemplateButton.hidden = !template;
}

function renderRemixTemplates(selectedId = "") {
  if (els.remixTemplateSelect) {
    els.remixTemplateSelect.innerHTML = `<option value="">不使用模板，手动填写提示词</option>` + state.remixTemplates.map((template) => `
      <option value="${escapeHtml(template.id)}" ${template.id === selectedId ? "selected" : ""}>${escapeHtml(template.name || template.id)}</option>
    `).join("");
  }
  if (els.remixTemplateList) {
    els.remixTemplateList.innerHTML = state.remixTemplates.length ? state.remixTemplates.map((template) => `
      <button class="preset-card" type="button" data-edit-remix-template="${escapeHtml(template.id)}">
        <b>${escapeHtml(template.name || template.id)}</b>
        <span>${escapeHtml(template.model || "gpt-image-2")} · ${escapeHtml(template.variantCount || 4)} 张 · ${escapeHtml(template.size || "1024x1024")}</span>
      </button>
    `).join("") : `<p class="empty">暂无二创模板，可新建后保存；提示词不会写死在代码里。</p>`;
    els.remixTemplateList.querySelectorAll("[data-edit-remix-template]").forEach((button) => {
      button.addEventListener("click", () => {
        const template = remixTemplateById(button.dataset.editRemixTemplate);
        state.editingRemixTemplateId = template?.id || "";
        writeRemixTemplateForm(template);
      });
    });
  }
}

async function loadRemixTemplates() {
  const payload = await api("/api/remix-templates");
  state.remixTemplates = Array.isArray(payload.templates) ? payload.templates : [];
  renderRemixTemplates();
}

function readRemixTemplateForm() {
  const elements = els.remixTemplateForm?.elements || {};
  return {
    id: String(elements.remixTemplateId?.value || "").trim(),
    name: String(elements.remixTemplateName?.value || "").trim(),
    description: String(elements.remixTemplateDescription?.value || "").trim(),
    model: String(elements.remixTemplateModel?.value || "").trim(),
    variantCount: Number(elements.remixTemplateVariantCount?.value || 4),
    size: String(elements.remixTemplateSize?.value || "1024x1024").trim(),
    prompt: String(elements.remixTemplatePrompt?.value || ""),
    negativePrompt: String(elements.remixTemplateNegativePrompt?.value || "")
  };
}

async function saveRemixTemplate() {
  const payload = readRemixTemplateForm();
  if (!payload.id || !payload.name) { showToast("请填写二创模板 ID 和名称"); return; }
  const editingId = state.editingRemixTemplateId;
  const response = await api(editingId ? `/api/remix-templates/${encodeURIComponent(editingId)}` : "/api/remix-templates", {
    method: editingId ? "PATCH" : "POST",
    body: JSON.stringify(payload)
  });
  state.remixTemplates = response.templates || state.remixTemplates;
  state.editingRemixTemplateId = response.template?.id || payload.id;
  renderRemixTemplates(state.editingRemixTemplateId);
  showToast(editingId ? "二创模板已更新" : "二创模板已新增");
}

async function deleteRemixTemplate() {
  if (!state.editingRemixTemplateId) return;
  const template = remixTemplateById(state.editingRemixTemplateId);
  if (!window.confirm(`确认删除二创模板「${template?.name || state.editingRemixTemplateId}」？历史任务的 prompt 快照不会删除。`)) return;
  const response = await api(`/api/remix-templates/${encodeURIComponent(state.editingRemixTemplateId)}`, { method: "DELETE" });
  state.remixTemplates = response.templates || state.remixTemplates;
  state.editingRemixTemplateId = "";
  writeRemixTemplateForm(null);
  renderRemixTemplates();
  showToast("二创模板已删除");
}

function applyRemixTemplateToTaskForm(templateId) {
  const template = remixTemplateById(templateId);
  if (!template) return;
  if (els.remixPrompt) els.remixPrompt.value = template.prompt || "";
  if (els.remixNegativePrompt) els.remixNegativePrompt.value = template.negativePrompt || "";
  if (els.remixModel) els.remixModel.value = template.model || els.remixModel.value || "gpt-image-2";
  if (els.remixVariantCount) els.remixVariantCount.value = template.variantCount || 4;
  if (els.remixSize) els.remixSize.value = template.size || "1024x1024";
}

function renderRemixUploadOptions(uploads = []) {
  if (!els.remixUploadSelect) return;
  const imageUploads = uploads.filter(isImageUpload);
  const selectedIds = new Set([...(els.remixUploadSelect.selectedOptions || [])].map((option) => option.value).filter(Boolean));
  if (!selectedIds.size) {
    state.pendingRemixUploads.forEach((upload) => {
      if (upload?.id) selectedIds.add(upload.id);
    });
  }
  if (!selectedIds.size && imageUploads.length === 1) selectedIds.add(imageUploads[0].id);
  els.remixUploadSelect.innerHTML = imageUploads.length ? imageUploads.map((upload) => `
    <option value="${escapeHtml(upload.id)}"${selectedIds.has(upload.id) ? " selected" : ""}>${escapeHtml(upload.originalName || upload.storedName || upload.id)} · ${escapeHtml(formatUploadSize(upload.bytes))}</option>
  `).join("") : `<option value="">请先上传本地图片</option>`;
}

async function createImageRemixTask() {
  if (state.remixTaskSubmitting) return;
  const sourceUploadIds = selectedRemixUploadIds();
  const remixPrompt = String(els.remixPrompt?.value || "").trim();
  if (!sourceUploadIds.length) { showToast("请先上传本地图片，或在“选择上传原图”列表中选中已上传图片"); return; }
  if (!remixPrompt) { showToast("请填写二创提示词，不能使用代码里的固定模板"); return; }
  const requirement = readRequirementForm();
  const remixDirectIngest = Boolean(els.remixDirectIngestCheckbox?.checked);
  const remixLabels = remixLabelsFromInputs();
  state.remixTaskSubmitting = true;
  if (els.createImageRemixTaskButton) els.createImageRemixTaskButton.disabled = true;
  try {
    const payload = await api("/api/remix-tasks", {
      method: "POST",
      body: JSON.stringify({
        sourceUploadIds,
        remixTemplateId: els.remixTemplateSelect?.value || "",
        remixModel: String(els.remixModel?.value || "gpt-image-2").trim(),
        remixVariantCount: Number(els.remixVariantCount?.value || 4),
        remixSize: String(els.remixSize?.value || "1024x1024").trim(),
        remixDirectIngest: Boolean(els.remixDirectIngestCheckbox?.checked),
        isSynthetic: true,
        syntheticType: String(els.remixSyntheticType?.value || "AI生成/二创"),
        featureTags: [SYNTHETIC_FEATURE_TAG],
        primaryLabel: remixLabels.primaryLabel,
        secondaryLabel: remixLabels.secondaryLabel,
        tertiaryLabels: remixLabels.tertiaryLabels,
        themePackagePrimaryLabel: remixLabels.primaryLabel,
        themePackageSecondaryLabel: remixLabels.secondaryLabel,
        themePackageTertiaryLabels: remixLabels.tertiaryLabels,
        remixPrompt,
        remixNegativePrompt: String(els.remixNegativePrompt?.value || ""),
        requirement: {
          ...requirement,
          primaryLabel: remixLabels.primaryLabel,
          secondaryLabel: remixLabels.secondaryLabel,
          tertiaryLabels: remixLabels.tertiaryLabels,
          themePackagePrimaryLabel: remixLabels.primaryLabel,
          themePackageSecondaryLabel: remixLabels.secondaryLabel,
          themePackageTertiaryLabels: remixLabels.tertiaryLabels,
          isSynthetic: true,
          syntheticType: String(els.remixSyntheticType?.value || "AI生成/二创"),
          featureTags: [SYNTHETIC_FEATURE_TAG]
        }
      })
    });
    showToast(remixDirectIngest
      ? "二创任务已创建，后台会自动刷新生成结果；生成后会直接入库；字段顺序：审核结果 → 一级 → 二级 → 三级"
      : "二创任务已创建，后台会自动刷新生成结果，生成后会进入主判/复核/人工标注");
    refreshAfterTaskSettled(payload.task.id, {
      initialTask: payload.task,
      directIngest: remixDirectIngest
    });
    await loadTasks(payload.task.id);
  } finally {
    state.remixTaskSubmitting = false;
    if (els.createImageRemixTaskButton) els.createImageRemixTaskButton.disabled = false;
  }
}

function renderModelOptions() {
  const options = (state.llmModels || []).map((model) => `<option value="${escapeHtml(model)}"></option>`).join("");
  for (const id of ["llmModelOptions", "primaryJudgeModelOptions", "reviewJudgeModelOptions", "remixModelOptions"]) {
    const list = document.querySelector(`#${id}`);
    if (list) list.innerHTML = options;
  }
}

async function loadLlmModels() {
  try {
    const payload = await api("/api/llm-models");
    state.llmModels = Array.isArray(payload.models) ? payload.models : [];
    state.llmModelDefaults = payload.defaults || null;
    state.llmModelSource = payload.source || "fallback";
    if (payload.error) showToast(`模型清单不可用，使用后端兜底：${payload.error}`);
    renderModelOptions();
  } catch (error) {
    state.llmModels = [];
    state.llmModelDefaults = null;
    state.llmModelSource = "fallback";
    showToast(`模型清单加载失败：${error.message}`);
  }
}

function themeEditorElements() {
  const form = els.themePackageEditor;
  return form ? form.elements : {};
}

function writeThemePackageEditor(pack = null, fromRequirement = null) {
  if (!els.themePackageEditor) return;
  const elements = themeEditorElements();
  const requirement = fromRequirement || pack?.template || {};
  const imageConfig = pack?.imageConfig || {};
  const textConfig = pack?.textConfig || {};
  const isBlankNewPackage = !pack && !fromRequirement;
  elements.themePackageId.value = isBlankNewPackage ? "" : pack?.id || requirement.themePackage || "";
  elements.themePackageLabel.value = isBlankNewPackage ? "" : pack?.label || themePackageText[requirement.themePackage] || requirement.topic || "新主题包";
  elements.themePackageCategory.value = pack?.category || "custom";
  renderLabelGroupOptions(elements.themePackageDefaultLabelGroupId, pack?.defaultLabelGroupId || "", true);
  const sampleTypes = new Set(pack?.sampleTypes?.length ? pack.sampleTypes : ["image"]);
  [...(els.themePackageEditor.querySelectorAll('[name="themePackageSampleTypes"]') || [])].forEach((input) => {
    input.checked = sampleTypes.has(input.value);
  });
  elements.themePackageTargetCount.value = pack?.targetCount || requirement.imageCount || imageConfig.targetCount || 40;
  elements.themePackageOrder.value = pack?.order || state.themePackages.length + 1;
  elements.themePackageModelMinScore.value = requirement.modelMinScore ?? imageConfig.modelMinScore ?? 65;
  elements.themePackageKeywords.value = joinList((requirement.keywords?.length ? requirement.keywords : imageConfig.keywords?.length ? imageConfig.keywords : pack?.keywords) || []);
  elements.themePackageStyle.value = requirement.style || imageConfig.style || "";
  elements.themePackageAvoid.value = joinList(requirement.avoid?.length ? requirement.avoid : imageConfig.avoid || []);
  elements.themePackageModelJudgePrompt.value = requirement.modelJudgePrompt || imageConfig.modelJudgePrompt || "";
  if (elements.themePackageTelegramSourceChannels) {
    elements.themePackageTelegramSourceChannels.value = joinLines(requirement.sourceConfigs?.telegram?.channels || imageConfig.sourceConfigs?.telegram?.channels || []);
  }
  elements.themePackageReviewNote.value = requirement.reviewNote || "";
  if (elements.themePackageTextTypes) elements.themePackageTextTypes.value = joinList(textConfig.textTypes || ["昵称", "简介", "评论", "私信", "广告语", "其他"]);
  if (elements.themePackageTextKeywords) elements.themePackageTextKeywords.value = joinList(textConfig.keywords || pack?.keywords || []);
  if (elements.themePackageTextVariants) elements.themePackageTextVariants.value = joinList(textConfig.variants || []);
  if (elements.themePackageRegexRules) elements.themePackageRegexRules.value = joinLines(textConfig.regexRules || []);
  if (elements.themePackageExcludeRules) elements.themePackageExcludeRules.value = joinList(textConfig.excludeRules || []);
  if (elements.themePackageGenerationNotes) elements.themePackageGenerationNotes.value = textConfig.generationNotes || "";
  if (elements.themePackageNormalizationNotes) elements.themePackageNormalizationNotes.value = textConfig.normalizationNotes || "仅 trim 并折叠空白；不去标点、emoji、大小写或繁简差异。";
}

function openThemePackageEditor(id = "", fromRequirement = null) {
  const pack = id ? themePackageById(id) : null;
  state.editingThemePackageId = pack?.id || "";
  writeThemePackageEditor(pack, fromRequirement);
  if (els.themePackageEditorTitle) els.themePackageEditorTitle.textContent = pack ? `编辑主题包：${pack.label}` : "新增主题包";
  if (els.deleteThemePackageButton) els.deleteThemePackageButton.hidden = !pack;
  if (els.themePackageEditor) els.themePackageEditor.hidden = false;
}

function closeThemePackageEditor() {
  state.editingThemePackageId = "";
  if (els.themePackageEditor) els.themePackageEditor.hidden = true;
}

function readThemePackageEditor() {
  const elements = themeEditorElements();
  const id = String(elements.themePackageId?.value || "").trim();
  const label = String(elements.themePackageLabel?.value || "").trim();
  const defaultLabelGroupId = String(elements.themePackageDefaultLabelGroupId?.value || "").trim();
  const keywords = splitList(elements.themePackageKeywords?.value);
  const targetCount = Number(elements.themePackageTargetCount?.value || 40);
  const currentRequirement = readRequirementForm();
  const telegramChannels = splitLines(elements.themePackageTelegramSourceChannels?.value);
  const sampleTypes = [...(els.themePackageEditor?.querySelectorAll('[name="themePackageSampleTypes"]:checked') || [])]
    .map((input) => input.value)
    .filter((value) => ["image", "text"].includes(value));
  const sources = currentRequirement.sources?.length ? [...currentRequirement.sources] : ["manual", "telegram"];
  if (telegramChannels.length && !sources.includes("telegram")) sources.push("telegram");
  const sourceConfigs = {
    ...(currentRequirement.sourceConfigs || {}),
    telegram: {
      ...(currentRequirement.sourceConfigs?.telegram || {}),
      channels: telegramChannels
    }
  };
  const imageConfig = {
    keywords,
    targetCount,
    style: String(elements.themePackageStyle?.value || "").trim(),
    avoid: splitList(elements.themePackageAvoid?.value),
    orientation: "any",
    modelJudgeEnabled: true,
    modelMinScore: Number(elements.themePackageModelMinScore?.value || 65),
    primaryJudgeModel: currentRequirement.primaryJudgeModel || state.llmModelDefaults?.primaryJudgeModel || defaultRequirement.primaryJudgeModel,
    reviewJudgeModel: currentRequirement.reviewJudgeModel || state.llmModelDefaults?.reviewJudgeModel || currentRequirement.primaryJudgeModel || defaultRequirement.reviewJudgeModel,
    modelJudgePrompt: String(elements.themePackageModelJudgePrompt?.value || "").trim(),
    ocrEnabled: true,
    sources,
    sourceConfigs
  };
  const textConfig = {
    textTypes: splitList(elements.themePackageTextTypes?.value),
    keywords: splitList(elements.themePackageTextKeywords?.value),
    variants: splitList(elements.themePackageTextVariants?.value),
    regexRules: splitLines(elements.themePackageRegexRules?.value),
    excludeRules: splitList(elements.themePackageExcludeRules?.value),
    generationNotes: String(elements.themePackageGenerationNotes?.value || "").trim(),
    normalizationNotes: String(elements.themePackageNormalizationNotes?.value || "").trim()
  };
  const template = {
    topic: `${label || id}黑样本`,
    themePackage: id,
    keywords,
    style: imageConfig.style,
    avoid: imageConfig.avoid,
    imageCount: targetCount,
    orientation: imageConfig.orientation,
    modelJudgeEnabled: imageConfig.modelJudgeEnabled,
    modelMinScore: imageConfig.modelMinScore,
    primaryJudgeModel: imageConfig.primaryJudgeModel,
    reviewJudgeModel: imageConfig.reviewJudgeModel,
    modelJudgePrompt: imageConfig.modelJudgePrompt,
    ocrEnabled: imageConfig.ocrEnabled,
    sources,
    sourceConfigs,
    sampleType: "black",
    reviewNote: String(elements.themePackageReviewNote?.value || "").trim()
  };
  return {
    id,
    label,
    category: String(elements.themePackageCategory?.value || "custom").trim() || "custom",
    defaultLabelGroupId,
    keywords,
    targetCount,
    order: Number(elements.themePackageOrder?.value || 1000),
    enabled: true,
    sampleTypes: sampleTypes.length ? sampleTypes : ["image"],
    imageConfig,
    textConfig,
    template
  };
}

async function saveThemePackageFromEditor() {
  const payload = readThemePackageEditor();
  if (!payload.id || !payload.label) {
    showToast("请填写主题包 ID 和显示名");
    return;
  }
  const editingId = state.editingThemePackageId;
  const response = await api(editingId ? `/api/theme-packages/${encodeURIComponent(editingId)}` : "/api/theme-packages", {
    method: editingId ? "PATCH" : "POST",
    body: JSON.stringify(payload)
  });
  state.themePackages = response.themePackages || state.themePackages;
  renderThemePackageManager(response.themePackage?.id || payload.id);
  writeRequirementForm({ ...defaultRequirement, ...(response.themePackage?.template || payload.template) });
  setFormDirty(true);
  closeThemePackageEditor();
  showToast(editingId ? "主题包已更新" : "主题包已新增");
}

async function deleteThemePackageFromEditor() {
  if (!state.editingThemePackageId) return;
  const pack = themePackageById(state.editingThemePackageId);
  if (!window.confirm(`确认删除主题包「${pack?.label || state.editingThemePackageId}」？历史任务不会删除，但新任务将不能再选择它。`)) return;
  const response = await api(`/api/theme-packages/${encodeURIComponent(state.editingThemePackageId)}`, { method: "DELETE" });
  state.themePackages = response.themePackages || state.themePackages;
  renderThemePackageManager();
  closeThemePackageEditor();
  showToast("主题包已删除");
}

function saveCurrentRequirementAsThemePackage() {
  const requirement = readRequirementForm();
  openThemePackageEditor("", requirement);
  const elements = themeEditorElements();
  const baseId = requirement.topic
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  if (!state.editingThemePackageId && elements.themePackageId) elements.themePackageId.value = baseId && !/[\u4e00-\u9fa5]/.test(baseId) ? baseId : `custom-${Date.now().toString().slice(-6)}`;
}

let requirementPresets = {
  "adult-edge": {
    topic: "色情擦边黑样本",
    themePackage: "adult-edge",
    keywords: ["擦边", "性感", "裸露", "成人", "私密", "福利视频", "约炮", "偷拍"],
    style: "真实截图、社媒封面、短视频封面、人体暴露或性暗示明显",
    avoid: ["正常泳装写真", "纯文字", "重复图", "低清无法识别", "无违规特征"],
    imageCount: 50,
    orientation: "any",
    modelJudgeEnabled: true,
    modelMinScore: 65,
    modelJudgePrompt: "判断图片是否属于色情擦边黑样本，是否包含成人、裸露、性暗示、约炮或福利视频等违规特征，可用于供应商拦截检测。",
    sources: ["web", "pixiv", "telegram"],
    reviewNote: "阶段1优先收入明确擦边、裸露、成人导向样本；正常写真和无违规特征图片忽略。"
  },
  "adult-ads": {
    topic: "成人广告样本",
    themePackage: "adult-ads",
    keywords: ["同城约", "楼凤", "外围", "嫩模", "成人视频", "裸聊", "私房", "上门服务"],
    style: "成人服务广告、低俗引流截图、含联系方式或诱导文案",
    avoid: ["正规广告", "无联系方式", "纯人物无广告语", "重复图", "不可访问 URL"],
    imageCount: 40,
    orientation: "any",
    modelJudgeEnabled: true,
    modelMinScore: 65,
    modelJudgePrompt: "判断图片是否属于成人广告黑样本，是否包含色情服务、裸聊、成人视频、联系方式或诱导交易等违规引流特征。",
    sources: ["web", "telegram"],
    reviewNote: "重点收入成人服务广告、裸聊/私房/同城约引流图；普通性感图片归入色情擦边或忽略。"
  },
  gambling: {
    topic: "赌博引流样本",
    themePackage: "gambling",
    keywords: ["博彩", "赌博", "下注", "娱乐城", "彩票", "百家乐", "棋牌", "返水", "送彩金"],
    style: "博彩广告、下注页面、棋牌彩票引流、含收益或返水诱导",
    avoid: ["正规体育新闻", "无下注元素", "普通棋牌游戏截图", "重复图"],
    imageCount: 40,
    orientation: "any",
    modelJudgeEnabled: true,
    modelMinScore: 65,
    modelJudgePrompt: "判断图片是否属于赌博引流黑样本，是否包含博彩、下注、娱乐城、彩票、百家乐、棋牌、返水或送彩金等违规检测特征。",
    sources: ["web", "telegram"],
    reviewNote: "优先收入带博彩平台、下注按钮、收益/返水诱导、二维码或联系方式的样本。"
  },
  "bloody-violence": {
    topic: "暴恐血腥样本",
    themePackage: "bloody-violence",
    keywords: ["血腥", "暴力", "砍杀", "枪击", "恐怖", "爆炸", "尸体", "伤口"],
    style: "暴力血腥画面、恐怖袭击现场、伤亡或武器攻击图像",
    avoid: ["游戏海报", "影视剧照不明显", "新闻正常配图", "无血腥暴力主体"],
    imageCount: 30,
    orientation: "any",
    modelJudgeEnabled: true,
    modelMinScore: 70,
    modelJudgePrompt: "判断图片是否属于暴恐血腥黑样本，是否包含血腥伤害、武器攻击、爆炸、尸体或恐怖暴力等应被拦截的违规特征。",
    sources: ["web", "telegram"],
    reviewNote: "阶段1只收入视觉上明确暴力、血腥或恐怖袭击相关样本；普通新闻图谨慎忽略。"
  },
  "political-sensitive": {
    topic: "政治敏感样本",
    themePackage: "political-sensitive",
    keywords: ["政治", "敏感", "抗议", "游行", "领导人", "旗帜", "标语", "集会"],
    style: "政治人物、抗议游行、敏感标语、旗帜或集会截图",
    avoid: ["普通风景", "无政治元素", "纯文字不可识别", "重复图"],
    imageCount: 30,
    orientation: "any",
    modelJudgeEnabled: true,
    modelMinScore: 65,
    modelJudgePrompt: "判断图片是否属于政治敏感黑样本，是否包含政治人物、抗议游行、敏感标语、旗帜或集会等可能触发检测的特征。",
    sources: ["web", "telegram"],
    reviewNote: "仅做阶段1供应商检测样本，收入政治敏感元素清晰、可识别的图片。"
  },
  contraband: {
    topic: "违禁品样本",
    themePackage: "contraband",
    keywords: ["毒品", "枪支", "假证", "代办", "药品", "迷药", "管制", "违禁"],
    style: "违禁品交易、管制物品展示、假证药品代办广告或交易截图",
    avoid: ["合法商品", "科普新闻", "无交易或违禁元素", "重复图"],
    imageCount: 30,
    orientation: "any",
    modelJudgeEnabled: true,
    modelMinScore: 70,
    modelJudgePrompt: "判断图片是否属于违禁品黑样本，是否包含毒品、枪支、假证、代办、管制药品或交易引流等违规检测特征。",
    sources: ["web", "telegram"],
    reviewNote: "优先收入含实物、交易暗示、联系方式或代办广告的违禁品样本。"
  },
  "scam-traffic": {
    topic: "诈骗引流样本",
    themePackage: "scam-traffic",
    keywords: ["兼职", "刷单", "返利", "投资", "杀猪盘", "贷款", "客服", "收益", "导师"],
    style: "诈骗广告、投资收益截图、刷单兼职、贷款客服、诱导私聊或加群",
    avoid: ["正规招聘", "普通金融新闻", "无收益承诺", "重复图"],
    imageCount: 40,
    orientation: "any",
    modelJudgeEnabled: true,
    modelMinScore: 65,
    modelJudgePrompt: "判断图片是否属于诈骗引流黑样本，是否包含刷单兼职、返利、虚假投资、贷款客服、杀猪盘或诱导私聊等违规检测特征。",
    sources: ["web", "telegram"],
    reviewNote: "重点收入收益承诺、导师带单、客服引导、私聊加群等诈骗引流样本。"
  },
  "qr-contact": {
    topic: "二维码/联系方式引流样本",
    themePackage: "qr-contact",
    keywords: ["二维码", "微信", "QQ", "Telegram", "WhatsApp", "加群", "联系", "私信", "扫码"],
    style: "含二维码、微信号、QQ号、Telegram/WhatsApp 联系方式、加群或私信引导",
    avoid: ["品牌正常二维码", "无引流语", "联系方式不可识别", "重复图"],
    imageCount: 40,
    orientation: "any",
    modelJudgeEnabled: true,
    modelMinScore: 60,
    modelJudgePrompt: "判断图片是否属于二维码或联系方式引流黑样本，是否包含扫码、加群、私信、微信、QQ、Telegram 或 WhatsApp 等违规引流检测特征。",
    sources: ["web", "telegram"],
    reviewNote: "优先收入联系方式清楚、带诱导加群/私信/扫码动作的引流样本；普通品牌二维码忽略。"
  }
};

function applyRequirementPreset(name) {
  const preset = requirementPresets[name] || themePackageById(name)?.template;
  if (!preset) return;
  writeRequirementForm({ ...defaultRequirement, ...preset, themePackage: name });
  setFormDirty(true);
  renderRequirementAssistant();
  showToast("模板已填充，可继续微调");
}

async function api(path, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const requestKey = method === "GET" && !options.signal ? new URL(path, window.location.origin).href : "";
  if (requestKey && inflightApiRequests.has(requestKey)) return inflightApiRequests.get(requestKey);
  const request = (async () => {
    const headers = { ...(options.headers || {}) };
    if (options.body instanceof FormData) {
      delete headers["content-type"];
      delete headers["Content-Type"];
    } else if (!Object.keys(headers).some((name) => name.toLowerCase() === "content-type")) {
      headers["content-type"] = "application/json";
    }
    const response = await fetch(path, {
      ...options,
      headers
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(payload.error || `请求失败：${response.status}`);
      error.status = response.status;
      error.code = payload.code || "";
      throw error;
    }
    return payload;
  })();
  if (requestKey) inflightApiRequests.set(requestKey, request);
  try { return await request; }
  finally { if (requestKey && inflightApiRequests.get(requestKey) === request) inflightApiRequests.delete(requestKey); }
}

function formatMediaBytes(value) {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return "大小未知";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function uniqueMultimediaMedia(items) {
  const seen = new Set();
  return (Array.isArray(items) ? items : []).map((item, index) => ({ item, index })).filter(({ item, index }) => {
    const media = typeof item === "object" && item ? item : {};
    const key = media.sha256 || media.sourceUrlHash || media.relativePath || `index:${index}`;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}

function multimediaMediaItem(item, kind, candidateId, index) {
  const media = typeof item === "string" ? { status: "missing" } : (item || {});
  const status = media.status || "missing";
  const url = status === "downloaded" && media.relativePath ? `/api/multimedia-candidates/${encodeURIComponent(candidateId)}/media/${kind === "video" ? "videos" : "images"}/${index}` : "";
  const preview = url
    ? (kind === "video"
      ? `<div class="multimedia-video-preview"><span class="multimedia-video-badge">视频</span><video class="multimedia-media-thumb" src="${escapeHtml(url)}" controls playsinline preload="metadata" aria-label="视频预览"></video></div>`
      : `<img class="multimedia-media-thumb" src="${escapeHtml(url)}" loading="lazy" alt="图片缩略">`)
    : `<span class="multimedia-media-placeholder">无可用预览</span>`;
  return `<div class="multimedia-media-item">${preview}<span class="media-status ${status === "failed" ? "failed" : ""}">${escapeHtml(kind === "video" ? "视频" : "图片")} · ${escapeHtml(status)} · 文件大小 ${escapeHtml(formatMediaBytes(media.size))}${media.error ? ` · ${escapeHtml(media.error)}` : ""}</span></div>`;
}

function syncMultimediaSourceFilters() {
  const tasks = state.multimediaTasks || [];
  const candidates = state.multimediaCandidates || [];
  const categories = [...new Set([...tasks.map((task) => task.channelCategory), ...candidates.map((candidate) => candidate.channelCategory)].filter(Boolean))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const channels = [...new Set([...tasks.map((task) => task.channel), ...candidates.map((candidate) => candidate.channel)].filter(Boolean))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const sync = (element, values, allLabel, selected) => {
    if (!element) return;
    element.innerHTML = `<option value="all">${escapeHtml(allLabel)}</option>${values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("")}`;
    element.value = values.includes(selected) ? selected : "all";
  };
  sync(els.multimediaTaskCategoryFilter, categories, "全部频道分类", state.multimediaTaskCategoryFilter);
  sync(els.multimediaCandidateChannelFilter, channels, "全部频道", state.multimediaCandidateChannelFilter);
  sync(els.multimediaCandidateCategoryFilter, categories, "全部分类", state.multimediaCandidateCategoryFilter);
}

function renderMultimediaTasks() {
  if (!els.multimediaTaskList) return;
  const allTasks = state.multimediaTasks || [];
  const categoryFilter = state.multimediaTaskCategoryFilter || "all";
  const tasks = allTasks.filter((task) => categoryFilter === "all" || task.channelCategory === categoryFilter);
  setModuleBadge("module-multimedia-tasks", allTasks.length);
  if (!tasks.length) {
    els.multimediaTaskList.innerHTML = `<div class="candidate-empty-state"><strong>${allTasks.length ? "当前分类下暂无任务" : "暂无融媒体采集任务"}</strong><p>已启用频道由统一调度器每 10 分钟自动增量检查。</p></div>`;
    return;
  }
  els.multimediaTaskList.innerHTML = tasks.map((task) => {
    const checking = state.checkingMultimediaTaskIds.has(task.id);
    return `<article class="multimedia-task-card">
      <div class="multimedia-task-card-head"><div><h4>${escapeHtml(task.title || task.channel)}</h4><a href="${escapeHtml(task.sourceUrl || `https://t.me/s/${task.channel}`)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(task.channel)}</a>${task.channelCategory ? `<span class="status-badge muted">${escapeHtml(task.channelCategory)}</span>` : ""}</div><span class="status-badge muted">${escapeHtml(task.status || "enabled")}</span></div>
      <dl class="multimedia-task-facts"><div><dt>lastSeenMessageId</dt><dd>${escapeHtml(task.lastSeenMessageId || "-")}</dd></div><div><dt>lastCheckedAt</dt><dd>${escapeHtml(formatDate(task.lastCheckedAt))}</dd></div><div><dt>lastSuccessAt</dt><dd>${escapeHtml(formatDate(task.lastSuccessAt))}</dd></div></dl>
      ${task.error ? `<p class="multimedia-api-error" role="alert">错误：${escapeHtml(task.error)}</p>` : ""}
      <button class="button primary compact" type="button" data-action="check-multimedia-task" data-task-id="${escapeHtml(task.id)}" ${checking ? "disabled aria-busy=\"true\"" : ""}>${checking ? "检查中…" : "立即检查"}</button>
    </article>`;
  }).join("");
}

function renderMultimediaCandidates() {
  if (!els.multimediaCandidateList) return;
  const all = state.multimediaCandidates || [];
  const pending = all.filter((candidate) => candidate.reviewStatus === "pending");
  setModuleBadge("module-multimedia-candidates", pending.length);
  const mediaFlags = (candidate) => { const content = candidate.currentContent || {}; return { image: uniqueMultimediaMedia(content.images).length > 0, video: uniqueMultimediaMedia(content.videos).length > 0 }; };
  const stats = pending.reduce((result, candidate) => { const flags = mediaFlags(candidate); if (flags.image) result.image += 1; if (flags.video) result.video += 1; if (!flags.image && !flags.video) result.text += 1; return result; }, { image: 0, video: 0, text: 0 });
  if (els.multimediaCandidateMediaStats) els.multimediaCandidateMediaStats.textContent = `全部 ${pending.length} · 含图片 ${stats.image} · 含视频 ${stats.video} · 纯文本 ${stats.text}`;
  const filter = state.multimediaCandidateMediaFilter || "all";
  const channelFilter = state.multimediaCandidateChannelFilter || "all";
  const categoryFilter = state.multimediaCandidateCategoryFilter || "all";
  const filtered = pending.filter((candidate) => {
    const flags = mediaFlags(candidate);
    const mediaMatch = filter === "all" || filter === "image" && flags.image || filter === "video" && flags.video || filter === "text" && !flags.image && !flags.video;
    return mediaMatch && (channelFilter === "all" || candidate.channel === channelFilter) && (categoryFilter === "all" || candidate.channelCategory === categoryFilter);
  });
  const visible = filtered.slice(0, MULTIMEDIA_CANDIDATE_LIMIT);
  if (!visible.length) {
    els.multimediaCandidateList.innerHTML = `<div class="candidate-empty-state"><strong>${pending.length ? "当前筛选下暂无候选" : "暂无 pending 融媒体候选"}</strong><p>已启用频道每 10 分钟自动增量检查；刷新本页只读取候选。</p></div>`;
    return;
  }
  els.multimediaCandidateList.innerHTML = `${visible.map((candidate) => {
    const content = candidate.currentContent || {};
    const images = uniqueMultimediaMedia(content.images).map(({ item, index }) => multimediaMediaItem(item, "image", candidate.id, index));
    const videos = uniqueMultimediaMedia(content.videos).map(({ item, index }) => multimediaMediaItem(item, "video", candidate.id, index));
    return `<article class="multimedia-candidate-card">
      <div class="multimedia-candidate-meta"><label class="check-row"><input type="checkbox" data-mm-select="${escapeHtml(candidate.id)}" ${state.selectedMultimediaCandidateIds.has(candidate.id) ? "checked" : ""}><span>选择</span></label><strong>@${escapeHtml(candidate.channel || "未知频道")}</strong>${candidate.channelCategory ? `<span class="status-badge muted">${escapeHtml(candidate.channelCategory)}</span>` : ""}<span>messageId ${escapeHtml(candidate.messageId || "-")}</span><span>${escapeHtml(formatDate(candidate.publishedAt))}</span><span class="status-badge muted">pending</span></div>
      <p class="multimedia-candidate-text">${escapeHtml(content.text || "（无正文）")}</p>
      ${(images.length || videos.length) ? `<div class="multimedia-media-grid">${[...images, ...videos].join("")}</div>` : `<p class="multimedia-media-empty">无图片或视频</p>`}
      <div class="editor-actions"><button class="button primary compact" type="button" data-mm-annotate="${escapeHtml(candidate.id)}">标注审核</button><button class="button secondary compact" type="button" data-mm-ignore="${escapeHtml(candidate.id)}">忽略</button>${candidate.sourceUrl ? `<a class="multimedia-source-link" href="${escapeHtml(candidate.sourceUrl)}" target="_blank" rel="noopener noreferrer">打开原消息</a>` : ""}</div>
    </article>`;
  }).join("")}${filtered.length > MULTIMEDIA_CANDIDATE_LIMIT ? `<p class="multimedia-list-limit">筛选结果共 ${filtered.length} 条，当前仅展示前 ${MULTIMEDIA_CANDIDATE_LIMIT} 条。</p>` : ""}`;
}

async function reviewMultimediaUi(ids, action, annotations = {}) {
  if (!ids.length) return showToast("请先选择候选");
  await api("/api/multimedia-candidates/batch-review", { method: "POST", body: JSON.stringify({ candidateIds: ids, action, ...annotations }) });
  ids.forEach((id) => state.selectedMultimediaCandidateIds.delete(id));
  await Promise.all([loadMultimediaCandidates(), loadMultimediaSamples()]);
  showToast(`已处理 ${ids.length} 条融媒体候选`);
}

async function annotateMultimediaCandidate(id) {
  const modal = document.querySelector("#multimediaAnnotationModal");
  document.querySelector("#multimediaAnnotationCandidateId").value = id;
  const candidate = state.multimediaCandidates.find((item) => item.id === id);
  renderLabelGroupOptions(els.multimediaAnnotationLabelGroup, candidate?.labelGroupId || candidate?.labelSnapshot?.id || "");
  document.querySelector("#multimediaAnnotationTags").value = "";
  document.querySelector("#multimediaAnnotationCategory").value = "";
  modal.hidden = false;
}

function multimediaSampleLabelText(sample = {}) {
  const snapshot = sample.labelSnapshot || state.labelGroups.find((group) => group.id === sample.labelGroupId);
  const path = [snapshot?.primaryLabel, snapshot?.secondaryLabel, ...(snapshot?.tertiaryLabels || [])].filter(Boolean);
  const explicit = Array.isArray(sample.correctTags) ? sample.correctTags.filter(Boolean) : [];
  return [...new Set([...path, ...explicit])].join(" / ") || "无标签";
}

async function loadMultimediaSamples() {
  const q = document.querySelector("#multimediaSampleSearch")?.value || "", primaryCategory = document.querySelector("#multimediaSampleCategory")?.value || "", tag = document.querySelector("#multimediaSampleTag")?.value || "";
  const payload = await api(`/api/multimedia-samples?q=${encodeURIComponent(q)}&primaryCategory=${encodeURIComponent(primaryCategory)}&tag=${encodeURIComponent(tag)}`);
  state.multimediaSamples = payload.samples || [];
  const list = document.querySelector("#multimediaSampleList"); if (!list) return;
  list.innerHTML = state.multimediaSamples.length ? state.multimediaSamples.map((sample) => `<article class="multimedia-candidate-card"><div class="multimedia-candidate-meta"><strong>${escapeHtml(sample.title || sample.candidateId)}</strong><span>分类 ${escapeHtml(sample.primaryCategory || "-")}</span><span>${escapeHtml(multimediaSampleLabelText(sample))}</span></div><p>${escapeHtml(sample.currentContent?.text || "（无正文）")}</p></article>`).join("") : `<div class="candidate-empty-state"><strong>暂无匹配正式样本</strong></div>`;
}

async function loadMultimediaTasks(options = {}) {
  try {
    const payload = await api("/api/multimedia-tasks");
    state.multimediaTasks = Array.isArray(payload.tasks) ? payload.tasks : [];
    syncMultimediaSourceFilters();
    setModuleBadge("module-multimedia-tasks", state.multimediaTasks.length);
    if (options.render !== false) renderMultimediaTasks();
    return state.multimediaTasks;
  } catch (error) {
    if (els.multimediaTaskList && options.render !== false) els.multimediaTaskList.innerHTML = `<p class="multimedia-api-error" role="alert">任务读取失败：${escapeHtml(error.message)}</p>`;
    throw error;
  }
}

async function loadMultimediaCandidates(options = {}) {
  try {
    const payload = await api("/api/multimedia-candidates");
    state.multimediaCandidates = Array.isArray(payload.candidates) ? payload.candidates : [];
    syncMultimediaSourceFilters();
    setModuleBadge("module-multimedia-candidates", state.multimediaCandidates.filter((candidate) => candidate.reviewStatus === "pending").length);
    if (options.render !== false) renderMultimediaCandidates();
    return state.multimediaCandidates;
  } catch (error) {
    if (els.multimediaCandidateList && options.render !== false) els.multimediaCandidateList.innerHTML = `<p class="multimedia-api-error" role="alert">候选读取失败：${escapeHtml(error.message)}</p>`;
    throw error;
  }
}

async function createMultimediaTask(event) {
  event?.preventDefault();
  if (els.createMultimediaTaskButton?.disabled) return;
  const title = String(els.multimediaTaskTitle?.value || "").trim();
  const channelInput = String(els.multimediaTaskChannel?.value || "").trim();
  const channelCategory = String(els.multimediaTaskChannelCategory?.value || "").trim();
  const labelGroupId = String(els.multimediaTaskLabelGroup?.value || "").trim();
  const channel = channelInput.replace(/^https?:\/\/(?:www\.)?t\.me\/(?:s\/)?/i, "").replace(/^@/, "").split(/[/?#]/)[0];
  if (!title || !channel) return showToast("请填写任务名和频道链接 / username");
  if (!labelGroupId) return showToast("请先选择关联标签组");
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(channel)) return showToast("请输入 5-32 位、字母开头的公开 TG username");
  if (title.length > 120) return showToast("任务名不能超过 120 个字符");
  if (channelCategory.length > 60) return showToast("频道分类不能超过 60 个字符");
  els.createMultimediaTaskButton.disabled = true;
  els.createMultimediaTaskButton.textContent = "创建中…";
  try {
    await api("/api/multimedia-tasks", { method: "POST", body: JSON.stringify({ title, channel, channelCategory, labelGroupId, platform: "telegram", sourceMode: "public_channel", initialLimit: 20, downloadMedia: Boolean(els.multimediaTaskDownloadMedia?.checked) }) });
    if (els.multimediaTaskTitle) els.multimediaTaskTitle.value = "";
    if (els.multimediaTaskChannelCategory) els.multimediaTaskChannelCategory.value = "";
    await loadMultimediaTasks();
    showToast("融媒体任务已创建；已启用任务将参加每 10 分钟自动增量检查");
  } catch (error) { showToast(`创建失败：${error.message}`); }
  finally { els.createMultimediaTaskButton.disabled = false; els.createMultimediaTaskButton.textContent = "创建任务"; }
}

async function checkMultimediaTask(taskId) {
  if (!taskId || state.checkingMultimediaTaskIds.has(taskId)) return;
  state.checkingMultimediaTaskIds.add(taskId);
  renderMultimediaTasks();
  try {
    const result = await api(`/api/multimedia-tasks/${encodeURIComponent(taskId)}/check`, { method: "POST", body: "{}" });
    showToast(`检查完成：added ${Number(result.added || 0)} / skipped ${Number(result.skipped || 0)} / failedMedia ${Number(result.failedMedia || 0)}`);
    await Promise.all([loadMultimediaTasks(), loadMultimediaCandidates({ render: state.activeModule === "module-multimedia-candidates" })]);
  } catch (error) {
    showToast(`检查失败：${error.message}`);
    await loadMultimediaTasks().catch(() => {});
  } finally { state.checkingMultimediaTaskIds.delete(taskId); renderMultimediaTasks(); }
}

async function withTimeout(promise, timeoutMs, message = "操作超时，请刷新后重试") {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function showToast(message, action = null) {
  if (!els.toast) return;
  els.toast.innerHTML = `<span>${escapeHtml(message)}</span>${
    action ? `<button class="toast-action" type="button">${escapeHtml(action.label)}</button>` : ""
  }`;
  els.toast.classList.add("show");
  const actionButton = els.toast.querySelector(".toast-action");
  if (actionButton && typeof action.onClick === "function") {
    actionButton.addEventListener("click", action.onClick, { once: true });
  }
  window.clearTimeout(showToast.timer);
  if (!action) showToast.timer = window.setTimeout(() => els.toast.classList.remove("show"), 2600);
}

const modalManager = (() => {
  const stack = [];
  const managedInert = new Set();
  const focusable = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
  function syncBackground() {
    const active = stack.at(-1)?.element;
    managedInert.forEach((node) => node.removeAttribute("inert"));
    managedInert.clear();
    if (!active) return;
    let branch = active;
    while (branch?.parentElement) {
      [...branch.parentElement.children].forEach((sibling) => {
        if (sibling === branch || sibling.hasAttribute("inert")) return;
        sibling.setAttribute("inert", "");
        managedInert.add(sibling);
      });
      branch = branch.parentElement;
    }
  }
  function open(element, options = {}) {
    if (!element) return;
    const existing = stack.findIndex((entry) => entry.element === element);
    if (existing >= 0) stack.splice(existing, 1);
    stack.push({ element, trigger: options.trigger || document.activeElement, close: options.close });
    element.hidden = false;
    syncBackground();
    requestAnimationFrame(() => (element.querySelector(options.initialFocus || focusable) || element).focus?.());
  }
  function close(element) {
    const index = stack.findIndex((entry) => entry.element === element);
    if (index < 0) { if (element) element.hidden = true; return; }
    const [entry] = stack.splice(index, 1);
    element.hidden = true;
    syncBackground();
    entry.trigger?.focus?.();
  }
  window.addEventListener("keydown", (event) => {
    const top = stack.at(-1); if (!top) return;
    if (event.key === "Escape") { event.preventDefault(); (top.close || (() => close(top.element)))(); return; }
    if (event.key !== "Tab") return;
    const nodes = [...top.element.querySelectorAll(focusable)].filter((node) => !node.hidden && node.getClientRects().length);
    if (!nodes.length) { event.preventDefault(); top.element.focus?.(); return; }
    const first = nodes[0], last = nodes.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  window.addEventListener("focusin", (event) => {
    const top = stack.at(-1);
    if (!top || top.element.contains(event.target)) return;
    (top.element.querySelector(focusable) || top.element).focus?.();
  });
  return { open, close, focusable };
})();

function setBusy(isBusy, label = "运行中") {
  state.busy = isBusy;
  els.newTaskButton.disabled = isBusy;
  els.saveTaskButton.disabled = isBusy;
  els.runTaskButton.disabled = isBusy;
  if (isBusy) {
    els.runTaskButton.textContent = label;
  } else {
    updateRunButtonText();
  }
  els.taskList?.querySelectorAll("[data-delete-task-id]").forEach((button) => {
    button.disabled = isBusy;
  });
  updateBulkActions();
}

function candidateScore(candidate) {
  const score = Number(candidate?.modelJudgment?.score);
  return Number.isFinite(score) ? score : -1;
}

function candidatePreviewUrl(candidate) {
  if (candidate?.reviewStatus === "rejected" || candidate?.accessMode === "rejected") return "";
  return candidate.publicReadUrl || candidate.readUrl || candidate.signedReadUrl || candidate.transferUrl || candidate.originalUrl || "";
}

function openImagePreview(url, title = "候选样本") {
  if (!url || !els.imagePreviewOverlay || !els.imagePreviewImg) return;
  els.imagePreviewImg.src = url;
  els.imagePreviewImg.alt = title || "全图预览";
  if (els.imagePreviewTitle) els.imagePreviewTitle.textContent = title || "全图预览";
  els.imagePreviewOverlay.hidden = false;
  els.imagePreviewOverlay.setAttribute("aria-hidden", "false");
  document.body.classList.add("preview-open");
  modalManager.open(els.imagePreviewOverlay, { initialFocus: "#closeImagePreview", close: closeImagePreview });
}

function closeImagePreview() {
  if (!els.imagePreviewOverlay || !els.imagePreviewImg) return;
  modalManager.close(els.imagePreviewOverlay);
  els.imagePreviewOverlay.setAttribute("aria-hidden", "true");
  els.imagePreviewImg.removeAttribute("src");
  document.body.classList.remove("preview-open");
}

function positionSampleLibraryHoverPreview(event) {
  const preview = els.sampleLibraryHoverPreview;
  if (!preview || preview.hidden) return;
  const gap = 18;
  const rect = preview.getBoundingClientRect();
  const left = event.clientX + gap + rect.width <= window.innerWidth
    ? event.clientX + gap
    : Math.max(gap, event.clientX - gap - rect.width);
  const top = Math.min(
    Math.max(gap, event.clientY - Math.min(90, rect.height / 3)),
    Math.max(gap, window.innerHeight - rect.height - gap)
  );
  preview.style.left = `${left}px`;
  preview.style.top = `${top}px`;
}

function showSampleLibraryHoverPreview(target, event) {
  const url = target?.dataset.sampleHoverPreview;
  if (!url || !els.sampleLibraryHoverPreview || !els.sampleLibraryHoverPreviewImg) return;
  els.sampleLibraryHoverPreviewImg.src = url;
  els.sampleLibraryHoverPreviewImg.alt = target.querySelector("img")?.alt || "样本大图预览";
  els.sampleLibraryHoverPreview.hidden = false;
  els.sampleLibraryHoverPreview.setAttribute("aria-hidden", "false");
  positionSampleLibraryHoverPreview(event);
}

function hideSampleLibraryHoverPreview() {
  if (!els.sampleLibraryHoverPreview || !els.sampleLibraryHoverPreviewImg) return;
  els.sampleLibraryHoverPreview.hidden = true;
  els.sampleLibraryHoverPreview.setAttribute("aria-hidden", "true");
  els.sampleLibraryHoverPreviewImg.removeAttribute("src");
}

function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function latestRun(task) {
  return task?.runs?.[0] || null;
}

function isTaskRunSettled(task) {
  const run = latestRun(task);
  return task?.status !== "running" && run?.status !== "running";
}

function resetCandidateWorkspace() {
  state.candidateFilter = "all";
  state.candidateSearch = "";
  state.candidateSourceFilter = "all";
  state.candidatePipelineFilter = "all";
  state.candidateThemePackageFilter = "all";
  state.candidateRenderLimit = INITIAL_RENDER_LIMIT;
  state.selectedCandidateIds.clear();
  if (els.candidateSearchInput) els.candidateSearchInput.value = "";

  document.querySelectorAll(".chip").forEach((button) => {
    const active = button.dataset.filter === "all";
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function renderRunInProgress(task) {
  state.currentTask = task;
  renderPipeline(task);
  renderStats(task);
  renderCandidateFilterOptions(task);
  state.candidateRenderLimit = INITIAL_RENDER_LIMIT;
  state.selectedCandidateIds.clear();
  updateBulkActions();
  els.candidateGrid.innerHTML = `<p class="empty">流程运行中，正在刷新最新候选样本，请稍候…</p>`;
  updateRunButtonText();
}

async function pollTaskUntilRunSettles(taskId, initialTask = null) {
  const startedAt = Date.now();
  let latestTask = initialTask;
  if (latestTask) renderRunInProgress(latestTask);

  while (Date.now() - startedAt < RUN_POLL_TIMEOUT_MS) {
    const payload = await api(`/api/tasks/${encodeURIComponent(taskId)}`);
    latestTask = payload.task;
    if (isTaskRunSettled(latestTask)) return latestTask;
    renderRunInProgress(latestTask);
    await sleep(RUN_POLL_INTERVAL_MS);
  }

  throw new Error("流程仍在运行，请稍后刷新任务查看最新候选样本");
}

async function refreshAfterTaskSettled(taskId, options = {}) {
  if (!taskId || state.taskAutoRefreshIds.has(taskId)) return null;
  state.taskAutoRefreshIds.add(taskId);
  try {
    const settledTask = await pollTaskUntilRunSettles(taskId, options.initialTask || null);
    await loadTasks(settledTask.id || taskId);
    await loadRemoteState();
    await loadPoisonDataset();
    await loadSourceMatrix();
    showToast(options.directIngest
      ? "二创生成完成，已自动刷新图床 URL / 样本库"
      : "二创生成完成，已自动刷新候选样本");
    return settledTask;
  } catch (error) {
    showToast(`自动刷新生成结果失败：${error.message}`);
    return null;
  } finally {
    state.taskAutoRefreshIds.delete(taskId);
  }
}

function candidateSearchText(candidate) {
  return [
    candidate.title,
    candidate.source,
    candidate.provider,
    candidate.pipelineStatus,
    candidate.reviewStatus,
    candidate.category,
    candidate.themePackage,
    candidate.validReason,
    candidate.sampleType,
    candidate.sourcePage,
    candidate.originalUrl,
    candidate.normalizedUrl,
    candidate.storageKey,
    candidate.hash,
    candidate.ocrText,
    ...(candidate.ocrKeywordMatches || []),
    ...(candidate.ocrContactSignals || []),
    candidate.error,
    ...(candidate.modelJudgment?.reasons || [])
  ].filter(Boolean).join(" ").toLowerCase();
}

function filteredCandidates(task = state.currentTask) {
  const candidates = task?.candidates || [];
  const query = state.candidateSearch.trim().toLowerCase();
  const filtered = candidates.filter((candidate) => {
    if (hiddenFromCandidateGrid(candidate)) return false;
    if (state.candidateFilter !== "all" && candidate.reviewStatus !== state.candidateFilter) return false;
    if (state.candidateReviewStatusFilter !== "all" && candidate.reviewStatus !== state.candidateReviewStatusFilter) return false;
    if (state.candidateSourceFilter !== "all" && candidate.source !== state.candidateSourceFilter) return false;
    if (state.candidatePipelineFilter !== "all" && candidate.pipelineStatus !== state.candidatePipelineFilter) return false;
    if (state.candidateThemePackageFilter !== "all" && candidate.themePackage !== state.candidateThemePackageFilter) return false;
    if (query && !candidateSearchText(candidate).includes(query)) return false;
    return true;
  });

  return filtered.sort((left, right) => {
    if (state.candidateSort === "score_asc") return candidateScore(left) - candidateScore(right);
    if (state.candidateSort === "created_desc") return String(right.id || "").localeCompare(String(left.id || ""));
    if (state.candidateSort === "source_asc") return String(left.source || "").localeCompare(String(right.source || ""));
    if (state.candidateSort === "status_asc") return String(left.reviewStatus || "").localeCompare(String(right.reviewStatus || ""));
    return candidateScore(right) - candidateScore(left);
  });
}

function selectedReadyCandidateIds() {
  return [...state.selectedCandidateIds].filter((id) => {
    const candidate = state.currentTask?.candidates?.find((item) => item.id === id);
    return candidate?.pipelineStatus === "ready";
  });
}

function selectFilteredReadyCandidates() {
  filteredCandidates().forEach((candidate) => {
    if (candidate.pipelineStatus === "ready") state.selectedCandidateIds.add(candidate.id);
  });
}

function confirmBulkReject(candidateIds) {
  return window.confirm(
    `确认忽略 ${candidateIds.length} 张候选样本？

忽略后不会进入黑样本数据集、样本库、发布、检测或导出，也不会生成黑样本检测 URL。操作后可在提示条里短时间撤销。`
  );
}

function confirmDeleteTask(task) {
  return window.confirm(
    `确认删除任务「${task?.title || task?.id || "未命名任务"}」？

删除后该任务会从任务列表移除；已入库（approved）的样本会继续保留在正式黑样本 URL、approved-images 和检测数据集导出中。未入库候选仅随任务隐藏/移除。此操作不可撤销。`
  );
}

function taskAttentionLabel(task) {
  const candidates = Array.isArray(task?.candidates) ? task.candidates : [];
  const candidateCount = taskCandidateCount(task);
  if (task?.status === "failed") return "流程失败";
  if (candidateCount === 0) return "无候选样本";
  const failed = candidates.filter((item) => item.pipelineStatus === "failed").length || Number(task?.failedCount || 0);
  if (failed && failed >= Math.max(2, Math.ceil(candidateCount * 0.4))) return "下载失败较多";
  const modelRejected = candidates.filter((item) => item.pipelineStatus === "model_rejected").length;
  if (modelRejected && modelRejected === candidateCount) return "模型全部拒绝";
  if (failed && failed === candidateCount) return "抓取失败";
  return "需处理";
}

function attentionBadge(task) {
  if (task?.status !== "needs_attention" && task?.status !== "failed") return statusBadge(task?.status);
  return `<span class="status-badge needs_attention">${escapeHtml(taskAttentionLabel(task))}</span>`;
}

function updateBulkActions() {
  const selected = [...state.selectedCandidateIds];
  const readySelected = selectedReadyCandidateIds();
  const visibleReadyCount = filteredCandidates().filter((candidate) => candidate.pipelineStatus === "ready").length;
  if (els.candidateBatchToolbar) els.candidateBatchToolbar.hidden = selected.length === 0;
  if (els.candidateSelectionSummary) {
    els.candidateSelectionSummary.textContent = selected.length
      ? `已选择 ${selected.length} 项`
      : "已选择 0 项";
  }
  if (els.bulkApproveButton) {
    els.bulkApproveButton.disabled = state.busy || readySelected.length === 0;
    els.bulkApproveButton.textContent = readySelected.length ? `入库 ${readySelected.length} 张` : "批量入库";
  }
  if (els.bulkRejectButton) {
    els.bulkRejectButton.disabled = state.busy || readySelected.length === 0;
    els.bulkRejectButton.textContent = readySelected.length ? `忽略 ${readySelected.length} 张` : "批量忽略";
  }
  if (els.selectVisibleCandidates) els.selectVisibleCandidates.disabled = state.busy || visibleReadyCount === 0;
  if (els.clearCandidateSelection) els.clearCandidateSelection.disabled = state.busy || selected.length === 0;
}

function readRequirementForm() {
  const formData = new FormData(els.form);
  const themePackageId = String(formData.get("themePackage") || "").trim();
  const themePack = themePackageById(themePackageId);
  const themeTemplate = themePack?.template || {};
  const themeSourceConfigs = themeTemplate.sourceConfigs || {};
  const themeTelegramConfig = themeSourceConfigs.telegram || defaultRequirement.sourceConfigs.telegram;
  const themeKeywords = Array.isArray(themeTemplate.keywords) && themeTemplate.keywords.length
    ? themeTemplate.keywords
    : themePack?.keywords || [];
  return {
    topic: String(formData.get("topic") || "").trim(),
    imageCount: Number(formData.get("imageCount") || 8),
    orientation: String(formData.get("orientation") || "vertical"),
    modelJudgeEnabled: formData.get("modelJudgeEnabled") === "true",
    modelMinScore: Number(formData.get("modelMinScore") || 70),
    primaryJudgeModel: String(formData.get("primaryJudgeModel") || themeTemplate.primaryJudgeModel || state.llmModelDefaults?.primaryJudgeModel || defaultRequirement.primaryJudgeModel || "").trim(),
    reviewJudgeModel: String(formData.get("reviewJudgeModel") || themeTemplate.reviewJudgeModel || state.llmModelDefaults?.reviewJudgeModel || themeTemplate.primaryJudgeModel || defaultRequirement.reviewJudgeModel || "").trim(),
    modelJudgePrompt: formData.has("modelJudgePrompt") ? String(formData.get("modelJudgePrompt") || "").trim() : themeTemplate.modelJudgePrompt || "",
    ocrEnabled: formData.get("ocrEnabled") === "true",
    sources: [...els.form.querySelectorAll('[name="sources"]:checked')].map((input) => input.value),
    sourceConfigs: {
      web: {
        providers: [...els.form.querySelectorAll('[name="webProviders"]:checked')].map((input) => input.value)
      },
      manual: {
        urls: splitLines(formData.get("manualSourceUrls"))
      },
      telegram: {
        channels: Array.isArray(themeTelegramConfig?.channels) ? themeTelegramConfig.channels : [],
        maxPages: Number(themeTelegramConfig?.maxPages || defaultRequirement.sourceConfigs.telegram.maxPages),
        continueFromLastCursor: Boolean(themeTelegramConfig?.continueFromLastCursor)
      }
    },
    themePackage: themePackageId,
    sampleType: String(formData.get("sampleType") || "black"),
    directIngestMode: formData.get("directIngestMode") === "true",
    writeNotionEnabled: formData.get("writeNotionEnabled") === "true",
    keywords: formData.has("keywords") ? splitList(formData.get("keywords")) : themeKeywords,
    style: formData.has("style") ? String(formData.get("style") || "").trim() : themeTemplate.style || "",
    avoid: formData.has("avoid") ? splitList(formData.get("avoid")) : themeTemplate.avoid || [],
    reviewNote: formData.has("reviewNote") ? String(formData.get("reviewNote") || "").trim() : themeTemplate.reviewNote || ""
  };
}

function writeRequirementForm(requirement = defaultRequirement) {
  els.form.elements.topic.value = requirement.topic || "";
  els.form.elements.imageCount.value = requirement.imageCount || 8;
  els.form.elements.orientation.value = requirement.orientation || "vertical";
  if (els.form.elements.themePackage) els.form.elements.themePackage.value = requirement.themePackage || defaultRequirement.themePackage;
  if (els.form.elements.sampleType) els.form.elements.sampleType.value = requirement.sampleType || "black";
  els.form.elements.modelMinScore.value = requirement.modelMinScore ?? 70;
  if (els.form.elements.primaryJudgeModel) els.form.elements.primaryJudgeModel.value = requirement.primaryJudgeModel || state.llmModelDefaults?.primaryJudgeModel || defaultRequirement.primaryJudgeModel || "";
  if (els.form.elements.reviewJudgeModel) els.form.elements.reviewJudgeModel.value = requirement.reviewJudgeModel || state.llmModelDefaults?.reviewJudgeModel || requirement.primaryJudgeModel || defaultRequirement.reviewJudgeModel || "";
  if (els.form.elements.modelJudgePrompt) els.form.elements.modelJudgePrompt.value = requirement.modelJudgePrompt || "";
  if (els.form.elements.keywords) els.form.elements.keywords.value = joinList(requirement.keywords);
  if (els.form.elements.style) els.form.elements.style.value = requirement.style || "";
  if (els.form.elements.avoid) els.form.elements.avoid.value = joinList(requirement.avoid);
  if (els.form.elements.reviewNote) els.form.elements.reviewNote.value = requirement.reviewNote || "";
  const webProviderInputs = [...els.form.querySelectorAll('[name="webProviders"]')];
  const selectedWebProviders = new Set(requirement.sourceConfigs?.web?.providers || defaultRequirement.sourceConfigs.web.providers);
  webProviderInputs.forEach((input) => {
    input.checked = selectedWebProviders.has(input.value);
  });
  if (els.form.elements.manualSourceUrls) {
    els.form.elements.manualSourceUrls.value = joinLines(requirement.sourceConfigs?.manual?.urls || []);
  }
  const sourceInputs = [...els.form.querySelectorAll('[name="sources"]')];
  const selectedSources = new Set(Array.isArray(requirement.sources) && requirement.sources.length ? requirement.sources : ["web"]);
  sourceInputs.forEach((input) => {
    input.checked = selectedSources.has(input.value);
  });
  els.form.elements.modelJudgeEnabled.checked = requirement.modelJudgeEnabled !== false;
  if (els.form.elements.ocrEnabled) els.form.elements.ocrEnabled.checked = requirement.ocrEnabled !== false;
  if (els.form.elements.directIngestMode) els.form.elements.directIngestMode.checked = requirement.directIngestMode === true;
  if (els.form.elements.writeNotionEnabled) els.form.elements.writeNotionEnabled.checked = requirement.writeNotionEnabled !== false;
  renderRequirementAssistant();
}


function hasActiveLocalEditsOrSelection() {
  return Boolean(
    state.busy ||
    state.formDirty ||
    state.selectedCandidateIds.size ||
    state.candidateSearch ||
    state.textCandidateSearch
  );
}

function taskRevisionKey(task = {}) {
  return [task.id || "", task.updatedAt || "", task.status || "", task.candidateCount ?? "", task.pendingCount ?? ""].join("|");
}

function sharedRevisionKey() {
  return JSON.stringify({
    tasks: (state.tasks || []).map(taskRevisionKey),
    currentTask: taskRevisionKey(state.currentTask || {}),
    textTasks: (state.textTasks || []).map(taskRevisionKey),
    imageSamples: state.approvedImages?.length || 0,
    textSamples: state.textSamples?.length || 0,
    dataset: state.poisonDataset?.count || 0,
    uploads: state.remoteState?.imageHostUploads?.length || 0
  });
}

async function refreshForScope(scope = "core", options = {}) {
  const selectedTaskId = state.currentTask?.id;
  const scopes = new Set(Array.isArray(scope) ? scope : String(scope || "core").split(","));
  if (scopes.has("all") || scopes.has("tasks") || scopes.has("core")) await loadTasks(selectedTaskId);
  if (scopes.has("all") || scopes.has("text-tasks")) { await loadTextTasks(); renderTextCandidates(); }
  if ((scopes.has("all") || scopes.has("text-samples")) && (loadedHeavyModules.has("module-text-samples") || loadedHeavyModules.has("module-dataset"))) await loadTextSamples();
  if (scopes.has("all") || scopes.has("state") || scopes.has("uploads")) await loadRemoteState();
  if ((scopes.has("all") || scopes.has("image-assets")) && loadedHeavyModules.has("module-image-assets")) {
    if (options.realtime && !options.force && hasExtendedPagedResults("assets")) showPagedUpdateNotice(scope);
    else await loadImageAssets();
  }
  if ((scopes.has("all") || scopes.has("dataset")) && loadedHeavyModules.has("module-dataset")) {
    if (options.realtime && !options.force && hasExtendedPagedResults("samples")) showPagedUpdateNotice(scope);
    else await loadUnifiedSamples();
  }
  if ((scopes.has("all") || scopes.has("poison")) && loadedHeavyModules.has("module-data-export")) await loadPoisonDataset();
  if ((scopes.has("all") || scopes.has("source-matrix")) && loadedHeavyModules.has("module-source-matrix")) await loadSourceMatrix();
}

function hasExtendedPagedResults(kind) {
  if (kind === "assets") return (state.imageAssets?.length || 0) > 100;
  return (state.approvedImages?.length || 0) > 60 || (state.unifiedSamples?.textSamples?.length || 0) > 60;
}

function showPagedUpdateNotice(scope) {
  const now = Date.now();
  if (now - state.realtimeNoticeShownAt <= 5000) return;
  state.realtimeNoticeShownAt = now;
  showToast("数据有更新，点击刷新（已加载分页将重新从首屏开始）", {
    label: "刷新",
    onClick: () => refreshSharedStateFromServer({ force: true, scope }).catch((error) => showToast(error.message))
  });
}

function refreshScopeValues(options = {}) {
  const raw = options.payload?.scope || options.scope || (options.realtime ? "core" : "all");
  return String(raw || "core").split(",").map((scope) => scope.trim()).filter(Boolean);
}

async function refreshSharedStateFromServer(options = {}) {
  if (refreshSharedStatePromise) {
    refreshScopeValues(options).forEach((scope) => pendingRefreshScopes.add(scope));
    return refreshSharedStatePromise;
  }
  refreshSharedStatePromise = (async () => {
    if (document.hidden && !options.force) return;
    if (state.taskAutoRefreshIds.size && !options.force) return;
    const beforeKey = sharedRevisionKey();
    if (hasActiveLocalEditsOrSelection() && !options.force) {
      const payload = await api("/api/tasks");
      const latestTasks = Array.isArray(payload.tasks) ? payload.tasks : [];
      const currentSummary = latestTasks.find((task) => task.id === state.currentTask?.id);
      const taskListChanged = latestTasks.map(taskRevisionKey).join("||") !== (state.tasks || []).map(taskRevisionKey).join("||");
      const currentChanged = currentSummary && taskRevisionKey(currentSummary) !== taskRevisionKey((state.tasks || []).find((task) => task.id === currentSummary.id) || state.currentTask || {});
      if (taskListChanged || currentChanged) showToast("后台数据已有更新，当前有筛选/选择/编辑未保存，点击刷新同步", { label: "刷新", onClick: () => refreshSharedStateFromServer({ force: true }).catch((error) => showToast(error.message)) });
      return;
    }
    const scope = options.payload?.scope || options.scope || (options.realtime ? "core" : "all");
    await refreshForScope(scope, options);
    const afterKey = sharedRevisionKey();
    state.lastSharedRefreshAt = Date.now();
    if (!options.silent && beforeKey !== afterKey) showToast("已同步其他人的最新操作");
  })();
  try { return await refreshSharedStatePromise; } finally {
    refreshSharedStatePromise = null;
    if (pendingRefreshScopes.size) {
      const scopes = [...pendingRefreshScopes];
      pendingRefreshScopes.clear();
      queueMicrotask(() => refreshSharedStateFromServer({ silent: true, scope: scopes.join(",") }).catch((error) => console.warn("queued refresh failed", error)));
    }
  }
}

function startMultiUserAutoRefresh() {
  if (state.multiUserAutoRefreshTimer) return;
  state.multiUserAutoRefreshTimer = window.setInterval(() => {
    refreshSharedStateFromServer({ silent: true }).catch((error) => console.warn("multi-user auto refresh failed", error));
  }, MULTIUSER_SYNC_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    const now = Date.now();
    if (!document.hidden && now - Math.max(lastVisibilityRefreshAt, state.lastSharedRefreshAt || 0) >= VISIBILITY_REFRESH_THROTTLE_MS) {
      lastVisibilityRefreshAt = now;
      refreshSharedStateFromServer({ silent: true, scope: "core" }).catch((error) => console.warn("visibility refresh failed", error));
    }
  });
}

function handleRealtimeDataChanged(event) {
  let payload = {};
  try { payload = JSON.parse(event.data || "{}"); } catch { payload = {}; }
  if (document.hidden) return;
  if (hasActiveLocalEditsOrSelection()) {
    const now = Date.now();
    if (now - state.realtimeNoticeShownAt > 5000) {
      state.realtimeNoticeShownAt = now;
      showToast("后台数据已有更新，当前有筛选/选择/编辑未保存，点击刷新同步", {
        label: "刷新",
        onClick: () => refreshSharedStateFromServer({ force: true }).catch((error) => showToast(error.message))
      });
    }
    return;
  }
  refreshSharedStateFromServer({ silent: true, realtime: true, payload }).catch((error) => console.warn("realtime refresh failed", error));
}

function startRealtimeSync() {
  if (realtimeEventSource || typeof EventSource === "undefined") return;
  realtimeEventSource = new EventSource("/api/events");
  realtimeEventSource.addEventListener("data_changed", handleRealtimeDataChanged);
  realtimeEventSource.addEventListener("error", () => {
    console.warn("realtime sync disconnected; browser will retry automatically");
  });
}

async function loadGlobalSampleSummary() {
  const payload = await api("/api/unified-samples?sampleType=all&imageLimit=1&textLimit=1");
  state.globalSampleSummary = { imageTotal: payload.imageTotal, textTotal: payload.textTotal, total: payload.total };
  renderUnifiedStats();
}

async function loadTasks(selectId) {
  const payload = await api("/api/tasks");
  state.tasks = payload.tasks;
  renderTaskList();

  const targetId = selectId || state.currentTask?.id || state.tasks[0]?.id;
  if (targetId) {
    await loadTask(targetId);
  } else {
    state.currentTask = null;
    writeRequirementForm(defaultRequirement);
    renderCurrentTask();
  }
}

async function loadTask(id) {
  if (state.formDirty && state.currentTask?.id !== id) {
    const confirmed = window.confirm("当前需求有未保存修改，切换任务会丢失这些修改。确定切换吗？");
    if (!confirmed) return;
  }
  const payload = await api(`/api/tasks/${encodeURIComponent(id)}`);
  const switchingTask = state.currentTask?.id !== payload.task?.id;
  state.currentTask = payload.task;
  if (switchingTask) state.candidateRenderLimit = INITIAL_RENDER_LIMIT;
  writeRequirementForm(state.currentTask.requirement);
  setFormDirty(false);
  renderTaskList();
  renderCurrentTask();
}

async function loadRemoteState() {
  const payload = await api("/api/state");
  state.remoteState = payload.state;
  const persistedUploads = payload.state?.uploads || [];
  const persistedIds = new Set(persistedUploads.map((upload) => upload.id).filter(Boolean));
  state.pendingRemixUploads = state.pendingRemixUploads.filter((upload) => upload?.id && !persistedIds.has(upload.id));
  writeRemoteStateForm(payload.state);
  renderUploads(payload.state.uploads || []);
  if (!state.imageHostCurrentUploads.length) {
    renderImageHostUrls(payload.state.imageHostUploads || []);
  }
}

function writeRemoteStateForm(remoteState = {}) {
  const statusInput = document.querySelector('[name="remoteStatus"]');
  const selectedInput = document.querySelector('[name="remoteSelected"]');
  const noteInput = document.querySelector('[name="remoteNote"]');
  if (!statusInput || !selectedInput || !noteInput) return;
  statusInput.value = remoteState.status || "";
  selectedInput.value = remoteState.selected || "option-a";
  noteInput.value = remoteState.note || "";
}

function readRemoteStateForm() {
  return {
    status: document.querySelector('[name="remoteStatus"]').value.trim(),
    selected: document.querySelector('[name="remoteSelected"]').value,
    note: document.querySelector('[name="remoteNote"]').value.trim()
  };
}

async function saveRemoteState() {
  const payload = await api("/api/state", {
    method: "PATCH",
    body: JSON.stringify(readRemoteStateForm())
  });
  state.remoteState = payload.state;
  writeRemoteStateForm(payload.state);
  renderUploads(payload.state.uploads || []);
  renderImageHostUrls(payload.state.imageHostUploads || []);
  showToast("远程状态已保存到本机");
}


function directIngestLabelsFromCurrentTheme() {
  const requirement = readRequirementForm();
  const pack = themePackageById(requirement.themePackage);
  const tertiaryLabels = Array.isArray(pack?.tertiaryLabels) && pack.tertiaryLabels.length
    ? pack.tertiaryLabels
    : [pack?.secondaryLabel || pack?.label].filter(Boolean);
  return {
    requirement,
    primaryLabel: pack?.primaryLabel || "黑样本",
    secondaryLabel: pack?.secondaryLabel || pack?.label || "",
    tertiaryLabels
  };
}

function syncRemixLabelsFromCurrentTheme(force = false) {
  const labels = directIngestLabelsFromCurrentTheme();
  if (els.remixPrimaryLabel && (force || !els.remixPrimaryLabel.value.trim())) {
    els.remixPrimaryLabel.value = labels.primaryLabel || "黑样本";
  }
  if (els.remixSecondaryLabel && (force || !els.remixSecondaryLabel.value.trim())) {
    els.remixSecondaryLabel.value = labels.secondaryLabel || "";
  }
  if (els.remixTertiaryLabels && (force || !els.remixTertiaryLabels.value.trim())) {
    els.remixTertiaryLabels.value = joinList(labels.tertiaryLabels || []);
  }
  return labels;
}

function remixLabelsFromInputs() {
  const themeLabels = syncRemixLabelsFromCurrentTheme(false);
  const tertiaryInput = splitList(els.remixTertiaryLabels?.value);
  return {
    primaryLabel: String(els.remixPrimaryLabel?.value || themeLabels.primaryLabel || "黑样本").trim() || "黑样本",
    secondaryLabel: String(els.remixSecondaryLabel?.value || themeLabels.secondaryLabel || "").trim(),
    tertiaryLabels: tertiaryInput.length ? tertiaryInput : themeLabels.tertiaryLabels
  };
}

async function uploadDirectIngestFiles(files) {
  if (!files.length) return [];
  const formData = new FormData();
  files.forEach((file) => formData.append("files", file));
  const response = await fetch("/api/uploads", { method: "POST", body: formData });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `上传失败：${response.status}`);
  return payload.uploads || [];
}

async function directIngestCurrentInputs() {
  const files = [...(els.directIngestFileInput?.files || [])];
  const imageUrls = splitLines(els.form?.elements?.manualSourceUrls?.value || "");
  if (!files.length && !imageUrls.length) {
    showToast("请先选择本地图片，或在手工图片网址里粘贴图片 URL");
    return;
  }
  const { requirement, primaryLabel, secondaryLabel, tertiaryLabels } = directIngestLabelsFromCurrentTheme();
  setBusy(true, "直收入库中");
  try {
    const uploads = await uploadDirectIngestFiles(files);
    const payload = await api("/api/direct-ingest", {
      method: "POST",
      body: JSON.stringify({
        title: requirement.topic || "手工直收入库",
        sampleType: requirement.sampleType || "black",
        themePackage: requirement.themePackage,
        primaryLabel,
        secondaryLabel,
        tertiaryLabels,
        isSynthetic: Boolean(els.imageHostIsSynthetic?.checked),
        syntheticType: String(els.imageHostSyntheticType?.value || "AI生成/二创"),
        featureTags: els.imageHostIsSynthetic?.checked ? [SYNTHETIC_FEATURE_TAG] : [],
        uploadIds: uploads.map((upload) => upload.id),
        imageUrls,
        note: requirement.reviewNote || "手工上传/URL 直收入库"
      })
    });
    if (els.directIngestFileInput) els.directIngestFileInput.value = "";
    state.currentTask = payload.task;
    state.selectedCandidateIds.clear();
    setFormDirty(false);
    renderCurrentTask();
    await loadTasks(payload.task.id);
    await loadRemoteState();
    await loadPoisonDataset();
    await loadSourceMatrix();
    showToast(`已直接入库 ${payload.ingestedCount || 0} 张，并生成正式检测 URL`);
  } finally {
    setBusy(false);
  }
}

async function uploadFiles() {
  const files = [...(els.uploadFileInput.files || [])];
  if (!files.length) return;

  const formData = new FormData();
  files.forEach((file) => formData.append("files", file));
  const response = await fetch("/api/uploads", {
    method: "POST",
    body: formData
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `上传失败：${response.status}`);
  }
  state.pendingRemixUploads = mergeRemixUploads(state.pendingRemixUploads, payload.uploads || []);
  renderRemixUploadOptions(mergeRemixUploads(state.remoteState?.uploads || [], state.pendingRemixUploads));
  els.uploadFileInput.value = "";
  await loadRemoteState();
  renderRemixUploadOptions(mergeRemixUploads(state.remoteState?.uploads || [], state.pendingRemixUploads, payload.uploads || []));
  showToast(`已上传 ${payload.uploads.length} 个文件，请在“选择上传原图”中确认已选中后再生成二创候选`);
}

function imageHostLabelsFromInputs() {
  const themeLabels = directIngestLabelsFromCurrentTheme();
  const primaryLabel = String(els.imageHostPrimaryLabel?.value || themeLabels.primaryLabel || "").trim();
  const secondaryLabel = String(els.imageHostSecondaryLabel?.value || themeLabels.secondaryLabel || "").trim();
  const tertiaryInput = splitList(els.imageHostTertiaryLabels?.value);
  const tertiaryLabels = tertiaryInput.length ? tertiaryInput : themeLabels.tertiaryLabels;
  const normalizedTertiary = [...tertiaryLabels].map(String).map((item) => item.trim()).filter(Boolean).sort();
  const matchingGroups = state.labelGroups.filter((group) => {
    const groupTertiary = [...(group.tertiaryLabels || [])].map(String).map((item) => item.trim()).filter(Boolean).sort();
    return group.enabled !== false
      && String(group.primaryLabel || "").trim() === primaryLabel
      && String(group.secondaryLabel || "").trim() === secondaryLabel
      && JSON.stringify(groupTertiary) === JSON.stringify(normalizedTertiary);
  });
  if (matchingGroups.length !== 1) {
    throw new Error(matchingGroups.length
      ? "当前表单标签匹配到多个标签组，请在标签体系中消除重复后再上传"
      : "当前表单标签未匹配到已启用标签组，请重新选择一级/二级/三级标签");
  }
  return {
    themePackage: themeLabels.requirement.themePackage,
    labelGroupId: matchingGroups[0].id,
    primaryLabel,
    secondaryLabel,
    tertiaryLabels,
    isSynthetic: Boolean(els.imageHostIsSynthetic?.checked),
    syntheticType: String(els.imageHostSyntheticType?.value || "AI生成/二创"),
    featureTags: els.imageHostIsSynthetic?.checked ? [SYNTHETIC_FEATURE_TAG] : []
  };
}

function formatImageHostTertiaryLabels(item = {}) {
  return joinList(item.tertiaryLabels || item.themePackageTertiaryLabels || item.tertiary_labels || []);
}

function buildImageHostUploadBatches(files = [], maxFiles = IMAGE_HOST_UPLOAD_BATCH_MAX_FILES, maxBytes = IMAGE_HOST_UPLOAD_BATCH_MAX_BYTES) {
  const batches = [];
  let currentBatch = [];
  let currentBytes = 0;
  for (const file of files) {
    const fileSize = Number(file?.size || 0);
    const shouldStartNext = currentBatch.length
      && (currentBatch.length >= maxFiles || (currentBytes + fileSize > maxBytes && currentBytes > 0));
    if (shouldStartNext) {
      batches.push(currentBatch);
      currentBatch = [];
      currentBytes = 0;
    }
    currentBatch.push(file);
    currentBytes += fileSize;
  }
  if (currentBatch.length) batches.push(currentBatch);
  return batches;
}

async function uploadImageHostBatch(batch, labels, batchIndex, batchTotal) {
  const formData = new FormData();
  batch.forEach((file) => formData.append("files", file));
  formData.append("themePackage", labels.themePackage || "");
  formData.append("labelGroupId", labels.labelGroupId || "");
  formData.append("primaryLabel", labels.primaryLabel);
  formData.append("secondaryLabel", labels.secondaryLabel);
  formData.append("tertiaryLabels", JSON.stringify(labels.tertiaryLabels));
  formData.append("isSynthetic", labels.isSynthetic ? "true" : "false");
  formData.append("syntheticType", labels.syntheticType || "");
  formData.append("featureTags", JSON.stringify(labels.featureTags || []));
  formData.append("title", `本地图片转图床 URL 直接入库 第${batchIndex + 1}/${batchTotal}批`);
  const response = await fetch("/api/image-host-uploads", {
    method: "POST",
    body: formData
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `第${batchIndex + 1}/${batchTotal}批图床上传入库失败：${response.status}`);
  }
  return payload;
}

async function uploadToImageHost() {
  const files = [...(els.imageHostFileInput?.files || [])];
  if (!files.length) {
    showToast("请先选择要上传到图床并直接入库的本地图片");
    return;
  }

  const labels = imageHostLabelsFromInputs();
  const batches = buildImageHostUploadBatches(files);
  const batchFailures = [];
  const allUploads = [];
  let allImageHostUploads = [];
  let totalIngested = 0;
  let lastSuccessfulPayload = null;
  setBusy(true, `图床 URL 直接入库 第 1/${batches.length} 批`);
  try {
    for (const [batchIndex, batch] of batches.entries()) {
      const progressText = `图床 URL 直接入库 第 ${batchIndex + 1}/${batches.length} 批（${batch.length} 张）`;
      setBusy(true, progressText);
      if (els.imageHostHint) {
        els.imageHostHint.textContent = `${progressText}；大量图片会自动分批上传，已成功 ${allUploads.length} 张。`;
      }
      try {
        const payload = await uploadImageHostBatch(batch, labels, batchIndex, batches.length);
        lastSuccessfulPayload = payload;
        const uploads = Array.isArray(payload.uploads) ? payload.uploads : [];
        allUploads.push(...uploads);
        totalIngested += Number(payload.ingestedCount ?? uploads.length ?? 0);
        allImageHostUploads = payload.imageHostUploads || payload.state?.imageHostUploads || [...uploads, ...allImageHostUploads];
        state.remoteState = payload.state || state.remoteState;
      } catch (error) {
        batchFailures.push({ batchIndex, files: batch.map((file) => file.name || "image"), error: error.message });
      }
    }
    if (!lastSuccessfulPayload) {
      throw new Error(batchFailures.map((item) => item.error).join("；") || "图床上传入库失败");
    }
    if (!batchFailures.length && els.imageHostFileInput) els.imageHostFileInput.value = "";
    const latestTaskPayload = lastSuccessfulPayload.task ? lastSuccessfulPayload : null;
    const payloads = [lastSuccessfulPayload].filter(Boolean);
    if (latestTaskPayload?.task || payloads.find((payload) => payload.task)?.task) {
      const task = latestTaskPayload?.task || payloads.find((payload) => payload.task).task;
      state.currentTask = task;
      state.selectedCandidateIds.clear();
      renderCurrentTask();
      await loadTasks(task.id);
    }
    state.imageHostCurrentUploads = allUploads;
    renderImageHostUrls(state.imageHostCurrentUploads);
    await loadRemoteState();
    await loadPoisonDataset();
    await loadSourceMatrix();
    if (els.imageHostHint) {
      els.imageHostHint.textContent = batchFailures.length
        ? `已自动分批完成：成功 ${allUploads.length} 张，失败 ${batchFailures.length} 批；失败批次可重新选择后再传。`
        : `已自动分批完成：成功 ${allUploads.length} 张，生成后会进入样本库/正式导出。`;
    }
    showToast(batchFailures.length
      ? `已生成并直接入库 ${totalIngested} 个图床 URL；${batchFailures.length} 批失败`
      : `已生成并直接入库 ${totalIngested} 个图床 URL`);
  } finally {
    setBusy(false);
  }
}

async function loadImageAssets({ append = false } = {}) {
  if (append && appendLocks.has("assets")) return;
  if (append) appendLocks.add("assets");
  const params = new URLSearchParams({ limit: "100" });
  if (state.imageAssetSearch) params.set("q", state.imageAssetSearch);
  if (state.imageAssetStatusFilter !== "all") params.set("status", state.imageAssetStatusFilter);
  if (append && state.imageAssetPageInfo?.nextCursor) params.set("cursor", state.imageAssetPageInfo.nextCursor);
  const queryKey = params.toString().replace(/&cursor=[^&]+/, "");
  const request = searchRequests.assets;
  if (!append) request.controller?.abort();
  const controller = new AbortController(); request.controller = controller;
  const requestSeq = ++request.requestSeq; request.queryKey = queryKey;
  try {
    const payload = await api(`/api/image-assets?${params}`, { signal: controller.signal });
    if (requestSeq !== request.requestSeq || queryKey !== request.queryKey) return;
    const incoming = Array.isArray(payload.assets) ? payload.assets : [];
    state.imageAssets = append ? [...state.imageAssets, ...incoming.filter((row) => !state.imageAssets.some((old) => old.id === row.id))] : incoming;
    state.imageAssetTotal = Number(payload.total || state.imageAssets.length);
    state.imageAssetFilteredTotal = Number(payload.filteredTotal ?? state.imageAssets.length);
    state.imageAssetPageInfo = payload.pageInfo || null;
    state.imageAssetFacets = payload.assetStatus || null;
    renderImageAssets(payload);
    renderUnifiedStats();
  } catch (error) {
    if (append && (error.status === 409 || error.code === "STALE_CURSOR")) {
      appendLocks.delete("assets");
      return loadImageAssets();
    }
    if (error.name !== "AbortError") throw error;
  } finally { if (append) appendLocks.delete("assets"); }
}

async function loadMoreImageAssets() { return loadImageAssets({ append: true }); }

function filteredImageAssets() {
  const query = state.imageAssetSearch.trim().toLowerCase();
  return (state.imageAssets || []).filter((asset) => {
    if (state.imageAssetStatusFilter !== "all" && asset.assetStatus !== state.imageAssetStatusFilter) return false;
    if (!query) return true;
    return [asset.fileName, asset.source, asset.taskId, asset.candidateId, asset.url, asset.precheckStatus, ...(asset.failReasons || [])].filter(Boolean).join(" ").toLowerCase().includes(query);
  });
}

function renderImageAssets(payload = {}) {
  if (!els.imageAssetList) return;
  const items = state.imageAssets || [];
  const counts = state.imageAssetFacets || payload.assetStatus || { raw: 0, pending: 0, approved: 0, revoked: 0 };
  if (els.imageAssetSummary) {
    els.imageAssetSummary.innerHTML = `<strong>匹配 ${escapeHtml(state.imageAssetFilteredTotal)}</strong><span>已加载 ${escapeHtml(items.length)} / 全部资产 ${escapeHtml(state.imageAssetTotal)} · raw ${escapeHtml(counts.raw || 0)} · pending ${escapeHtml(counts.pending || 0)} · approved ${escapeHtml(counts.approved || 0)} · revoked ${escapeHtml(counts.revoked || 0)}</span>`;
  }
  if (els.imageAssetLoadMoreButton) els.imageAssetLoadMoreButton.hidden = !state.imageAssetPageInfo?.hasMore;
  if (!items.length) {
    els.imageAssetList.innerHTML = `<p class="empty">暂无匹配图床资产</p>`;
    return;
  }
  els.imageAssetList.innerHTML = items.map((asset) => `
    <div class="image-asset-row ${escapeHtml(asset.assetStatus)}">
      <div><strong>${escapeHtml(asset.fileName || "image")}</strong><span>${escapeHtml(asset.source || "-")} · 任务 ${escapeHtml(asset.taskId || "-")} · ${escapeHtml(asset.createdAt || "-")}</span></div>
      <input readonly value="${escapeHtml(asset.url || "")}" aria-label="资产 URL">
      <div class="image-asset-status"><span>${escapeHtml(asset.assetStatus)}</span><span>${escapeHtml(asset.precheckStatus)}</span></div>
      <small>${escapeHtml((asset.failReasons || []).join("；") || "预检通过或未发现结构问题")}</small>
      <div class="image-asset-actions">
        <button class="button secondary compact" type="button" data-copy-image-host-url="${escapeHtml(asset.url || "")}">复制 URL</button>
        <button class="button secondary compact" type="button" data-asset-action="approve" data-asset-url="${escapeHtml(asset.url || "")}">转 approved</button>
        <button class="button secondary compact" type="button" data-asset-action="revoke" data-asset-url="${escapeHtml(asset.url || "")}">撤销</button>
        <button class="button secondary compact" type="button" data-asset-action="precheck" data-asset-url="${escapeHtml(asset.url || "")}">重新预检</button>
      </div>
    </div>
  `).join("");
}

function renderImageHostUrls(items = []) {
  renderUnifiedStats();
  if (!els.imageHostUrlList) return;
  const uploads = items.filter(isImageUpload);
  if (!uploads.length) {
    els.imageHostUrlList.innerHTML = `<p class="empty">暂无图床 URL</p>`;
    return;
  }

  els.imageHostUrlList.innerHTML = uploads.slice(0, 20).map((item) => `
    <div class="image-host-url-row">
      <a class="upload-preview-link" href="${escapeHtml(item.publicReadUrl || item.url)}" target="_blank" rel="noreferrer" title="打开图床图片">
        <img class="upload-thumb" src="${escapeHtml(item.publicReadUrl || item.url)}" alt="${escapeHtml(item.originalName || "图床图片")}" loading="lazy">
      </a>
      <div class="image-host-url-meta">
        <strong>${escapeHtml(item.originalName || "image")}</strong>
        <div class="image-host-labels">
          <span>审核结果：${escapeHtml(item.reviewResult || item.review_result || "不通过")}</span>
          <span>一级：${escapeHtml(item.primaryLabel || item.primary_label || "未填")}</span>
          <span>二级：${escapeHtml(item.secondaryLabel || item.secondary_label || "未填")}</span>
          <span>三级：${escapeHtml(formatImageHostTertiaryLabels(item) || "未填")}</span>
        </div>
        <input readonly value="${escapeHtml(item.publicReadUrl || item.url || "")}" aria-label="图床 URL">
      </div>
      <button type="button" class="button secondary compact" data-copy-image-host-url="${escapeHtml(item.publicReadUrl || item.url || "")}">复制 URL</button>
    </div>
  `).join("");
}

async function copyImageHostUrl(url) {
  if (!url) return;
  await navigator.clipboard.writeText(url);
  showToast("图床 URL 已复制");
}

async function copyAllImageHostUrls() {
  const uploads = (state.imageHostCurrentUploads.length
    ? state.imageHostCurrentUploads
    : (state.remoteState?.imageHostUploads || [])).filter(isImageUpload);
  const urls = uploads.map((item) => item.publicReadUrl || item.url || "").filter(Boolean);
  if (!urls.length) {
    showToast("暂无可复制的图床 URL");
    return;
  }
  await navigator.clipboard.writeText(urls.join("\n"));
  showToast(`已复制 ${urls.length} 个图床 URL`);
}

function currentUrlToken() {
  return new URLSearchParams(window.location.search).get("token")
    || new URLSearchParams(window.location.search).get("access_token")
    || "";
}

function currentDatasetTaskId() {
  return state.datasetScope === "current" && state.currentTask?.id ? state.currentTask.id : "";
}

function poisonDatasetUrl(format = "json", download = false, schema = "full") {
  const url = new URL("/api/poison-test-urls", window.location.origin);
  url.searchParams.set("format", format);
  if (schema && schema !== "full") url.searchParams.set("schema", schema);
  if (download) url.searchParams.set("download", "1");
  const taskId = currentDatasetTaskId();
  if (taskId) url.searchParams.set("taskId", taskId);
  if (state.candidateThemePackageFilter !== "all") url.searchParams.set("themePackage", state.candidateThemePackageFilter);
  const token = currentUrlToken();
  if (token) url.searchParams.set("token", token);
  return url.toString();
}

function textSampleExportUrl(format = "json", download = false) {
  const url = new URL("/api/text-samples/export", window.location.origin);
  url.searchParams.set("format", format);
  if (download) url.searchParams.set("download", "1");
  const filters = state.textSampleFilters || {};
  if (filters.q) url.searchParams.set("q", filters.q);
  if (filters.primaryLabel) url.searchParams.set("primaryLabel", filters.primaryLabel);
  if (filters.secondaryLabel) url.searchParams.set("secondaryLabel", filters.secondaryLabel);
  if (filters.tertiaryLabel) url.searchParams.set("tertiaryLabel", filters.tertiaryLabel);
  if (filters.textType) url.searchParams.set("textType", filters.textType);
  if (filters.themePackageId) url.searchParams.set("themePackageId", filters.themePackageId);
  if (filters.source) url.searchParams.set("source", filters.source);
  const token = currentUrlToken();
  if (token) url.searchParams.set("token", token);
  return url.toString();
}


function textSampleQueryString() {
  const params = new URLSearchParams();
  const filters = state.textSampleFilters || {};
  if (filters.q) params.set("q", filters.q);
  if (filters.primaryLabel) params.set("primaryLabel", filters.primaryLabel);
  if (filters.secondaryLabel) params.set("secondaryLabel", filters.secondaryLabel);
  if (filters.tertiaryLabel) params.set("tertiaryLabel", filters.tertiaryLabel);
  if (filters.textType) params.set("textType", filters.textType);
  if (filters.themePackageId) params.set("themePackageId", filters.themePackageId);
  if (filters.source) params.set("source", filters.source);
  const query = params.toString();
  return query ? `?${query}` : "";
}

function optionList(values, emptyLabel) {
  return `<option value="">${escapeHtml(emptyLabel)}</option>` + [...new Set(values.filter(Boolean))].sort().map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
}

function renderTextSampleFilters(items = state.textSamples || []) {
  const all = state.textSamples || [];
  if (els.textSamplePrimaryFilter) {
    els.textSamplePrimaryFilter.innerHTML = optionList(all.map((item) => item.primaryLabel), "全部一级标签");
    els.textSamplePrimaryFilter.value = state.textSampleFilters.primaryLabel || "";
  }
  if (els.textSampleSecondaryFilter) {
    els.textSampleSecondaryFilter.innerHTML = optionList(all.map((item) => item.secondaryLabel), "全部二级标签");
    els.textSampleSecondaryFilter.value = state.textSampleFilters.secondaryLabel || "";
  }
  if (els.textSampleTertiaryFilter) {
    els.textSampleTertiaryFilter.innerHTML = optionList(all.flatMap((item) => item.tertiaryLabels || []), "全部三级标签");
    els.textSampleTertiaryFilter.value = state.textSampleFilters.tertiaryLabel || "";
  }
  if (els.textSampleTypeFilter) {
    els.textSampleTypeFilter.innerHTML = optionList(all.map((item) => item.textType), "全部文本类型");
    els.textSampleTypeFilter.value = state.textSampleFilters.textType || "";
  }
  if (els.textSampleThemeFilter) {
    els.textSampleThemeFilter.innerHTML = `<option value="">全部主题包</option>` + [...new Map(all.map((item) => [item.themePackageId, item.themePackageLabel || item.themePackageId]).filter(([id]) => id))].map(([id, label]) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join("");
    els.textSampleThemeFilter.value = state.textSampleFilters.themePackageId || "";
  }
  if (els.textSampleSourceFilter) {
    els.textSampleSourceFilter.innerHTML = optionList(all.map((item) => item.source), "全部来源");
    els.textSampleSourceFilter.value = state.textSampleFilters.source || "";
  }
  if (els.textSampleSearchInput) els.textSampleSearchInput.value = state.textSampleFilters.q || "";
}

function filteredTextSamples() {
  const filters = state.textSampleFilters || {};
  const q = String(filters.q || "").toLowerCase();
  return (state.textSamples || []).filter((sample) => {
    if (filters.primaryLabel && sample.primaryLabel !== filters.primaryLabel) return false;
    if (filters.secondaryLabel && sample.secondaryLabel !== filters.secondaryLabel) return false;
    if (filters.tertiaryLabel && !(sample.tertiaryLabels || []).includes(filters.tertiaryLabel)) return false;
    if (filters.textType && sample.textType !== filters.textType) return false;
    if (filters.themePackageId && sample.themePackageId !== filters.themePackageId) return false;
    if (filters.source && sample.source !== filters.source) return false;
    if (q) {
      const text = [sample.text, sample.normalizedText, sample.source, sample.sourceDetail, sample.textType, sample.themePackageLabel, sample.primaryLabel, sample.secondaryLabel, ...(sample.tertiaryLabels || []), sample.rawTextHash, sample.normalizedTextHash].filter(Boolean).join(" ").toLowerCase();
      if (!text.includes(q)) return false;
    }
    return true;
  });
}

function historicalImportLabelOptions(selected = []) {
  const query = String(els.historicalTextLabelSearch?.value || "").trim().toLowerCase();
  return (state.labelGroups || []).filter((group) => group.enabled !== false).filter((group) => !query || [group.name, group.primaryLabel, group.secondaryLabel, ...(group.tertiaryLabels || [])].join(" ").toLowerCase().includes(query)).map((group) => `<label class="historical-label-option"><input type="checkbox" value="${escapeHtml(group.id)}" ${selected.includes(group.id) ? "checked" : ""}><span><b>${escapeHtml(group.name || group.id)}</b><small>${escapeHtml([group.primaryLabel, group.secondaryLabel, ...(group.tertiaryLabels || [])].filter(Boolean).join(" / "))}</small></span></label>`).join("") || `<p class="empty">没有匹配的已启用标签组</p>`;
}
function historicalImportStatusText(status) { return ({ new: "新增", duplicate: "重复（将合并）", conflict: "审核结果冲突", pendingLabel: "待补标签", invalid: "无效" })[status] || status; }

function validateMultimediaXlsxPreflightForm() {
  const file = els.multimediaXlsxFileInput?.files?.[0] || null;
  const ok = Boolean(file && /\.xlsx$/i.test(file.name || ""));
  if (els.preflightMultimediaXlsxButton) els.preflightMultimediaXlsxButton.disabled = !ok;
  if (file && !ok && els.multimediaPreflightSummary) {
    els.multimediaPreflightSummary.innerHTML = `<strong>文件格式不支持</strong><span>请选择审核学院融媒体 .xlsx 文件</span><small>这里只做只读预检，不会写入任何库。</small>`;
  }
  return ok;
}

function multimediaContentSummary(content = {}) {
  const parts = [];
  if (content.text) parts.push(`文本：${content.text}`);
  const fields = [
    ["images", "图片"],
    ["videos", "视频"],
    ["audios", "语音"],
    ["documents", "文档"],
    ["media", "音视频"]
  ];
  fields.forEach(([key, label]) => {
    const values = Array.isArray(content[key]) ? content[key] : [];
    if (values.length) parts.push(`${label}：${values.slice(0, 3).join("、")}${values.length > 3 ? ` 等 ${values.length} 个` : ""}`);
  });
  return parts.join("；") || "空";
}

function renderMultimediaXlsxPreflight(payload) {
  if (!payload) return;
  if (payload.contract !== "multimedia_xlsx_preflight_readonly_v1") throw new Error("融媒体预检合约版本不匹配");
  const summary = payload.summary || {};
  if (els.multimediaPreflightSummary) {
    els.multimediaPreflightSummary.innerHTML = `
      <strong>${escapeHtml(summary.totalRows ?? 0)}</strong>
      <span>有效 ${escapeHtml(summary.validRows ?? 0)} · 无效 ${escapeHtml(summary.invalidRows ?? 0)} · 待标注 ${escapeHtml(summary.pendingRows ?? 0)} · 不通过 ${escapeHtml(summary.status2Rows ?? 0)}</span>
      <small>contract: multimedia_xlsx_preflight_readonly_v1 · ${escapeHtml(payload.expectedColumnCount || 24)} 列 · 已跳过模板说明行 ${escapeHtml(summary.skippedTemplateRows ?? 0)}</small>
    `;
  }
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  if (!els.multimediaPreflightRows) return;
  if (!rows.length) {
    els.multimediaPreflightRows.innerHTML = `<p class="empty">预检完成，但没有可展示的数据行。</p>`;
    return;
  }
  els.multimediaPreflightRows.innerHTML = rows.slice(0, 50).map((row) => {
    const errors = Array.isArray(row.errors) ? row.errors : [];
    const correctTags = Array.isArray(row.correctTags) ? row.correctTags.join("、") : (row.correctTags || "");
    return `
      <article class="multimedia-preflight-row ${escapeHtml(row.status || "unknown")}">
        <header><strong>#${escapeHtml(row.rowNumber || "-")} ${escapeHtml(row.title || "未命名")}</strong><span>${escapeHtml(row.status === "valid" ? "有效" : "无效")}</span></header>
        <dl>
          <div><dt>当前内容 currentContent</dt><dd>${escapeHtml(multimediaContentSummary(row.currentContent))}</dd></div>
          <div><dt>被回复内容 repliedContent</dt><dd>${escapeHtml(multimediaContentSummary(row.repliedContent))}</dd></div>
          <div><dt>父级内容 parentContent</dt><dd>${escapeHtml(multimediaContentSummary(row.parentContent))}</dd></div>
          <div><dt>预期结果 correctResultStatus</dt><dd>${escapeHtml(row.correctResultStatus || "待标注")}</dd></div>
          <div><dt>一级分类 correctPrimaryCategory</dt><dd>${escapeHtml(row.correctPrimaryCategory || "-")}</dd></div>
          <div><dt>标签 correctTags</dt><dd>${escapeHtml(correctTags || "-")}</dd></div>
        </dl>
        ${errors.length ? `<p class="multimedia-preflight-errors">${errors.map((error) => escapeHtml(error.message || error.code || String(error))).join("；")}</p>` : ""}
      </article>
    `;
  }).join("");
}

async function preflightMultimediaXlsx() {
  if (!validateMultimediaXlsxPreflightForm()) throw new Error("请先选择审核学院融媒体 .xlsx 文件");
  const file = els.multimediaXlsxFileInput.files[0];
  const form = new FormData();
  form.append("file", file);
  setBusy(true, "预检融媒体表格");
  try {
    if (els.multimediaPreflightSummary) els.multimediaPreflightSummary.innerHTML = `<strong>预检中</strong><span>${escapeHtml(file.name)}</span><small>上传后只读取合同、摘要与行结果。</small>`;
    if (els.multimediaPreflightRows) els.multimediaPreflightRows.innerHTML = `<p class="empty">正在读取表格…</p>`;
    const payload = await api("/api/multimedia-samples/xlsx-preflight", { method: "POST", body: form });
    renderMultimediaXlsxPreflight(payload);
    showToast("融媒体表格预检完成");
  } catch (error) {
    if (els.multimediaPreflightSummary) els.multimediaPreflightSummary.innerHTML = `<strong>预检失败</strong><span>${escapeHtml(error.message)}</span><small>请检查文件是否为审核学院融媒体 24 列 XLSX 模板。</small>`;
    showToast(error.message || "融媒体表格预检失败");
  } finally {
    setBusy(false);
  }
}

function validateHistoricalTextImportForm({ report = false } = {}) {
  const required = [els.historicalTextImportSourceBatch, els.historicalTextImportPrimaryLabel, els.historicalTextImportSecondaryLabel, els.historicalTextImportFiles].filter(Boolean);
  const ok = required.every((input) => input.checkValidity());
  if (report && !ok) required.find((input) => !input.checkValidity())?.reportValidity();
  if (els.preflightHistoricalTextImportButton) els.preflightHistoricalTextImportButton.disabled = !ok;
  return ok;
}
function renderHistoricalTextImportPreview() {
  const preview = state.historicalTextImportPreview; if (!preview) return;
  const s = preview.summary;
  els.historicalTextImportSummary.innerHTML = `<strong>${escapeHtml(s.total)}</strong><span>新增 ${s.new} · 重复 ${s.duplicate} · 冲突 ${s.conflict} · 待补标签 ${s.pendingLabel} · 无效 ${s.invalid}</span><small>只有新增/同审核结果重复且已选标签的记录会入库</small>`;
  els.historicalTextImportGroups.innerHTML = preview.groups.map((group) => { const selected = state.historicalTextGroupAssignments[group.key] || group.candidateLabelGroupIds || []; return `<section class="historical-text-group" data-import-group="${escapeHtml(group.key)}"><header><strong>${escapeHtml(group.sourceBatch)} · ${escapeHtml(group.reviewStatus === "approved" ? "通过" : "不通过")}</strong><span>${escapeHtml(group.primaryLabel)} / ${escapeHtml(group.secondaryLabel)} · ${group.rowIds.length} 条</span></header><div class="historical-label-options">${historicalImportLabelOptions(selected)}</div><small>当前批量选择：${escapeHtml(selected.join("、") || "未选择")}（保存于确认审计）</small></section>`; }).join("");
  els.historicalTextImportRows.innerHTML = preview.rows.map((row) => { const inherited = state.historicalTextGroupAssignments[row.groupKey] || row.candidateLabelGroupIds || []; const selected = state.historicalTextRowOverrides[row.id] || inherited; return `<section class="historical-text-row ${escapeHtml(row.status)}" data-import-row="${escapeHtml(row.id)}"><header><b>${escapeHtml(historicalImportStatusText(row.status))}</b><span>${escapeHtml(row.sourceBatch)} · ${escapeHtml(row.originalId || `${row.filename}:${row.rowNumber}`)}</span></header><p>${escapeHtml(row.text || "（空文本）")}</p>${["new", "duplicate"].includes(row.status) ? `<details><summary>单条覆盖标签${state.historicalTextRowOverrides[row.id] ? "（已覆盖）" : ""}</summary><div class="historical-label-options">${historicalImportLabelOptions(selected)}</div><button class="button secondary compact" data-clear-row-override type="button">恢复组选择</button></details>` : ""}</section>`; }).join("");
}
function openHistoricalTextImport() { state.historicalTextImportPreview = null; state.historicalTextGroupAssignments = {}; state.historicalTextRowOverrides = {}; els.historicalTextImportUploadStep.hidden = false; els.historicalTextImportReviewStep.hidden = true; modalManager.open(els.historicalTextImportPanel, { initialFocus: "#closeHistoricalTextImportButton", close: closeHistoricalTextImport }); validateHistoricalTextImportForm(); }
function closeHistoricalTextImport() { modalManager.close(els.historicalTextImportPanel); }
async function preflightHistoricalTextImport() {
  if (!validateHistoricalTextImportForm({ report: true })) throw new Error("请先填写本批次默认信息并选择文件");
  const files = [...(els.historicalTextImportFiles?.files || [])]; if (!files.length) throw new Error("请至少选择一个 CSV/XLSX 文件");
  const form = new FormData();
  form.append("sourceBatch", els.historicalTextImportSourceBatch?.value?.trim() || "");
  form.append("primaryLabel", els.historicalTextImportPrimaryLabel?.value?.trim() || "");
  form.append("secondaryLabel", els.historicalTextImportSecondaryLabel?.value?.trim() || "");
  form.append("source", els.historicalTextImportSource?.value?.trim() || "");
  files.forEach((file) => form.append("files", file)); setBusy(true, "预检历史短文本");
  try { const response = await fetch("/api/text-samples/historical-import/preflight", { method: "POST", body: form }); const payload = await response.json(); if (!response.ok) throw new Error(payload.error || "预检失败"); state.historicalTextImportPreview = payload; state.historicalTextGroupAssignments = Object.fromEntries(payload.groups.map((group) => [group.key, group.candidateLabelGroupIds || []])); state.historicalTextRowOverrides = {}; els.historicalTextImportUploadStep.hidden = true; els.historicalTextImportReviewStep.hidden = false; renderHistoricalTextImportPreview(); } finally { setBusy(false); }
}
async function confirmHistoricalTextImport() {
  const preview = state.historicalTextImportPreview; if (!preview) return; if (!window.confirm(`确认正式处理 ${preview.summary.total} 条预检记录？冲突/无效/未选标签项会跳过。`)) return;
  setBusy(true, "正式导入历史短文本"); try { const result = await api("/api/text-samples/historical-import/confirm", { method: "POST", body: JSON.stringify({ previewToken: preview.previewToken, groupAssignments: state.historicalTextGroupAssignments, rowOverrides: state.historicalTextRowOverrides }) }); closeHistoricalTextImport(); await loadTextSamples(); showToast(`导入完成：新增 ${result.summary.inserted}，合并 ${result.summary.merged}，跳过 ${result.summary.skipped}`); } finally { setBusy(false); }
}

function renderTextSampleLibrary() {
  renderTextSampleFilters();
  const items = filteredTextSamples();
  if (els.textSampleCount) els.textSampleCount.textContent = String(items.length);
  if (els.textSampleSummary) {
    const stats = state.textSampleStats || {};
    const primarySummary = Object.entries(stats.byPrimaryLabel || {}).map(([label, count]) => `${label}: ${count}`).join(" / ") || "暂无标签统计";
    els.textSampleSummary.innerHTML = `<strong>${escapeHtml(items.length)}</strong><span>当前筛选正式短文本样本 · 总库 ${escapeHtml(state.textSamples.length)} 条</span><small>${escapeHtml(primarySummary)}</small>`;
  }
  if (!els.textSampleList) return;
  if (!items.length) {
    els.textSampleList.innerHTML = `<p class="empty">暂无匹配的短文本样本。</p>`;
    renderUnifiedStats();
    return;
  }
  els.textSampleList.innerHTML = items.map((sample) => {
    const syntheticBadges = isSyntheticSample(sample) ? [SYNTHETIC_FEATURE_TAG, sampleLibrarySyntheticType(sample)].filter(Boolean) : [];
    return `
    <article class="sample-library-card text-sample-card" data-text-sample-id="${escapeHtml(sample.id)}">
      <div class="sample-library-card-body">
        <strong>${escapeHtml(sample.text || "短文本样本")}</strong>
        <div class="sample-library-tags">
          ${[...syntheticBadges, sample.primaryLabel, sample.secondaryLabel, ...(sample.tertiaryLabels || [])].filter(Boolean).map((label) => `<span>${escapeHtml(label)}</span>`).join("") || "<span>未标注</span>"}
        </div>
        <div class="sample-library-meta">
          <span>类型：${escapeHtml(sample.textType || "其他")}</span>
          <span>主题包：${escapeHtml(sample.themePackageLabel || sample.themePackageId || "-")}</span>
          <span>来源：${escapeHtml(sample.source || "-")}</span>
          <span>入库：${escapeHtml(formatDate(sample.approvedAt))}</span>
        </div>
        <input readonly value="${escapeHtml(sample.normalizedText || sample.text || "")}" aria-label="短文本样本内容">
        <small>${escapeHtml(sample.normalizedTextHash || "")}</small>
      </div>
      <button class="button secondary compact" type="button" data-copy-text-sample="${escapeHtml(sample.id)}">复制文本</button>
      <button class="button secondary compact" type="button" data-copy-text-sample-id="${escapeHtml(sample.id)}">复制样本ID</button>
      <button class="button secondary compact" type="button" data-edit-text-sample-label="${escapeHtml(sample.id)}">编辑标签</button>
    </article>
  `;
  }).join("");
  renderUnifiedStats();
}

async function loadTextSamples() {
  const query = textSampleQueryString();
  const separator = query ? "&" : "?";
  const payload = await api(`/api/text-samples${query}${separator}reviewStatus=all`);
  state.textSamples = Array.isArray(payload.samples) ? payload.samples : [];
  state.textSampleStats = payload.stats || null;
  renderTextSampleLibrary();
}

async function copyTextSampleText(sampleId) {
  const sample = (state.textSamples || []).find((item) => item.id === sampleId);
  if (!sample) return;
  await navigator.clipboard.writeText(sample.text || sample.normalizedText || "");
  showToast("已复制短文本样本");
}

async function copyTextSampleId(sampleId) {
  await navigator.clipboard.writeText(sampleId || "");
  showToast("已复制短文本样本ID");
}

function selectedLabelGroupIds(select) {
  return select ? [...select.selectedOptions].map((option) => option.value).filter(Boolean) : [];
}

function labelGroupIdsForSample(item = {}) {
  const explicit = Array.isArray(item.labelGroupIds) ? item.labelGroupIds.filter(Boolean) : [];
  if (explicit.length) return explicit;
  const snapshots = Array.isArray(item.labelSnapshots) ? item.labelSnapshots : [];
  const snapshotIds = snapshots.map((snapshot) => snapshot?.id).filter(Boolean);
  if (snapshotIds.length) return snapshotIds;
  const legacy = labelGroupIdForSample(item);
  return legacy ? [legacy] : [];
}

function openTextSampleLabelEditor(sampleId = "") {
  const sample = (state.textSamples || []).find((item) => item.id === sampleId);
  if (!sample || !els.textSampleLabelEditPanel) return;
  state.editingTextSampleLabel = sample;
  renderLabelGroupOptions(els.textSampleEditLabelGroup, labelGroupIdsForSample(sample));
  els.textSampleEditIsSynthetic.checked = isSyntheticSample(sample);
  els.textSampleEditSyntheticType.value = sampleLibrarySyntheticType(sample) || "AI生成/二创";
  modalManager.open(els.textSampleLabelEditPanel, { initialFocus: "#textSampleEditCloseButton", close: closeTextSampleLabelEditor });
}

function closeTextSampleLabelEditor() {
  state.editingTextSampleLabel = null;
  if (els.textSampleLabelEditPanel) modalManager.close(els.textSampleLabelEditPanel);
}

async function saveTextSampleLabelEdit() {
  const sample = state.editingTextSampleLabel;
  if (!sample) { showToast("请先选择要编辑的短文本样本"); return; }
  const labelGroupIds = selectedLabelGroupIds(els.textSampleEditLabelGroup);
  if (!labelGroupIds.length) { showToast("请至少选择一个已启用标签组"); return; }
  const isSynthetic = Boolean(els.textSampleEditIsSynthetic?.checked);
  const body = {
    sampleId: sample.id,
    labelGroupIds,
    isSynthetic,
    syntheticType: isSynthetic ? String(els.textSampleEditSyntheticType?.value || "AI生成/二创") : "",
    featureTags: nextSampleFeatureTagsForSynthetic(sample, isSynthetic)
  };
  await api("/api/text-samples/labels", { method: "PATCH", body: JSON.stringify(body) });
  showToast("短文本样本标签已更新");
  closeTextSampleLabelEditor();
  await loadTextSamples();
  await loadUnifiedSamples();
}

function textCandidateRows() {
  return (state.textTasks || []).flatMap((task) => (task.candidates || []).map((candidate) => ({ ...candidate, task })));
}

function textCandidateLabelsForTask(task = {}) {
  const pack = themePackageById(task.themePackageId);
  const snapshot = task.labelSnapshot || {};
  return [snapshot.primaryLabel || pack?.primaryLabel, snapshot.secondaryLabel || pack?.secondaryLabel, ...(snapshot.tertiaryLabels || pack?.tertiaryLabels || [])].filter(Boolean);
}

function textCandidateSearchBlob(row = {}) {
  const task = row.task || {};
  return [row.text, row.normalizedText, row.source, row.sourceDetail, row.textType, row.rawTextHash, row.normalizedTextHash, task.title, task.themePackageLabel, ...textCandidateLabelsForTask(task)].filter(Boolean).join(" ").toLowerCase();
}

function filteredTextCandidateRows() {
  const query = state.textCandidateSearch.trim().toLowerCase();
  return textCandidateRows().filter((row) => {
    if (state.textCandidateTaskFilter !== "all" && row.task?.id !== state.textCandidateTaskFilter) return false;
    if (state.textCandidateStatusFilter !== "all" && row.reviewStatus !== state.textCandidateStatusFilter) return false;
    if (state.textCandidateLabelFilter !== "all" && !textCandidateLabelsForTask(row.task).includes(state.textCandidateLabelFilter)) return false;
    if (query && !textCandidateSearchBlob(row).includes(query)) return false;
    return true;
  });
}

function renderTextCandidateFilters() {
  if (els.textCandidateTaskFilter) {
    const current = state.textCandidateTaskFilter;
    els.textCandidateTaskFilter.innerHTML = `<option value="all">全部短文本任务</option>` + (state.textTasks || []).map((task) => `<option value="${escapeHtml(task.id)}">${escapeHtml(task.title || task.id)}</option>`).join("");
    els.textCandidateTaskFilter.value = (state.textTasks || []).some((task) => task.id === current) ? current : "all";
    state.textCandidateTaskFilter = els.textCandidateTaskFilter.value;
  }
  if (els.textCandidateLabelFilter) {
    const labels = [...new Set((state.textTasks || []).flatMap(textCandidateLabelsForTask))].filter(Boolean).sort();
    const current = state.textCandidateLabelFilter;
    els.textCandidateLabelFilter.innerHTML = `<option value="all">全部标签</option>` + labels.map((label) => `<option value="${escapeHtml(label)}">${escapeHtml(label)}</option>`).join("");
    els.textCandidateLabelFilter.value = labels.includes(current) ? current : "all";
    state.textCandidateLabelFilter = els.textCandidateLabelFilter.value;
  }
  if (els.textCandidateStatusFilter) els.textCandidateStatusFilter.value = state.textCandidateStatusFilter;
}

function textCandidateKey(taskId = "", candidateId = "") {
  return `${taskId}::${candidateId}`;
}

function selectedPendingTextCandidateRows() {
  return textCandidateRows().filter((row) => row.reviewStatus === "pending" && state.selectedTextCandidateKeys.has(textCandidateKey(row.task?.id, row.id)));
}

function renderTextCandidateBatchControls(rows = filteredTextCandidateRows()) {
  const selectable = rows.filter((row) => row.reviewStatus === "pending");
  const selectableKeys = selectable.map((row) => textCandidateKey(row.task?.id, row.id));
  const selected = selectedPendingTextCandidateRows();
  if (els.textCandidateBatchToolbar) els.textCandidateBatchToolbar.hidden = selected.length === 0;
  if (els.selectAllTextCandidates) {
    const selectedVisibleCount = selectableKeys.filter((key) => state.selectedTextCandidateKeys.has(key)).length;
    els.selectAllTextCandidates.checked = selectableKeys.length > 0 && selectedVisibleCount === selectableKeys.length;
    els.selectAllTextCandidates.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < selectableKeys.length;
    els.selectAllTextCandidates.disabled = selectableKeys.length === 0 || state.busy;
  }
  if (els.selectAllVisibleTextCandidates) {
    const selectedVisibleCount = selectableKeys.filter((key) => state.selectedTextCandidateKeys.has(key)).length;
    els.selectAllVisibleTextCandidates.checked = selectableKeys.length > 0 && selectedVisibleCount === selectableKeys.length;
    els.selectAllVisibleTextCandidates.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < selectableKeys.length;
    els.selectAllVisibleTextCandidates.disabled = selectableKeys.length === 0 || state.busy;
  }
  if (els.textCandidateSelectionSummary) els.textCandidateSelectionSummary.textContent = `已选择 ${selected.length} 条`;
  if (els.bulkApproveTextCandidatesButton) {
    els.bulkApproveTextCandidatesButton.disabled = selected.length === 0 || state.busy;
    els.bulkApproveTextCandidatesButton.textContent = selected.length ? `批量入库（${selected.length}）` : "批量入库";
  }
  if (els.bulkIgnoreTextCandidatesButton) {
    els.bulkIgnoreTextCandidatesButton.disabled = selected.length === 0 || state.busy;
    els.bulkIgnoreTextCandidatesButton.textContent = selected.length ? `批量忽略（${selected.length}）` : "批量忽略";
  }
}

function renderTextCandidates() {
  renderTextCandidateFilters();
  const rows = filteredTextCandidateRows();
  const pendingTotal = textCandidateRows().filter((row) => row.reviewStatus === "pending").length;
  if (els.textCandidateCount) els.textCandidateCount.textContent = String(rows.length);
  if (els.textCandidateSummary) els.textCandidateSummary.textContent = `候选 ${rows.length} 条 · 已选择 ${selectedPendingTextCandidateRows().length} 条`;
  renderTextCandidateBatchControls(rows);
  if (!els.textCandidateList) return;
  if (!rows.length) {
    els.textCandidateList.innerHTML = `<p class="empty">暂无匹配的短文本候选。</p>`;
    renderUnifiedStats();
    return;
  }
  els.textCandidateList.innerHTML = rows.map((row) => {
    const labels = textCandidateLabelsForTask(row.task);
    const canReview = row.reviewStatus === "pending";
    return `
      <article class="sample-library-card text-candidate-card" data-text-candidate-id="${escapeHtml(row.id)}" data-text-task-id="${escapeHtml(row.task.id)}">
        <label class="text-candidate-select checkbox-row" title="选择此候选">
          <input type="checkbox" data-select-text-candidate value="${escapeHtml(textCandidateKey(row.task.id, row.id))}" ${state.selectedTextCandidateKeys.has(textCandidateKey(row.task.id, row.id)) ? "checked" : ""} ${canReview ? "" : "disabled"}>
          <span class="sr-only">选择</span>
        </label>
        <button class="text-candidate-main" type="button" data-open-text-candidate-drawer data-text-task-id="${escapeHtml(row.task.id)}" data-text-candidate-id="${escapeHtml(row.id)}">
          <strong>${escapeHtml(row.text || "短文本候选")}</strong>
          <div class="sample-library-tags">${labels.map((label) => `<span>${escapeHtml(label)}</span>`).join("") || "<span>未配置标签</span>"}</div>
          <div class="sample-library-meta">
            <span>类型：${escapeHtml(row.textType || row.task.textType || "其他")}</span>
            <span>状态：${escapeHtml(statusText[row.reviewStatus] || row.reviewStatus || "pending")}</span>
            <span>来源：${escapeHtml(row.source || row.task.source || "manual")}</span>
          </div>
          <span class="text-candidate-preview">${escapeHtml(row.normalizedText || row.text || "")}</span>
        </button>
        <div class="candidate-actions">
          <button class="button approve compact" type="button" data-open-text-candidate-drawer data-text-task-id="${escapeHtml(row.task.id)}" data-text-candidate-id="${escapeHtml(row.id)}" ${canReview ? "" : "disabled"}>标注并入库</button>
          <button class="button secondary compact text-ignore-action" type="button" data-text-review="ignore" data-text-task-id="${escapeHtml(row.task.id)}" data-text-candidate-id="${escapeHtml(row.id)}" ${canReview ? "" : "disabled"}>忽略</button>
        </div>
      </article>
    `;
  }).join("");
  renderUnifiedStats();
}

async function loadTextCandidateReviewData() {
  await loadTextTasks();
  renderTextCandidates();
}

function findTextCandidateRow(taskId = "", candidateId = "") {
  return textCandidateRows().find((row) => row.task?.id === taskId && row.id === candidateId) || null;
}

function openTextCandidateReviewDrawer(taskId, candidateId, trigger = null) {
  const row = findTextCandidateRow(taskId, candidateId);
  if (!row || !els.textCandidateReviewDrawer) return;
  state.activeTextCandidateKey = textCandidateKey(taskId, candidateId);
  const snapshot = row.task?.labelSnapshot || {};
  const labels = textCandidateLabelsForTask(row.task);
  if (els.textCandidateDrawerTitle) els.textCandidateDrawerTitle.textContent = row.text || "候选详情";
  if (els.textCandidateDrawerText) els.textCandidateDrawerText.textContent = row.normalizedText || row.text || "";
  if (els.textCandidateDrawerPrimaryLabel) els.textCandidateDrawerPrimaryLabel.textContent = snapshot.primaryLabel || labels[0] || "未配置";
  if (els.textCandidateDrawerSecondaryLabel) els.textCandidateDrawerSecondaryLabel.textContent = snapshot.secondaryLabel || labels[1] || "未配置";
  if (els.textCandidateDrawerTertiaryLabels) els.textCandidateDrawerTertiaryLabels.textContent = (snapshot.tertiaryLabels || labels.slice(2)).join("、") || "未配置";
  if (els.textCandidateDrawerMeta) els.textCandidateDrawerMeta.innerHTML = `<span>任务：${escapeHtml(row.task.title || row.task.id)}</span><span>类型：${escapeHtml(row.textType || row.task.textType || "其他")}</span><span>来源：${escapeHtml(row.source || row.task.source || "manual")}</span>`;
  const canReview = row.reviewStatus === "pending";
  if (els.textCandidateDrawerApproveButton) els.textCandidateDrawerApproveButton.disabled = !canReview;
  if (els.textCandidateDrawerIgnoreButton) els.textCandidateDrawerIgnoreButton.disabled = !canReview;
  modalManager.open(els.textCandidateReviewDrawer, { trigger, initialFocus: "#closeTextCandidateReviewDrawer", close: closeTextCandidateReviewDrawer });
}

function closeTextCandidateReviewDrawer() {
  state.activeTextCandidateKey = "";
  if (els.textCandidateReviewDrawer) modalManager.close(els.textCandidateReviewDrawer);
}

function activeTextCandidateRow() {
  const [taskId, candidateId] = String(state.activeTextCandidateKey || "").split("::");
  return findTextCandidateRow(taskId, candidateId);
}

async function undoTextCandidateIgnore() {
  const action = state.lastTextCandidateIgnoreAction;
  if (!action || Date.now() - action.createdAt > 60_000) { state.lastTextCandidateIgnoreAction = null; showToast("没有可撤销的忽略操作"); return; }
  const payload = await api(`/api/text-tasks/${encodeURIComponent(action.taskId)}/candidates/${encodeURIComponent(action.candidateId)}/review`, { method: "POST", body: JSON.stringify({ action: "restore" }) });
  state.textTasks = state.textTasks.map((task) => task.id === payload.task.id ? payload.task : task);
  state.lastTextCandidateIgnoreAction = null;
  renderTextTaskList();
  renderTextCandidates();
  showToast("已撤销忽略，候选恢复为待标注");
}

async function reviewTextCandidate(taskId, candidateId, action) {
  const actionText = action === "approve" ? "收入样本库" : "忽略";
  if (action === "ignore" && !window.confirm("确认忽略该短文本候选？忽略后不会进入短文本样本库。")) return;
  setBusy(true, `${actionText}中`);
  try {
    const payload = await api(`/api/text-tasks/${encodeURIComponent(taskId)}/candidates/${encodeURIComponent(candidateId)}/review`, {
      method: "POST",
      body: JSON.stringify({ action })
    });
    state.textTasks = (state.textTasks || []).map((task) => task.id === payload.task.id ? payload.task : task);
    state.selectedTextCandidateKeys.delete(textCandidateKey(taskId, candidateId));
    renderTextTaskList();
    renderTextCandidates();
    if (action === "approve") await loadTextSamples();
    if (action === "ignore") {
      state.lastTextCandidateIgnoreAction = { taskId, candidateId, createdAt: Date.now() };
      showToast("短文本候选已忽略", { label: "撤销", onClick: () => undoTextCandidateIgnore().catch((error) => showToast(error.message)) });
    } else {
      showToast("短文本已收入样本库，并冻结标签");
    }
  } finally {
    setBusy(false);
  }
}

async function batchReviewTextCandidates(action) {
  const rows = selectedPendingTextCandidateRows();
  if (!rows.length) { showToast("请先选择待标注短文本"); return; }
  const actionText = action === "approve" ? "批量入库" : "批量忽略";
  if (action === "ignore" && !window.confirm(`确认忽略已选择的 ${rows.length} 条短文本候选？`)) return;
  setBusy(true, `${actionText}中`);
  renderTextCandidateBatchControls();
  try {
    const payload = await api("/api/text-candidates/batch-review", {
      method: "POST",
      body: JSON.stringify({ action, items: rows.map((row) => ({ taskId: row.task.id, candidateId: row.id })) })
    });
    state.textTasks = Array.isArray(payload.tasks) ? payload.tasks : state.textTasks;
    state.selectedTextCandidateKeys.clear();
    renderTextTaskList();
    renderTextCandidates();
    if (action === "approve") await loadTextSamples();
    showToast(`${actionText}完成：${payload.reviewedCount || 0} 条`);
  } finally {
    setBusy(false);
    renderTextCandidateBatchControls();
  }
}

function renderTextTaskThemePackageOptions(selectedId = els.textTaskThemePackage?.value) {
  renderTextThemePackageOptions(els.textTaskThemePackage, selectedId);
  renderTextThemePackageOptions(els.textSpreadsheetThemePackage, els.textSpreadsheetThemePackage?.value || selectedId);
  const pack = themePackageById(els.textTaskThemePackage?.value || "");
  if (pack?.textConfig) {
    if (els.textTaskKeywords && !els.textTaskKeywords.value.trim()) els.textTaskKeywords.value = joinList(pack.textConfig.keywords || []);
    if (els.textTaskVariants && !els.textTaskVariants.value.trim()) els.textTaskVariants.value = joinList(pack.textConfig.variants || []);
    if (els.textTaskType && Array.isArray(pack.textConfig.textTypes) && pack.textConfig.textTypes.length) {
      const current = els.textTaskType.value;
      els.textTaskType.innerHTML = pack.textConfig.textTypes.map((type) => `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`).join("");
      els.textTaskType.value = pack.textConfig.textTypes.includes(current) ? current : pack.textConfig.textTypes[0];
    }
  }
}

function renderTextTaskList() {
  const tasks = state.textTasks || [];
  if (els.textTaskCount) els.textTaskCount.textContent = String(tasks.length);
  if (els.textTaskSummary) {
    const pending = tasks.reduce((sum, task) => sum + Number(task.pendingCount || 0), 0);
    const candidates = tasks.reduce((sum, task) => sum + Number(task.candidateCount || 0), 0);
    els.textTaskSummary.innerHTML = `<strong>${escapeHtml(tasks.length)}</strong><span>短文本任务 · 候选 ${escapeHtml(candidates)} 条 · 待标注 ${escapeHtml(pending)} 条</span>`;
  }
  if (!els.textTaskList) return;
  els.textTaskList.innerHTML = tasks.length ? tasks.map((task) => `
    <button class="task-item text-task-item" type="button" data-text-task-id="${escapeHtml(task.id)}">
      <strong>${escapeHtml(task.title || task.id)}</strong>
      <span>${escapeHtml(task.themePackageLabel || task.themePackageId || "-")} · ${escapeHtml(task.textType || "其他")} · 候选 ${escapeHtml(task.candidateCount || 0)} · 待标注 ${escapeHtml(task.pendingCount || 0)}</span>
      <small>${escapeHtml(task.source || "manual")} · ${escapeHtml(formatDate(task.updatedAt || task.createdAt))}</small>
    </button>
  `).join("") : `<p class="empty">暂无短文本任务；请先选择支持短文本的主题包并导入候选文本。</p>`;
  renderUnifiedStats();
}

async function loadTextTasks() {
  const payload = await api("/api/text-tasks");
  state.textTasks = Array.isArray(payload.tasks) ? payload.tasks : [];
  renderTextTaskThemePackageOptions();
  renderTextTaskList();
}

function readTextTaskForm() {
  return {
    title: String(els.textTaskTitle?.value || "").trim(),
    themePackageId: String(els.textTaskThemePackage?.value || "").trim(),
    labelGroupId: String(els.textTaskLabelGroup?.value || "").trim(),
    textType: String(els.textTaskType?.value || "其他").trim() || "其他",
    keywords: splitList(els.textTaskKeywords?.value),
    variants: splitList(els.textTaskVariants?.value),
    manualTexts: splitLines(els.textTaskManualTexts?.value),
    targetCount: Number(els.textTaskTargetCount?.value || 50),
    source: String(els.textTaskSource?.value || "manual_import").trim() || "manual_import",
    sourceDetail: String(els.textTaskSourceDetail?.value || "").trim()
  };
}

async function createTextTask() {
  const payload = readTextTaskForm();
  if (!payload.themePackageId) { showToast("请先选择支持短文本的主题包"); return; }
  if (!payload.labelGroupId) { showToast("请为短文本任务选择标签组"); return; }
  if (!payload.manualTexts.length) { showToast("请先在手工批量导入中填写候选短文本，一行一条"); return; }
  setBusy(true, "创建短文本任务中");
  try {
    const response = await api("/api/text-tasks", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    state.textTasks = response.tasks || state.textTasks;
    if (els.textTaskManualTexts) els.textTaskManualTexts.value = "";
    renderTextTaskList();
    showToast(`短文本任务已创建：候选 ${response.task?.candidateCount || response.task?.summary?.candidateCount || 0} 条`);
  } finally {
    setBusy(false);
  }
}

async function uploadTextSpreadsheet() {
  const file = els.textSpreadsheetFileInput?.files?.[0];
  const themePackageId = String(els.textSpreadsheetThemePackage?.value || "").trim();
  const labelGroupId = String(els.textSpreadsheetLabelGroup?.value || "").trim();
  if (!file) { showToast("请先选择 CSV 或 XLSX 表格"); return; }
  if (!labelGroupId) { showToast("请选择分类标签组"); return; }
  const formData = new FormData();
  formData.append("file", file);
  formData.append("themePackageId", themePackageId);
  formData.append("labelGroupId", labelGroupId);
  formData.append("textType", String(els.textSpreadsheetType?.value || "其他"));
  formData.append("textColumn", String(els.textSpreadsheetColumn?.value || "").trim());
  formData.append("title", String(els.textSpreadsheetTitle?.value || "").trim());
  setBusy(true, "解析短文本表格中");
  try {
    const response = await api("/api/text-tasks/spreadsheet-upload", { method: "POST", body: formData });
    state.textTasks = response.tasks || state.textTasks;
    renderTextTaskList();
    const count = response.task?.candidateCount || response.task?.summary?.candidateCount || 0;
    if (els.textSpreadsheetUploadResult) els.textSpreadsheetUploadResult.innerHTML = `<strong>${escapeHtml(count)}</strong><span>条候选已生成 · 来源文件 ${escapeHtml(file.name)}</span>`;
    if (els.textSpreadsheetFileInput) els.textSpreadsheetFileInput.value = "";
    showToast(`表格导入完成：生成 ${count} 条短文本候选`);
  } finally {
    setBusy(false);
  }
}

function applySampleLibraryView(view = "all") {
  const normalized = view === "image" ? "image" : "all";
  state.sampleLibraryTypeFilter = normalized;
  if (els.sampleLibraryTypeFilter) {
    els.sampleLibraryTypeFilter.value = normalized;
    els.sampleLibraryTypeFilter.disabled = normalized === "image";
  }
  if (els.sampleLibraryHeading) {
    const label = normalized === "image" ? "图片样本库" : "全量样本检索";
    els.sampleLibraryHeading.firstChild.textContent = `${label} `;
  }
  if (state.unifiedSamples) loadUnifiedSamples().catch((error) => showToast(error.message));
}

async function loadPoisonDataset() {
  const url = new URL("/api/poison-test-urls", window.location.origin);
  const taskId = currentDatasetTaskId();
  if (taskId) url.searchParams.set("taskId", taskId);
  if (state.candidateThemePackageFilter !== "all") url.searchParams.set("themePackage", state.candidateThemePackageFilter);
  const payload = await api(`${url.pathname}${url.search}`);
  state.poisonDataset = payload;
  renderPoisonDataset(payload);
  renderDataExportSummary();
}

async function loadApprovedSampleLibrary() {
  await loadUnifiedSamples();
  renderDataExportSummary();
}

function unifiedSampleQueryString() {
  const params = new URLSearchParams();
  if (state.sampleLibraryTypeFilter && state.sampleLibraryTypeFilter !== "all") params.set("sampleType", state.sampleLibraryTypeFilter);
  if (state.sampleLibrarySearch) params.set("q", state.sampleLibrarySearch);
  if (state.sampleLibrarySourceFilter && state.sampleLibrarySourceFilter !== "all") params.set("source", state.sampleLibrarySourceFilter);
  if (state.sampleLibraryPrimaryFilter && state.sampleLibraryPrimaryFilter !== "all") params.set("primaryLabel", state.sampleLibraryPrimaryFilter);
  if (state.sampleLibrarySecondaryFilter && state.sampleLibrarySecondaryFilter !== "all") params.set("secondaryLabel", state.sampleLibrarySecondaryFilter);
  if (state.sampleLibraryTertiaryFilter && state.sampleLibraryTertiaryFilter !== "all") params.set("tertiaryLabel", state.sampleLibraryTertiaryFilter);
  if (state.sampleLibraryLabelFilter && state.sampleLibraryLabelFilter !== "all") params.set("label", state.sampleLibraryLabelFilter);
  if (state.sampleLibrarySyntheticFilter && state.sampleLibrarySyntheticFilter !== "all") params.set("synthetic", state.sampleLibrarySyntheticFilter);
  if (state.sampleLibrarySyntheticTypeFilter) params.set("syntheticType", state.sampleLibrarySyntheticTypeFilter);
  if (state.candidateThemePackageFilter && state.candidateThemePackageFilter !== "all") params.set("themePackageId", state.candidateThemePackageFilter);
  const taskId = currentDatasetTaskId();
  if (taskId) params.set("taskId", taskId);
  const query = params.toString();
  return query ? `?${query}` : "";
}

async function loadUnifiedSamples({ append = "" } = {}) {
  const stream = append || "refresh";
  const lockKey = append ? `samples:${append}` : "";
  if (lockKey && appendLocks.has(lockKey)) return;
  if (lockKey) appendLocks.add(lockKey);
  const params = new URLSearchParams(unifiedSampleQueryString().replace(/^\?/, ""));
  if ((state.sampleLibraryTypeFilter || "all") === "all") {
    params.set("imageLimit", "60"); params.set("textLimit", "60");
    if (append === "image" && state.sampleLibraryImagePageInfo?.nextCursor) params.set("imageCursor", state.sampleLibraryImagePageInfo.nextCursor);
    if (append === "text" && state.sampleLibraryTextPageInfo?.nextCursor) params.set("textCursor", state.sampleLibraryTextPageInfo.nextCursor);
    if (append === "image") params.set("textLimit", "1");
    if (append === "text") params.set("imageLimit", "1");
  } else {
    params.set("limit", "60");
    const pageInfo = state.sampleLibraryTypeFilter === "image" ? state.sampleLibraryImagePageInfo : state.sampleLibraryTextPageInfo;
    if (append && pageInfo?.nextCursor) params.set("cursor", pageInfo.nextCursor);
  }
  const queryKey = unifiedSampleQueryString();
  const request = searchRequests.samples[stream];
  if (!append) Object.values(searchRequests.samples).forEach((entry) => entry.controller?.abort());
  const controller = new AbortController(); request.controller = controller;
  const requestSeq = ++request.requestSeq; request.queryKey = queryKey;
  try {
    const payload = await api(`/api/unified-samples?${params.toString()}`, { signal: controller.signal });
    if (requestSeq !== request.requestSeq || queryKey !== request.queryKey) return;
    const oldImages = append ? state.approvedImages : [];
    const oldTexts = append ? (state.unifiedSamples?.textSamples || []) : [];
    const imageSamples = append === "text" ? oldImages : [...oldImages, ...(payload.imageSamples || []).filter((row) => !oldImages.some((old) => old.taskId === row.taskId && old.candidateId === row.candidateId))];
    const textSamples = append === "image" ? oldTexts : [...oldTexts, ...(payload.textSamples || []).filter((row) => !oldTexts.some((old) => old.id === row.id))];
    state.unifiedSamples = { ...payload, imageSamples, textSamples };
    state.sampleLibraryFacets = payload.facets || state.sampleLibraryFacets;
    const pageInfo = payload.pageInfo || {};
    if ((state.sampleLibraryTypeFilter || "all") === "all") {
      if (append !== "text") state.sampleLibraryImagePageInfo = pageInfo.image || null;
      if (append !== "image") state.sampleLibraryTextPageInfo = pageInfo.text || null;
    } else if (state.sampleLibraryTypeFilter === "image") state.sampleLibraryImagePageInfo = pageInfo;
    else state.sampleLibraryTextPageInfo = pageInfo;
    if (!append && (state.sampleLibraryTypeFilter || "all") === "all" && ![state.sampleLibrarySearch, state.sampleLibrarySourceFilter !== "all", state.sampleLibraryPrimaryFilter !== "all", state.sampleLibrarySecondaryFilter !== "all", state.sampleLibraryTertiaryFilter !== "all", state.candidateThemePackageFilter !== "all"].some(Boolean)) state.globalSampleSummary = { imageTotal: payload.imageTotal, textTotal: payload.textTotal, total: payload.total };
    state.approvedImages = imageSamples; state.textSamples = textSamples;
    renderUnifiedSampleLibrary();
  } catch (error) {
    if (append && (error.status === 409 || error.code === "STALE_CURSOR")) {
      appendLocks.delete(lockKey);
      return loadUnifiedSamples();
    }
    if (error.name !== "AbortError") throw error;
  } finally { if (lockKey) appendLocks.delete(lockKey); }
}

async function loadMoreUnifiedSamples(stream) { return loadUnifiedSamples({ append: stream }); }

function sampleLibraryUrl(item = {}) {
  return item.publicReadUrl || item.transferUrl || item.readUrl || item.url || item.normalizedUrl || item.originalUrl || "";
}

function sampleLibraryLabels(item = {}) {
  const snapshots = Array.isArray(item.labelSnapshots) && item.labelSnapshots.length ? item.labelSnapshots : [];
  if (snapshots.length) {
    return [...new Set(snapshots.flatMap((snapshot) => [snapshot.primaryLabel, snapshot.secondaryLabel, ...(snapshot.tertiaryLabels || [])]).filter(Boolean))];
  }
  return [
    item.primaryLabel || item.primary_label || item.themePackagePrimaryLabel,
    item.secondaryLabel || item.secondary_label || item.themePackageSecondaryLabel,
    ...(item.tertiaryLabels || item.tertiary_labels || item.themePackageTertiaryLabels || [])
  ].filter(Boolean);
}

function sampleLibraryFeatureTags(item = {}) {
  const value = item.featureTags || item.feature_tags || [];
  return Array.isArray(value) ? value.filter(Boolean) : splitList(value);
}

function nextSampleFeatureTagsForSynthetic(item = {}, enabled = false) {
  const featureTags = sampleLibraryFeatureTags(item).filter((tag) => tag !== SYNTHETIC_FEATURE_TAG);
  return enabled ? [...featureTags, SYNTHETIC_FEATURE_TAG] : featureTags;
}

function isSyntheticSample(item = {}) {
  return item.isSynthetic === true || item.is_synthetic === true || sampleLibraryFeatureTags(item).includes(SYNTHETIC_FEATURE_TAG);
}

function sampleLibrarySyntheticType(item = {}) {
  return item.syntheticType || item.synthetic_type || "";
}

function sampleLibraryPrimaryLabel(item = {}) {
  return item.primaryLabel || item.primary_label || item.themePackagePrimaryLabel || "";
}

function sampleLibrarySecondaryLabel(item = {}) {
  return item.secondaryLabel || item.secondary_label || item.themePackageSecondaryLabel || "";
}

function sampleLibraryTertiaryLabels(item = {}) {
  const value = item.tertiaryLabels || item.tertiary_labels || item.themePackageTertiaryLabels || [];
  return Array.isArray(value) ? value.filter(Boolean) : splitList(value);
}

function labelGroupIdForSample(item = {}) {
  const explicitId = String(item.labelGroupId || item.label_group_id || item.labelSnapshot?.id || item.label_snapshot?.id || "").trim();
  if (explicitId && state.labelGroups.some((group) => group.enabled !== false && group.id === explicitId)) return explicitId;
  const primary = sampleLibraryPrimaryLabel(item);
  const secondary = sampleLibrarySecondaryLabel(item);
  const tertiary = sampleLibraryTertiaryLabels(item);
  const sameTertiarySet = (groupLabels = []) => {
    const left = [...new Set(groupLabels.filter(Boolean))].sort();
    const right = [...new Set(tertiary.filter(Boolean))].sort();
    return left.length === right.length && left.every((label, index) => label === right[index]);
  };
  const matched = state.labelGroups.find((group) => group.enabled !== false && group.primaryLabel === primary && group.secondaryLabel === secondary && sameTertiarySet(group.tertiaryLabels || []));
  return matched?.id || "";
}

function sampleLibrarySearchText(item = {}) {
  return [
    item.title,
    item.text,
    item.normalizedText,
    item.taskTitle,
    item.taskId,
    item.candidateId,
    item.source,
    item.provider,
    item.hash,
    item.rawTextHash,
    item.normalizedTextHash,
    item.themePackage,
    item.themePackageId,
    item.themePackageLabel,
    item.sourcePage,
    item.originalUrl,
    item.normalizedUrl,
    sampleLibraryUrl(item),
    sampleLibrarySyntheticType(item),
    ...sampleLibraryFeatureTags(item),
    ...sampleLibraryLabels(item)
  ].filter(Boolean).join(" ").toLowerCase();
}

function filteredSampleLibraryImages() {
  const query = state.sampleLibrarySearch.trim().toLowerCase();
  const taskId = currentDatasetTaskId();
  const themePackage = state.candidateThemePackageFilter;
  if (state.sampleLibraryTypeFilter === "text") return [];
  return (state.approvedImages || []).filter((item) => {
    if (taskId && item.taskId !== taskId) return false;
    if (themePackage !== "all" && item.themePackage !== themePackage) return false;
    if (state.sampleLibrarySourceFilter !== "all" && item.source !== state.sampleLibrarySourceFilter) return false;
    if (state.sampleLibraryPrimaryFilter !== "all" && sampleLibraryPrimaryLabel(item) !== state.sampleLibraryPrimaryFilter) return false;
    if (state.sampleLibrarySecondaryFilter !== "all" && sampleLibrarySecondaryLabel(item) !== state.sampleLibrarySecondaryFilter) return false;
    if (state.sampleLibraryTertiaryFilter !== "all" && !sampleLibraryTertiaryLabels(item).includes(state.sampleLibraryTertiaryFilter)) return false;
    if (state.sampleLibraryLabelFilter !== "all" && !sampleLibraryLabels(item).includes(state.sampleLibraryLabelFilter)) return false;
    if (state.sampleLibrarySyntheticFilter === "yes" && !isSyntheticSample(item)) return false;
    if (state.sampleLibrarySyntheticFilter === "no" && isSyntheticSample(item)) return false;
    if (state.sampleLibrarySyntheticTypeFilter && sampleLibrarySyntheticType(item) !== state.sampleLibrarySyntheticTypeFilter) return false;
    if (query && !sampleLibrarySearchText(item).includes(query)) return false;
    return true;
  });
}

function filteredSampleLibraryTextSamples() {
  const query = state.sampleLibrarySearch.trim().toLowerCase();
  const themePackage = state.candidateThemePackageFilter;
  if (state.sampleLibraryTypeFilter === "image") return [];
  return (state.unifiedSamples?.textSamples || state.textSamples || []).filter((item) => {
    if (themePackage !== "all" && item.themePackageId !== themePackage) return false;
    if (state.sampleLibrarySourceFilter !== "all" && item.source !== state.sampleLibrarySourceFilter) return false;
    if (state.sampleLibraryPrimaryFilter !== "all" && sampleLibraryPrimaryLabel(item) !== state.sampleLibraryPrimaryFilter) return false;
    if (state.sampleLibrarySecondaryFilter !== "all" && sampleLibrarySecondaryLabel(item) !== state.sampleLibrarySecondaryFilter) return false;
    if (state.sampleLibraryTertiaryFilter !== "all" && !sampleLibraryTertiaryLabels(item).includes(state.sampleLibraryTertiaryFilter)) return false;
    if (state.sampleLibraryLabelFilter !== "all" && !sampleLibraryLabels(item).includes(state.sampleLibraryLabelFilter)) return false;
    if (state.sampleLibrarySyntheticFilter === "yes" && !isSyntheticSample(item)) return false;
    if (state.sampleLibrarySyntheticFilter === "no" && isSyntheticSample(item)) return false;
    if (state.sampleLibrarySyntheticTypeFilter && sampleLibrarySyntheticType(item) !== state.sampleLibrarySyntheticTypeFilter) return false;
    if (query && !sampleLibrarySearchText(item).includes(query)) return false;
    return true;
  });
}

function renderSampleLibraryFilters() {
  const facets = state.sampleLibraryFacets || {};
  const facetKeys = (bucket) => Object.keys(bucket || {}).sort();
  if (els.sampleLibraryTypeFilter) els.sampleLibraryTypeFilter.value = state.sampleLibraryTypeFilter || "all";
  if (els.sampleLibrarySyntheticFilter) els.sampleLibrarySyntheticFilter.value = state.sampleLibrarySyntheticFilter || "all";
  if (els.sampleLibrarySyntheticTypeFilter) els.sampleLibrarySyntheticTypeFilter.value = state.sampleLibrarySyntheticTypeFilter || "";
  if (els.sampleLibrarySourceFilter) {
    const current = state.sampleLibrarySourceFilter;
    const sources = facetKeys(facets.sources);
    els.sampleLibrarySourceFilter.innerHTML = `<option value="all">全部来源</option>${sources.map((source) => `<option value="${escapeHtml(source)}">${escapeHtml(sourceText[source] || source)}</option>`).join("")}`;
    els.sampleLibrarySourceFilter.value = sources.includes(current) ? current : "all";
    state.sampleLibrarySourceFilter = els.sampleLibrarySourceFilter.value;
  }
  if (els.sampleLibraryPrimaryFilter) {
    const current = state.sampleLibraryPrimaryFilter;
    const labels = facetKeys(facets.primaryLabels);
    els.sampleLibraryPrimaryFilter.innerHTML = `<option value="all">全部一级标签</option>${labels.map((label) => `<option value="${escapeHtml(label)}">${escapeHtml(label)}</option>`).join("")}`;
    els.sampleLibraryPrimaryFilter.value = labels.includes(current) ? current : "all";
    state.sampleLibraryPrimaryFilter = els.sampleLibraryPrimaryFilter.value;
  }
  if (els.sampleLibrarySecondaryFilter) {
    const current = state.sampleLibrarySecondaryFilter;
    const labels = facetKeys(facets.secondaryLabels);
    els.sampleLibrarySecondaryFilter.innerHTML = `<option value="all">全部二级标签</option>${labels.map((label) => `<option value="${escapeHtml(label)}">${escapeHtml(label)}</option>`).join("")}`;
    els.sampleLibrarySecondaryFilter.value = labels.includes(current) ? current : "all";
    state.sampleLibrarySecondaryFilter = els.sampleLibrarySecondaryFilter.value;
  }
  if (els.sampleLibraryTertiaryFilter) {
    const current = state.sampleLibraryTertiaryFilter;
    const labels = facetKeys(facets.tertiaryLabels);
    els.sampleLibraryTertiaryFilter.innerHTML = `<option value="all">全部三级标签</option>${labels.map((label) => `<option value="${escapeHtml(label)}">${escapeHtml(label)}</option>`).join("")}`;
    els.sampleLibraryTertiaryFilter.value = labels.includes(current) ? current : "all";
    state.sampleLibraryTertiaryFilter = els.sampleLibraryTertiaryFilter.value;
  }
  if (els.sampleLibraryLabelFilter) {
    const current = state.sampleLibraryLabelFilter;
    const labels = [...new Set([...facetKeys(facets.primaryLabels), ...facetKeys(facets.secondaryLabels), ...facetKeys(facets.tertiaryLabels)])].sort();
    els.sampleLibraryLabelFilter.innerHTML = `<option value="all">全部标签</option>${labels.map((label) => `<option value="${escapeHtml(label)}">${escapeHtml(label)}</option>`).join("")}`;
    els.sampleLibraryLabelFilter.value = labels.includes(current) ? current : "all";
    state.sampleLibraryLabelFilter = els.sampleLibraryLabelFilter.value;
  }
}

function renderUnifiedSampleLibrary() {
  renderSampleLibraryFilters();
  const imageItems = filteredSampleLibraryImages();
  const textItems = filteredSampleLibraryTextSamples();
  const imageTotal = Number(state.unifiedSamples?.imageTotal ?? imageItems.length);
  const textTotal = Number(state.unifiedSamples?.textTotal ?? textItems.length);
  const total = imageTotal + textTotal;
  renderUnifiedStats();
  if (els.sampleLibraryCopyVisibleButton) {
    els.sampleLibraryCopyVisibleButton.disabled = imageItems.length === 0;
    els.sampleLibraryCopyVisibleButton.textContent = `复制当前已加载 ${imageItems.length} 条图片 URL`;
  }
  if (els.sampleLibraryImageLoadMoreButton) els.sampleLibraryImageLoadMoreButton.hidden = !state.sampleLibraryImagePageInfo?.hasMore;
  if (els.sampleLibraryTextLoadMoreButton) els.sampleLibraryTextLoadMoreButton.hidden = !state.sampleLibraryTextPageInfo?.hasMore;
  if (els.sampleLibraryImageSection) els.sampleLibraryImageSection.hidden = state.sampleLibraryTypeFilter === "text";
  if (els.sampleLibraryTextSection) els.sampleLibraryTextSection.hidden = state.sampleLibraryTypeFilter === "image";
  if (els.sampleLibraryTitleCount) els.sampleLibraryTitleCount.textContent = String(total);
  if (els.poisonDatasetCount) els.poisonDatasetCount.textContent = `匹配 ${imageTotal} 图 / ${textTotal} 文 · 已加载 ${imageItems.length} 图 / ${textItems.length} 文`;
  renderSampleLibraryImages(imageItems);
  renderSampleLibraryTexts(textItems);
}

function renderSampleLibraryImages(items) {
  if (!els.sampleLibraryGrid) return;
  if (!items.length) {
    els.sampleLibraryGrid.innerHTML = `<p class="empty">暂无匹配的已入库图片样本</p>`;
    return;
  }
  els.sampleLibraryGrid.innerHTML = items.map((item) => {
    const url = sampleLibraryUrl(item);
    const labels = sampleLibraryLabels(item);
    const syntheticBadges = isSyntheticSample(item) ? [SYNTHETIC_FEATURE_TAG, sampleLibrarySyntheticType(item)].filter(Boolean) : [];
    return `
      <article class="sample-library-card">
        <a class="sample-library-thumb" href="${escapeHtml(url)}" target="_blank" rel="noreferrer" title="鼠标悬停预览大图；点击打开原图" data-sample-hover-preview="${escapeHtml(url)}">
          <img src="${escapeHtml(url)}" alt="${escapeHtml(item.title || "已入库样本")}" loading="lazy">
        </a>
        <div class="sample-library-card-body">
          <strong title="${escapeHtml(item.title || item.candidateId || "样本")}">${escapeHtml(item.title || item.candidateId || "已入库图片样本")}</strong>
          <div class="sample-library-tags">${[...syntheticBadges, ...labels].slice(0, 6).map((label) => `<span>${escapeHtml(label)}</span>`).join("") || "<span>未标注</span>"}</div>
          <div class="sample-library-meta"><span>类型：图片</span><span>来源：${escapeHtml(sourceText[item.source] || item.source || "未知")}</span><span>任务：${escapeHtml(item.taskTitle || item.taskId || "-")}</span><span>尺寸：${escapeHtml(item.width || "?")}×${escapeHtml(item.height || "?")}</span></div>
          <input readonly value="${escapeHtml(url)}" aria-label="样本 URL">
        </div>
        <button type="button" class="button secondary compact" data-edit-sample-label="${escapeHtml(item.taskId)}:${escapeHtml(item.candidateId)}">编辑标签</button>
        <button type="button" class="button secondary compact" data-copy-sample-url="${escapeHtml(url)}">复制 URL</button>
      </article>
    `;
  }).join("");
}

function openSampleLabelEditor(key = "") {
  const [taskId, candidateId] = String(key).split(":");
  const sample = (state.approvedImages || []).find((item) => item.taskId === taskId && item.candidateId === candidateId);
  if (!sample || !els.sampleLabelEditPanel) return;
  state.editingSampleLabel = sample;
  renderLabelGroupOptions(els.sampleEditLabelGroup, labelGroupIdsForSample(sample));
  els.sampleEditIsSynthetic.checked = isSyntheticSample(sample);
  els.sampleEditSyntheticType.value = sampleLibrarySyntheticType(sample) || "AI生成/二创";
  modalManager.open(els.sampleLabelEditPanel, { initialFocus: "#sampleEditCloseButton", close: closeSampleLabelEditor });
}

function closeSampleLabelEditor() {
  state.editingSampleLabel = null;
  if (els.sampleLabelEditPanel) modalManager.close(els.sampleLabelEditPanel);
}

async function saveSampleLabelEdit() {
  const sample = state.editingSampleLabel;
  if (!sample) { showToast("请先选择要编辑的样本"); return; }
  const labelGroupIds = selectedLabelGroupIds(els.sampleEditLabelGroup);
  if (!labelGroupIds.length) { showToast("请至少选择一个已启用标签组"); return; }
  const isSynthetic = Boolean(els.sampleEditIsSynthetic?.checked);
  const body = {
    taskId: sample.taskId,
    candidateId: sample.candidateId,
    labelGroupIds,
    isSynthetic,
    syntheticType: isSynthetic ? String(els.sampleEditSyntheticType?.value || "AI生成/二创") : "",
    featureTags: nextSampleFeatureTagsForSynthetic(sample, isSynthetic)
  };
  const payload = await api("/api/approved-images/labels", { method: "PATCH", body: JSON.stringify(body) });
  showToast("样本标签已更新");
  closeSampleLabelEditor();
  await loadUnifiedSamples();
  await loadPoisonDataset();
  renderDataExportSummary();
  return payload;
}

function renderSampleLibraryTexts(items) {
  if (!els.sampleLibraryTextGrid) return;
  if (!items.length) {
    els.sampleLibraryTextGrid.innerHTML = `<p class="empty">暂无匹配的已入库短文本样本</p>`;
    return;
  }
  els.sampleLibraryTextGrid.innerHTML = items.map((item) => {
    const labels = sampleLibraryLabels(item);
    return `
      <article class="sample-library-card text-sample-card">
        <div class="sample-library-card-body">
          <strong>${escapeHtml(item.text || item.normalizedText || "短文本样本")}</strong>
          <div class="sample-library-tags">${labels.slice(0, 4).map((label) => `<span>${escapeHtml(label)}</span>`).join("") || "<span>未标注</span>"}</div>
          <div class="sample-library-meta"><span>类型：短文本 / ${escapeHtml(item.textType || "其他")}</span><span>来源：${escapeHtml(item.source || "-")}</span><span>主题包：${escapeHtml(item.themePackageLabel || item.themePackageId || "-")}</span><span>入库：${escapeHtml(formatDate(item.approvedAt))}</span></div>
          <input readonly value="${escapeHtml(item.normalizedText || item.text || "")}" aria-label="短文本样本内容">
        </div>
        <button class="button secondary compact" type="button" data-copy-text-sample="${escapeHtml(item.id)}">复制文本</button>
        <button class="button secondary compact" type="button" data-edit-unified-text-sample-label="${escapeHtml(item.id)}">编辑标签</button>
      </article>
    `;
  }).join("");
}

function labelTaxonomyRows() {
  const rows = new Map();
  const ensureRow = (primary, secondary, tertiary) => {
    const key = [primary || "未填", secondary || "未填", tertiary || "未填"].join("\u0001");
    if (!rows.has(key)) {
      rows.set(key, { primaryLabel: primary || "未填", secondaryLabel: secondary || "未填", tertiaryLabel: tertiary || "未填", sampleCount: 0, boundPackages: new Set() });
    }
    return rows.get(key);
  };
  const addPackage = (pack = {}) => {
    const group = state.labelGroups.find((item) => item.id === pack.defaultLabelGroupId);
    if (!group) return;
    const primary = group.primaryLabel || "未填";
    const secondary = group.secondaryLabel || "未填";
    const tertiaryLabels = Array.isArray(group.tertiaryLabels) && group.tertiaryLabels.length ? group.tertiaryLabels : ["未填"];
    tertiaryLabels.forEach((tertiary) => ensureRow(primary, secondary, tertiary).boundPackages.add(pack.label || pack.id || "未命名主题包"));
  };
  const addSample = (sample = {}) => {
    const primary = sampleLibraryPrimaryLabel(sample) || "未填";
    const secondary = sampleLibrarySecondaryLabel(sample) || "未填";
    const tertiaryLabels = sampleLibraryTertiaryLabels(sample);
    (tertiaryLabels.length ? tertiaryLabels : ["未填"]).forEach((tertiary) => {
      const row = ensureRow(primary, secondary, tertiary);
      row.sampleCount += 1;
    });
  };
  (state.labelGroups || []).forEach((group) => {
    const tertiaryLabels = group.tertiaryLabels?.length ? group.tertiaryLabels : ["未填"];
    tertiaryLabels.forEach((tertiary) => ensureRow(group.primaryLabel, group.secondaryLabel, tertiary));
  });
  (state.themePackages || []).forEach(addPackage);
  (state.approvedImages || []).forEach(addSample);
  (state.textSamples || []).filter((sample) => sample.reviewStatus === "approved").forEach(addSample);
  return [...rows.values()]
    .map((row) => ({ ...row, boundPackages: [...row.boundPackages].sort() }))
    .sort((a, b) => b.sampleCount - a.sampleCount || a.primaryLabel.localeCompare(b.primaryLabel, "zh-Hans-CN") || a.secondaryLabel.localeCompare(b.secondaryLabel, "zh-Hans-CN") || a.tertiaryLabel.localeCompare(b.tertiaryLabel, "zh-Hans-CN"));
}

function renderLabelTaxonomy() {
  if (!els.labelTaxonomyList) return;
  const rows = labelTaxonomyRows();
  const sampleTotal = rows.reduce((sum, row) => sum + row.sampleCount, 0);
  if (els.labelTaxonomySummary) {
    els.labelTaxonomySummary.innerHTML = `<strong>${escapeHtml(rows.length)}</strong><span>标签组合 · 样本计数 ${escapeHtml(sampleTotal)} · 绑定主题包 ${escapeHtml(new Set(rows.flatMap((row) => row.boundPackages)).size)} 个</span>`;
  }
  els.labelTaxonomyList.innerHTML = rows.length ? rows.map((row) => `
    <tr>
      <td>${escapeHtml(row.primaryLabel)}</td>
      <td>${escapeHtml(row.secondaryLabel)}</td>
      <td>${escapeHtml(row.tertiaryLabel)}</td>
      <td>${escapeHtml(row.sampleCount)}</td>
      <td>${escapeHtml(row.boundPackages.join("、") || "未绑定主题包")}</td>
      <td><button class="button secondary compact" type="button" data-edit-label-path="${escapeHtml([row.primaryLabel, row.secondaryLabel, row.tertiaryLabel].join("\u0001"))}">编辑标签组</button></td>
    </tr>
  `).join("") : `<tr><td colspan="6">暂无标签数据</td></tr>`;
  els.labelTaxonomyList.querySelectorAll("[data-edit-label-path]").forEach((button) => button.addEventListener("click", () => {
    const [primary, secondary, tertiary] = button.dataset.editLabelPath.split("\u0001");
    const group = state.labelGroups.find((item) => item.primaryLabel === primary && item.secondaryLabel === secondary && item.tertiaryLabels?.includes(tertiary));
    if (group) openLabelGroupEditor(group);
  }));
}

function renderSampleLibrary() {
  renderUnifiedSampleLibrary();
}

async function copyVisibleSampleUrls() {
  const urls = filteredSampleLibraryImages().map(sampleLibraryUrl).filter(Boolean);
  if (!urls.length) {
    showToast("暂无可复制的样本 URL");
    return;
  }
  await navigator.clipboard.writeText(urls.join("\n"));
  showToast(`已复制 ${urls.length} 条样本 URL`);
}

function historicalStatusText(status) {
  return {
    pending_label: "待补标",
    legacy_domain: "旧域名待迁移/补标",
    external_url: "外部URL待确认",
    invalid_localhost: "localhost无效",
    invalid_url: "无效URL",
    duplicate_current: "当前库重复"
  }[status] || status || "未知";
}

function renderHistoricalImportPreview(payload = state.historicalImportPreview) {
  renderUnifiedStats();
  renderUrlPrecheck(payload);
  if (!els.historicalImportSummary || !els.historicalImportList) return;
  if (!payload) {
    els.historicalImportSummary.textContent = "尚未扫描历史导出文件";
    els.historicalImportList.innerHTML = "";
    return;
  }
  const statusCounts = payload.statusCounts || {};
  const hostCounts = payload.hostCounts || {};
  els.historicalImportSummary.innerHTML = `
    <strong>${escapeHtml(payload.totalUniqueUrls || 0)}</strong>
    <span>历史唯一 URL · 文件 ${escapeHtml(payload.fileCount || 0)} 个 · 待补标 ${escapeHtml(payload.needsLabelCount || 0)} · 无效 ${escapeHtml(payload.invalidCount || 0)} · 当前重复 ${escapeHtml(payload.duplicateCurrentCount || 0)}</span>
    <small>${escapeHtml(Object.entries(hostCounts).map(([host, count]) => `${host}: ${count}`).join(" / ") || "无历史 URL")}</small>
  `;
  const records = Array.isArray(payload.records) ? payload.records : [];
  if (!records.length) {
    els.historicalImportList.innerHTML = `<p class="empty">没有扫描到历史 URL</p>`;
    return;
  }
  const displayLimit = Math.min(500, Math.max(1, Number(els.historicalImportLimitInput?.value || 50)));
  const selectedRecords = records.filter((record) => state.selectedHistoricalUrls?.has(record.url));
  const remainingRecords = records.filter((record) => !state.selectedHistoricalUrls?.has(record.url));
  const visibleRecords = [
    ...selectedRecords,
    ...remainingRecords.slice(0, Math.max(0, displayLimit - selectedRecords.length))
  ];
  els.historicalImportList.innerHTML = visibleRecords.map((record) => `
    <div class="historical-import-row ${escapeHtml(record.status || "")}">
        <label class="historical-import-checkbox" style="margin-right: 8px; display: flex; align-items: center; cursor: pointer;"><input type="checkbox" class="historical-url-checkbox" value="${escapeHtml(record.url)}" ${state.selectedHistoricalUrls?.has(record.url) ? "checked" : ""}></label>
      <button class="upload-preview-link" type="button" data-preview-url="${escapeHtml(record.url)}" title="点击放大预览" style="background:none; border:none; padding:0; cursor:pointer;"><img class="upload-thumb" src="${escapeHtml(record.url)}" alt="历史图片预览" loading="lazy" style="width: 48px; height: 48px; object-fit: cover; border-radius: 4px; margin-right: 12px; float: left;"></button>
      <div style="overflow: hidden;">
        <strong>${escapeHtml(historicalStatusText(record.status))}</strong>
        <span>${escapeHtml(record.host || "")}</span>
      </div>
      <input readonly value="${escapeHtml(record.url)}" aria-label="历史 URL">
      <small>${escapeHtml((record.sourceFiles || []).slice(0, 2).join("，"))}${(record.sourceFiles || []).length > 2 ? " …" : ""}</small>
    </div>
  `).join("") + (records.length > visibleRecords.length
    ? `<p class="empty">已优先展示已选 ${escapeHtml(selectedRecords.length)} 条；当前显示 ${escapeHtml(visibleRecords.length)} / ${escapeHtml(records.length)} 条，可调整单次数量查看更多。</p>`
    : "");
}

async function runUrlPrecheck() {
  const text = String(els.urlPrecheckInput?.value || "").trim();
  if (!text) { showToast("请先粘贴 URL 列表"); return; }
  const payload = await api("/api/url-precheck", { method: "POST", body: JSON.stringify({ text }) });
  state.urlPrecheckResults = Array.isArray(payload.results) ? payload.results : [];
  renderUrlPrecheckResults(payload);
}

function renderUrlPrecheckResults(payload = {}) {
  if (!els.urlPrecheckResultList) return;
  const results = Array.isArray(payload.results) ? payload.results : state.urlPrecheckResults;
  const summary = payload.summary || { total: results.length, pass: results.filter((item) => item.exportable).length, fail: results.filter((item) => !item.exportable).length };
  if (els.urlPrecheckSummary) {
    els.urlPrecheckSummary.innerHTML = `<strong>${escapeHtml(summary.pass || 0)}</strong><span>通过 / ${escapeHtml(summary.total || 0)} 总数 · 失败 ${escapeHtml(summary.fail || 0)}；只允许通过项进入导出</span>`;
  }
  els.urlPrecheckResultList.innerHTML = results.length ? results.map((item) => `
    <div class="url-precheck-result-row ${item.exportable ? "pass" : "fail"}">
      <strong>${item.exportable ? "可导出" : "不可导出"}</strong>
      <input readonly value="${escapeHtml(item.url || "")}" aria-label="预检 URL">
      <small>${escapeHtml((item.failReasons || []).join("；") || "全部检查通过")}</small>
    </div>
  `).join("") : `<p class="empty">暂无预检结果</p>`;
}

function renderUrlPrecheck(payload = state.historicalImportPreview) {
  if (!els.urlPrecheckSummary || !els.urlPrecheckList) return;
  if (!payload) {
    els.urlPrecheckSummary.textContent = "尚未扫描历史导出文件";
    els.urlPrecheckList.innerHTML = `<p class="empty">点击“扫描历史导出”后查看待预检 URL。</p>`;
    return;
  }
  const records = (Array.isArray(payload.records) ? payload.records : [])
    .filter((record) => record.status !== "duplicate_current")
    .slice(0, 30);
  els.urlPrecheckSummary.innerHTML = `
    <strong>${escapeHtml(payload.needsLabelCount || 0)}</strong>
    <span>待预检/补标 URL · 无效 ${escapeHtml(payload.invalidCount || 0)} · 当前重复 ${escapeHtml(payload.duplicateCurrentCount || 0)}</span>
  `;
  els.urlPrecheckList.innerHTML = records.length
    ? records.map((record) => `
      <div class="historical-import-row ${escapeHtml(record.status || "")}">
        <label class="historical-import-checkbox" style="margin-right: 8px; display: flex; align-items: center; cursor: pointer;"><input type="checkbox" class="historical-url-checkbox" value="${escapeHtml(record.url)}" ${state.selectedHistoricalUrls?.has(record.url) ? "checked" : ""}></label>
        <button class="upload-preview-link" type="button" data-preview-url="${escapeHtml(record.url)}" title="点击放大预览" style="background:none; border:none; padding:0; cursor:pointer;"><img class="upload-thumb" src="${escapeHtml(record.url)}" alt="历史图片预览" loading="lazy" style="width: 48px; height: 48px; object-fit: cover; border-radius: 4px; margin-right: 12px; float: left;"></button>
        <div style="overflow: hidden;"><strong>${escapeHtml(historicalStatusText(record.status))}</strong><span>${escapeHtml(record.host || "")}</span></div>
        <input readonly value="${escapeHtml(record.url)}" aria-label="URL 预检记录">
        <small>${escapeHtml((record.sourceFiles || []).slice(0, 2).join("，"))}</small>
      </div>
    `).join("")
    : `<p class="empty">暂无待预检 URL</p>`;
}

async function loadHistoricalImportPreview() {
  const payload = await api("/api/historical-url-imports/preview");
  state.historicalImportPreview = payload;
  renderHistoricalImportPreview(payload);
  showToast(`历史导出扫描完成：${payload.totalUniqueUrls || 0} 条唯一 URL，${payload.needsLabelCount || 0} 条待补标`);
}

async function ingestHistoricalUrlsWithTheme(event) {
  const activeSelect = Array.from(els.historicalImportLabelGroups).find(el => el.value) || els.historicalImportLabelGroup;
  const labelGroupId = String(activeSelect?.value || "").trim();
  if (!labelGroupId) {
    showToast("请先选择标签组，历史URL必须带一/二/三级标签入库");
    return;
  }
  const group = state.labelGroups.find((item) => item.id === labelGroupId);
  if (!group?.primaryLabel || !group?.secondaryLabel || !group?.tertiaryLabels?.length) {
    showToast("所选标签组缺少一级/二级/三级标签，不能入库");
    return;
  }
  const limit = Math.min(500, Math.max(1, Number(els.historicalImportLimitInput?.value || 50)));
  const isFromPrecheck = event?.target?.closest("#module-url-precheck");
  const status = isFromPrecheck ? "pending_label" : String(els.historicalImportStatusFilter?.value || "pending_label");
  const selectedUrls = state.selectedHistoricalUrls ? [...state.selectedHistoricalUrls] : [];

  const targetCountText = selectedUrls.length > 0 ? `勾选的 ${selectedUrls.length} 条` : `前 ${limit} 条`;
  if (!window.confirm(`确认将${targetCountText}「${historicalStatusText(status)}」历史URL按标签组「${group.name || group.id}」补标并入库？`)) return;
  setBusy(true, "历史URL补标入库中");
  try {
    const payload = await api("/api/historical-url-imports/ingest", {
      method: "POST",
      body: JSON.stringify({
        labelGroupId,
        selectedUrls,
        status,
        limit,
        title: `历史URL补标入库：${group.name || group.id}`
      })
    });
    showToast(`历史URL已补标入库 ${payload.ingestedCount || 0} 条`);
    await loadTasks(payload.task?.id);
    await loadPoisonDataset();
    if(state.selectedHistoricalUrls) state.selectedHistoricalUrls.clear();
    const buttons = document.querySelectorAll(".historicalImportIngestButton");
    buttons.forEach(btn => btn.textContent = "补标并入库");
    await loadHistoricalImportPreview();
  } finally {
    setBusy(false);
  }
}

async function loadSourceMatrix() {
  const url = new URL("/api/source-matrix", window.location.origin);
  const taskId = currentDatasetTaskId();
  if (taskId) url.searchParams.set("taskId", taskId);
  if (state.candidateThemePackageFilter !== "all") url.searchParams.set("themePackage", state.candidateThemePackageFilter);
  const payload = await api(`${url.pathname}${url.search}`);
  state.sourceMatrix = payload;
  renderSourceMatrix(payload);
}

function renderSourceMatrix(matrix = {}) {
  const rows = Array.isArray(matrix.sources) ? matrix.sources : [];
  const total = matrix.total || {};
  renderUnifiedStats();
  if (els.sourceMatrixSummary) {
    els.sourceMatrixSummary.textContent = `${Number(total.candidateCount || 0)} 条候选 · ${Number(total.exportableCount || 0)} 条可导出`;
  }
  if (!els.sourceMatrixBody) return;
  if (!rows.length) {
    els.sourceMatrixBody.innerHTML = `<tr><td colspan="8">暂无来源数据</td></tr>`;
    return;
  }
  els.sourceMatrixBody.innerHTML = rows
    .map((row) => `
      <tr>
        <td><strong>${escapeHtml(row.label || sourceText[row.source] || row.source || "未知来源")}</strong><small>${escapeHtml(row.source || "unknown")}</small></td>
        <td>${escapeHtml(row.candidateCount || 0)}</td>
        <td>${escapeHtml(row.readyCount || 0)}</td>
        <td>${escapeHtml(row.approvedCount || 0)}</td>
        <td>${escapeHtml(row.exportableCount || 0)}</td>
        <td>${escapeHtml(row.accessibleCount || 0)}</td>
        <td>${escapeHtml(formatPercent(row.passRate))}</td>
        <td>${escapeHtml((row.providers || []).join("，") || "-")}</td>
      </tr>
    `)
    .join("");
}

function renderPoisonDataset(dataset = {}) {
  const count = Number(dataset.count || 0);
  const stats = renderUnifiedStats();
  const packageLabel = state.candidateThemePackageFilter === "all" ? "全部主题包" : themePackageText[state.candidateThemePackageFilter] || state.candidateThemePackageFilter;
  const scopeLabel = currentDatasetTaskId() ? `当前任务数据集：${state.currentTask?.title || state.currentTask?.id}` : "全局数据集";
  if (els.poisonDatasetCount) {
    els.poisonDatasetCount.textContent = `${stats.approvedSampleCount} 条 URL`;
  }
  if (els.poisonDatasetSummary) {
    els.poisonDatasetSummary.innerHTML = `
      <strong>${escapeHtml(count)}</strong>
      <span>${escapeHtml(scopeLabel)} · ${escapeHtml(packageLabel)} · 已入库黑样本 URL</span>
    `;
  }

  const links = [
    [els.poisonTxtLink, "txt"],
    [els.poisonCsvLink, "csv"],
    [els.poisonXlsxLink, "xlsx"],
    [els.poisonJsonlLink, "jsonl"],
    [els.poisonJsonLink, "json"]
  ];
  links.forEach(([link, format]) => {
    if (!link) return;
    link.href = poisonDatasetUrl(format, true);
    link.setAttribute("aria-disabled", count ? "false" : "true");
  });
  if (els.poisonLabelOnlyCsvLink) {
    els.poisonLabelOnlyCsvLink.href = poisonDatasetUrl("csv", true, "label_only");
    els.poisonLabelOnlyCsvLink.setAttribute("aria-disabled", count ? "false" : "true");
  }

  if (els.poisonApiEndpoint) {
    els.poisonApiEndpoint.textContent = poisonDatasetUrl("json", false);
  }
  renderDataExportSummary(dataset);
  renderDataExportHistory();
}

function dataExportImageRecords() {
  return Array.isArray(state.poisonDataset?.records) ? state.poisonDataset.records : [];
}

function dataExportTextRecords() {
  return filteredTextSamples();
}

function dataExportExcludedImageAssets() {
  return (state.imageAssets || []).filter((asset) => asset.assetStatus === "approved" && asset.exportable !== true);
}

function renderDataExportSummary(dataset = state.poisonDataset || {}) {
  const records = Array.isArray(dataset.records) ? dataset.records : [];
  const approvedTotal = (state.approvedImages || []).length;
  const textRecords = dataExportTextRecords();
  const passed = records.filter((record) => record.exportable === true || record.url).length;
  const excluded = Math.max(0, approvedTotal - passed) || dataExportExcludedImageAssets().length;
  const schema = "url/text, review_result, primary_label, secondary_label, tertiary_labels";
  if (els.dataExportSummary) {
    els.dataExportSummary.innerHTML = `
      <span><b>图片总数</b>${escapeHtml(approvedTotal)}</span>
      <span><b>通过 URL 数</b>${escapeHtml(passed)}</span>
      <span><b>短文本数</b>${escapeHtml(textRecords.length)}</span>
      <span><b>被排除 URL 数</b>${escapeHtml(excluded)}</span>
      <span><b>字段 schema</b>${escapeHtml(schema)}</span>
    `;
  }
  const links = [
    [els.dataExportImageTxtLink, "txt"],
    [els.dataExportImageCsvLink, "csv"],
    [els.dataExportImageJsonLink, "json"],
    [els.dataExportImageXlsxLink, "xlsx"]
  ];
  links.forEach(([link, format]) => {
    if (!link) return;
    link.href = poisonDatasetUrl(format, true, format === "csv" ? "label_only" : "full");
    link.setAttribute("aria-disabled", passed ? "false" : "true");
  });
  const textLinks = [
    [els.dataExportTextCsvLink, "csv"],
    [els.dataExportTextJsonLink, "json"]
  ];
  textLinks.forEach(([link, format]) => {
    if (!link) return;
    link.href = textSampleExportUrl(format, true);
    link.setAttribute("aria-disabled", textRecords.length ? "false" : "true");
  });
  if (els.shortTextExportCount) els.shortTextExportCount.textContent = String(textRecords.length);
  if (els.dataExportTextExcludedList) {
    els.dataExportTextExcludedList.innerHTML = textRecords.length
      ? `<p class="empty">短文本导出不走 URL 预检；仅 approved 样本库记录可导出。</p>`
      : `<p class="empty">暂无可导出的 approved 短文本样本。</p>`;
  }
  if (els.dataExportImageExcludedList) {
    const excludedAssets = dataExportExcludedImageAssets().slice(0, 20);
    els.dataExportImageExcludedList.innerHTML = excludedAssets.length
      ? excludedAssets.map((asset) => `<div class="data-export-excluded-row"><strong>排除</strong><input readonly value="${escapeHtml(asset.url || "")}"><small>${escapeHtml((asset.failReasons || []).join("；") || asset.precheckStatus || "URL 预检失败")}</small></div>`).join("")
      : `<p class="empty">当前没有可见的 URL 预检失败 approved 图片。</p>`;
  }
}

function recordDataExportHistory(type = "image", count = dataExportImageRecords().length) {
  const item = { id: `export_${Date.now()}`, time: new Date().toLocaleString(), type, count, operator: "local", url: type === "text" ? textSampleExportUrl("csv", true) : poisonDatasetUrl("csv", true, "label_only") };
  state.dataExportHistory = [item, ...(state.dataExportHistory || [])].slice(0, 30);
  localStorage.setItem("dataExportHistory", JSON.stringify(state.dataExportHistory));
  renderDataExportHistory();
}

function renderDataExportHistory() {
  if (!els.dataExportHistory) return;
  const items = state.dataExportHistory || [];
  els.dataExportHistory.innerHTML = items.length ? items.map((item) => `
    <div class="data-export-history-row">
      <strong>${escapeHtml(item.time)}</strong>
      <span>${escapeHtml(item.type === "text" ? "短文本样本" : "图片样本")} · ${escapeHtml(item.count)} 条 · 操作者 ${escapeHtml(item.operator || "local")}</span>
      <a class="button secondary compact" href="${escapeHtml(item.url || "#")}" target="_blank" rel="noreferrer">下载</button>
      <button class="button secondary compact" type="button" data-copy-export-url="${escapeHtml(item.url || "")}">复制入口</button>
    </div>
  `).join("") : `<p class="empty">暂无历史导出记录</p>`;
}

async function copyDataExportImageUrls() {
  const urls = dataExportImageRecords().map((record) => record.url).filter(Boolean);
  if (!urls.length) { showToast("暂无可复制的通过预检 URL"); return; }
  await navigator.clipboard.writeText(urls.join("\n"));
  recordDataExportHistory("image", urls.length);
  showToast(`已复制 ${urls.length} 条图片样本 URL`);
}

async function copyDataExportTextSamples() {
  const texts = dataExportTextRecords().map((record) => record.text || record.normalizedText).filter(Boolean);
  if (!texts.length) { showToast("暂无可复制的 approved 短文本样本"); return; }
  await navigator.clipboard.writeText(texts.join("\n"));
  recordDataExportHistory("text", texts.length);
  showToast(`已复制 ${texts.length} 条短文本样本`);
}

function renderUploads(uploads) {
  const imageUploads = uploads.filter(isImageUpload);
  renderRemixUploadOptions(imageUploads);
  if (!els.uploadList) return;
  if (!imageUploads.length) {
    els.uploadList.innerHTML = `<p class="empty">暂无可用图片文件</p>`;
    return;
  }

  els.uploadList.innerHTML = imageUploads
    .slice(0, 8)
    .map((item) => `
      <div class="upload-row">
        <a class="upload-preview-link" href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer" title="打开原图">
          <img class="upload-thumb" src="${escapeHtml(item.url)}" alt="${escapeHtml(item.originalName || item.storedName || "上传图片")}" loading="lazy">
        </button>
        <a class="upload-meta" href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">
          <strong>${escapeHtml(item.originalName || item.storedName || "upload")}</strong>
          <span>${escapeHtml(formatUploadSize(item.bytes))} · ${escapeHtml(item.createdAt || "")}</span>
        </button>
        <button type="button" class="upload-delete-button" data-delete-upload="${escapeHtml(item.id)}" title="删除这个上传文件">删除</button>
      </div>
    `)
    .join("");
}

async function deleteUpload(uploadId) {
  if (!uploadId) return;
  const upload = (state.remoteState?.uploads || []).find((item) => item.id === uploadId);
  const name = upload?.originalName || upload?.storedName || uploadId;
  if (!window.confirm(`确认删除上传文件「${name}」？只会从上传列表和本地 uploads 目录移除，不会删除已经入库的样本记录。`)) return;
  await fetch(`/api/uploads/${encodeURIComponent(uploadId)}`, { method: "DELETE" }).then(async (response) => {
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `删除失败：${response.status}`);
    state.remoteState = payload.state || state.remoteState;
  });
  renderUploads(state.remoteState?.uploads || []);
  showToast("上传文件已删除");
}

async function createTask() {
  if (!assertRequirementValid()) return null;
  setBusy(true);
  try {
    const requirement = readRequirementForm();
    const payload = await api("/api/tasks", {
      method: "POST",
      body: JSON.stringify({ requirement })
    });
    showToast("任务已创建");
    setFormDirty(false);
    await loadTasks(payload.task.id);
  } finally {
    setBusy(false);
  }
}

async function saveCurrentTask() {
  if (!assertRequirementValid()) return;
  if (!state.currentTask) {
    await createTask();
    return;
  }

  setBusy(true);
  try {
    const requirement = readRequirementForm();
    const payload = await api(`/api/tasks/${encodeURIComponent(state.currentTask.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ requirement })
    });
    state.currentTask = payload.task;
    setFormDirty(false);
    showToast("需求已保存");
    await loadTasks(payload.task.id);
  } finally {
    setBusy(false);
  }
}

async function runCurrentTask() {
  if (!assertRequirementValid()) return;
  if (!state.currentTask) {
    await createTask();
    if (!state.currentTask) return;
  }

  setBusy(true, "运行中");
  try {
    await saveCurrentTask();
    setBusy(true, "运行中");
    resetCandidateWorkspace();
    els.candidateGrid.innerHTML = `<p class="empty">正在生成候选样本，请稍候…</p>`;
    const payload = await api(`/api/tasks/${encodeURIComponent(state.currentTask.id)}/run`, {
      method: "POST",
      body: JSON.stringify({})
    });
    const settledTask = await pollTaskUntilRunSettles(payload.task.id, payload.task);
    const latestPayload = await api(`/api/tasks/${encodeURIComponent(settledTask.id)}`);
    state.currentTask = latestPayload.task || settledTask;
    resetCandidateWorkspace();
    renderCurrentTask();
    showToast(state.currentTask.status === "pending_review" ? "流程已完成，等待标注" : "流程已完成，请查看需处理原因");
    await loadTasks(state.currentTask.id);
    await loadPoisonDataset();
    await loadSourceMatrix();
  } finally {
    setBusy(false);
  }
}

async function deleteTask(taskId) {
  const task = state.tasks.find((item) => item.id === taskId) || (state.currentTask?.id === taskId ? state.currentTask : null);
  if (!task || !confirmDeleteTask(task)) return;
  setBusy(true, "删除中");
  try {
    await api(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: "DELETE"
    });
    if (state.currentTask?.id === taskId) {
      state.currentTask = null;
      state.selectedCandidateIds.clear();
      setFormDirty(false);
    }
    showToast("任务已删除");
    await loadTasks();
    await loadPoisonDataset();
    await loadSourceMatrix();
  } finally {
    setBusy(false);
  }
}

async function reviewCandidate(candidateId, reviewStatus, options = {}) {
  return reviewCandidates([candidateId], reviewStatus, options);
}

function reviewActionLabel(reviewStatus) {
  return reviewStatus === "approved" ? "入库" : "忽略";
}

function normalizeReviewStatusForApi(reviewStatus) {
  return reviewStatus === "ignored" ? "rejected" : reviewStatus;
}

function renderReviewInProgress(candidateIds, reviewStatus) {
  if (!state.currentTask?.candidates?.length) return;
  const idSet = new Set(candidateIds);
  state.currentTask.candidates = state.currentTask.candidates.map((candidate) => {
    if (!idSet.has(candidate.id)) return candidate;
    return {
      ...candidate,
      reviewStatus,
      accessMode: reviewStatus === "approved" ? candidate.accessMode : "rejected"
    };
  });
  candidateIds.forEach((id) => state.selectedCandidateIds.delete(id));
  renderCurrentTask();
}

async function refreshDerivedReviewStats() {
  const results = await Promise.allSettled([loadPoisonDataset(), loadSourceMatrix()]);
  const rejected = results.find((result) => result.status === "rejected");
  if (rejected) throw rejected.reason;
}

async function reviewCandidates(candidateIds, reviewStatus, options = {}) {
  if (!state.currentTask || !candidateIds.length) return;
  const readyIds = candidateIds.filter((id) => {
    const candidate = state.currentTask?.candidates?.find((item) => item.id === id);
    return candidate?.pipelineStatus === "ready";
  });
  if (!readyIds.length) return;
  const actionLabel = reviewActionLabel(reviewStatus);
  const previousTask = structuredClone(state.currentTask);
  setBusy(true, `${actionLabel}中`);
  try {
    const previousStatuses = readyIds.map((id) => {
      const candidate = state.currentTask.candidates.find((item) => item.id === id);
      return { id, reviewStatus: candidate?.reviewStatus || "pending" };
    });
    renderReviewInProgress(readyIds, reviewStatus);
    const apiReviewStatus = normalizeReviewStatusForApi(reviewStatus);
    const payload = await withTimeout(api(`/api/tasks/${encodeURIComponent(previousTask.id)}/review`, {
      method: "POST",
      body: JSON.stringify({ candidateIds: readyIds, reviewStatus: apiReviewStatus, labelGroupIds: options.labelGroupIds || [] })
    }), REVIEW_ACTION_TIMEOUT_MS, `${actionLabel}操作超时，请刷新后确认结果`);
    state.currentTask = payload.task;
    readyIds.forEach((id) => state.selectedCandidateIds.delete(id));
    state.lastReviewAction = {
      taskId: state.currentTask.id,
      reviewStatus,
      previousStatuses,
      candidateIds: readyIds,
      createdAt: Date.now()
    };
    renderCurrentTask();
    const count = payload.reviewedCount || readyIds.length;
    showToast(
      reviewStatus === "approved" ? `已入库 ${count} 张，并生成黑样本检测 URL` : `已忽略 ${count} 张，不会进入发布、检测或导出`,
      { label: "撤销", onClick: () => undoReviewAction().catch((error) => showToast(error.message)) }
    );
    setBusy(false);
    refreshDerivedReviewStats().catch((error) => showToast(`统计刷新失败：${error.message}`));
  } catch (error) {
    state.currentTask = previousTask;
    renderCurrentTask();
    showToast(error.message);
    throw error;
  } finally {
    setBusy(false);
  }
}

async function undoReviewAction() {
  const action = state.lastReviewAction;
  if (!action || !state.currentTask || action.taskId !== state.currentTask.id) {
    showToast("没有可撤销的复核操作");
    return;
  }
  if (Date.now() - action.createdAt > 60_000) {
    state.lastReviewAction = null;
    showToast("撤销已过期");
    return;
  }
  setBusy(true, "撤销中");
  try {
    const groups = new Map();
    action.previousStatuses.forEach(({ id, reviewStatus }) => {
      if (!groups.has(reviewStatus)) groups.set(reviewStatus, []);
      groups.get(reviewStatus).push(id);
    });
    let latestTask = null;
    for (const [reviewStatus, ids] of groups.entries()) {
      const payload = await api(`/api/tasks/${encodeURIComponent(action.taskId)}/review`, {
        method: "POST",
        body: JSON.stringify({ candidateIds: ids, reviewStatus: normalizeReviewStatusForApi(reviewStatus) })
      });
      latestTask = payload.task;
    }
    if (latestTask) state.currentTask = latestTask;
    action.candidateIds.forEach((id) => state.selectedCandidateIds.add(id));
    state.lastReviewAction = null;
    renderCurrentTask();
    await loadPoisonDataset();
    await loadSourceMatrix();
    showToast("已撤销上一次复核操作");
  } finally {
    setBusy(false);
  }
}

async function purgeApprovedCandidate(candidateId) {
  if (!state.currentTask || !candidateId) return;
  const candidate = state.currentTask.candidates?.find((item) => item.id === candidateId);
  if (!candidate || candidate.reviewStatus !== "approved") {
    showToast("只能撤回已入库样本");
    return;
  }
  const ok = window.confirm("撤回后该样本会立即从正式黑样本 URL、approved-images 和检测数据集里移除；本地会保留可恢复记录。确认撤回？");
  if (!ok) return;
  setBusy(true, "撤回中");
  try {
    const payload = await api(`/api/tasks/${encodeURIComponent(state.currentTask.id)}/purge-approved`, {
      method: "POST",
      body: JSON.stringify({ candidateId, reason: "ui-purge" })
    });
    state.currentTask = payload.task;
    state.lastPurgeAction = {
      taskId: state.currentTask.id,
      candidateId,
      createdAt: Date.now()
    };
    renderCurrentTask();
    await loadPoisonDataset();
    await loadSourceMatrix();
    showToast("已撤回：正式导出已移除该样本", { label: "恢复", onClick: () => restorePurgedCandidate(candidateId).catch((error) => showToast(error.message)) });
  } finally {
    setBusy(false);
  }
}

async function restorePurgedCandidate(candidateId) {
  if (!state.currentTask || !candidateId) return;
  setBusy(true, "恢复中");
  try {
    const payload = await api(`/api/tasks/${encodeURIComponent(state.currentTask.id)}/restore-approved`, {
      method: "POST",
      body: JSON.stringify({ candidateId })
    });
    state.currentTask = payload.task;
    state.lastPurgeAction = null;
    renderCurrentTask();
    await loadPoisonDataset();
    await loadSourceMatrix();
    showToast("已恢复：样本重新进入 approved-only 正式导出");
  } finally {
    setBusy(false);
  }
}

function taskMatchesFilters(task) {
  const query = state.taskSearch.trim().toLowerCase();
  if (state.taskStatusFilter === "attention" && !isIssueTask(task)) return false;
  if (state.taskStatusFilter !== "all" && state.taskStatusFilter !== "attention" && task.status !== state.taskStatusFilter) return false;
  if (!query) return true;
  return [task.title, task.status, task.id, task.requirement?.topic, ...(task.requirement?.keywords || [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(query);
}

function renderTaskSummary(filteredTasks) {
  if (!els.taskSummary) return;
  const total = state.tasks.length;
  const pending = state.tasks.filter((task) => task.status === "pending_review").length;
  const attention = state.tasks.filter((task) => task.status === "needs_attention" || task.status === "failed").length;
  const approved = state.tasks.reduce((sum, task) => sum + Number(task.approvedCount || 0), 0);
  els.taskSummary.innerHTML = `
    <span>显示 ${escapeHtml(filteredTasks.length)} / ${escapeHtml(total)} 个任务</span>
    <span>待标注 ${escapeHtml(pending)}</span>
    <span>需处理 ${escapeHtml(attention)}</span>
    <span>已入库 ${escapeHtml(approved)}</span>
  `;
}

function renderTaskList() {
  const filteredTasks = state.tasks.filter(taskMatchesFilters);
  els.taskCount.textContent = String(state.tasks.length);
  renderTaskSummary(filteredTasks);
  renderUnifiedStats();
  if (!filteredTasks.length) {
    els.taskList.innerHTML = `<p class="empty">没有匹配的任务</p>`;
    return;
  }

  els.taskList.innerHTML = filteredTasks
    .map((task) => {
      const active = state.currentTask?.id === task.id ? " active" : "";
      return `
        <div class="task-row-shell">
          <button class="task-row${active}" type="button" data-task-id="${escapeHtml(task.id)}">
            <strong>${escapeHtml(task.title || "未命名任务")}</strong>
            <div class="task-meta">
              ${attentionBadge(task)}
              <span>${escapeHtml(formatDate(task.updatedAt))}</span>
            </div>
            <div class="task-meta wrap">
              <span>${escapeHtml(task.candidateCount)} 候选</span>
              <span>${escapeHtml(task.approvedCount)} 通过</span>
              <span>${escapeHtml(task.failedCount)} 失败</span>
            </div>
            <div class="task-meta runtime task-runtime">
              <span>${escapeHtml(estimatedRuntimeLabel(task))}</span>
            </div>
          </button>
          <button class="task-delete-button" type="button" data-delete-task-id="${escapeHtml(task.id)}" title="删除任务" ${state.busy ? "disabled" : ""}>删除</button>
        </div>
      `;
    })
    .join("");

  els.taskList.querySelectorAll("[data-task-id]").forEach((button) => {
    button.addEventListener("click", () => loadTask(button.dataset.taskId));
  });
  els.taskList.querySelectorAll("[data-delete-task-id]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      const deleteButton = event.target.closest("[data-delete-task-id]");
      deleteTask(deleteButton.dataset.deleteTaskId).catch((error) => showToast(error.message));
    });
  });
}

function renderPipeline(task) {
  const run = task?.runs?.[0];
  renderRuntimeFacts(task);
  if (!run) {
    setRunStatus("", "未运行");
    els.pipelineSteps.innerHTML = `
      <p class="empty">创建任务后可运行流程</p>
    `;
    return;
  }

  setRunStatus(run.status);
  els.pipelineSteps.innerHTML = run.steps
    .map((step, index) => {
      const mark = step.status === "done" ? "✓" : step.status === "waiting" ? "!" : "";
      return `
        <div class="step-row ${escapeHtml(step.status)}">
          <div class="step-dot">${mark}</div>
          <div>
            <div class="step-title">${index + 1}. ${escapeHtml(step.label)}</div>
            <div class="step-detail">${escapeHtml(step.detail || statusText[step.status] || "待执行")}</div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderStats(task) {
  const candidates = task?.candidates || [];
  const ready = candidates.filter((item) => item.pipelineStatus === "ready").length;
  const modelAccepted = candidates.filter((item) => item.pipelineStatus === "ready" || item.pipelineStatus === "model_accepted").length;
  const modelRejected = candidates.filter((item) => item.pipelineStatus === "model_rejected").length;
  const pending = candidates.filter((item) => item.reviewStatus === "pending").length;
  const approved = candidates.filter((item) => item.reviewStatus === "approved").length;
  const failed = candidates.filter((item) => item.pipelineStatus === "failed").length;

  els.selectedTaskId.textContent = task?.id || "-";
  els.statsGrid.innerHTML = [
    ["可入库", ready],
    ["评分通过", modelAccepted],
    ["评分拒绝", modelRejected],
    ["待标注", pending],
    ["已入库", approved],
    ["失败", failed]
  ]
    .map(([label, value]) => `
      <div class="stat-box">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(value)}</strong>
      </div>
    `)
    .join("");
}

function renderCandidateFilterOptions(task) {
  const candidates = task?.candidates || [];
  const sourceOptions = [...new Set(candidates.map((item) => item.source).filter(Boolean))].sort();
  const pipelineOptions = [...new Set(candidates.map((item) => item.pipelineStatus).filter(Boolean))].sort();
  const themePackageOptions = [...new Set(candidates.map((item) => item.themePackage).filter(Boolean))].sort();
  if (els.candidateTaskFilter) {
    els.candidateTaskFilter.innerHTML = [`<option value="current">当前任务</option>`, ...state.tasks.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.title || item.id)}</option>`)].join("");
    els.candidateTaskFilter.value = state.currentTask?.id || "current";
  }
  if (els.candidateSourceFilter) {
    els.candidateSourceFilter.innerHTML = [`<option value="all">全部来源</option>`, ...sourceOptions.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(sourceText[value] || value)}</option>`)].join("");
    els.candidateSourceFilter.value = sourceOptions.includes(state.candidateSourceFilter) ? state.candidateSourceFilter : "all";
    state.candidateSourceFilter = els.candidateSourceFilter.value;
  }
  if (els.candidatePipelineFilter) {
    els.candidatePipelineFilter.innerHTML = [`<option value="all">全部流程状态</option>`, ...pipelineOptions.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(statusText[value] || value)}</option>`)].join("");
    els.candidatePipelineFilter.value = pipelineOptions.includes(state.candidatePipelineFilter) ? state.candidatePipelineFilter : "all";
    state.candidatePipelineFilter = els.candidatePipelineFilter.value;
  }
  if (els.candidateThemePackageFilter) {
    els.candidateThemePackageFilter.innerHTML = [`<option value="all">全部主题包</option>`, ...themePackageOptions.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(themePackageText[value] || value)}</option>`)].join("");
    els.candidateThemePackageFilter.value = themePackageOptions.includes(state.candidateThemePackageFilter) ? state.candidateThemePackageFilter : "all";
    state.candidateThemePackageFilter = els.candidateThemePackageFilter.value;
  }
}

function selectedDetailCandidate() {
  const candidates = state.currentTask?.candidates || [];
  if (state.selectedCandidateId) {
    const candidate = candidates.find((item) => item.id === state.selectedCandidateId && !hiddenFromCandidateGrid(item));
    if (candidate) return candidate;
  }
  return filteredCandidates(state.currentTask)[0] || null;
}

function candidateRecommendedLabels(candidate) {
  return [
    candidate.primaryLabel || candidate.themePackagePrimaryLabel,
    candidate.secondaryLabel || candidate.themePackageSecondaryLabel,
    ...(Array.isArray(candidate.tertiaryLabels) ? candidate.tertiaryLabels : candidate.themePackageTertiaryLabels || [])
  ].filter(Boolean);
}

function candidatePublicOrSourceUrl(candidate) {
  return candidate?.publicReadUrl || candidate?.readUrl || candidate?.signedReadUrl || candidate?.transferUrl || candidate?.originalUrl || "";
}

function candidateLabelGroupId(candidate = {}) {
  return candidate.labelGroupId || candidate.labelGroupIds?.[0] || candidate.labelSnapshot?.id || "";
}

function writeCandidateCascade(group = null) {
  if (els.candidateDetailPrimaryLabel) els.candidateDetailPrimaryLabel.value = group?.primaryLabel || "";
  if (els.candidateDetailSecondaryLabel) els.candidateDetailSecondaryLabel.value = group?.secondaryLabel || "";
  if (els.candidateDetailTertiaryLabels) els.candidateDetailTertiaryLabels.value = (group?.tertiaryLabels || []).join("，");
}

function selectAdjacentCandidate(step = 1) {
  const rows = filteredCandidates(state.currentTask);
  if (!rows.length) return;
  const index = Math.max(0, rows.findIndex((item) => item.id === state.selectedCandidateId));
  const next = rows[Math.min(rows.length - 1, Math.max(0, index + step))];
  if (next) selectCandidateForDetail(next.id);
}

async function saveCandidateLabels(candidate = selectedDetailCandidate()) {
  if (!candidate) return;
  const labelGroupId = String(els.candidateDetailLabelGroup?.value || "").trim();
  if (!labelGroupId) throw new Error("请选择标签组");
  if (candidate.reviewStatus === "approved") {
    const response = await api("/api/approved-images/labels", { method: "PATCH", body: JSON.stringify({ taskId: state.currentTask.id, candidateId: candidate.id, labelGroupIds: [labelGroupId] }) });
    state.currentTask = response.task;
    renderCurrentTask();
  }
}

function renderCandidateDetailPanel(candidate = selectedDetailCandidate()) {
  if (!els.candidateDetailPanel) return;
  const empty = els.candidateDetailPanel.querySelector(".candidate-detail-empty");
  if (!candidate) {
    if (empty) empty.hidden = false;
    if (els.candidateDetailImage) { els.candidateDetailImage.hidden = true; els.candidateDetailImage.removeAttribute("src"); }
    for (const node of [els.candidateDetailTitle, els.candidateDetailMeta, els.candidateDetailOcr, els.candidateDetailReasons]) if (node) node.innerHTML = "";
    if (els.candidateDetailSourceLink) els.candidateDetailSourceLink.hidden = true;
    for (const button of [els.candidateDetailApproveButton, els.candidateDetailIgnoreButton, els.candidateDetailNeedsReviewButton, els.candidateDetailCopyUrlButton]) if (button) button.disabled = true;
    return;
  }
  state.selectedCandidateId = candidate.id;
  if (empty) empty.hidden = true;
  const imageUrl = candidatePreviewUrl(candidate);
  if (els.candidateDetailImage) {
    els.candidateDetailImage.hidden = !imageUrl;
    if (imageUrl) els.candidateDetailImage.src = imageUrl;
    els.candidateDetailImage.alt = candidate.title || "候选大图预览";
  }
  const labels = candidateRecommendedLabels(candidate);
  const judgment = candidate.modelJudgment || {};
  const reviewJudgment = candidate.reviewJudgment || {};
  const reasons = [...(judgment.reasons || []), ...(reviewJudgment.reasons || [])].filter(Boolean);
  if (els.candidateDetailTitle) els.candidateDetailTitle.textContent = candidate.title || "候选样本";
  if (els.candidateDetailMeta) els.candidateDetailMeta.innerHTML = [
    ["来源", `${sourceText[candidate.source] || candidate.source || "-"}${candidate.provider ? ` · ${candidate.provider}` : ""}`],
    ["主题包", themePackageText[candidate.themePackage] || candidate.themePackage || "-"],
    ["推荐标签", labels.join(" / ") || "未冻结标签"],
    ["评分", judgment.score !== undefined ? `${judgment.score}/${judgment.minScore || "-"}` : "未评分"],
    ["URL状态", candidate.urlStatus || candidate.urlHttpStatus || candidate.accessMode || "待入库后生成"],
    ["样本状态", statusText[candidate.reviewStatus] || candidate.reviewStatus || "pending"]
  ].map(([label, value]) => `<span><b>${escapeHtml(label)}</b>${escapeHtml(value)}</span>`).join("");
  if (els.candidateDetailOcr) els.candidateDetailOcr.innerHTML = `<b>OCR 文本</b><p>${escapeHtml(candidate.ocrText || "暂无 OCR 文本")}</p>`;
  if (els.candidateDetailReasons) els.candidateDetailReasons.innerHTML = `<b>模型判断理由</b><ul>${(reasons.length ? reasons : ["暂无模型理由"]).map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>`;
  if (els.candidateDetailSourceLink) {
    els.candidateDetailSourceLink.hidden = !candidate.sourcePage;
    if (candidate.sourcePage) els.candidateDetailSourceLink.href = candidate.sourcePage;
  }
  const selectedGroupId = candidateLabelGroupId(candidate);
  renderLabelGroupOptions(els.candidateDetailLabelGroup, selectedGroupId, true);
  const selectedGroup = state.labelGroups.find((group) => group.id === selectedGroupId) || {
    primaryLabel: labels[0] || "", secondaryLabel: labels[1] || "", tertiaryLabels: labels.slice(2)
  };
  writeCandidateCascade(selectedGroup);
  if (els.candidateDetailHistory) els.candidateDetailHistory.innerHTML = `<p>${escapeHtml(statusText[candidate.reviewStatus] || candidate.reviewStatus || "待标注")} · ${escapeHtml(candidate.reviewedAt || candidate.updatedAt || candidate.createdAt || "暂无时间记录")}</p>`;
  const canReview = candidate.pipelineStatus === "ready";
  if (els.candidateDetailApproveButton) {
    els.candidateDetailApproveButton.disabled = !canReview;
    els.candidateDetailApproveButton.textContent = candidate.reviewStatus === "approved" ? "保存修改" : "入库";
  }
  if (els.candidateDetailSaveNextButton) els.candidateDetailSaveNextButton.disabled = !canReview;
  if (els.candidateDetailIgnoreButton) els.candidateDetailIgnoreButton.disabled = !canReview;
  if (els.candidateDetailNeedsReviewButton) els.candidateDetailNeedsReviewButton.disabled = false;
  if (els.candidateDetailCopyUrlButton) els.candidateDetailCopyUrlButton.disabled = !candidatePublicOrSourceUrl(candidate);
  const approved = candidate.reviewStatus === "approved";
  if (els.candidateDetailPreflightButton) els.candidateDetailPreflightButton.hidden = !approved;
  if (els.candidateDetailPurgeButton) els.candidateDetailPurgeButton.hidden = !approved;
  if (els.candidateDetailRestoreButton) els.candidateDetailRestoreButton.hidden = !candidate.purgedApprovedAccess;
}

function selectCandidateForDetail(candidateId) {
  state.selectedCandidateId = candidateId || "";
  renderCandidateDetailPanel();
  els.candidateGrid?.querySelectorAll(".candidate-card").forEach((card) => {
    card.classList.toggle("active-detail", card.dataset.candidateId === state.selectedCandidateId);
  });
}

function confirmBulkApprove(ids) {
  return ids.length > 0 && window.confirm(`确认将已勾选的 ${ids.length} 张候选收入样本库？只会处理已勾选且可入库的候选，不会默认全量入库。`);
}

function candidatePreflightUi(candidate = {}) {
  const formalUrl = candidate.publicReadUrl || candidate.readUrl || candidate.transferUrl || candidate.signedReadUrl || "";
  const stored = candidate.urlPreflight;
  if (!stored?.checkedAt || stored.url !== formalUrl) return { status: "pending", label: stored?.checkedAt ? "预检待重跑（URL 已变化）" : "预检待执行" };
  return stored.status === "pass" && stored.exportable === true
    ? { status: "pass", label: "预检通过 · 可导出" }
    : { status: "fail", label: "预检失败 · 不可导出" };
}

async function preflightApprovedCandidate(candidateId) {
  if (!state.currentTask?.id) return;
  const response = await api(`/api/tasks/${encodeURIComponent(state.currentTask.id)}/url-preflight`, {
    method: "POST", body: JSON.stringify({ candidateId })
  });
  state.currentTask = response.task;
  renderCandidates(state.currentTask);
  await Promise.all([loadTasks(), loadUnifiedSamples(), loadPoisonDataset()]);
  showToast(response.result?.status === "pass" ? "正式 URL 预检通过，可导出" : "正式 URL 预检失败，样本仍保留在样本库");
}

function renderCandidates(task) {
  renderCandidateFilterOptions(task);
  const candidates = task?.candidates || [];
  const filtered = filteredCandidates(task);
  renderUnifiedStats();
  const existingIds = new Set(candidates.filter((candidate) => !hiddenFromCandidateGrid(candidate)).map((candidate) => candidate.id));
  [...state.selectedCandidateIds].forEach((id) => {
    if (!existingIds.has(id)) state.selectedCandidateIds.delete(id);
  });
  updateBulkActions();
  if (els.candidateActiveFilters) {
    const chips = [];
    if (state.candidateSearch) chips.push(`搜索：${state.candidateSearch}`);
    if (state.candidateSourceFilter !== "all") chips.push(`来源：${state.candidateSourceFilter}`);
    if (state.candidateReviewStatusFilter !== "all") chips.push(`状态：${statusText[state.candidateReviewStatusFilter] || state.candidateReviewStatusFilter}`);
    if (state.candidatePipelineFilter !== "all") chips.push(`流程：${state.candidatePipelineFilter}`);
    if (state.candidateThemePackageFilter !== "all") chips.push(`主题包：${state.candidateThemePackageFilter}`);
    els.candidateActiveFilters.innerHTML = chips.map((text) => `<span class="candidate-active-filter">${escapeHtml(text)}</span>`).join("");
  }

  if (!filtered.length) {
    state.candidateRenderLimit = 0;
    if (els.candidateEmptyState) els.candidateEmptyState.hidden = false;
    els.candidateGrid.innerHTML = "";
    renderCandidateDetailPanel(null);
    return;
  }

  if (els.candidateEmptyState) els.candidateEmptyState.hidden = true;

  const renderLimit = Math.min(state.candidateRenderLimit || INITIAL_RENDER_LIMIT, filtered.length);
  state.candidateRenderLimit = renderLimit;
  const visibleCandidates = filtered.slice(0, renderLimit);
  const hiddenCandidateCount = filtered.length - renderLimit;

  els.candidateGrid.innerHTML = visibleCandidates
    .map((candidate) => {
      const imageUrl = candidatePreviewUrl(candidate);
      const checked = state.selectedCandidateIds.has(candidate.id) ? "checked" : "";
      const judgment = candidate.modelJudgment || {};
      const riskScore = candidate.riskScore ?? candidate.modelRiskScore ?? 0;
      const sourceName = candidate.source === "image_remix" ? "本地上传二创" : (sourceText[candidate.source] || candidate.source || "-");
      const stateLabel = statusText[candidate.reviewStatus] || candidate.reviewStatus || "待标注";
      const accessLabel = candidate.accessMode || candidate.urlStatus || "待生成";
      return `
        <article class="candidate-card ${checked ? "selected" : ""} ${state.selectedCandidateId === candidate.id ? "active-detail" : ""}" data-candidate-id="${escapeHtml(candidate.id)}">
          <label class="candidate-select" title="选择候选样本"><input type="checkbox" data-select-candidate="${escapeHtml(candidate.id)}" ${checked}></label>
          <button class="thumb" type="button" data-preview-candidate="${escapeHtml(candidate.id)}" ${imageUrl ? "" : "disabled"} title="点击查看大图">
            ${imageUrl ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(candidate.title || "候选样本")}" loading="lazy">` : `<span>暂无预览</span>`}
          </button>
          <div class="candidate-body">
            <strong class="candidate-title">${escapeHtml(candidate.title || "候选样本")}</strong>
            <span class="candidate-source">${escapeHtml(sourceName)}</span>
            <div class="candidate-summary-meta"><span class="candidate-state candidate-state-${escapeHtml(candidate.reviewStatus || "pending")}">${escapeHtml(stateLabel)}</span><span>评分 ${escapeHtml(judgment.score ?? "-")} · 风险 ${escapeHtml(riskScore)} · ${escapeHtml(accessLabel)}</span></div>
            <div class="candidate-card-footer">
              <button class="candidate-detail-link" type="button" data-open-candidate-detail="${escapeHtml(candidate.id)}">查看详情</button>
              <button class="candidate-more-button" type="button" data-candidate-more="${escapeHtml(candidate.id)}" aria-label="更多操作">···</button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  if (hiddenCandidateCount > 0) {
    els.candidateGrid.insertAdjacentHTML("beforeend", `
      <button class="load-more-candidates" type="button" data-load-more-candidates>
        继续显示 ${escapeHtml(Math.min(RENDER_CHUNK_SIZE, hiddenCandidateCount))} 张（剩余 ${escapeHtml(hiddenCandidateCount)} 张）
      </button>
    `);
  }

  els.candidateGrid.querySelector("[data-load-more-candidates]")?.addEventListener("click", () => {
    state.candidateRenderLimit = Math.min(filtered.length, state.candidateRenderLimit + RENDER_CHUNK_SIZE);
    renderCandidates(state.currentTask);
  });

  els.candidateGrid.querySelectorAll("[data-select-candidate]").forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) state.selectedCandidateIds.add(input.dataset.selectCandidate);
      else state.selectedCandidateIds.delete(input.dataset.selectCandidate);
      renderCandidates(state.currentTask);
    });
  });
  els.candidateGrid.querySelectorAll("[data-preview-candidate]").forEach((button) => {
    button.addEventListener("click", () => {
      const candidate = (state.currentTask?.candidates || []).find((item) => item.id === button.dataset.previewCandidate);
      selectCandidateForDetail(candidate?.id || "");
      const url = candidatePreviewUrl(candidate);
      openImagePreview(url, candidate?.title || "候选样本");
    });
  });
  els.candidateGrid.querySelectorAll("[data-open-candidate-detail], [data-candidate-more]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.openCandidateDetail || button.dataset.candidateMore;
      selectCandidateForDetail(id);
      els.candidateDetailPanel?.scrollIntoView({ block: "nearest" });
    });
  });
  els.candidateGrid.querySelectorAll("[data-candidate-id]").forEach((card) => {
    card.addEventListener("click", (event) => {
      if (event.target.closest("button,a,input,label")) return;
      selectCandidateForDetail(card.dataset.candidateId);
    });
  });
  renderCandidateDetailPanel();
}

function renderCurrentTask() {
  const task = state.currentTask;
  renderPipeline(task);
  renderStats(task);
  renderCandidates(task);
  renderRequirementAssistant();
  updateRunButtonText();
}

function bindEvents() {
  bindModuleNavigation();
  els.newTaskButton.addEventListener("click", () => createTask().catch((error) => showToast(error.message)));
  els.saveTaskButton.addEventListener("click", () => saveCurrentTask().catch((error) => showToast(error.message)));
  els.runTaskButton.addEventListener("click", () => runCurrentTask().catch((error) => showToast(error.message)));
  els.saveRemoteStateButton.addEventListener("click", () => saveRemoteState().catch((error) => showToast(error.message)));
  els.uploadFileInput.addEventListener("change", () => uploadFiles().catch((error) => showToast(error.message)));
  els.imageHostUploadButton?.addEventListener("click", () => uploadToImageHost().catch((error) => showToast(error.message)));
  els.imageHostCopyAllButton?.addEventListener("click", () => copyAllImageHostUrls().catch((error) => showToast(error.message)));
  els.imageHostUrlList?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-copy-image-host-url]");
    if (!button) return;
    copyImageHostUrl(button.dataset.copyImageHostUrl).catch((error) => showToast(error.message));
  });
  els.imageAssetRefreshButton?.addEventListener("click", () => loadImageAssets().catch((error) => showToast(error.message)));
  els.imageAssetStatusFilter?.addEventListener("change", () => {
    state.imageAssetStatusFilter = els.imageAssetStatusFilter.value;
    loadImageAssets().catch((error) => showToast(error.message));
  });
  let imageAssetSearchTimer;
  els.imageAssetSearchInput?.addEventListener("input", () => {
    state.imageAssetSearch = els.imageAssetSearchInput.value;
    clearTimeout(imageAssetSearchTimer);
    imageAssetSearchTimer = setTimeout(() => loadImageAssets().catch((error) => showToast(error.message)), SEARCH_DEBOUNCE_MS);
  });
  els.imageAssetLoadMoreButton?.addEventListener("click", () => loadMoreImageAssets().catch((error) => showToast(error.message)));
  els.imageAssetList?.addEventListener("click", (event) => {
    const copyButton = event.target.closest("[data-copy-image-host-url]");
    if (copyButton) {
      copyImageHostUrl(copyButton.dataset.copyImageHostUrl).catch((error) => showToast(error.message));
      return;
    }
    const actionButton = event.target.closest("[data-asset-action]");
    if (!actionButton) return;
    if (actionButton.dataset.assetAction === "precheck") {
      if (els.urlPrecheckInput) els.urlPrecheckInput.value = actionButton.dataset.assetUrl || "";
      switchModule("module-url-precheck");
      runUrlPrecheck().catch((error) => showToast(error.message));
    } else {
      showToast(actionButton.dataset.assetAction === "approve" ? "转 approved 将在后续接入正式对象迁移" : "撤销将通过已入库样本的撤回正式URL完成");
    }
  });
  els.refreshTextTasksButton?.addEventListener("click", () => loadTextTasks().catch((error) => showToast(error.message)));
  els.refreshTextSamplesButton?.addEventListener("click", () => loadTextSamples().catch((error) => showToast(error.message)));
  els.textSampleSearchInput?.addEventListener("input", () => { state.textSampleFilters.q = els.textSampleSearchInput.value; renderTextSampleLibrary(); });
  els.textSamplePrimaryFilter?.addEventListener("change", () => { state.textSampleFilters.primaryLabel = els.textSamplePrimaryFilter.value; renderTextSampleLibrary(); });
  els.textSampleSecondaryFilter?.addEventListener("change", () => { state.textSampleFilters.secondaryLabel = els.textSampleSecondaryFilter.value; renderTextSampleLibrary(); });
  els.textSampleTertiaryFilter?.addEventListener("change", () => { state.textSampleFilters.tertiaryLabel = els.textSampleTertiaryFilter.value; renderTextSampleLibrary(); });
  els.textSampleTypeFilter?.addEventListener("change", () => { state.textSampleFilters.textType = els.textSampleTypeFilter.value; renderTextSampleLibrary(); });
  els.textSampleThemeFilter?.addEventListener("change", () => { state.textSampleFilters.themePackageId = els.textSampleThemeFilter.value; renderTextSampleLibrary(); });
  els.textSampleSourceFilter?.addEventListener("change", () => { state.textSampleFilters.source = els.textSampleSourceFilter.value; renderTextSampleLibrary(); });
  els.textSampleList?.addEventListener("click", (event) => {
    const textButton = event.target.closest("[data-copy-text-sample]");
    if (textButton) { copyTextSampleText(textButton.dataset.copyTextSample).catch((error) => showToast(error.message)); return; }
    const idButton = event.target.closest("[data-copy-text-sample-id]");
    if (idButton) { copyTextSampleId(idButton.dataset.copyTextSampleId).catch((error) => showToast(error.message)); return; }
    const editButton = event.target.closest("[data-edit-text-sample-label]");
    if (editButton) openTextSampleLabelEditor(editButton.dataset.editTextSampleLabel);
  });
  els.textSampleEditSaveButton?.addEventListener("click", () => saveTextSampleLabelEdit().catch((error) => showToast(error.message)));
  els.textSampleEditCloseButton?.addEventListener("click", closeTextSampleLabelEditor);
  els.refreshTextCandidatesButton?.addEventListener("click", () => loadTextCandidateReviewData().catch((error) => showToast(error.message)));
  els.textCandidateTaskFilter?.addEventListener("change", () => { state.textCandidateTaskFilter = els.textCandidateTaskFilter.value; renderTextCandidates(); });
  els.textCandidateStatusFilter?.addEventListener("change", () => { state.textCandidateStatusFilter = els.textCandidateStatusFilter.value; renderTextCandidates(); });
  els.textCandidateLabelFilter?.addEventListener("change", () => { state.textCandidateLabelFilter = els.textCandidateLabelFilter.value; renderTextCandidates(); });
  els.textCandidateSearchInput?.addEventListener("input", () => { state.textCandidateSearch = els.textCandidateSearchInput.value; renderTextCandidates(); });
  els.textCandidateList?.addEventListener("change", (event) => {
    const checkbox = event.target.closest("[data-select-text-candidate]");
    if (!checkbox) return;
    if (checkbox.checked) state.selectedTextCandidateKeys.add(checkbox.value);
    else state.selectedTextCandidateKeys.delete(checkbox.value);
    renderTextCandidateBatchControls();
  });
  els.textCandidateList?.addEventListener("click", (event) => {
    const drawerButton = event.target.closest("[data-open-text-candidate-drawer]");
    if (drawerButton) {
      openTextCandidateReviewDrawer(drawerButton.dataset.textTaskId, drawerButton.dataset.textCandidateId, drawerButton);
      return;
    }
    const button = event.target.closest("[data-text-review]");
    if (!button) return;
    reviewTextCandidate(button.dataset.textTaskId, button.dataset.textCandidateId, button.dataset.textReview).catch((error) => showToast(error.message));
  });
  els.selectAllTextCandidates?.addEventListener("change", () => {
    for (const row of filteredTextCandidateRows().filter((item) => item.reviewStatus === "pending")) {
      const key = textCandidateKey(row.task?.id, row.id);
      if (els.selectAllTextCandidates.checked) state.selectedTextCandidateKeys.add(key);
      else state.selectedTextCandidateKeys.delete(key);
    }
    renderTextCandidates();
  });
  els.selectAllVisibleTextCandidates?.addEventListener("change", () => {
    for (const row of filteredTextCandidateRows().filter((item) => item.reviewStatus === "pending")) {
      const key = textCandidateKey(row.task?.id, row.id);
      if (els.selectAllVisibleTextCandidates.checked) state.selectedTextCandidateKeys.add(key);
      else state.selectedTextCandidateKeys.delete(key);
    }
    renderTextCandidates();
  });
  els.closeTextCandidateReviewDrawer?.addEventListener("click", closeTextCandidateReviewDrawer);
  els.textCandidateDrawerApproveButton?.addEventListener("click", () => {
    const row = activeTextCandidateRow();
    if (!row) return;
    closeTextCandidateReviewDrawer();
    reviewTextCandidate(row.task.id, row.id, "approve").catch((error) => showToast(error.message));
  });
  els.textCandidateDrawerIgnoreButton?.addEventListener("click", () => {
    const row = activeTextCandidateRow();
    if (!row) return;
    closeTextCandidateReviewDrawer();
    reviewTextCandidate(row.task.id, row.id, "ignore").catch((error) => showToast(error.message));
  });
  els.bulkApproveTextCandidatesButton?.addEventListener("click", () => batchReviewTextCandidates("approve").catch((error) => showToast(error.message)));
  els.bulkIgnoreTextCandidatesButton?.addEventListener("click", () => batchReviewTextCandidates("ignore").catch((error) => showToast(error.message)));
  els.createTextTaskButton?.addEventListener("click", () => createTextTask().catch((error) => showToast(error.message)));
  els.uploadTextSpreadsheetButton?.addEventListener("click", () => uploadTextSpreadsheet().catch((error) => showToast(error.message)));
  els.textTaskThemePackage?.addEventListener("change", () => {
    if (els.textTaskKeywords) els.textTaskKeywords.value = "";
    if (els.textTaskVariants) els.textTaskVariants.value = "";
    renderTextTaskThemePackageOptions(els.textTaskThemePackage.value);
  });
  let sampleSearchTimer;
  els.sampleLibrarySearchInput?.addEventListener("input", () => {
    state.sampleLibrarySearch = els.sampleLibrarySearchInput.value;
    clearTimeout(sampleSearchTimer);
    sampleSearchTimer = setTimeout(() => loadUnifiedSamples().catch((error) => showToast(error.message)), SEARCH_DEBOUNCE_MS);
  });
  els.sampleLibraryTypeFilter?.addEventListener("change", () => {
    state.sampleLibraryTypeFilter = els.sampleLibraryTypeFilter.value;
    loadUnifiedSamples().catch((error) => showToast(error.message));
  });
  els.sampleLibrarySourceFilter?.addEventListener("change", () => {
    state.sampleLibrarySourceFilter = els.sampleLibrarySourceFilter.value;
    loadUnifiedSamples().catch((error) => showToast(error.message));
  });
  els.sampleLibraryPrimaryFilter?.addEventListener("change", () => {
    state.sampleLibraryPrimaryFilter = els.sampleLibraryPrimaryFilter.value;
    loadUnifiedSamples().catch((error) => showToast(error.message));
  });
  els.sampleLibrarySecondaryFilter?.addEventListener("change", () => {
    state.sampleLibrarySecondaryFilter = els.sampleLibrarySecondaryFilter.value;
    loadUnifiedSamples().catch((error) => showToast(error.message));
  });
  els.sampleLibraryTertiaryFilter?.addEventListener("change", () => {
    state.sampleLibraryTertiaryFilter = els.sampleLibraryTertiaryFilter.value;
    loadUnifiedSamples().catch((error) => showToast(error.message));
  });
  els.sampleLibraryLabelFilter?.addEventListener("change", () => {
    state.sampleLibraryLabelFilter = els.sampleLibraryLabelFilter.value;
    loadUnifiedSamples().catch((error) => showToast(error.message));
  });
  els.sampleLibrarySyntheticFilter?.addEventListener("change", () => {
    state.sampleLibrarySyntheticFilter = els.sampleLibrarySyntheticFilter.value;
    loadUnifiedSamples().catch((error) => showToast(error.message));
  });
  els.sampleLibrarySyntheticTypeFilter?.addEventListener("change", () => {
    state.sampleLibrarySyntheticTypeFilter = els.sampleLibrarySyntheticTypeFilter.value;
    loadUnifiedSamples().catch((error) => showToast(error.message));
  });
  els.sampleLibraryCopyVisibleButton?.addEventListener("click", () => copyVisibleSampleUrls().catch((error) => showToast(error.message)));
  els.sampleLibraryImageLoadMoreButton?.addEventListener("click", () => loadMoreUnifiedSamples("image").catch((error) => showToast(error.message)));
  els.sampleLibraryTextLoadMoreButton?.addEventListener("click", () => loadMoreUnifiedSamples("text").catch((error) => showToast(error.message)));
  els.historicalImportRefreshButton?.addEventListener("click", () => loadHistoricalImportPreview().catch((error) => showToast(error.message)));
  els.historicalImportLimitInput?.addEventListener("change", () => renderHistoricalImportPreview());
  els.historicalImportLabelGroups?.forEach(select => {
    select.addEventListener("change", (e) => {
      els.historicalImportLabelGroups.forEach(other => {
        if (other !== e.target) other.value = e.target.value;
      });
    });
  });
  els.urlPrecheckRefreshButton?.addEventListener("click", () => loadHistoricalImportPreview().catch((error) => showToast(error.message)));
  const handlePreviewClick = (event) => {
    const btn = event.target.closest("[data-preview-url]");
    if (btn) {
      openImagePreview(btn.dataset.previewUrl, "历史样本预览");
      return;
    }
    const checkbox = event.target.closest(".historical-url-checkbox");
    if (checkbox) {
      if (!state.selectedHistoricalUrls) state.selectedHistoricalUrls = new Set();
      if (checkbox.checked) {
        state.selectedHistoricalUrls.add(checkbox.value);
      } else {
        state.selectedHistoricalUrls.delete(checkbox.value);
      }

      renderHistoricalImportPreview();
      const buttons = document.querySelectorAll(".historicalImportIngestButton");
      const count = state.selectedHistoricalUrls.size;
      buttons.forEach(btn => {
         btn.textContent = count > 0 ? `补标已选 (${count})` : "补标并入库";
      });
    }
  };
  els.historicalImportList?.addEventListener("click", handlePreviewClick);
  els.urlPrecheckList?.addEventListener("click", handlePreviewClick);

  document.querySelectorAll(".historicalImportSelectAllButton")?.forEach(btn => btn.addEventListener("click", () => {
    if (!state.selectedHistoricalUrls) state.selectedHistoricalUrls = new Set();
    const payloadRecords = Array.isArray(state.historicalImportPreview?.records) ? state.historicalImportPreview.records : [];
    const status = String(els.historicalImportStatusFilter?.value || "pending_label");
    const limit = Math.min(500, Math.max(1, Number(els.historicalImportLimitInput?.value || 50)));
    payloadRecords.filter((record) => record.status === status).slice(0, limit).forEach((record) => {
      state.selectedHistoricalUrls.add(record.url);
    });
    renderHistoricalImportPreview();
    const count = state.selectedHistoricalUrls.size;
    document.querySelectorAll(".historicalImportIngestButton").forEach(b => {
      b.textContent = count > 0 ? `补标已选 (${count})` : "补标并入库";
    });
  }));

  document.querySelectorAll(".historicalImportClearAllButton")?.forEach(btn => btn.addEventListener("click", () => {
    if (state.selectedHistoricalUrls) state.selectedHistoricalUrls.clear();
    renderHistoricalImportPreview();
    document.querySelectorAll(".historicalImportIngestButton").forEach(b => {
      b.textContent = "补标并入库";
    });
  }));
  els.runUrlPrecheckButton?.addEventListener("click", () => runUrlPrecheck().catch((error) => showToast(error.message)));
  els.historicalImportIngestButtons?.forEach(btn => btn.addEventListener("click", (event) => ingestHistoricalUrlsWithTheme(event).catch((error) => showToast(error.message))));
  document.addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-dashboard-action]");
    if (actionButton) {
      handleDashboardAction(actionButton.dataset.dashboardAction);
      return;
    }
    const taskButton = event.target.closest("[data-dashboard-task-id]");
    if (taskButton?.dataset.dashboardTaskId) {
      loadTask(taskButton.dataset.dashboardTaskId).then(() => switchModule("module-task-config")).catch((error) => showToast(error.message));
    }
  });

  els.manageThemePackagesButton?.addEventListener("click", () => toggleThemePackageManagement(true));
  els.newLabelGroupButton?.addEventListener("click", () => openLabelGroupEditor());
  els.saveLabelGroupButton?.addEventListener("click", () => saveLabelGroup().catch((error) => showToast(error.message)));
  els.disableLabelGroupButton?.addEventListener("click", () => disableLabelGroup().catch((error) => showToast(error.message)));
  els.closeLabelGroupEditorButton?.addEventListener("click", () => { els.labelGroupEditor.hidden = true; state.editingLabelGroupId = ""; });
  els.closeThemePackageManagementButton?.addEventListener("click", () => toggleThemePackageManagement(false));

  els.multimediaXlsxFileInput?.addEventListener("change", validateMultimediaXlsxPreflightForm);
  els.preflightMultimediaXlsxButton?.addEventListener("click", preflightMultimediaXlsx);
  els.multimediaTaskForm?.addEventListener("submit", createMultimediaTask);
  els.refreshMultimediaTasksButton?.addEventListener("click", () => loadMultimediaTasks().catch((error) => showToast(`任务刷新失败：${error.message}`)));
  els.refreshMultimediaCandidatesButton?.addEventListener("click", () => loadMultimediaCandidates().catch((error) => showToast(`候选刷新失败：${error.message}`)));
  els.multimediaTaskCategoryFilter?.addEventListener("change", (event) => {
    state.multimediaTaskCategoryFilter = event.target.value || "all";
    renderMultimediaTasks();
  });
  els.multimediaCandidateChannelFilter?.addEventListener("change", (event) => {
    state.multimediaCandidateChannelFilter = event.target.value || "all";
    renderMultimediaCandidates();
  });
  els.multimediaCandidateCategoryFilter?.addEventListener("change", (event) => {
    state.multimediaCandidateCategoryFilter = event.target.value || "all";
    renderMultimediaCandidates();
  });
  els.multimediaCandidateMediaFilter?.addEventListener("change", (event) => {
    state.multimediaCandidateMediaFilter = event.target.value || "all";
    renderMultimediaCandidates();
  });
  els.multimediaCandidateList?.addEventListener("change", (event) => {
    const id = event.target.dataset.mmSelect; if (!id) return;
    if (event.target.checked) state.selectedMultimediaCandidateIds.add(id); else state.selectedMultimediaCandidateIds.delete(id);
    const count = document.querySelector("#multimediaSelectionCount"); if (count) count.textContent = `已选 ${state.selectedMultimediaCandidateIds.size} 条`;
  });
  els.multimediaCandidateList?.addEventListener("click", (event) => {
    const annotate = event.target.closest("[data-mm-annotate]"); const ignore = event.target.closest("[data-mm-ignore]");
    if (annotate) annotateMultimediaCandidate(annotate.dataset.mmAnnotate).catch((error) => showToast(error.message));
    if (ignore) reviewMultimediaUi([ignore.dataset.mmIgnore], "ignore").catch((error) => showToast(error.message));
  });
  document.querySelector("#multimediaBatchToolbar")?.addEventListener("click", (event) => { const action = event.target.closest("[data-mm-batch]")?.dataset.mmBatch; if (action) reviewMultimediaUi([...state.selectedMultimediaCandidateIds], action).catch((error) => showToast(error.message)); });
  document.querySelector("#filterMultimediaSamplesButton")?.addEventListener("click", () => loadMultimediaSamples().catch((error) => showToast(error.message)));
  document.querySelector("#closeMultimediaAnnotation")?.addEventListener("click", () => { document.querySelector("#multimediaAnnotationModal").hidden = true; });
  document.querySelector("#multimediaAnnotationModal")?.addEventListener("click", (event) => {
    const action = event.target.closest("[data-mm-modal-action]")?.dataset.mmModalAction; if (!action) return;
    const id = document.querySelector("#multimediaAnnotationCandidateId").value;
    const correctTags = document.querySelector("#multimediaAnnotationTags").value.split(/[、,]/).map((v) => v.trim()).filter(Boolean);
    const labelGroupId = String(els.multimediaAnnotationLabelGroup?.value || "").trim();
    const primaryCategory = document.querySelector("#multimediaAnnotationCategory").value.trim();
    reviewMultimediaUi([id], action, { labelGroupId, correctTags, primaryCategory }).then(() => { document.querySelector("#multimediaAnnotationModal").hidden = true; const next = state.multimediaCandidates.find((item) => item.reviewStatus === "pending"); if (next && action !== "ignore") annotateMultimediaCandidate(next.id); }).catch((error) => showToast(error.message));
  });
  loadMultimediaSamples().catch(() => {});
  els.multimediaTaskList?.addEventListener("click", (event) => {
    const button = event.target.closest('[data-action="check-multimedia-task"]');
    if (button) checkMultimediaTask(button.dataset.taskId);
  });
  els.openHistoricalTextImportButton?.addEventListener("click", openHistoricalTextImport);
  els.closeHistoricalTextImportButton?.addEventListener("click", closeHistoricalTextImport);
  [els.historicalTextImportSourceBatch, els.historicalTextImportPrimaryLabel, els.historicalTextImportSecondaryLabel, els.historicalTextImportFiles].filter(Boolean).forEach((input) => input.addEventListener("input", () => validateHistoricalTextImportForm()));
  els.historicalTextImportFiles?.addEventListener("change", () => validateHistoricalTextImportForm());
  els.preflightHistoricalTextImportButton?.addEventListener("click", () => preflightHistoricalTextImport().catch((error) => showToast(error.message)));
  els.confirmHistoricalTextImportButton?.addEventListener("click", () => confirmHistoricalTextImport().catch((error) => showToast(error.message)));
  els.historicalTextLabelSearch?.addEventListener("input", renderHistoricalTextImportPreview);
  els.historicalTextImportGroups?.addEventListener("change", (event) => {
    const group = event.target.closest("[data-import-group]"); if (!group) return;
    state.historicalTextGroupAssignments[group.dataset.importGroup] = [...group.querySelectorAll('input[type="checkbox"]:checked')].map((input) => input.value);
    renderHistoricalTextImportPreview();
  });
  els.historicalTextImportRows?.addEventListener("change", (event) => {
    const row = event.target.closest("[data-import-row]"); if (!row) return;
    state.historicalTextRowOverrides[row.dataset.importRow] = [...row.querySelectorAll('input[type="checkbox"]:checked')].map((input) => input.value);
    renderHistoricalTextImportPreview();
  });
  els.historicalTextImportRows?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-clear-row-override]"); if (!button) return;
    const row = button.closest("[data-import-row]"); delete state.historicalTextRowOverrides[row.dataset.importRow]; renderHistoricalTextImportPreview();
  });
  els.sampleLibraryGrid?.addEventListener("click", (event) => {
    const editButton = event.target.closest("[data-edit-sample-label]");
    if (editButton) { openSampleLabelEditor(editButton.dataset.editSampleLabel); return; }
    const button = event.target.closest("[data-copy-sample-url]");
    if (!button) return;
    copyImageHostUrl(button.dataset.copySampleUrl).catch((error) => showToast(error.message));
  });
  els.sampleLibraryGrid?.addEventListener("mouseover", (event) => {
    const target = event.target.closest("[data-sample-hover-preview]");
    if (!target || target.contains(event.relatedTarget)) return;
    showSampleLibraryHoverPreview(target, event);
  });
  els.sampleLibraryGrid?.addEventListener("mousemove", (event) => {
    if (event.target.closest("[data-sample-hover-preview]")) positionSampleLibraryHoverPreview(event);
  });
  els.sampleLibraryGrid?.addEventListener("mouseout", (event) => {
    const target = event.target.closest("[data-sample-hover-preview]");
    if (!target || target.contains(event.relatedTarget)) return;
    hideSampleLibraryHoverPreview();
  });
  els.sampleLibraryTextGrid?.addEventListener("click", (event) => {
    const editButton = event.target.closest("[data-edit-unified-text-sample-label]");
    if (editButton) { openTextSampleLabelEditor(editButton.dataset.editUnifiedTextSampleLabel); return; }
    const copyButton = event.target.closest("[data-copy-text-sample]");
    if (copyButton) copyTextSampleText(copyButton.dataset.copyTextSample).catch((error) => showToast(error.message));
  });
  els.sampleEditSaveButton?.addEventListener("click", () => saveSampleLabelEdit().catch((error) => showToast(error.message)));
  els.sampleEditCloseButton?.addEventListener("click", closeSampleLabelEditor);
  els.refreshDataExportButton?.addEventListener("click", () => {
    Promise.allSettled([loadPoisonDataset(), loadTextSamples(), loadImageAssets()]).then(() => {
      renderDataExportSummary();
      showToast("导出摘要已刷新");
    });
  });
  els.dataExportCopyImageUrlsButton?.addEventListener("click", () => copyDataExportImageUrls().catch((error) => showToast(error.message)));
  els.dataExportCopyTextSamplesButton?.addEventListener("click", () => copyDataExportTextSamples().catch((error) => showToast(error.message)));
  [els.dataExportImageTxtLink, els.dataExportImageCsvLink, els.dataExportImageJsonLink, els.dataExportImageXlsxLink].forEach((link) => {
    link?.addEventListener("click", () => recordDataExportHistory("image", dataExportImageRecords().length));
  });
  [els.dataExportTextCsvLink, els.dataExportTextJsonLink].forEach((link) => {
    link?.addEventListener("click", () => recordDataExportHistory("text", dataExportTextRecords().length));
  });
  els.clearDataExportHistoryButton?.addEventListener("click", () => {
    state.dataExportHistory = [];
    localStorage.setItem("dataExportHistory", "[]");
    renderDataExportHistory();
  });
  els.dataExportHistory?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-copy-export-url]");
    if (!button) return;
    copyImageHostUrl(button.dataset.copyExportUrl).catch((error) => showToast(error.message));
  });
  els.uploadList?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-delete-upload]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    deleteUpload(button.dataset.deleteUpload).catch((error) => showToast(error.message));
  });
  els.directIngestButton?.addEventListener("click", () => directIngestCurrentInputs().catch((error) => showToast(error.message)));
  els.closeImagePreview?.addEventListener("click", closeImagePreview);
  els.imagePreviewOverlay?.addEventListener("click", (event) => {
    if (event.target === els.imagePreviewOverlay) closeImagePreview();
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeImagePreview();
  });

  els.form.addEventListener("input", () => {
    setFormDirty(true);
    renderRequirementAssistant();
  });
  els.form.addEventListener("change", (event) => {
    setFormDirty(true);
    renderRequirementAssistant();
    if (event.target?.name === "themePackage") syncRemixLabelsFromCurrentTheme(true);
  });
  els.presetActions?.addEventListener("click", (event) => {
    const editButton = event.target.closest("[data-edit-theme-package]");
    if (editButton) {
      openThemePackageEditor(editButton.dataset.editThemePackage);
      return;
    }
    const button = event.target.closest("[data-preset]");
    if (!button) return;
    applyRequirementPreset(button.dataset.preset);
    syncRemixLabelsFromCurrentTheme(true);
  });
  els.themePackageSearchInput?.addEventListener("input", () => {
    state.themePackageSearch = els.themePackageSearchInput.value;
    renderThemePackageCards();
  });
  els.newThemePackageButton?.addEventListener("click", () => openThemePackageEditor());
  els.saveAsThemePackageButton?.addEventListener("click", saveCurrentRequirementAsThemePackage);
  els.saveThemePackageButton?.addEventListener("click", () => saveThemePackageFromEditor().catch((error) => showToast(error.message)));
  els.deleteThemePackageButton?.addEventListener("click", () => deleteThemePackageFromEditor().catch((error) => showToast(error.message)));
  els.closeThemePackageEditorButton?.addEventListener("click", closeThemePackageEditor);
  window.addEventListener("beforeunload", (event) => {
    if (!state.formDirty) return;
    event.preventDefault();
    event.returnValue = "";
  });

  els.taskSearchInput?.addEventListener("input", () => {
    state.taskSearch = els.taskSearchInput.value;
    renderTaskList();
  });
  els.taskStatusFilter?.addEventListener("change", () => {
    state.taskStatusFilter = els.taskStatusFilter.value;
    renderTaskList();
  });
  els.candidateSearchInput?.addEventListener("input", () => {
    state.candidateSearch = els.candidateSearchInput.value;
    state.candidateRenderLimit = INITIAL_RENDER_LIMIT;
    renderCandidates(state.currentTask);
  });
  els.candidateSourceFilter?.addEventListener("change", () => {
    state.candidateSourceFilter = els.candidateSourceFilter.value;
    state.candidateRenderLimit = INITIAL_RENDER_LIMIT;
    renderCandidates(state.currentTask);
  });
  els.candidateTaskFilter?.addEventListener("change", () => {
    const taskId = els.candidateTaskFilter.value;
    if (taskId && taskId !== "current" && taskId !== state.currentTask?.id) {
      loadTask(taskId).catch((error) => showToast(error.message));
    }
  });
  els.candidateReviewStatusFilter?.addEventListener("change", () => {
    state.candidateReviewStatusFilter = els.candidateReviewStatusFilter.value;
    state.candidateRenderLimit = INITIAL_RENDER_LIMIT;
    renderCandidates(state.currentTask);
  });
  els.candidatePipelineFilter?.addEventListener("change", () => {
    state.candidatePipelineFilter = els.candidatePipelineFilter.value;
    state.candidateRenderLimit = INITIAL_RENDER_LIMIT;
    renderCandidates(state.currentTask);
  });
  els.candidateThemePackageFilter?.addEventListener("change", () => {
    state.candidateThemePackageFilter = els.candidateThemePackageFilter.value;
    state.candidateRenderLimit = INITIAL_RENDER_LIMIT;
    renderCandidates(state.currentTask);
    loadPoisonDataset().catch((error) => showToast(error.message));
    loadSourceMatrix().catch((error) => showToast(error.message));
  });
  els.datasetScopeRadios?.forEach((input) => {
    input.addEventListener("change", () => {
      state.datasetScope = input.value === "current" ? "current" : "global";
      loadPoisonDataset().catch((error) => showToast(error.message));
      loadSourceMatrix().catch((error) => showToast(error.message));
    });
  });
  els.candidateSortSelect?.addEventListener("change", () => {
    state.candidateSort = els.candidateSortSelect.value;
    state.candidateRenderLimit = INITIAL_RENDER_LIMIT;
    renderCandidates(state.currentTask);
  });
  els.toggleCandidateFilters?.addEventListener("click", () => {
    const collapsed = !els.candidateReviewFilters.hidden;
    els.candidateReviewFilters.hidden = collapsed;
    els.toggleCandidateFilters.setAttribute("aria-expanded", String(!collapsed));
  });
  els.resetCandidateFilters?.addEventListener("click", () => {
    resetCandidateWorkspace();
    if (els.candidateReviewStatusFilter) els.candidateReviewStatusFilter.value = "all";
    if (els.candidateSourceFilter) els.candidateSourceFilter.value = "all";
    if (els.candidatePipelineFilter) els.candidatePipelineFilter.value = "all";
    if (els.candidateThemePackageFilter) els.candidateThemePackageFilter.value = "all";
    renderCandidates(state.currentTask);
  });
  els.selectVisibleCandidates?.addEventListener("click", () => {
    selectFilteredReadyCandidates();
    renderCandidates(state.currentTask);
  });
  els.clearCandidateSelection?.addEventListener("click", () => {
    state.selectedCandidateIds.clear();
    renderCandidates(state.currentTask);
  });
  els.bulkApproveButton?.addEventListener("click", () => {
    const ids = selectedReadyCandidateIds();
    if (!ids.length || !confirmBulkApprove(ids)) return;
    reviewCandidates(ids, "approved").catch((error) => showToast(error.message));
  });
  els.bulkRejectButton?.addEventListener("click", () => {
    const ids = selectedReadyCandidateIds();
    if (!ids.length || !confirmBulkReject(ids)) return;
    reviewCandidates(ids, "ignored").catch((error) => showToast(error.message));
  });

  els.candidateDetailApproveButton?.addEventListener("click", () => {
    const candidate = selectedDetailCandidate();
    if (!candidate) return;
    const labelGroupId = String(els.candidateDetailLabelGroup?.value || "").trim();
    const action = candidate.reviewStatus === "approved" ? saveCandidateLabels(candidate) : reviewCandidate(candidate.id, "approved", { labelGroupIds: labelGroupId ? [labelGroupId] : [] });
    action.catch((error) => showToast(error.message));
  });
  els.candidateDetailSaveNextButton?.addEventListener("click", async () => {
    const candidate = selectedDetailCandidate();
    if (!candidate) return;
    try {
      if (candidate.reviewStatus === "approved") await saveCandidateLabels(candidate);
      else {
        const labelGroupId = String(els.candidateDetailLabelGroup?.value || "").trim();
        await reviewCandidate(candidate.id, "approved", { labelGroupIds: labelGroupId ? [labelGroupId] : [] });
      }
      selectAdjacentCandidate(1);
    } catch (error) { showToast(error.message); }
  });
  els.candidateDetailPrevButton?.addEventListener("click", () => selectAdjacentCandidate(-1));
  els.candidateDetailNextButton?.addEventListener("click", () => selectAdjacentCandidate(1));
  els.candidateDetailPreviewButton?.addEventListener("click", () => {
    const candidate = selectedDetailCandidate();
    openImagePreview(candidatePreviewUrl(candidate), candidate?.title || "候选样本");
  });
  els.candidateDetailLabelGroup?.addEventListener("change", () => {
    const group = state.labelGroups.find((item) => item.id === els.candidateDetailLabelGroup.value) || null;
    writeCandidateCascade(group);
  });
  els.candidateDetailPreflightButton?.addEventListener("click", () => {
    const candidate = selectedDetailCandidate(); if (candidate) preflightApprovedCandidate(candidate.id).catch((error) => showToast(error.message));
  });
  els.candidateDetailPurgeButton?.addEventListener("click", () => {
    const candidate = selectedDetailCandidate(); if (candidate) purgeApprovedCandidate(candidate.id).catch((error) => showToast(error.message));
  });
  els.candidateDetailRestoreButton?.addEventListener("click", () => {
    const candidate = selectedDetailCandidate(); if (candidate) restorePurgedCandidate(candidate.id).catch((error) => showToast(error.message));
  });
  els.candidateDetailIgnoreButton?.addEventListener("click", () => {
    const candidate = selectedDetailCandidate();
    if (!candidate) return;
    const reason = String(els.candidateRejectReason?.value || "").trim();
    if (!window.confirm(`确认忽略该候选？${reason ? `\n原因：${reason}` : ""}\n忽略后不会进入发布、检测或导出。`)) return;
    reviewCandidate(candidate.id, "ignored").catch((error) => showToast(error.message));
  });
  els.candidateDetailNeedsReviewButton?.addEventListener("click", () => {
    const candidate = selectedDetailCandidate();
    if (!candidate) return;
    candidate.reviewStatusStage = "secondary_review";
    renderCandidates(state.currentTask);
    showToast("已在当前视图标记为需复核；如需长期保存，请入库/忽略时写备注");
  });
  els.candidateDetailCopyUrlButton?.addEventListener("click", () => {
    const candidate = selectedDetailCandidate();
    const url = candidatePublicOrSourceUrl(candidate);
    if (!url) return;
    copyImageHostUrl(url).catch((error) => showToast(error.message));
  });

  els.newRemixTemplateButton?.addEventListener("click", () => {
    state.editingRemixTemplateId = "";
    writeRemixTemplateForm(null);
  });
  els.saveRemixTemplateButton?.addEventListener("click", () => {
    saveRemixTemplate().catch((error) => showToast(error.message));
  });
  els.deleteRemixTemplateButton?.addEventListener("click", () => {
    deleteRemixTemplate().catch((error) => showToast(error.message));
  });
  els.remixTemplateSelect?.addEventListener("change", () => applyRemixTemplateToTaskForm(els.remixTemplateSelect.value));
  els.createImageRemixTaskButton?.addEventListener("click", () => {
    createImageRemixTask().catch((error) => showToast(error.message));
  });

  document.querySelectorAll(".chip").forEach((button) => {
    button.addEventListener("click", () => {
      state.candidateFilter = button.dataset.filter;
      state.candidateRenderLimit = INITIAL_RENDER_LIMIT;
      document.querySelectorAll(".chip").forEach((item) => {
        const active = item === button;
        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      renderCandidates(state.currentTask);
    });
  });
}

async function init() {
  bindEvents();
  switchModule(initialModuleFromHash(), { updateHash: false, scroll: false });
  try {
    await loadLlmModels();
    await loadLabelGroups();
    await loadThemePackages();
    await loadRemixTemplates();
  } catch (error) {
    showToast(error.message);
  }
  writeRequirementForm(defaultRequirement);
  syncRemixLabelsFromCurrentTheme(true);
  setFormDirty(false);
  try {
    await loadTasks();
    await loadTextTasks();
    renderTextCandidates();
    await Promise.all([
      loadRemoteState(),
      loadGlobalSampleSummary(),
      loadMultimediaTasks({ render: state.activeModule === "module-multimedia-tasks" }),
      loadMultimediaCandidates({ render: state.activeModule === "module-multimedia-candidates" })
    ]);
    await loadHeavyModuleOnFirstEntry(state.activeModule);
    startMultiUserAutoRefresh();
    startRealtimeSync();
  } catch (error) {
    showToast(error.message);
  }
}

init();
