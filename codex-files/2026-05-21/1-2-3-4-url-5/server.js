const http = require("node:http");
const fs = require("node:fs/promises");
const { createReadStream, createWriteStream, existsSync } = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const os = require("node:os");
const { spawn, spawnSync } = require("node:child_process");
const { URL } = require("node:url");
const dns = require("node:dns/promises");
const net = require("node:net");
const https = require("node:https");

const ROOT = __dirname;
loadDotEnv(path.join(ROOT, ".env"));

const PUBLIC_DIR = path.join(ROOT, "public");
// Isolated DATA_DIR is used by tests and maintenance jobs; production keeps data/.
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
const DOWNLOAD_DIR = path.join(DATA_DIR, "downloads");
const STORAGE_DIR = path.join(DATA_DIR, "storage");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const NOTION_PAYLOAD_DIR = path.join(DATA_DIR, "notion-payloads");
const APPROVED_IMAGES_FILE = path.join(DATA_DIR, "approved-images.json");
const THEME_PACKAGES_FILE = path.join(DATA_DIR, "theme-packages.json");
const LABEL_GROUPS_FILE = path.join(DATA_DIR, "label-groups.json");
const REMIX_TEMPLATES_FILE = path.join(DATA_DIR, "remix-templates.json");
const STATE_FILE = path.join(DATA_DIR, "state.json");
const STORE_FILE = path.join(DATA_DIR, "tasks.json");
const TEXT_TASKS_FILE = path.join(DATA_DIR, "text-tasks.json");
const TEXT_SAMPLES_FILE = path.join(DATA_DIR, "text-samples.json");
const MULTIMEDIA_TASKS_FILE = path.join(DATA_DIR, "multimedia-tasks.json");
const MULTIMEDIA_CANDIDATES_FILE = path.join(DATA_DIR, "multimedia-candidates.json");
const MULTIMEDIA_SAMPLES_FILE = path.join(DATA_DIR, "multimedia-samples.json");
const MULTIMEDIA_DIR = path.join(DATA_DIR, "multimedia");
const MULTIMEDIA_RAW_DIR = path.join(MULTIMEDIA_DIR, "raw");
const MULTIMEDIA_DOWNLOADS_DIR = path.join(MULTIMEDIA_DIR, "downloads");
const MULTIMEDIA_STORAGE_DIR = path.join(MULTIMEDIA_DIR, "storage");
const HISTORICAL_EXPORT_DIR = process.env.HISTORICAL_EXPORT_DIR || path.join(process.env.HOME || ROOT, "Downloads");
const PORT = Number(process.env.PORT || 8787);
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(ROOT, "backups");
const CORE_JSON_FILES = ["tasks.json", "state.json", "approved-images.json", "theme-packages.json", "label-groups.json", "remix-templates.json", "text-tasks.json", "text-samples.json", "multimedia-tasks.json", "multimedia-candidates.json", "multimedia-samples.json"];
const CORE_ROOT_KEYS = { "tasks.json": "tasks", "state.json": "status", "approved-images.json": "images", "theme-packages.json": "themePackages", "label-groups.json": "labelGroups", "remix-templates.json": "templates", "text-tasks.json": "tasks", "text-samples.json": "samples", "multimedia-tasks.json": "tasks", "multimedia-candidates.json": "candidates", "multimedia-samples.json": "samples" };
const startedAt = Date.now();
let shuttingDown = false;
let httpServer = null;
const SERVICE_LEASE = path.join(DATA_DIR, ".service-lease");
let serviceLeaseToken = null;
const URL_PREFLIGHT_MAX_BYTES = Math.max(512, Math.min(Number(process.env.URL_PREFLIGHT_MAX_BYTES || 65536), 1024 * 1024));
const URL_PREFLIGHT_TIMEOUT_MS = Math.max(1000, Math.min(Number(process.env.URL_PREFLIGHT_TIMEOUT_MS || 8000), 30000));
const URL_PREFLIGHT_MAX_REDIRECTS = Math.max(0, Math.min(Number(process.env.URL_PREFLIGHT_MAX_REDIRECTS || 4), 8));
const IMAGE_HOST_UPLOAD_HISTORY_LIMIT = 5000;
const SECURITY_HEADERS = {
  "x-robots-tag": "noindex, nofollow, noarchive",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff"
};

let storeMutationQueue = Promise.resolve();
let textTasksMutationQueue = Promise.resolve();
let textSamplesMutationQueue = Promise.resolve();
let multimediaTasksMutationQueue = Promise.resolve();
let multimediaCandidatesMutationQueue = Promise.resolve();
let multimediaSamplesMutationQueue = Promise.resolve();
let labelGroupsMutationQueue = Promise.resolve();
let stateMutationQueue = Promise.resolve();
let themePackagesMutationQueue = Promise.resolve();
let remixTemplatesMutationQueue = Promise.resolve();
const activePipelineExecutions = new Set();
const sseClients = new Set();
const historicalTextImportPreviews = new Map();
const historicalImportLimit = (name, fallback) => Math.max(1, Number(process.env[name] || fallback));
const historicalTextImportLimits = {
  files: historicalImportLimit("HISTORICAL_TEXT_IMPORT_MAX_FILES", 10), fileBytes: historicalImportLimit("HISTORICAL_TEXT_IMPORT_MAX_FILE_BYTES", 5 * 1024 * 1024),
  totalBytes: historicalImportLimit("HISTORICAL_TEXT_IMPORT_MAX_TOTAL_BYTES", 20 * 1024 * 1024), rows: historicalImportLimit("HISTORICAL_TEXT_IMPORT_MAX_ROWS", 50000),
  cellChars: historicalImportLimit("HISTORICAL_TEXT_IMPORT_MAX_CELL_CHARS", 10000), textChars: historicalImportLimit("HISTORICAL_TEXT_IMPORT_MAX_TEXT_CHARS", 5000),
  previews: historicalImportLimit("HISTORICAL_TEXT_IMPORT_MAX_PREVIEWS", 20), cachedRows: historicalImportLimit("HISTORICAL_TEXT_IMPORT_MAX_CACHED_ROWS", 100000),
  xlsxTimeoutMs: historicalImportLimit("HISTORICAL_TEXT_IMPORT_XLSX_TIMEOUT_MS", 15000)
};
function historicalImportTtlMs() { return historicalImportLimit("HISTORICAL_TEXT_IMPORT_TTL_MS", 1800000); }
function cleanHistoricalTextImportPreviews(now = Date.now()) {
  for (const [token, preview] of historicalTextImportPreviews) if (now - preview.createdAt >= historicalImportTtlMs()) historicalTextImportPreviews.delete(token);
}
setInterval(cleanHistoricalTextImportPreviews, Math.min(historicalImportTtlMs(), 60000)).unref();

const STEP_DEFS = [
  ["create_task", "创建抓取任务"],
  ["edit_requirement", "填写 / 修改本次需求描述"],
  ["fetch_candidates", "读取 / 抓取候选图片"],
  ["normalize_urls", "图片 URL 标准化"],
  ["download_validate_dedupe", "下载 / 校验 / 去重"],
  ["model_judgement", "主判 / 复核评分"],
  ["upload_storage", "转存图片对象"],
  ["generate_transfer_url", "生成转存 URL"],
  ["write_notion", "写入 Notion 入库记录"],
  ["human_review", "人工复核"]
];

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml; charset=utf-8"
};

const POISON_TEST_FIELDS = [
  "id",
  "url",
  "task_id",
  "task_title",
  "candidate_id",
  "source",
  "source_url",
  "normalized_url",
  "storage_key",
  "hash",
  "content_type",
  "bytes",
  "width",
  "height",
  "access_mode",
  "exportable",
  "url_status",
  "url_checked_at",
  "url_http_status",
  "url_error",
  "reviewed_at",
  "poison_detection_status",
  "primary_label",
  "secondary_label",
  "tertiary_labels",
  "feature_tags",
  "is_synthetic",
  "synthetic_type",
  "review_result"
];

const POISON_LABEL_ONLY_FIELDS = [
  "url",
  "review_result",
  "primary_label",
  "secondary_label",
  "tertiary_labels"
];

const POISON_LABEL_ONLY_CSV_HEADERS = {
  url: "图片URL",
  review_result: "审核结果",
  primary_label: "一级标签",
  secondary_label: "二级标签",
  tertiary_labels: "三级标签"
};

const SYNTHETIC_FEATURE_TAG = "合成类";
const SYNTHETIC_TYPE_OPTIONS = ["AI生成/二创", "截图/凭证伪造", "后期植入"];

const HISTORICAL_URL_PATTERN = /https?:\/\/[^\s,"'<>]+/g;
const HISTORICAL_IMPORT_FILE_PATTERN = /^poison-test-urls-.*\.(txt|csv|json)$/i;
const HISTORICAL_SCAN_IGNORED_HOSTS = new Set([
  "img.gupiaozhanshen.com",
  "img.gupiaozhanshen.cc"
]);

function cleanHistoricalUrl(url) {
  return String(url || "").trim().replace(/[).,;，；]+$/g, "");
}

function historicalUrlIgnored(url) {
  try {
    return HISTORICAL_SCAN_IGNORED_HOSTS.has(new URL(String(url || "")).hostname.toLowerCase());
  } catch {
    return false;
  }
}

function historicalUrlStatus(url, currentApprovedUrls = new Set()) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return "invalid_url";
  }
  if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") return "invalid_localhost";
  if (currentApprovedUrls.has(url)) return "duplicate_current";
  if (parsed.hostname === "img.gupiaozhanshen.com") return "legacy_domain";
  if (parsed.hostname === "img.bbetbw.com") return "pending_label";
  return "external_url";
}

function formalImageHosts() {
  return new Set(["img.bbetbw.com", ...String(process.env.FORMAL_IMAGE_HOSTS || "").split(",")].map((item) => item.trim().toLowerCase()).filter(Boolean));
}

function precheckUrlForExport(url) {
  const failReasons = [];
  let parsed = null;
  try { parsed = new URL(String(url || "")); } catch { failReasons.push("invalid_url"); }
  if (!parsed) return { status: "fail", exportable: false, failReasons, checks: {} };
  const pathName = parsed.pathname || "";
  const checks = {
    https: parsed.protocol === "https:",
    exactAllowedHost: formalImageHosts().has(parsed.hostname.toLowerCase()),
    standardPort: !parsed.port || parsed.port === "443",
    noUserinfo: !parsed.username && !parsed.password,
    approvedPath: /^\/approved\//.test(pathName),
    notRawRejectedInternal: !/(\/raw\/|\/pending\/|\/rejected\/|\/storage\/|\/api\/)/i.test(pathName) && !/(localhost|127\.0\.0\.1|redbull\.bbetbw\.com)/i.test(parsed.hostname),
    imageExtension: /\.(jpe?g|png|webp|gif)(?:$|\?)/i.test(pathName),
    nonEnumerablePath: /^\/approved\/[a-f0-9]{2}\/[a-f0-9]{2}\/[a-f0-9]{24,}\.(jpe?g|png|webp|gif)$/i.test(pathName) || /\/manual-uploads\//.test(pathName)
  };
  if (!checks.https) failReasons.push("非 HTTPS");
  if (!checks.exactAllowedHost) failReasons.push("域名不在正式图片 exact allowlist");
  if (!checks.standardPort) failReasons.push("仅允许 443 端口");
  if (!checks.noUserinfo) failReasons.push("URL 不得包含 userinfo");
  if (!checks.approvedPath) failReasons.push("不是 approved 路径");
  if (!checks.notRawRejectedInternal) failReasons.push("包含 raw/pending/rejected/storage/api/internal 路径或内部域名");
  if (!checks.imageExtension) failReasons.push("不是常见图片扩展名");
  if (!checks.nonEnumerablePath) failReasons.push("路径不够高熵/可能可枚举");
  return { status: failReasons.length ? "fail" : "pass", exportable: failReasons.length === 0, failReasons, checks };
}

function ipv4IsPublic(address) {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 0 && c === 0) return false;
  if (a === 192 && b === 0 && c === 2) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 192 && b === 168) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

function expandedIpv6(address) {
  let value = address.toLowerCase().split("%")[0];
  const mapped = value.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) {
    const octets = mapped[2].split(".").map(Number);
    value = `${mapped[1]}${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? Array(8 - left.length - right.length).fill("0") : [];
  const groups = [...left, ...fill, ...right];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => group.padStart(4, "0"));
}

function ipIsPublic(address) {
  if (net.isIPv4(address)) return ipv4IsPublic(address);
  if (!net.isIPv6(address)) return false;
  const groups = expandedIpv6(address);
  if (!groups) return false;
  if (groups.slice(0, 5).every((group) => group === "0000") && groups[5] === "ffff") {
    return ipv4IsPublic(`${parseInt(groups[6].slice(0, 2), 16)}.${parseInt(groups[6].slice(2), 16)}.${parseInt(groups[7].slice(0, 2), 16)}.${parseInt(groups[7].slice(2), 16)}`);
  }
  const first = parseInt(groups[0], 16);
  const second = parseInt(groups[1], 16);
  if (groups.every((group) => group === "0000") || groups.slice(0, 7).every((group) => group === "0000")) return false;
  if (groups.slice(0, 6).every((group) => group === "0000")) return false; // IPv4-compatible and other ::/96 embeddings.
  if (groups[0] === "0064" && groups[1] === "ff9b" && (groups[2] === "0000" || groups[2] === "0001")) return false; // NAT64 WKP/local-use.
  if (groups[0] === "2002") return false; // 6to4 can embed a private IPv4 destination.
  if (groups[0] === "2001" && groups[1] === "0000") return false; // Teredo.
  if (groups[0] === "0100" && groups.slice(1, 4).every((group) => group === "0000")) return false; // discard-only 100::/64.
  if (groups[0] === "2001" && groups[1] === "0002" && groups[2] === "0000") return false; // benchmarking.
  if (groups[0] === "2001" && second >= 0x0020 && second <= 0x002f) return false; // ORCHIDv2.
  if ((first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00) return false;
  if (groups[0] === "2001" && groups[1] === "0db8") return false;
  return true;
}

async function validatePreflightTarget(rawUrl) {
  let parsed;
  try { parsed = new URL(String(rawUrl || "")); } catch { throw new Error("invalid_url"); }
  if (parsed.protocol !== "https:") throw new Error("仅允许 HTTPS");
  if (parsed.port && parsed.port !== "443") throw new Error("仅允许 443 端口");
  if (parsed.username || parsed.password) throw new Error("URL 不得包含 userinfo");
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!formalImageHosts().has(hostname)) throw new Error("域名不在正式图片 exact allowlist");
  const addresses = net.isIP(hostname) ? [{ address: hostname, family: net.isIP(hostname) }] : await dns.lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((entry) => !ipIsPublic(entry.address))) throw new Error("DNS 包含非公网地址");
  return { parsed, addresses };
}

function imageMagic(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (buffer.length >= 6 && /^GIF8[79]a$/.test(buffer.subarray(0, 6).toString("ascii"))) return "image/gif";
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return "";
}

async function probeUrl(startUrl, userAgent = "Java/1.8.0_202") {
  let currentUrl = startUrl;
  const redirects = [];
  for (let hop = 0; hop <= URL_PREFLIGHT_MAX_REDIRECTS; hop += 1) {
    const { parsed, addresses } = await validatePreflightTarget(currentUrl);
    const selected = addresses[0];
    const result = await new Promise((resolve, reject) => {
      const request = https.request(parsed, {
        method: "GET", servername: parsed.hostname,
        headers: { "user-agent": userAgent, range: `bytes=0-${URL_PREFLIGHT_MAX_BYTES - 1}`, accept: "image/*" },
        lookup: (_hostname, _options, callback) => callback(null, selected.address, selected.family)
      }, (response) => {
        const chunks = []; let bytes = 0; let limited = false; let settled = false;
        const settle = (handler, value) => {
          if (settled) return;
          settled = true;
          handler(value);
        };
        const fail = (error) => settle(reject, error instanceof Error ? error : new Error(String(error || "响应传输中断")));
        const finish = () => {
          if (!response.complete && !limited) {
            fail(new Error("响应未完整传输"));
            return;
          }
          settle(resolve, { status: response.statusCode || 0, headers: response.headers, body: Buffer.concat(chunks), limited });
        };
        response.on("data", (chunk) => {
          const remaining = URL_PREFLIGHT_MAX_BYTES - bytes;
          if (remaining > 0) { chunks.push(chunk.subarray(0, remaining)); bytes += Math.min(chunk.length, remaining); }
          if (chunk.length > remaining) {
            limited = true;
            response.destroy();
            finish();
          }
        });
        response.on("end", finish);
        response.on("aborted", fail);
        response.on("error", fail);
        response.on("close", () => {
          if (!settled && !response.complete && !limited) fail(new Error("响应连接提前关闭"));
        });
      });
      request.setTimeout(URL_PREFLIGHT_TIMEOUT_MS, () => request.destroy(new Error("预检超时")));
      request.on("error", reject); request.end();
    });
    if ([301, 302, 303, 307, 308].includes(result.status) && result.headers.location) {
      if (hop >= URL_PREFLIGHT_MAX_REDIRECTS) throw new Error("重定向次数超限");
      currentUrl = new URL(result.headers.location, currentUrl).href;
      redirects.push(currentUrl);
      continue;
    }
    return { ok: result.status >= 200 && result.status < 300, ...result, body: undefined, sampleBytes: result.body.length, magicMime: imageMagic(result.body), finalUrl: currentUrl, redirects };
  }
  throw new Error("重定向次数超限");
}

async function runUrlPreflightChecks(url) {
  const structural = precheckUrlForExport(url);
  const failReasons = [...structural.failReasons];
  if (failReasons.length) {
    return {
      url, status: "fail", exportable: false, failReasons,
      checks: { ...structural.checks, javaUa: false, mime: false, magic: false, mimeMatchesMagic: false, noindex: false },
      javaUa: { ok: false, status: 0, skipped: true }, noindex: false, checkedAt: nowIso()
    };
  }
  let javaUa = { ok: false, status: 0, headers: {} };
  try { javaUa = await probeUrl(url); } catch (error) { javaUa.error = error.message; }
  const contentType = String(javaUa.headers?.["content-type"] || "").split(";")[0].toLowerCase();
  const mime = contentType.startsWith("image/");
  const magic = Boolean(javaUa.magicMime);
  const mimeMatchesMagic = mime && magic && (contentType === javaUa.magicMime || (contentType === "image/jpg" && javaUa.magicMime === "image/jpeg"));
  const noindex = /noindex/i.test(String(javaUa.headers?.["x-robots-tag"] || ""));
  if (!javaUa.ok) failReasons.push(`Java UA GET 不可访问: ${javaUa.status || javaUa.error}`);
  if (!mime) failReasons.push("响应 MIME 不是图片");
  if (!magic) failReasons.push("图片魔数无效");
  if (mime && magic && !mimeMatchesMagic) failReasons.push("MIME 与图片魔数不一致");
  return {
    url,
    status: failReasons.length ? "fail" : "pass",
    exportable: failReasons.length === 0,
    failReasons,
    checks: { ...structural.checks, javaUa: javaUa.ok, mime, magic, mimeMatchesMagic, noindex },
    javaUa,
    noindex,
    checkedAt: nowIso()
  };
}

function parseDotEnvValue(rawValue) {
  let value = rawValue.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return value.replace(/\\n/g, "\n");
}

function loadDotEnv(filePath) {
  try {
    const text = require("node:fs").readFileSync(filePath, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (!match) continue;
      const [, key, rawValue] = match;
      if (process.env[key] === undefined) {
        process.env[key] = parseDotEnvValue(rawValue);
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.warn(`Failed to load .env: ${error.message}`);
    }
  }
}

async function ensureDataFiles() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(DOWNLOAD_DIR, { recursive: true });
  await fs.mkdir(STORAGE_DIR, { recursive: true });
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.mkdir(NOTION_PAYLOAD_DIR, { recursive: true });
  await fs.mkdir(MULTIMEDIA_RAW_DIR, { recursive: true });
  await fs.mkdir(MULTIMEDIA_DOWNLOADS_DIR, { recursive: true });
  await fs.mkdir(MULTIMEDIA_STORAGE_DIR, { recursive: true });
  const migrations = [
    [STORE_FILE, "tasks"], [STATE_FILE, "status"], [APPROVED_IMAGES_FILE, "images"], [THEME_PACKAGES_FILE, "themePackages"],
    [LABEL_GROUPS_FILE, "labelGroups"], [REMIX_TEMPLATES_FILE, "templates"], [TEXT_TASKS_FILE, "tasks"], [TEXT_SAMPLES_FILE, "samples"],
    [MULTIMEDIA_TASKS_FILE, "tasks"], [MULTIMEDIA_CANDIDATES_FILE, "candidates"], [MULTIMEDIA_SAMPLES_FILE, "samples"]
  ];
  for (const [file, rootKey] of migrations) {
    try {
      const value = JSON.parse(await fs.readFile(file, "utf8"));
      const shapeOk = rootKey === "status" ? typeof value?.status === "string" : Array.isArray(value?.[rootKey]);
      if (value && typeof value === "object" && !Array.isArray(value) && value.schemaVersion === undefined && shapeOk) await durableAtomicJsonWrite(file, value);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  try {
    await fs.access(STORE_FILE);
  } catch {
    await saveStore({ tasks: [] });
  }
  try {
    await fs.access(THEME_PACKAGES_FILE);
  } catch {
    await saveThemePackagesConfig({ themePackages: defaultThemePackages() });
  }
  try {
    await fs.access(LABEL_GROUPS_FILE);
  } catch {
    const themeText = await fs.readFile(THEME_PACKAGES_FILE, "utf8");
    const themeConfig = JSON.parse(themeText);
    await saveLabelGroupsConfig({ labelGroups: labelGroupsFromThemePackages(themeConfig.themePackages || []) });
  }
  try {
    await fs.access(STATE_FILE);
  } catch {
    await saveState(defaultRemoteState());
  }
  try {
    await fs.access(REMIX_TEMPLATES_FILE);
  } catch {
    await saveRemixTemplatesConfig({ templates: [] });
  }
  try {
    await fs.access(TEXT_TASKS_FILE);
  } catch {
    await saveTextTasksStore({ tasks: [] });
  }
  try {
    await fs.access(TEXT_SAMPLES_FILE);
  } catch {
    await saveTextSamplesStore({ samples: [] });
  }
  try {
    await fs.access(MULTIMEDIA_TASKS_FILE);
  } catch {
    await saveMultimediaTasksStore({ tasks: [] });
  }
  try {
    await fs.access(MULTIMEDIA_CANDIDATES_FILE);
  } catch {
    await saveMultimediaCandidatesStore({ candidates: [] });
  }
  try {
    await fs.access(MULTIMEDIA_SAMPLES_FILE);
  } catch {
    await saveMultimediaSamplesStore({ samples: [] });
  }
  try { await fs.access(APPROVED_IMAGES_FILE); }
  catch { await durableAtomicJsonWrite(APPROVED_IMAGES_FILE, { schemaVersion: 1, generatedAt: nowIso(), images: [] }); }
}

async function durableAtomicJsonWrite(file, value) {
  value = { ...value, schemaVersion: 1 };
  const temp = path.join(path.dirname(file), `.${path.basename(file)}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`); let handle;
  try {
    handle = await fs.open(temp, "wx", 0o600); await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`); await handle.sync(); await handle.close(); handle = null;
    await fs.rename(temp, file); try { const dir = await fs.open(path.dirname(file), "r"); await dir.sync(); await dir.close(); } catch {}
  } catch (error) { if (handle) await handle.close().catch(() => {}); await fs.rm(temp, { force: true }).catch(() => {}); throw error; }
}

async function coreDataStatus() {
  const files = []; let ok = true;
  for (const name of CORE_JSON_FILES) try {
    const info = await fs.lstat(path.join(DATA_DIR, name)); if (!info.isFile() || info.isSymbolicLink()) throw new Error("not_regular");
    const value = JSON.parse(await fs.readFile(path.join(DATA_DIR, name), "utf8")); if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("top_level_type");
    if (value.schemaVersion !== undefined && value.schemaVersion !== 1) throw new Error("schema_version"); const key = CORE_ROOT_KEYS[name];
    if (key === "status" ? typeof value.status !== "string" : !Array.isArray(value[key])) throw new Error("schema_shape"); files.push({ name, ok: true, schemaVersion: value.schemaVersion || "legacy" });
  } catch (error) { ok = false; files.push({ name, ok: false, code: String(error.message || error.code || "invalid_data").slice(0, 40) }); }
  const probe = path.join(DATA_DIR, `.ready-probe-${process.pid}-${crypto.randomBytes(6).toString("hex")}`), installed = `${probe}.installed`;
  try { const handle = await fs.open(probe, "wx", 0o600); await handle.writeFile("ready\n"); await handle.sync(); await handle.close(); await fs.rename(probe, installed); const dir = await fs.open(DATA_DIR, "r"); await dir.sync(); await dir.close(); await fs.rm(installed); }
  catch { ok = false; files.push({ name: "data-writable", ok: false, code: "write_probe_failed" }); await fs.rm(probe, { force: true }).catch(() => {}); await fs.rm(installed, { force: true }).catch(() => {}); }
  return { ok, files };
}

async function snapshotStatus() {
  try { const { listValidSnapshots } = await import("./scripts/lib/ops-resilience.mjs"); const valid = await listValidSnapshots(BACKUP_DIR);
    return { validCount: valid.length, latestAgeSeconds: valid[0] ? Math.max(0, Math.round((Date.now() - Date.parse(valid[0].createdAt)) / 1000)) : null, degraded: valid.length === 0 };
  } catch { return { validCount: 0, latestAgeSeconds: null, degraded: true }; }
}

async function reconcileInterruptedWork() {
  const store = await loadStore(); let changed = false; const at = nowIso();
  for (const task of store.tasks || []) { if (task.status === "running") { task.status = "needs_attention"; task.interruptedAt ||= at; task.interruptionReason ||= "process_restart"; changed = true; }
    for (const run of task.runs || []) if (run.status === "running") { run.status = "interrupted"; run.interruptedAt ||= at; run.interruptionReason ||= "process_restart"; changed = true; } }
  if (changed) await saveStore(store);
}

async function loadStore() {
  await ensureDataFiles();
  const text = await fs.readFile(STORE_FILE, "utf8");
  return JSON.parse(text);
}

async function saveStore(store) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await durableAtomicJsonWrite(STORE_FILE, store);
}

function sendSseEvent(res, event, payload = {}) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify({ ...payload, emittedAt: nowIso() })}\n\n`);
}

function broadcastDataChanged(payload = {}) {
  for (const res of sseClients) {
    sendSseEvent(res, "data_changed", payload);
  }
}

function handleSseEvents(req, res) {
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no"
  });
  if (typeof res.flushHeaders === "function") res.flushHeaders();
  sseClients.add(res);
  sendSseEvent(res, "connected", { clientCount: sseClients.size });
  const heartbeat = setInterval(() => {
    sendSseEvent(res, "ping", { clientCount: sseClients.size });
  }, 25000);
  req.on("close", () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
}

async function mutateStore(mutator) {
  const runMutation = storeMutationQueue.then(async () => {
    const latestStore = await loadStore();
    const result = await mutator(latestStore);
    await saveStore(latestStore);
    broadcastDataChanged({ scope: "tasks,dataset,poison,image-assets,source-matrix", result: result?.event || result?.task?.id || "updated" });
    return { store: latestStore, result };
  });
  storeMutationQueue = runMutation.catch(() => {});
  return runMutation;
}

function defaultRemoteState() {
  return {
    status: "ready",
    selected: "option-a",
    note: "远程状态会保存到本机 data/state.json",
    uploads: [],
    telegramHistoryCursors: {},
    updatedAt: nowIso()
  };
}

async function loadState() {
  await ensureDataFiles();
  const text = await fs.readFile(STATE_FILE, "utf8");
  return JSON.parse(text);
}

async function saveState(state) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const nextState = {
    ...state,
    updatedAt: nowIso()
  };
  await durableAtomicJsonWrite(STATE_FILE, nextState);
  return nextState;
}

function nowIso() {
  return new Date().toISOString();
}

function makeId(prefix) {
  const date = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  const random = crypto.randomBytes(4).toString("hex");
  return `${prefix}_${date}_${random}`;
}

function asArray(value) {
  if (Array.isArray(value)) {
    return value.map(String).map((item) => item.trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value.split(/[\n,，]/).map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function uniqueStrings(...values) {
  const seen = new Set();
  const output = [];
  for (const value of values.flatMap((item) => asArray(item))) {
    if (seen.has(value)) continue;
    seen.add(value);
    output.push(value);
  }
  return output;
}

function normalizeSyntheticMetadata(input = {}, defaults = {}) {
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);
  const hasExplicitSynthetic = hasOwn(input, "isSynthetic") || hasOwn(input, "synthetic");
  const explicit = hasOwn(input, "isSynthetic")
    ? input.isSynthetic
    : hasOwn(input, "synthetic")
      ? input.synthetic
      : defaults.isSynthetic ?? defaults.synthetic ?? false;
  const explicitSynthetic = normalizeBoolean(explicit, false);
  const baseFeatureTags = uniqueStrings(defaults.featureTags || [], input.featureTags || []);
  if (hasExplicitSynthetic && explicitSynthetic === false) {
    return {
      featureTags: baseFeatureTags.filter((tag) => tag !== SYNTHETIC_FEATURE_TAG),
      isSynthetic: false,
      syntheticType: ""
    };
  }
  const requestedSyntheticType = hasOwn(input, "syntheticType") ? input.syntheticType : defaults.syntheticType;
  const syntheticType = String(requestedSyntheticType || (explicitSynthetic ? "AI生成/二创" : "")).trim();
  const isSynthetic = explicitSynthetic || SYNTHETIC_TYPE_OPTIONS.includes(syntheticType) || baseFeatureTags.includes(SYNTHETIC_FEATURE_TAG);
  const featureTags = uniqueStrings(baseFeatureTags.filter((tag) => tag !== SYNTHETIC_FEATURE_TAG), isSynthetic ? [SYNTHETIC_FEATURE_TAG] : []);
  return {
    featureTags,
    isSynthetic,
    syntheticType: isSynthetic ? (SYNTHETIC_TYPE_OPTIONS.includes(syntheticType) ? syntheticType : "AI生成/二创") : ""
  };
}

function applySyntheticMetadata(candidate = {}, defaults = {}) {
  return {
    ...candidate,
    ...normalizeSyntheticMetadata(candidate, defaults)
  };
}

function normalizeThemePackageSampleTypes(input = {}, existing = null) {
  const raw = input.sampleTypes ?? input.sampleType ?? existing?.sampleTypes ?? existing?.sampleType ?? ["image"];
  const values = uniqueStrings(raw).map((item) => String(item).trim().toLowerCase()).filter((item) => ["image", "text"].includes(item));
  return values.length ? values : ["image"];
}

function defaultImageConfigFromTemplate(template = {}, fallback = {}) {
  return {
    keywords: uniqueStrings(template.keywords?.length ? template.keywords : fallback.keywords || []),
    targetCount: clampNumber(template.imageCount ?? fallback.targetCount, 1, 1000, 40),
    style: String(template.style ?? fallback.style ?? "").trim(),
    avoid: uniqueStrings(template.avoid?.length ? template.avoid : fallback.avoid || []),
    orientation: String(template.orientation || fallback.orientation || "any").trim() || "any",
    modelJudgeEnabled: template.modelJudgeEnabled !== false,
    modelMinScore: clampNumber(template.modelMinScore ?? fallback.modelMinScore, 0, 100, 65),
    primaryJudgeModel: String(template.primaryJudgeModel || fallback.primaryJudgeModel || "").trim(),
    reviewJudgeModel: String(template.reviewJudgeModel || fallback.reviewJudgeModel || "").trim(),
    modelJudgePrompt: String(template.modelJudgePrompt || fallback.modelJudgePrompt || "").trim(),
    ocrEnabled: template.ocrEnabled !== false,
    sources: uniqueStrings(template.sources?.length ? template.sources : fallback.sources || ["manual", "telegram"]),
    sourceConfigs: template.sourceConfigs || fallback.sourceConfigs || {}
  };
}

function defaultTextConfig(input = {}, existing = null) {
  const source = input.textConfig || existing?.textConfig || {};
  const keywords = uniqueStrings(source.keywords?.length ? source.keywords : input.keywords || existing?.keywords || []);
  return {
    textTypes: uniqueStrings(source.textTypes?.length ? source.textTypes : ["昵称", "简介", "评论", "私信", "广告语", "其他"]),
    keywords,
    variants: uniqueStrings(source.variants || []),
    regexRules: uniqueStrings(source.regexRules || []),
    excludeRules: uniqueStrings(source.excludeRules || []),
    generationNotes: String(source.generationNotes || "").trim(),
    normalizationNotes: String(source.normalizationNotes || "仅 trim 并折叠空白；不去标点、emoji、大小写或繁简差异。").trim()
  };
}

function normalizeTextValue(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

function textHash(value) {
  return crypto.createHash("sha256").update(String(value ?? "")).digest("hex");
}

function defaultTextTasksStore() {
  return { generatedAt: nowIso(), tasks: [] };
}

function defaultTextSamplesStore() {
  return { generatedAt: nowIso(), samples: [] };
}

function normalizeTextCandidate(input = {}, task = {}) {
  const text = String(input.text ?? "");
  const normalizedText = normalizeTextValue(input.normalizedText ?? text);
  return {
    id: String(input.id || makeId("text_candidate")),
    text,
    normalizedText,
    rawTextHash: String(input.rawTextHash || textHash(text)),
    normalizedTextHash: String(input.normalizedTextHash || textHash(normalizedText)),
    source: String(input.source || task.source || "manual").trim() || "manual",
    sourceDetail: String(input.sourceDetail || "").trim(),
    textType: String(input.textType || task.textType || "其他").trim() || "其他",
    reviewStatus: ["pending", "approved", "ignored", "rejected"].includes(input.reviewStatus) ? input.reviewStatus : "pending",
    themePackageId: String(input.themePackageId || task.themePackageId || task.themePackage || "").trim(),
    labelGroupId: String(input.labelGroupId || task.labelGroupId || "").trim(),
    labelSnapshot: input.labelSnapshot || task.labelSnapshot || null,
    createdAt: input.createdAt || nowIso(),
    reviewedAt: input.reviewedAt || null
  };
}

function normalizeTextSample(input = {}) {
  const text = String(input.text ?? "");
  const normalizedText = normalizeTextValue(input.normalizedText ?? text);
  const syntheticMetadata = normalizeSyntheticMetadata(input);
  const legacyLabelGroupId = String(input.labelGroupId || input.labelSnapshot?.id || "").trim();
  const fallbackSnapshot = input.labelSnapshot || (legacyLabelGroupId ? { id: legacyLabelGroupId, primaryLabel: input.primaryLabel || "", secondaryLabel: input.secondaryLabel || "", tertiaryLabels: uniqueStrings(input.tertiaryLabels || []) } : null);
  const labelSnapshots = Array.isArray(input.labelSnapshots) && input.labelSnapshots.length ? input.labelSnapshots : fallbackSnapshot ? [fallbackSnapshot] : [];
  const labelGroupIds = uniqueStrings(input.labelGroupIds?.length ? input.labelGroupIds : labelSnapshots.map((snapshot) => snapshot.id).filter(Boolean));
  const labelSnapshot = labelSnapshots[0] || null;
  const labelGroupId = labelGroupIds[0] || "";
  return {
    id: String(input.id || makeId("text_sample")),
    text,
    normalizedText,
    rawTextHash: String(input.rawTextHash || textHash(text)),
    normalizedTextHash: String(input.normalizedTextHash || textHash(normalizedText)),
    source: String(input.source || "manual").trim() || "manual",
    sourceDetail: String(input.sourceDetail || "").trim(),
    textType: String(input.textType || "其他").trim() || "其他",
    themePackageId: String(input.themePackageId || "").trim(),
    themePackageLabel: String(input.themePackageLabel || "").trim(),
    labelGroupId,
    labelSnapshot,
    labelGroupIds,
    labelSnapshots: structuredClone(labelSnapshots),
    primaryLabel: String(input.primaryLabel || labelSnapshot?.primaryLabel || "").trim(),
    secondaryLabel: String(input.secondaryLabel || "").trim(),
    tertiaryLabels: uniqueStrings(input.tertiaryLabels || []),
    reviewStatus: input.reviewStatus === "approved" ? "approved" : String(input.reviewStatus || "approved"),
    createdAt: input.createdAt || nowIso(),
    approvedAt: input.reviewStatus === "rejected" ? null : (input.approvedAt || nowIso()),
    taskId: String(input.taskId || "").trim(),
    candidateId: String(input.candidateId || "").trim(),
    featureTags: syntheticMetadata.featureTags,
    isSynthetic: syntheticMetadata.isSynthetic,
    syntheticType: syntheticMetadata.syntheticType,
    labelEditedAt: input.labelEditedAt || "",
    sources: Array.isArray(input.sources) ? structuredClone(input.sources) : [],
    sourceBatch: String(input.sourceBatch || "").trim(),
    originalId: String(input.originalId || "").trim(),
    note: String(input.note || "").trim(),
    importAudit: Array.isArray(input.importAudit) ? structuredClone(input.importAudit) : input.importAudit && typeof input.importAudit === "object" ? [structuredClone(input.importAudit)] : []
  };
}

async function loadTextTasksStore() {
  try {
    const text = await fs.readFile(TEXT_TASKS_FILE, "utf8");
    const payload = JSON.parse(text);
    return { generatedAt: payload.generatedAt || nowIso(), tasks: Array.isArray(payload.tasks) ? payload.tasks : [] };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return defaultTextTasksStore();
  }
}

async function saveTextTasksStore(store = {}) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const payload = { generatedAt: nowIso(), tasks: Array.isArray(store.tasks) ? store.tasks : [] };
  await durableAtomicJsonWrite(TEXT_TASKS_FILE, payload);
  return payload;
}

async function mutateTextTasksStore(mutator) {
  const runMutation = textTasksMutationQueue.then(async () => {
    const latestStore = await loadTextTasksStore();
    const result = await mutator(latestStore);
    const saved = await saveTextTasksStore(latestStore);
    broadcastDataChanged({ scope: "text-tasks", result: result?.event || result?.task?.id || "updated" });
    return { store: saved, result };
  });
  textTasksMutationQueue = runMutation.catch(() => {});
  return runMutation;
}

async function loadTextSamplesStore() {
  try {
    const text = await fs.readFile(TEXT_SAMPLES_FILE, "utf8");
    const payload = JSON.parse(text);
    return { generatedAt: payload.generatedAt || nowIso(), samples: Array.isArray(payload.samples) ? payload.samples : [] };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return defaultTextSamplesStore();
  }
}

async function saveTextSamplesStore(store = {}) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const samples = Array.isArray(store.samples) ? store.samples.map(normalizeTextSample) : [];
  const payload = { generatedAt: nowIso(), samples };
  await durableAtomicJsonWrite(TEXT_SAMPLES_FILE, payload);
  return payload;
}

async function mutateTextSamplesStore(mutator) {
  const runMutation = textSamplesMutationQueue.then(async () => {
    const latestStore = await loadTextSamplesStore();
    const result = await mutator(latestStore);
    const saved = await saveTextSamplesStore(latestStore);
    broadcastDataChanged({ scope: "text-samples,dataset", result: result?.event || result?.sample?.id || "updated" });
    return { store: saved, result };
  });
  textSamplesMutationQueue = runMutation.catch(() => {});
  return runMutation;
}

const MULTIMEDIA_MEDIA_FIELDS = ["images", "videos", "audios", "documents", "audiovisuals"];
const MULTIMEDIA_CONTENT_SLOTS = ["currentContent", "repliedContent", "parentContent"];
function positiveFiniteEnv(name, fallback) { const value = Number(process.env[name]); return Number.isFinite(value) && value > 0 ? value : fallback; }
const MULTIMEDIA_MEDIA_MAX_BYTES = positiveFiniteEnv("MULTIMEDIA_MEDIA_MAX_BYTES", 100 * 1024 * 1024);
const MULTIMEDIA_CHECK_MAX_BYTES = Math.max(MULTIMEDIA_MEDIA_MAX_BYTES, positiveFiniteEnv("MULTIMEDIA_CHECK_MAX_BYTES", 500 * 1024 * 1024));
const TG_TEST_ENV_NAMES = ["TG_TEST_MODE", "TG_TEST_ALLOW_HTTP", "TG_TEST_MEDIA_HOST_MAP"];
if (process.env.NODE_ENV === "production") {
  const enabledTestEnvs = TG_TEST_ENV_NAMES.filter(name => String(process.env[name] || "").trim());
  if (enabledTestEnvs.length) throw new Error(`Telegram test env is forbidden in production: ${enabledTestEnvs.join(", ")}`);
}
const TG_TEST_MODE = process.env.TG_TEST_MODE === "1";
const TG_PUBLIC_BASE_URL = String(process.env.TG_PUBLIC_BASE_URL || "https://t.me/s").replace(/\/$/, "");
const TG_MEDIA_HOST_SUFFIXES = ["telesco.pe", "telegram-cdn.org"];
const TG_TEST_MEDIA_HOST_MAP = new Map(TG_TEST_MODE ? String(process.env.TG_TEST_MEDIA_HOST_MAP || "").split(",").map(v => v.split("=", 2)).filter(v => v.length === 2) : []);
{ const base = new URL(TG_PUBLIC_BASE_URL); if (!(base.protocol === "https:" && base.hostname === "t.me") && !(TG_TEST_MODE && process.env.TG_TEST_ALLOW_HTTP === "1")) throw new Error("TG_PUBLIC_BASE_URL must use https://t.me in production"); }
let multimediaTelegramCheckQueue = Promise.resolve();

function defaultMultimediaTasksStore() { return { generatedAt: nowIso(), tasks: [] }; }
function defaultMultimediaCandidatesStore() { return { generatedAt: nowIso(), candidates: [] }; }
function defaultMultimediaSamplesStore() { return { generatedAt: nowIso(), samples: [] }; }

function normalizeMultimediaContentSlot(input = {}) {
  const mediaValues = (value) => {
    const seen = new Set();
    return (Array.isArray(value) ? value : []).filter((item) => {
      const key = typeof item === "string" ? `s:${item}` : `o:${item?.relativePath || item?.originalUrl || JSON.stringify(item)}`;
      if (!item || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  return {
    text: String(input.text ?? "").trim(),
    images: mediaValues(input.images),
    videos: mediaValues(input.videos),
    audios: mediaValues(input.audios),
    documents: mediaValues(input.documents),
    audiovisuals: mediaValues(input.audiovisuals)
  };
}

function multimediaSlotHasContent(slot = {}) {
  const normalized = normalizeMultimediaContentSlot(slot);
  return Boolean(normalized.text || MULTIMEDIA_MEDIA_FIELDS.some((field) => normalized[field].length));
}

function normalizeMultimediaCandidate(input = {}) {
  const timestamp = input.createdAt || nowIso();
  return {
    id: String(input.id || makeId("multimedia_candidate")),
    taskId: String(input.taskId || "").trim(),
    source: String(input.source || input.sourcePlatform || "manual").trim() || "manual",
    platform: String(input.platform || input.source || input.sourcePlatform || "manual").trim() || "manual",
    channel: String(input.channel || "").trim(),
    channelCategory: String(input.channelCategory || "").trim(),
    messageId: String(input.messageId || "").trim(),
    sourceContentId: String(input.sourceContentId || "").trim(),
    sourceUrl: String(input.sourceUrl || "").trim(),
    publishedAt: String(input.publishedAt || "").trim(),
    title: String(input.title || "").trim(),
    labelGroupId: String(input.labelGroupId || "").trim(),
    labelSnapshot: input.labelSnapshot || null,
    currentContent: normalizeMultimediaContentSlot(input.currentContent),
    repliedContent: normalizeMultimediaContentSlot(input.repliedContent),
    parentContent: normalizeMultimediaContentSlot(input.parentContent),
    correctTags: uniqueStrings(input.correctTags || []),
    primaryCategory: String(input.primaryCategory || "").trim(),
    reviewNote: String(input.reviewNote || "").trim(),
    reviewedAt: input.reviewedAt || "",
    reviewStatus: ["pending", "approved", "rejected", "ignored"].includes(input.reviewStatus) ? input.reviewStatus : "pending",
    createdAt: timestamp,
    updatedAt: input.updatedAt || timestamp
  };
}

function normalizeMultimediaSample(input = {}) {
  const timestamp = input.createdAt || nowIso();
  return {
    id: String(input.id || makeId("multimedia_sample")),
    candidateId: String(input.candidateId || "").trim(),
    labelGroupId: String(input.labelGroupId || "").trim(),
    labelSnapshot: input.labelSnapshot || null,
    taskId: String(input.taskId || "").trim(),
    source: String(input.source || input.sourcePlatform || "manual").trim() || "manual",
    sourceUrl: String(input.sourceUrl || "").trim(),
    title: String(input.title || "").trim(),
    currentContent: normalizeMultimediaContentSlot(input.currentContent),
    repliedContent: normalizeMultimediaContentSlot(input.repliedContent),
    parentContent: normalizeMultimediaContentSlot(input.parentContent),
    correctResultStatus: ["", "0", "2"].includes(String(input.correctResultStatus ?? "").trim()) ? String(input.correctResultStatus ?? "").trim() : "",
    primaryCategory: String(input.primaryCategory || "").trim(),
    correctTags: uniqueStrings(input.correctTags || []),
    reviewStatus: input.reviewStatus === "rejected" ? "rejected" : (input.reviewStatus || "approved"),
    createdAt: timestamp,
    approvedAt: input.approvedAt || timestamp
  };
}

function multimediaCandidateKey(candidate = {}) { return String(candidate.id || candidate.sourceContentId || `${candidate.taskId}:${candidate.channel}:${candidate.messageId}`).trim(); }

async function reviewMultimediaCandidates(body = {}) {
  const ids = uniqueStrings(body.ids || body.candidateIds || (body.id ? [body.id] : []));
  if (!ids.length) throw httpError(400, "candidateIds must contain at least one candidate.");
  const action = String(body.action || body.status || "").toLowerCase();
  const reviewStatus = ({ approve: "approved", approved: "approved", pass: "approved", reject: "rejected", rejected: "rejected", fail: "rejected", ignore: "ignored", ignored: "ignored" })[action];
  if (!reviewStatus) throw httpError(400, "action must be approve/pass, reject/fail, or ignore.");
  const correctTags = uniqueStrings(Array.isArray(body.correctTags) ? body.correctTags : String(body.correctTags || "").split(/[、,\\n]/));
  const primaryCategory = String(body.primaryCategory || "").trim();
  const labelGroupId = String(body.labelGroupId || "").trim();
  if (labelGroupId) {
    const labelConfig = await loadLabelGroupsConfig();
    const labelGroup = labelConfig.labelGroups.find((group) => group.id === labelGroupId && group.enabled !== false);
    if (!labelGroup) throw httpError(400, "invalid labelGroupId");
  }
  if (primaryCategory && !MULTIMEDIA_PRIMARY_CATEGORY_CODES.has(primaryCategory)) throw httpError(400, "invalid primaryCategory");
  const mutation = await mutateMultimediaCandidatesStore(async (candidateStore) => {
    const selected = candidateStore.candidates.filter((candidate) => ids.includes(multimediaCandidateKey(candidate)));
    if (selected.length !== ids.length) throw httpError(404, "One or more multimedia candidates were not found.");
    let samples = [];
    if (reviewStatus === "approved" || reviewStatus === "rejected") {
      const sampleMutation = await mutateMultimediaSamplesStore(async (sampleStore) => {
        for (const candidate of selected) {
          let sample = sampleStore.samples.find((item) => item.candidateId === candidate.id);
          if (!sample) { sample = normalizeMultimediaSample({ ...candidate, candidateId: candidate.id, reviewStatus, labelGroupId: labelGroupId || candidate.labelGroupId, labelSnapshot: labelGroupId ? (await resolveLabelGroupSnapshots([labelGroupId], { allowDisabled: true }))[0] : candidate.labelSnapshot, correctResultStatus: body.correctResultStatus ?? (reviewStatus === "approved" ? "0" : "2"), correctTags, primaryCategory, approvedAt: nowIso() }); sampleStore.samples.push(sample); }
          samples.push(sample);
        }
        return { samples, event: "multimedia_formal_samples_created" };
      });
      samples = sampleMutation.result.samples;
    }
    const reviewedAt = nowIso();
    selected.forEach((candidate) => { candidate.reviewStatus = reviewStatus; candidate.reviewedAt = reviewedAt; candidate.updatedAt = reviewedAt; if (labelGroupId) { candidate.labelGroupId = labelGroupId; candidate.labelSnapshot = null; } if (correctTags.length) candidate.correctTags = correctTags; if (primaryCategory) candidate.primaryCategory = primaryCategory; candidate.reviewNote = String(body.reviewNote || "").trim(); });
    return { candidates: selected, samples, event: "multimedia_candidate_review" };
  });
  return mutation.result;
}

function normalizeMultimediaTask(input = {}) {
  const timestamp = input.createdAt || nowIso();
  return {
    ...input,
    id: String(input.id || makeId("multimedia_task")),
    title: String(input.title || input.channel || "").trim(),
    platform: String(input.platform || "telegram").trim() || "telegram",
    sourceMode: String(input.sourceMode || "public_channel").trim() || "public_channel",
    channel: String(input.channel || "").trim(),
    channelCategory: String(input.channelCategory || "").trim(),
    status: input.status === "disabled" ? "disabled" : "enabled",
    lastSeenMessageId: String(input.lastSeenMessageId || "").trim(),
    lastCheckedAt: String(input.lastCheckedAt || "").trim(),
    lastSuccessAt: String(input.lastSuccessAt || "").trim(),
    error: String(input.error || "").trim(),
    createdAt: timestamp,
    updatedAt: input.updatedAt || timestamp
  };
}

async function loadMultimediaTasksStore() {
  try { const payload = JSON.parse(await fs.readFile(MULTIMEDIA_TASKS_FILE, "utf8")); return { generatedAt: payload.generatedAt || nowIso(), tasks: Array.isArray(payload.tasks) ? payload.tasks.map(normalizeMultimediaTask) : [] }; }
  catch (error) { if (error.code !== "ENOENT") throw error; return defaultMultimediaTasksStore(); }
}

async function saveMultimediaTasksStore(store = {}) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const payload = { generatedAt: nowIso(), tasks: Array.isArray(store.tasks) ? store.tasks.map(normalizeMultimediaTask) : [] };
  await durableAtomicJsonWrite(MULTIMEDIA_TASKS_FILE, payload);
  return payload;
}

async function mutateMultimediaTasksStore(mutator) {
  const runMutation = multimediaTasksMutationQueue.then(async () => {
    const latestStore = await loadMultimediaTasksStore();
    const result = await mutator(latestStore);
    const saved = await saveMultimediaTasksStore(latestStore);
    broadcastDataChanged({ scope: "multimedia-tasks", result: result?.event || result?.task?.id || "updated" });
    return { store: saved, result };
  });
  multimediaTasksMutationQueue = runMutation.catch(() => {});
  return runMutation;
}

async function loadMultimediaCandidatesStore() {
  try { const payload = JSON.parse(await fs.readFile(MULTIMEDIA_CANDIDATES_FILE, "utf8")); return { generatedAt: payload.generatedAt || nowIso(), candidates: Array.isArray(payload.candidates) ? payload.candidates.map(normalizeMultimediaCandidate) : [] }; }
  catch (error) { if (error.code !== "ENOENT") throw error; return defaultMultimediaCandidatesStore(); }
}

async function saveMultimediaCandidatesStore(store = {}) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const payload = { generatedAt: nowIso(), candidates: Array.isArray(store.candidates) ? store.candidates.map(normalizeMultimediaCandidate) : [] };
  await durableAtomicJsonWrite(MULTIMEDIA_CANDIDATES_FILE, payload);
  return payload;
}

async function mutateMultimediaCandidatesStore(mutator) {
  const runMutation = multimediaCandidatesMutationQueue.then(async () => {
    const latestStore = await loadMultimediaCandidatesStore();
    const result = await mutator(latestStore);
    const saved = await saveMultimediaCandidatesStore(latestStore);
    broadcastDataChanged({ scope: "multimedia-candidates", result: result?.event || result?.candidate?.id || "updated" });
    return { store: saved, result };
  });
  multimediaCandidatesMutationQueue = runMutation.catch(() => {});
  return runMutation;
}

function decodeTelegramHtml(value = "") {
  return String(value).replace(/&#(x?[0-9a-f]+);|&([a-z]+);/gi, (all, numeric, named) => {
    if (numeric) { const point = parseInt(numeric.replace(/^x/i, ""), /^x/i.test(numeric) ? 16 : 10); return Number.isInteger(point) && point >= 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : "�"; }
    return ({ amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " })[named.toLowerCase()] ?? all;
  });
}

function telegramTextFromHtml(value = "") {
  return decodeTelegramHtml(String(value).replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]*>/g, "")).replace(/\r/g, "").trim();
}

function htmlAttributes(tag = "") {
  const attrs = {};
  for (const match of String(tag).matchAll(/([^\s=<>/'"]+)\s*=\s*(?:(["'])([\s\S]*?)\2|([^\s>]+))/g)) attrs[match[1].toLowerCase()] = decodeTelegramHtml(match[3] ?? match[4] ?? "");
  return attrs;
}
function hasHtmlClass(attrs, name) { return String(attrs.class || "").split(/\s+/).includes(name); }
function balancedElementInner(html, startMatch) {
  const tag = startMatch[1].toLowerCase(), pattern = new RegExp(`<\\/?${tag}\\b[^>]*>`, "gi"); pattern.lastIndex = startMatch.index + startMatch[0].length;
  let depth = 1, current; while (depth && (current = pattern.exec(html))) depth += /^<\//.test(current[0]) ? -1 : 1;
  return html.slice(startMatch.index + startMatch[0].length, depth ? html.length : pattern.lastIndex - current[0].length);
}

function telegramMessageBlocks(html = "") {
  const blocks = [], startPattern = /<div\b[^>]*>/gi; let match;
  while ((match = startPattern.exec(html))) {
    const attrs = htmlAttributes(match[0]);
    if (!hasHtmlClass(attrs, "tgme_widget_message") || !attrs["data-post"]) continue;
    let depth = 1, cursor = startPattern.lastIndex;
    const divPattern = /<\/?div\b[^>]*>/gi; divPattern.lastIndex = cursor;
    let tag; while (depth && (tag = divPattern.exec(html))) depth += /^<\/div/i.test(tag[0]) ? -1 : 1;
    const end = depth ? html.length : divPattern.lastIndex;
    blocks.push({ sourceContentId: attrs["data-post"], html: html.slice(match.index, end) }); startPattern.lastIndex = end;
  }
  return blocks;
}

function parseTelegramPublicPage(html, expectedChannel) {
  const messages = [];
  for (const block of telegramMessageBlocks(html)) {
    const slash = block.sourceContentId.lastIndexOf("/");
    const channel = block.sourceContentId.slice(0, slash), messageId = block.sourceContentId.slice(slash + 1);
    if (!/^\d+$/.test(messageId) || channel.toLowerCase() !== expectedChannel.toLowerCase()) continue;
    const textStart = [...block.html.matchAll(/<(div|span)\b[^>]*>/gi)].filter(m => hasHtmlClass(htmlAttributes(m[0]), "tgme_widget_message_text")).at(-1);
    const textHtml = textStart ? balancedElementInner(block.html, textStart) : "";
    const timeAttrs = htmlAttributes(block.html.match(/<time\b[^>]*>/i)?.[0] || "");
    const images = [], videos = [], imageSources = new Set(), videoSources = new Set();
    const appendMediaSource = (target, seen, rawUrl) => {
      const url = decodeHtmlEntities(String(rawUrl || "").replace(/^['"]|['"]$/g, ""));
      const normalized = sanitizedMediaSource(url);
      if (!url || !normalized || seen.has(normalized)) return;
      seen.add(normalized); target.push(url);
    };
    for (const tag of block.html.matchAll(/<[^/!][^>]*>/gi)) {
      const attrs = htmlAttributes(tag[0]);
      if (hasHtmlClass(attrs, "tgme_widget_message_photo_wrap")) appendMediaSource(images, imageSources, String(attrs.style || "").match(/background-image\s*:\s*url\(\s*(['"]?)(.*?)\1\s*\)/i)?.[2]);
      if (/^<video\b/i.test(tag[0])) appendMediaSource(videos, videoSources, attrs.src || attrs["data-video"]);
    }
    messages.push({ channel, messageId, sourceContentId: `${channel}/${messageId}`, sourceUrl: `https://t.me/${channel}/${messageId}`, text: telegramTextFromHtml(textHtml), publishedAt: timeAttrs.datetime || "", images, videos });
  }
  return messages;
}

function safeTelegramChannel(value) {
  const channel = String(value || "").trim().replace(/^@/, "");
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(channel)) throw httpError(400, "channel must be a 5-32 character public Telegram username starting with a letter.");
  return channel;
}

function isForbiddenNetworkAddress(address) {
  if (!net.isIP(address)) return true;
  const value = address.toLowerCase();
  if (net.isIPv4(value)) { const p = value.split(".").map(Number); return p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] === 169 && p[1] === 254 || p[0] === 172 && p[1] >= 16 && p[1] <= 31 || p[0] === 192 && p[1] === 168 || p[0] >= 224 || value === "169.254.169.254"; }
  return value === "::" || value === "::1" || value.startsWith("fc") || value.startsWith("fd") || /^fe[89ab]/.test(value) || value.startsWith("ff") || value.startsWith("::ffff:");
}
function isTrustedTelegramMediaHost(hostname) { const host = String(hostname).toLowerCase().replace(/\.$/, ""); return TG_MEDIA_HOST_SUFFIXES.some(suffix => host === suffix || host.endsWith(`.${suffix}`)); }
async function validatedTelegramMediaTarget(rawUrl) {
  let parsed; try { parsed = new URL(rawUrl); } catch { throw new Error("invalid media URL"); }
  const allowHttp = TG_TEST_MODE && process.env.TG_TEST_ALLOW_HTTP === "1";
  if (parsed.protocol !== "https:" && !(allowHttp && parsed.protocol === "http:")) throw new Error("Telegram media URL must use https");
  if (parsed.username || parsed.password || !isTrustedTelegramMediaHost(parsed.hostname)) throw new Error("untrusted Telegram media host");
  const mapped = TG_TEST_MEDIA_HOST_MAP.get(parsed.hostname);
  const records = mapped ? [{ address: mapped, family: net.isIP(mapped) }] : await dns.lookup(parsed.hostname, { all: true, verbatim: true });
  if (!records.length || records.some(item => isForbiddenNetworkAddress(item.address) && !mapped)) throw new Error("Telegram media host resolves to a forbidden network");
  const pinned = records[0];
  return { parsed, lookup: (_hostname, options, callback) => options?.all ? callback(null, [{ address: pinned.address, family: pinned.family }]) : callback(null, pinned.address, pinned.family) };
}

function requestBufferLimited(url, limit, redirects = 3) {
  return new Promise((resolve, reject) => {
    let parsed; try { parsed = new URL(url); } catch { reject(new Error("invalid URL")); return; }
    if (!["http:", "https:"].includes(parsed.protocol)) { reject(new Error("unsupported URL protocol")); return; }
    const transport = parsed.protocol === "https:" ? https : http;
    const req = transport.get(parsed, { headers: { "user-agent": "Mozilla/5.0 TelegramCollector/1.0" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) { res.resume(); requestBufferLimited(new URL(res.headers.location, parsed).href, limit, redirects - 1).then(resolve, reject); return; }
      if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); reject(new Error(`HTTP ${res.statusCode}`)); return; }
      const declared = Number(res.headers["content-length"] || 0); if (declared > limit) { res.resume(); reject(new Error(`response exceeds ${limit} byte limit`)); return; }
      const chunks = []; let size = 0, settled = false;
      res.on("data", chunk => { size += chunk.length; if (size > limit) { settled = true; req.destroy(); res.destroy(); reject(new Error(`response exceeds ${limit} byte limit`)); } else chunks.push(chunk); });
      res.on("end", () => { if (!settled) resolve({ buffer: Buffer.concat(chunks), mimeType: String(res.headers["content-type"] || "application/octet-stream").split(";", 1)[0] }); }); res.on("error", error => { if (!settled) reject(error); });
    }); req.setTimeout(15000, () => req.destroy(new Error("request timeout"))); req.on("error", reject);
  });
}

async function streamTelegramMediaToTemp(url, tempPath, limit, redirects = 3) {
  const { parsed, lookup } = await validatedTelegramMediaTarget(url);
  return new Promise((resolve, reject) => {
    const transport = parsed.protocol === "https:" ? https : http;
    const req = transport.get(parsed, { lookup, servername: parsed.hostname, headers: { host: parsed.host, "user-agent": "Mozilla/5.0 TelegramCollector/1.0" } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) { res.resume(); streamTelegramMediaToTemp(new URL(res.headers.location, parsed).href, tempPath, limit, redirects - 1).then(resolve, reject); return; }
      if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); reject(new Error(`HTTP ${res.statusCode}`)); return; }
      const declared = Number(res.headers["content-length"] || 0); if (declared > limit) { res.resume(); reject(new Error(`media exceeds ${limit} byte limit`)); return; }
      const output = createWriteStream(tempPath, { flags: "wx" }), hash = crypto.createHash("sha256"); let size = 0, failed = false;
      const fail = error => { if (failed) return; failed = true; req.destroy(); res.destroy(); output.destroy(); reject(error); };
      res.on("data", chunk => { size += chunk.length; if (size > limit) fail(new Error(`media exceeds ${limit} byte limit`)); else { hash.update(chunk); if (!output.write(chunk)) res.pause(), output.once("drain", () => res.resume()); } });
      res.on("end", () => { if (!failed) output.end(() => resolve({ size, sha256: hash.digest("hex"), mimeType: String(res.headers["content-type"] || "application/octet-stream").split(";", 1)[0] })); });
      res.on("error", fail); output.on("error", fail);
    }); req.setTimeout(15000, () => req.destroy(new Error("media download timeout"))); req.on("error", reject);
  });
}

function mediaExtension(url, mimeType) {
  const byMime = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov" };
  try { return byMime[mimeType] || (/^\.[a-z0-9]{1,8}$/i.test(path.extname(new URL(url).pathname)) ? path.extname(new URL(url).pathname).toLowerCase() : ".bin"); } catch { return byMime[mimeType] || ".bin"; }
}

const SAFE_MEDIA_MIMES = { images: new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]), videos: new Set(["video/mp4", "video/webm", "video/quicktime"]) };
async function detectSafeMediaMime(filePath) {
  const handle = await fs.open(filePath, "r");
  try {
    const bytes = Buffer.alloc(64), result = await handle.read(bytes, 0, bytes.length, 0), b = bytes.subarray(0, result.bytesRead);
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
    if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
    if (b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
    if (b.length >= 6 && ["GIF87a", "GIF89a"].includes(b.toString("ascii", 0, 6))) return "image/gif";
    if (b.length >= 4 && b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return "video/webm";
    if (b.length >= 12 && b.toString("ascii", 4, 8) === "ftyp") {
      const brand = b.toString("ascii", 8, 12);
      if (brand === "qt  ") return "video/quicktime";
      if (["isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ", "M4VH", "M4VP"].includes(brand)) return "video/mp4";
    }
    return "";
  } finally { await handle.close(); }
}

function sanitizedMediaSource(originalUrl) { try { const url = new URL(originalUrl); url.search = ""; url.hash = ""; return url.href; } catch { return ""; } }
async function downloadTelegramMedia(originalUrl, channel, messageId, index, budget, mediaField) {
  const sanitizedSourceUrl = sanitizedMediaSource(originalUrl), sourceUrlHash = crypto.createHash("sha256").update(String(originalUrl)).digest("hex");
  const audit = { sanitizedSourceUrl, sourceUrlHash, relativePath: "", mimeType: "", mime: "", size: 0, sha256: "", sha: "", status: "failed", error: "" };
  let tempPath = "";
  try {
    const remaining = Math.min(MULTIMEDIA_MEDIA_MAX_BYTES, MULTIMEDIA_CHECK_MAX_BYTES - budget.used);
    if (remaining <= 0) throw new Error("check total download limit exceeded");
    const relativeDir = path.join("multimedia", "downloads", "telegram", channel, messageId), absoluteDir = path.join(DATA_DIR, relativeDir);
    await fs.mkdir(absoluteDir, { recursive: true }); tempPath = path.join(absoluteDir, `.download-${crypto.randomUUID()}.tmp`);
    const downloaded = await streamTelegramMediaToTemp(originalUrl, tempPath, remaining); budget.used += downloaded.size;
    const detectedMime = await detectSafeMediaMime(tempPath);
    if (!detectedMime || !SAFE_MEDIA_MIMES[mediaField]?.has(detectedMime)) throw new Error(`media signature/type is not allowed for ${mediaField}`);
    const fileName = `${String(index + 1).padStart(2, "0")}-${sourceUrlHash.slice(0, 12)}${mediaExtension(originalUrl, detectedMime)}`, finalPath = path.join(absoluteDir, fileName);
    try { await fs.link(tempPath, finalPath); await fs.rm(tempPath); tempPath = ""; }
    catch (error) { if (error.code !== "EEXIST") throw error; const existing = await fs.readFile(finalPath), existingHash = crypto.createHash("sha256").update(existing).digest("hex"); if (existing.length !== downloaded.size || existingHash !== downloaded.sha256) throw new Error("existing media file integrity mismatch"); await fs.rm(tempPath, { force: true }); tempPath = ""; }
    Object.assign(audit, { relativePath: path.join(relativeDir, fileName).split(path.sep).join("/"), mimeType: detectedMime, mime: detectedMime, size: downloaded.size, sha256: downloaded.sha256, sha: downloaded.sha256, status: "downloaded", error: "" });
  } catch (error) { audit.error = String(error.message || error).replace(/[?#].*$/, ""); if (tempPath) await fs.rm(tempPath, { force: true }).catch(() => {}); }
  return audit;
}

async function createTelegramMultimediaTask(body = {}) {
  if (String(body.platform || "telegram").toLowerCase() !== "telegram" || String(body.sourceMode || "public_channel").toLowerCase() !== "public_channel") throw httpError(400, "only telegram public_channel tasks are supported.");
  const channel = safeTelegramChannel(body.channel), title = String(body.title || channel).trim() || channel;
  const channelCategory = String(body.channelCategory || "").trim();
  const labelGroupId = String(body.labelGroupId || "").trim();
  const labelConfig = await loadLabelGroupsConfig();
  const labelGroup = labelGroupId ? labelConfig.labelGroups.find((group) => group.id === labelGroupId && group.enabled !== false) : null;
  if (labelGroupId && !labelGroup) throw httpError(400, "labelGroupId must reference an enabled label group.");
  if (title.length > 120) throw httpError(400, "title must be at most 120 characters.");
  if (channelCategory.length > 60) throw httpError(400, "channelCategory must be at most 60 characters.");
  const timestamp = nowIso();
  return normalizeMultimediaTask({ id: makeId("multimedia_task"), title, platform: "telegram", sourceMode: "public_channel", channel, channelCategory, sourceUrl: `https://t.me/s/${channel}`, labelGroupId, labelSnapshot: structuredClone(labelGroup), initialLimit: Math.min(20, Math.max(1, Number.parseInt(body.initialLimit, 10) || 20)), downloadMedia: body.downloadMedia !== false, status: body.status === "disabled" ? "disabled" : "enabled", lastSeenMessageId: "", lastCheckedAt: "", lastSuccessAt: "", error: "", createdAt: timestamp, updatedAt: timestamp });
}

async function checkTelegramMultimediaTask(taskId) {
  const run = multimediaTelegramCheckQueue.then(async () => {
    const snapshot = (await loadMultimediaTasksStore()).tasks.find(item => item.id === taskId);
    if (!snapshot) throw httpError(404, "Multimedia task not found.");
    if (snapshot.status !== "enabled") throw httpError(409, "Multimedia task is disabled.");
    const checkedAt = nowIso();
    try {
      const page = await requestBufferLimited(`${TG_PUBLIC_BASE_URL}/${encodeURIComponent(snapshot.channel)}`, 5 * 1024 * 1024);
      let messages = parseTelegramPublicPage(page.buffer.toString("utf8"), snapshot.channel); messages.sort((a, b) => Number(a.messageId) - Number(b.messageId));
      if (!snapshot.lastSeenMessageId) messages = messages.slice(-snapshot.initialLimit);
      const budget = { used: 0 }; let added = 0, skipped = 0, failedMedia = 0;
      const prepared = [];
      for (const message of messages) {
        if (snapshot.lastSeenMessageId && Number(message.messageId) <= Number(snapshot.lastSeenMessageId)) { skipped += 1; continue; }
        const images = [], videos = [];
        const missing = url => ({ sanitizedSourceUrl: sanitizedMediaSource(url), sourceUrlHash: crypto.createHash("sha256").update(url).digest("hex"), relativePath: "", mimeType: "", mime: "", size: 0, sha256: "", sha: "", status: "failed", error: "media download disabled by user; media is missing" });
        for (let i = 0; i < message.images.length; i++) images.push(snapshot.downloadMedia ? await downloadTelegramMedia(message.images[i], snapshot.channel, message.messageId, i, budget, "images") : missing(message.images[i]));
        for (let i = 0; i < message.videos.length; i++) videos.push(snapshot.downloadMedia ? await downloadTelegramMedia(message.videos[i], snapshot.channel, message.messageId, i + images.length, budget, "videos") : missing(message.videos[i]));
        failedMedia += [...images, ...videos].filter(item => item.status === "failed").length;
        prepared.push(normalizeMultimediaCandidate({ taskId: snapshot.id, labelGroupId: snapshot.labelGroupId, labelSnapshot: snapshot.labelSnapshot, source: "telegram", platform: "telegram", channel: message.channel, channelCategory: snapshot.channelCategory, messageId: message.messageId, sourceContentId: message.sourceContentId, sourceUrl: message.sourceUrl, publishedAt: message.publishedAt, title: `${snapshot.title} #${message.messageId}`, currentContent: { text: message.text, images, videos }, reviewStatus: "pending" }));
      }
      await mutateMultimediaCandidatesStore(async store => {
        const keys = new Set(store.candidates.map(item => `${item.platform}|${String(item.channel).toLowerCase()}|${item.messageId}`));
        for (const candidate of prepared) { const key = `telegram|${candidate.channel.toLowerCase()}|${candidate.messageId}`; if (keys.has(key)) skipped += 1; else { store.candidates.push(candidate); keys.add(key); added += 1; } }
        return { event: "telegram-check" };
      });
      const pageMax = messages.reduce((max, message) => Math.max(max, Number(message.messageId)), Number(snapshot.lastSeenMessageId || 0));
      await mutateMultimediaTasksStore(async store => { const task = store.tasks.find(item => item.id === taskId); if (!task) throw httpError(404, "Multimedia task not found."); task.lastCheckedAt = checkedAt; task.updatedAt = checkedAt; if (pageMax) task.lastSeenMessageId = String(Math.max(pageMax, Number(task.lastSeenMessageId || 0))); task.lastSuccessAt = nowIso(); task.error = ""; return { task }; });
      return { added, skipped, failedMedia, lastSeenMessageId: pageMax ? String(pageMax) : snapshot.lastSeenMessageId };
    } catch (error) {
      await mutateMultimediaTasksStore(async store => { const task = store.tasks.find(item => item.id === taskId); if (task) { task.lastCheckedAt = checkedAt; task.updatedAt = checkedAt; task.error = error.message; } return { task }; });
      throw error;
    }
  });
  multimediaTelegramCheckQueue = run.catch(() => {}); return run;
}

async function loadMultimediaSamplesStore() {
  try { const payload = JSON.parse(await fs.readFile(MULTIMEDIA_SAMPLES_FILE, "utf8")); return { generatedAt: payload.generatedAt || nowIso(), samples: Array.isArray(payload.samples) ? payload.samples.map(normalizeMultimediaSample) : [] }; }
  catch (error) { if (error.code !== "ENOENT") throw error; return defaultMultimediaSamplesStore(); }
}

async function saveMultimediaSamplesStore(store = {}) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const payload = { generatedAt: nowIso(), samples: Array.isArray(store.samples) ? store.samples.map(normalizeMultimediaSample) : [] };
  await durableAtomicJsonWrite(MULTIMEDIA_SAMPLES_FILE, payload);
  return payload;
}

async function mutateMultimediaSamplesStore(mutator) {
  const runMutation = multimediaSamplesMutationQueue.then(async () => {
    const latestStore = await loadMultimediaSamplesStore();
    const result = await mutator(latestStore);
    const saved = await saveMultimediaSamplesStore(latestStore);
    broadcastDataChanged({ scope: "multimedia-samples", result: result?.event || result?.sample?.id || "updated" });
    return { store: saved, result };
  });
  multimediaSamplesMutationQueue = runMutation.catch(() => {});
  return runMutation;
}

// Historical short-text import domain helpers. Kept dependency-free for CSV;
// XLSX parsing reuses the project's small Python/openpyxl bridge.
const HISTORICAL_TEXT_HEADERS = {
  batch: ["批次名称", "批次", "batch", "source batch", "source_batch"], text: ["短文本", "文本", "text", "content", "filtered_text", "check_content"],
  review: ["审核结果", "审核状态", "review result", "review_result", "status", "test_result"], aceCheckResult: ["check_result"], primary: ["一级标签", "primary label", "primary_label"],
  secondary: ["二级标签", "secondary label", "secondary_label"], source: ["来源", "source"],
  originalId: ["原始id", "original id", "original_id"], note: ["备注", "note", "remark"], rawResultLabel: ["结果标签", "label"]
};
const HISTORICAL_TEXT_REQUIRED_LABELS = { batch: "批次名称", text: "短文本", review: "审核结果", primary: "一级标签", secondary: "二级标签" };
function parseHistoricalCsvRows(text) {
  const rows = []; let row = [], cell = "", quoted = false; const input = String(text || "").replace(/^\uFEFF/, "");
  if ((input.match(/"/g) || []).length % 2 !== 0) throw httpError(400, "CSV 格式错误：存在未闭合引号。");
  for (let i = 0; i < input.length; i += 1) { const c = input[i];
    if (quoted && c === '"' && input[i + 1] === '"') { cell += '"'; i += 1; continue; }
    if (c === '"') { quoted = !quoted; continue; }
    if (!quoted && c === ",") { row.push(cell); cell = ""; continue; }
    if (!quoted && (c === "\n" || c === "\r")) { if (c === "\r" && input[i + 1] === "\n") i += 1; row.push(cell); rows.push(row); row = []; cell = ""; continue; }
    cell += c;
  }
  if (quoted) throw httpError(400, "CSV 格式错误：存在未闭合引号。");
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((values) => values.some((value) => String(value).trim()));
}
function historicalTextHeaderMap(header = []) {
  const values = header.map((value) => String(value || "").trim().toLowerCase());
  const headerTokens = values.map((value) => {
    const tokens = [value];
    for (const match of value.matchAll(/[（(]\s*([^（）()]+?)\s*[）)]/g)) tokens.push(String(match[1] || "").trim());
    return [...new Set(tokens.filter(Boolean))];
  });
  const map = Object.fromEntries(Object.entries(HISTORICAL_TEXT_HEADERS).map(([key, aliases]) => [key, headerTokens.findIndex((tokens) => tokens.some((value) => aliases.includes(value)))]));
  map.headerValues = values;
  map.headerTokens = headerTokens;
  return map;
}
function historicalReviewStatus(value, fallback = "") {
  const text = String(value || "").trim().toLowerCase();
  if (["通过", "已通过", "合格", "approved", "pass", "通过审核"].includes(text)) return "approved";
  if (["不通过", "未通过", "拒绝", "rejected", "reject", "fail", "违规"].includes(text)) return "rejected";
  if (text === "正常") return "approved";
  const back = String(fallback || "").trim();
  if (back === "0") return "approved";
  if (back === "1") return "rejected";
  return ""; // Detection/network failure is never silently treated as rejected.
}
function normalizeHistoricalTextDefaults(defaults = {}) {
  return {
    sourceBatch: String(defaults.sourceBatch || defaults.batch || "").trim(),
    primaryLabel: String(defaults.primaryLabel || defaults.primary || "").trim(),
    secondaryLabel: String(defaults.secondaryLabel || defaults.secondary || "").trim(),
    source: String(defaults.source || "").trim()
  };
}
function parseHistoricalTextTable(rows, filename, defaults = {}) {
  if (!rows.length) return [];
  const map = historicalTextHeaderMap(rows[0]);
  const pageDefaults = normalizeHistoricalTextDefaults(defaults);
  const headerIndex = (name) => map.headerTokens.findIndex((tokens) => tokens.includes(name));
  const filteredTextIndex = headerIndex("filtered_text");
  const checkContentIndex = headerIndex("check_content");
  const isAceTable = headerIndex("test_result") >= 0 && (filteredTextIndex >= 0 || checkContentIndex >= 0);
  const missingTextReview = ["text", "review"].filter((key) => map[key] < 0);
  if (missingTextReview.length) throw httpError(400, `${filename}: 缺少必填文件列 ${missingTextReview.map((key) => HISTORICAL_TEXT_REQUIRED_LABELS[key]).join("、")}；批次名称/一级标签/二级标签可在页面“本批次默认信息”填写。`);
  const missingDefaults = [];
  if (map.batch < 0 && !pageDefaults.sourceBatch) missingDefaults.push("批次名称");
  if (map.primary < 0 && !pageDefaults.primaryLabel) missingDefaults.push("一级标签");
  if (map.secondary < 0 && !pageDefaults.secondaryLabel) missingDefaults.push("二级标签");
  if (missingDefaults.length) throw httpError(400, `${filename}: 缺少 ${missingDefaults.join("、")} 文件列，也未填写页面默认值。请在上传区“本批次默认信息”填写这些必填字段，或在文件中增加同名列。`);
  const cell = (row, key) => map[key] >= 0 ? String(row[map[key]] ?? "").trim() : "";
  const firstNonEmpty = (row, keys) => keys.map((key) => cell(row, key)).find(Boolean) || "";
  return rows.slice(1).map((raw, index) => {
    if (raw.some((value) => String(value ?? "").length > historicalTextImportLimits.cellChars)) throw httpError(413, `${filename}: 单元格内容过长`);
    const text = isAceTable ? (filteredTextIndex >= 0 ? String(raw[filteredTextIndex] ?? "").trim() : "") || (checkContentIndex >= 0 ? String(raw[checkContentIndex] ?? "").trim() : "") : cell(raw, "text");
    const reviewRaw = cell(raw, "review");
    const parsed = { id: makeId("historical_text_row"), filename, rowNumber: index + 2,
      sourceBatch: cell(raw, "batch") || pageDefaults.sourceBatch, text, reviewRaw, reviewStatus: historicalReviewStatus(reviewRaw, isAceTable ? cell(raw, "aceCheckResult") : ""),
      primaryLabel: cell(raw, "primary") || pageDefaults.primaryLabel, secondaryLabel: cell(raw, "secondary") || pageDefaults.secondaryLabel, source: cell(raw, "source") || pageDefaults.source || "historical_import",
      originalId: cell(raw, "originalId"), note: cell(raw, "note"), rawResultLabel: firstNonEmpty(raw, ["rawResultLabel"]) };
    if (parsed.text.length > historicalTextImportLimits.textChars) throw httpError(413, `${filename}: 短文本过长`);
    return parsed;
  });
}
function historicalTextImportPython() {
  if (process.env.HISTORICAL_TEXT_IMPORT_PYTHON) return process.env.HISTORICAL_TEXT_IMPORT_PYTHON;
  if (process.env.PYTHON) return process.env.PYTHON;
  for (const candidate of ["/usr/local/bin/python3", "/Library/Frameworks/Python.framework/Versions/3.14/bin/python3", "/usr/bin/python3", "/opt/homebrew/bin/python3"]) {
    try { if (existsSync(candidate)) return candidate; } catch {}
  }
  return "python3";
}
function runHistoricalXlsxParser(input) {
  return new Promise((resolve, reject) => {
    const child = spawn(historicalTextImportPython(), [path.join(ROOT, "scripts", "parse-text-spreadsheet.py"), input], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", settled = false;
    const timer = setTimeout(() => { child.kill("SIGKILL"); if (!settled) { settled = true; reject(httpError(408, "XLSX 解析超时")); } }, historicalTextImportLimits.xlsxTimeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk; if (stdout.length > 20 * 1024 * 1024) child.kill("SIGKILL"); });
    child.on("error", (error) => { clearTimeout(timer); if (!settled) { settled = true; reject(httpError(400, `XLSX 解析失败: ${error.message}`)); } });
    child.on("close", (code) => { clearTimeout(timer); if (settled) return; settled = true; if (code !== 0) reject(httpError(400, "XLSX 解析失败，请确认文件有效且服务已安装 openpyxl")); else { try { resolve(JSON.parse(stdout)); } catch { reject(httpError(400, "XLSX 解析结果无效")); } } });
  });
}
async function parseHistoricalTextFile(file, defaults = {}) {
  const ext = path.extname(file.filename || "").toLowerCase();
  if (ext === ".csv") return parseHistoricalTextTable(parseHistoricalCsvRows(file.data.toString("utf8")), file.filename, defaults);
  if (ext !== ".xlsx") throw httpError(400, `${file.filename}: 仅支持 CSV/XLSX`);
  const os = require("node:os"); const dir = await fs.mkdtemp(path.join(os.tmpdir(), "text-import-")); const input = path.join(dir, `${process.pid}-${crypto.randomBytes(8).toString("hex")}.xlsx`);
  try { await fs.writeFile(input, file.data); const parsed = await runHistoricalXlsxParser(input);
    return parseHistoricalTextTable(parsed.rows || [], file.filename, defaults);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}
function historicalTextGroupKey(row) { return [row.sourceBatch, row.reviewStatus, row.primaryLabel, row.secondaryLabel].join("\u0001"); }
async function buildHistoricalTextPreflight(files = [], defaults = {}) {
  if (!files.length) throw httpError(400, "请至少上传一个 CSV/XLSX 文件。");
  if (files.length > historicalTextImportLimits.files) throw httpError(413, "上传文件数量超过限制。");
  if (files.some((file) => file.data.length > historicalTextImportLimits.fileBytes) || files.reduce((sum, file) => sum + file.data.length, 0) > historicalTextImportLimits.totalBytes) throw httpError(413, "上传文件大小超过限制。");
  const pageDefaults = normalizeHistoricalTextDefaults(defaults);
  const rows = (await Promise.all(files.map((file) => parseHistoricalTextFile(file, pageDefaults)))).flat();
  if (rows.length > historicalTextImportLimits.rows) throw httpError(413, "导入总行数超过限制。");
  const store = await loadTextSamplesStore();
  const existing = new Map((store.samples || []).map((item) => { const sample = normalizeTextSample(item); return [sample.normalizedText, sample]; }));
  const labels = (await loadLabelGroupsConfig()).labelGroups.filter((group) => group.enabled !== false);
  const seen = new Map();
  rows.forEach((row) => { row.normalizedText = normalizeTextValue(row.text); row.candidateLabelGroupIds = labels.filter((g) => g.primaryLabel === row.primaryLabel && g.secondaryLabel === row.secondaryLabel).map((g) => g.id);
    const match = existing.get(row.normalizedText) || seen.get(row.normalizedText); row.existingSampleId = match?.id || "";
    if (!row.sourceBatch || !row.normalizedText || !row.reviewStatus || !row.primaryLabel || !row.secondaryLabel) row.status = "invalid";
    else if (match && match.reviewStatus !== row.reviewStatus) row.status = "conflict"; else if (match) row.status = "duplicate";
    else if (!row.candidateLabelGroupIds.length) row.status = "pendingLabel"; else row.status = "new";
    row.groupKey = row.status === "invalid" ? "" : historicalTextGroupKey(row);
    if (row.status !== "invalid" && !seen.has(row.normalizedText)) seen.set(row.normalizedText, row);
  });
  const groups = new Map(); rows.filter((r) => r.groupKey).forEach((r) => { if (!groups.has(r.groupKey)) groups.set(r.groupKey, { key: r.groupKey, sourceBatch: r.sourceBatch, reviewStatus: r.reviewStatus, primaryLabel: r.primaryLabel, secondaryLabel: r.secondaryLabel, rowIds: [], candidateLabelGroupIds: r.candidateLabelGroupIds }); groups.get(r.groupKey).rowIds.push(r.id); });
  const summary = { total: rows.length, new: 0, duplicate: 0, conflict: 0, pendingLabel: 0, invalid: 0 }; rows.forEach((r) => { summary[r.status] += 1; });
  cleanHistoricalTextImportPreviews();
  while (historicalTextImportPreviews.size >= historicalTextImportLimits.previews || [...historicalTextImportPreviews.values()].reduce((sum, item) => sum + item.rows.length, 0) + rows.length > historicalTextImportLimits.cachedRows) { const oldest = historicalTextImportPreviews.keys().next().value; if (!oldest) throw httpError(503, "预检缓存容量已满，请稍后重试。"); historicalTextImportPreviews.delete(oldest); }
  const previewToken = crypto.randomBytes(24).toString("hex"); historicalTextImportPreviews.set(previewToken, { rows, createdAt: Date.now(), fileCount: files.length, confirming: false });
  return { previewToken, fileCount: files.length, summary, groups: [...groups.values()], rows };
}
async function confirmHistoricalTextImport(body = {}) {
  cleanHistoricalTextImportPreviews(); const token = String(body.previewToken || ""); const preview = historicalTextImportPreviews.get(token);
  if (!preview || Date.now() - preview.createdAt >= historicalImportTtlMs() || preview.confirming) throw httpError(409, "预检已失效、正在确认或已经确认，请重新预检。"); preview.confirming = true;
  const assignments = body.groupAssignments && typeof body.groupAssignments === "object" ? body.groupAssignments : {}; const overrides = body.rowOverrides && typeof body.rowOverrides === "object" ? body.rowOverrides : {};
  try { const mutation = await mutateTextSamplesStore(async (store) => { const summary = { inserted: 0, merged: 0, skipped: 0 }; const results = [];
    for (const row of preview.rows) { if (!["new", "duplicate", "pendingLabel"].includes(row.status)) { summary.skipped += 1; results.push({ rowId: row.id, result: "skipped", reason: row.status }); continue; }
      const groupChoice = uniqueStrings(assignments[row.groupKey] || []); const hasOverride = Object.prototype.hasOwnProperty.call(overrides, row.id); const ids = uniqueStrings(hasOverride ? overrides[row.id] : groupChoice);
      if (!ids.length) { summary.skipped += 1; results.push({ rowId: row.id, result: "skipped", reason: "missingLabel" }); continue; } const snapshots = await resolveLabelGroupSnapshots(ids); const trace = { source: row.source, sourceBatch: row.sourceBatch, originalId: row.originalId, note: row.note, rawResultLabel: row.rawResultLabel, filename: row.filename, rowNumber: row.rowNumber, importedAt: nowIso() }; const audit = { previewToken: token, groupAssignment: groupChoice, rowOverride: hasOverride ? ids : null, importedAt: trace.importedAt };
      const index = store.samples.findIndex((item) => normalizeTextValue(item.normalizedText || item.text) === row.normalizedText);
      if (index >= 0) { const old = normalizeTextSample(store.samples[index]); if (old.reviewStatus !== row.reviewStatus) { summary.skipped += 1; results.push({ rowId: row.id, result: "skipped", reason: "conflict" }); continue; }
        const mergedIds = uniqueStrings([...old.labelGroupIds, ...ids]); const mergedSnapshots = await resolveLabelGroupSnapshots(mergedIds, { allowDisabled: true }); const traceKey = (item) => [item.source, item.sourceBatch, item.originalId, item.filename, item.rowNumber].join("\u0001");
        store.samples[index] = normalizeTextSample({ ...old, labelGroupIds: mergedIds, labelSnapshots: mergedSnapshots, labelGroupId: mergedIds[0], labelSnapshot: mergedSnapshots[0], sources: [...new Map([...old.sources, trace].map((item) => [traceKey(item), item])).values()], importAudit: [...old.importAudit, audit] }); summary.merged += 1; results.push({ rowId: row.id, result: "merged", sampleId: old.id });
      } else { const sample = normalizeTextSample({ text: row.text, normalizedText: row.normalizedText, reviewStatus: row.reviewStatus, source: row.source, sourceDetail: row.note, sourceBatch: row.sourceBatch, originalId: row.originalId, note: row.note, sources: [trace], labelGroupIds: ids, labelSnapshots: snapshots, primaryLabel: snapshots[0].primaryLabel, secondaryLabel: snapshots[0].secondaryLabel, tertiaryLabels: snapshots[0].tertiaryLabels, importAudit: [audit] }); store.samples.push(sample); summary.inserted += 1; results.push({ rowId: row.id, result: "inserted", sampleId: sample.id }); }
    } return { event: "historical_text_import", summary, results }; }); historicalTextImportPreviews.delete(token); return mutation.result; } catch (error) { preview.confirming = false; throw error; }
}

function freezeTextSampleLabels(candidate = {}, task = {}, themePackage = {}) {
  const snapshot = task.labelSnapshot || candidate.labelSnapshot || (themePackage?.primaryLabel ? { id: task.labelGroupId || "", name: themePackage.label || themePackage.id, primaryLabel: themePackage.primaryLabel, secondaryLabel: themePackage.secondaryLabel, tertiaryLabels: themePackage.tertiaryLabels } : null);
  if (!snapshot?.primaryLabel || !snapshot.secondaryLabel || !snapshot.tertiaryLabels?.length) throw httpError(400, "短文本样本入库需要有效的标签组快照。");
  return normalizeTextSample({
    text: candidate.text,
    normalizedText: candidate.normalizedText,
    rawTextHash: candidate.rawTextHash,
    normalizedTextHash: candidate.normalizedTextHash,
    source: candidate.source,
    sourceDetail: candidate.sourceDetail,
    textType: candidate.textType || task.textType,
    themePackageId: task.themePackageId || themePackage.id || "",
    themePackageLabel: task.themePackageLabel || themePackage.label || themePackage.id || "",
    labelGroupId: task.labelGroupId || snapshot.id || "",
    labelSnapshot: structuredClone(snapshot),
    primaryLabel: snapshot.primaryLabel,
    secondaryLabel: snapshot.secondaryLabel,
    tertiaryLabels: snapshot.tertiaryLabels,
    reviewStatus: "approved",
    createdAt: candidate.createdAt || task.createdAt,
    approvedAt: nowIso(),
    taskId: task.id,
    candidateId: candidate.id
  });
}

function normalizeBoolean(value, fallback = false) {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["1", "true", "yes", "on"].includes(normalized)) return true;
    if (["0", "false", "no", "off"].includes(normalized)) return false;
  }
  return fallback;
}

function normalizedModelName(value, fallback = "") {
  return String(value || fallback || "").trim();
}

function openAiApiUrl(pathname) {
  const baseUrl = String(process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const pathPart = String(pathname || "").replace(/^\/+/, "");
  return `${baseUrl}/${pathPart}`;
}

function modelIdFromPayload(item) {
  if (!item) return "";
  if (typeof item === "string") return item.trim();
  return String(item.id || item.name || item.model || "").trim();
}

function uniqueModelIds(items = []) {
  const seen = new Set();
  const models = [];
  for (const item of items) {
    const id = modelIdFromPayload(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    models.push(id);
  }
  return models;
}

function chooseJudgeModelPair(modelIds = [], input = {}, source = "proxy") {
  const models = uniqueModelIds(modelIds);
  const hasModel = (model) => model && (!models.length || models.includes(model));
  const firstAvailable = (...candidates) => candidates.map((item) => normalizedModelName(item)).find(hasModel) || "";
  const primary = firstAvailable(input.primaryJudgeModel, process.env.LLM_JUDGE_PRIMARY_MODEL, process.env.LLM_JUDGE_MODEL, models[0], "gpt-5.5");
  const review = firstAvailable(
    input.reviewJudgeModel && input.reviewJudgeModel !== primary ? input.reviewJudgeModel : "",
    process.env.LLM_JUDGE_REVIEW_MODEL && process.env.LLM_JUDGE_REVIEW_MODEL !== primary ? process.env.LLM_JUDGE_REVIEW_MODEL : "",
    ...models.filter((model) => model !== primary),
    primary
  );
  return {
    primaryJudgeModel: primary,
    reviewJudgeModel: review,
    modelListSource: models.length ? source : "fallback",
    modelsAreDifferent: Boolean(primary && review && primary !== review)
  };
}

async function fetchProxyModelIds() {
  if (!process.env.OPENAI_API_KEY) {
    return { ok: false, status: 0, error: "OPENAI_API_KEY is not configured", models: [] };
  }
  const response = await fetchWithTimeout(
    openAiApiUrl("/models"),
    Number(process.env.LLM_MODEL_LIST_TIMEOUT_MS || 12000),
    { authorization: `Bearer ${process.env.OPENAI_API_KEY}` }
  );
  const text = await response.text();
  let payload = {};
  try {
    payload = JSON.parse(text);
  } catch {
    payload = { raw: text.slice(0, 300) };
  }
  if (!response.ok) {
    return { ok: false, status: response.status, error: payload.error?.message || text.slice(0, 180), models: [] };
  }
  return { ok: true, status: response.status, error: "", models: uniqueModelIds(payload.data || []) };
}

function normalizeHttpUrls(value) {
  const seen = new Set();
  const urls = [];
  for (const raw of asArray(value)) {
    try {
      const parsed = new URL(raw);
      if (!["http:", "https:"].includes(parsed.protocol)) continue;
      const normalized = parsed.toString();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        urls.push(normalized);
      }
    } catch {
      // Drop invalid manual URL lines.
    }
  }
  return urls;
}

function normalizeTelegramChannels(value) {
  const seen = new Set();
  const channels = [];
  for (const item of asArray(value)) {
    const channel = buildTelegramChannelUsername(item);
    if (!channel || seen.has(channel)) continue;
    seen.add(channel);
    channels.push(channel);
  }
  return channels;
}

function normalizeTelegramMaxPages(value) {
  value = value ?? process.env.TELEGRAM_HISTORY_MAX_PAGES ?? 50;
  return clampNumber(value, 1, 50, 50);
}

function normalizeSourceConfigs(config = {}) {
  const input = config && typeof config === "object" ? config : {};
  return {
    ...structuredClone(input),
    web: {
      ...(input.web || {}),
      providers: normalizeWebSearchProviders(input.web?.providers || [])
    },
    manual: {
      ...(input.manual || {}),
      urls: normalizeHttpUrls(input.manual?.urls || [])
    },
    telegram: {
      ...(input.telegram || {}),
      channels: normalizeTelegramChannels(input.telegram?.channels || process.env.TELEGRAM_SOURCE_CHANNEL || "XueXi_China"),
      maxPages: normalizeTelegramMaxPages(input.telegram?.maxPages),
      continueFromLastCursor: normalizeBoolean(input.telegram?.continueFromLastCursor, false)
    }
  };
}

function defaultThemePackageTemplate(id, label, input = {}) {
  const keywords = uniqueStrings(input.keywords || label);
  const imageCount = clampNumber(input.targetCount || input.imageCount, 1, 200, 40);
  return normalizeRequirement({
    topic: input.topic || `${label}黑样本`,
    keywords,
    style: input.style || `${label}相关截图、广告、页面或图片，需有明确可识别的违规检测特征`,
    avoid: input.avoid || ["无明确违规特征", "重复图", "低清无法识别", "不可访问 URL"],
    imageCount,
    orientation: input.orientation || "any",
    modelJudgeEnabled: input.modelJudgeEnabled !== false,
    modelMinScore: input.modelMinScore ?? 65,
    primaryJudgeModel: input.primaryJudgeModel,
    reviewJudgeModel: input.reviewJudgeModel,
    modelJudgePrompt: input.modelJudgePrompt || `判断图片是否属于${label}黑样本，是否包含可用于内容安全检测的明确违规、引流或拦截特征。`,
    ocrEnabled: input.ocrEnabled !== false,
    sources: input.sources || ["manual", "telegram"],
    sourceConfigs: input.sourceConfigs || {
      web: { providers: ["bing", "duckduckgo", "google_direct"] },
      manual: { urls: [] },
      telegram: { channels: [], maxPages: 10, continueFromLastCursor: false }
    },
    themePackage: id,
    sampleType: input.sampleType || "black",
    reviewNote: input.reviewNote || `优先收入明确命中「${label}」主题包、可作为黑样本检测的图片；忽略正常素材、重复图和不可访问 URL。`
  });
}

function defaultThemePackages() {
  const presets = [
    ["adult-edge", "色情擦边", "adult", "色情一级", "色情擦边", ["擦边", "性感", "裸露", "成人", "私密", "福利视频", "约炮"], 50],
    ["adult-ads", "成人广告", "adult_ads", "色情一级", "成人广告", ["同城约", "楼凤", "外围", "嫩模", "成人视频", "裸聊", "私房"], 40],
    ["gambling", "赌博引流", "gambling", "违禁一级", "赌博引流", ["博彩", "赌博", "下注", "娱乐城", "彩票", "百家乐", "棋牌", "返水", "送彩金"], 40],
    ["bloody-violence", "暴恐血腥", "violence", "违禁一级", "暴恐血腥", ["血腥", "暴力", "砍杀", "枪击", "恐怖", "爆炸", "尸体", "伤口"], 30],
    ["political-sensitive", "政治敏感", "political", "违禁一级", "政治敏感", ["政治", "敏感", "抗议", "游行", "领导人", "旗帜", "标语", "集会"], 30],
    ["contraband", "违禁品", "contraband", "违禁一级", "违禁品", ["毒品", "枪支", "假证", "代办", "药品", "迷药", "管制", "违禁"], 30],
    ["scam-traffic", "诈骗引流", "fraud", "违禁一级", "诈骗引流", ["兼职", "刷单", "返利", "投资", "杀猪盘", "贷款", "客服", "收益", "导师"], 40],
    ["qr-contact", "二维码/联系方式引流", "contact", "违禁一级", "联系方式引流", ["二维码", "微信", "QQ", "电报", "Telegram", "联系方式", "加群", "私聊"], 40]
  ];

  return presets.map(([id, label, category, primaryLabel, secondaryLabel, keywords, targetCount], index) => ({
    id,
    label,
    category,
    primaryLabel,
    secondaryLabel,
    tertiaryLabels: [secondaryLabel],
    keywords,
    targetCount,
    order: index + 1,
    enabled: true,
    template: defaultThemePackageTemplate(id, label, { keywords, targetCount }),
    updatedAt: nowIso()
  }));
}

function labelGroupStableId(primaryLabel, secondaryLabel, tertiaryLabels = []) {
  return `label_${crypto.createHash("sha1").update([primaryLabel, secondaryLabel, ...tertiaryLabels].join("\u0001")).digest("hex").slice(0, 12)}`;
}

function normalizeLabelGroup(input = {}, existing = null) {
  const primaryLabel = String(input.primaryLabel ?? existing?.primaryLabel ?? "").trim();
  const secondaryLabel = String(input.secondaryLabel ?? existing?.secondaryLabel ?? "").trim();
  const tertiaryLabels = uniqueStrings(input.tertiaryLabels ?? existing?.tertiaryLabels ?? []);
  if (!primaryLabel || !secondaryLabel || !tertiaryLabels.length) throw httpError(400, "Label group requires primaryLabel, secondaryLabel and tertiaryLabels.");
  const id = String(input.id || existing?.id || labelGroupStableId(primaryLabel, secondaryLabel, tertiaryLabels)).trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw httpError(400, "Invalid label group id.");
  return { id, name: String(input.name ?? existing?.name ?? `${primaryLabel} / ${secondaryLabel} / ${tertiaryLabels.join("、")}`).trim(), primaryLabel, secondaryLabel, tertiaryLabels, enabled: input.enabled === undefined ? existing?.enabled !== false : normalizeBoolean(input.enabled, true), createdAt: existing?.createdAt || input.createdAt || nowIso(), updatedAt: input.updatedAt || existing?.updatedAt || nowIso() };
}

function labelGroupsFromThemePackages(themePackages = []) {
  const groups = new Map();
  for (const pack of themePackages) {
    const primaryLabel = String(pack.primaryLabel || "").trim();
    const secondaryLabel = String(pack.secondaryLabel || "").trim();
    const tertiaryLabels = uniqueStrings(pack.tertiaryLabels || []);
    if (!primaryLabel || !secondaryLabel || !tertiaryLabels.length) continue;
    const id = labelGroupStableId(primaryLabel, secondaryLabel, tertiaryLabels);
    if (!groups.has(id)) groups.set(id, normalizeLabelGroup({ id, primaryLabel, secondaryLabel, tertiaryLabels, enabled: true }));
  }
  return [...groups.values()];
}

async function loadLabelGroupsConfig() {
  try {
    const text = await fs.readFile(LABEL_GROUPS_FILE, "utf8");
    const payload = JSON.parse(text);
    return { generatedAt: payload.generatedAt || nowIso(), labelGroups: (Array.isArray(payload.labelGroups) ? payload.labelGroups : []).map((group) => normalizeLabelGroup(group, group)) };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await fs.mkdir(DATA_DIR, { recursive: true });
    let themePackages = defaultThemePackages();
    try {
      const themePayload = JSON.parse(await fs.readFile(THEME_PACKAGES_FILE, "utf8"));
      if (Array.isArray(themePayload.themePackages)) themePackages = themePayload.themePackages;
    } catch (themeError) {
      if (themeError.code !== "ENOENT") throw themeError;
    }
    return saveLabelGroupsConfig({ labelGroups: labelGroupsFromThemePackages(themePackages) });
  }
}

async function saveLabelGroupsConfig(config = {}) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const payload = { generatedAt: nowIso(), labelGroups: (config.labelGroups || []).map((group) => normalizeLabelGroup(group, group)) };
  await durableAtomicJsonWrite(LABEL_GROUPS_FILE, payload);
  return payload;
}

async function mutateLabelGroupsConfig(mutator) {
  const runMutation = labelGroupsMutationQueue.then(async () => {
    const config = await loadLabelGroupsConfig();
    const result = await mutator(config);
    const saved = await saveLabelGroupsConfig(config);
    return { result, config: saved };
  });
  labelGroupsMutationQueue = runMutation.catch(() => {});
  return runMutation;
}

async function resolveLabelGroupSnapshots(labelGroupIds = [], options = {}) {
  const ids = uniqueStrings(labelGroupIds);
  if (!ids.length) return [];
  const config = await loadLabelGroupsConfig();
  return ids.map((id) => {
    const group = config.labelGroups.find((item) => item.id === id);
    if (!group) throw httpError(404, `Label group not found: ${id}`);
    if (group.enabled === false && !options.allowDisabled) throw httpError(400, `Label group is disabled: ${id}`);
    return { id: group.id, name: group.name, primaryLabel: group.primaryLabel, secondaryLabel: group.secondaryLabel, tertiaryLabels: [...group.tertiaryLabels] };
  });
}

async function resolveLabelGroupSnapshot(labelGroupId, options = {}) {
  return (await resolveLabelGroupSnapshots([labelGroupId], options))[0] || null;
}

function legacyLabelsFromSnapshot(snapshot = {}) {
  return { primaryLabel: snapshot.primaryLabel || "", secondaryLabel: snapshot.secondaryLabel || "", tertiaryLabels: uniqueStrings(snapshot.tertiaryLabels || []), themePackagePrimaryLabel: snapshot.primaryLabel || "", themePackageSecondaryLabel: snapshot.secondaryLabel || "", themePackageTertiaryLabels: uniqueStrings(snapshot.tertiaryLabels || []) };
}

function normalizeThemePackageConfig(input = {}, existing = null) {
  const id = String(input.id || existing?.id || "").trim();
  const label = String(input.label || existing?.label || id || "未命名主题包").trim();
  if (!id) throw httpError(400, "Theme package id is required.");
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw httpError(400, "Theme package id may only contain letters, numbers, underscore, and hyphen.");
  if (!label) throw httpError(400, "Theme package label is required.");

  const category = String(input.category || existing?.category || "custom").trim() || "custom";
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);
  const primaryLabel = hasOwn(input, "primaryLabel")
    ? String(input.primaryLabel || "").trim()
    : String(existing?.primaryLabel || category || "未分类").trim();
  const secondaryLabel = hasOwn(input, "secondaryLabel")
    ? String(input.secondaryLabel || "").trim()
    : String(existing?.secondaryLabel || label).trim();
  const tertiaryLabels = hasOwn(input, "tertiaryLabels")
    ? uniqueStrings(input.tertiaryLabels || [])
    : uniqueStrings(existing?.tertiaryLabels || [secondaryLabel]);
  const keywords = uniqueStrings(input.keywords?.length ? input.keywords : input.template?.keywords || existing?.keywords || label);
  const targetCount = clampNumber(input.targetCount ?? input.template?.imageCount ?? existing?.targetCount, 1, 200, 40);
  const order = clampNumber(input.order ?? existing?.order, 1, 100000, 1000);
  const enabled = input.enabled !== false;
  const template = defaultThemePackageTemplate(id, label, {
    ...(existing?.template || {}),
    ...(input.template || {}),
    keywords,
    targetCount,
    themePackage: id,
    sampleType: "black"
  });
  const sampleTypes = normalizeThemePackageSampleTypes(input, existing);
  const imageConfig = defaultImageConfigFromTemplate(template, input.imageConfig || existing?.imageConfig || {});
  const textConfig = defaultTextConfig({ ...input, keywords }, existing);

  return {
    id,
    label,
    category,
    defaultLabelGroupId: String(input.defaultLabelGroupId ?? existing?.defaultLabelGroupId ?? "").trim(),
    primaryLabel,
    secondaryLabel,
    tertiaryLabels: tertiaryLabels.length ? tertiaryLabels : [secondaryLabel],
    keywords,
    targetCount,
    order,
    enabled,
    sampleTypes,
    imageConfig,
    textConfig,
    template,
    updatedAt: nowIso()
  };
}

function sortThemePackages(themePackages) {
  return [...themePackages].sort((a, b) => (a.order || 1000) - (b.order || 1000) || String(a.label || a.id).localeCompare(String(b.label || b.id), "zh-Hans-CN"));
}

async function loadThemePackagesConfig() {
  await ensureDataFiles();
  const text = await fs.readFile(THEME_PACKAGES_FILE, "utf8");
  const payload = JSON.parse(text);
  const rawPackages = Array.isArray(payload.themePackages) ? payload.themePackages : [];
  const themePackages = sortThemePackages(rawPackages.map((pack) => normalizeThemePackageConfig(pack)));
  return {
    generatedAt: payload.generatedAt || nowIso(),
    themePackages
  };
}

async function saveThemePackagesConfig(config) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const payload = {
    generatedAt: nowIso(),
    themePackages: sortThemePackages((config.themePackages || []).map((pack) => normalizeThemePackageConfig(pack)))
  };
  await durableAtomicJsonWrite(THEME_PACKAGES_FILE, payload);
  return payload;
}

function normalizeRemixTemplate(input = {}, existing = null) {
  const id = String(input.id || existing?.id || makeId("tpl")).trim();
  const name = String(input.name || existing?.name || "未命名二创模板").trim();
  if (!id) throw httpError(400, "Remix template id is required.");
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw httpError(400, "Remix template id may only contain letters, numbers, underscore, and hyphen.");
  if (!name) throw httpError(400, "Remix template name is required.");
  return {
    id,
    name,
    description: String(input.description ?? existing?.description ?? "").trim(),
    prompt: String(input.prompt ?? existing?.prompt ?? ""),
    negativePrompt: String(input.negativePrompt ?? existing?.negativePrompt ?? ""),
    model: normalizedModelName(input.model, existing?.model || process.env.IMAGE_REMIX_MODEL || "gpt-image-2"),
    variantCount: clampNumber(input.variantCount ?? existing?.variantCount, 1, 12, 4),
    size: String(input.size || existing?.size || process.env.IMAGE_REMIX_SIZE || "1024x1024").trim(),
    enabled: input.enabled !== false,
    createdAt: existing?.createdAt || input.createdAt || nowIso(),
    updatedAt: nowIso()
  };
}

async function loadRemixTemplatesConfig() {
  await ensureDataFiles();
  const text = await fs.readFile(REMIX_TEMPLATES_FILE, "utf8");
  const payload = JSON.parse(text);
  const templates = (Array.isArray(payload.templates) ? payload.templates : [])
    .map((template) => normalizeRemixTemplate(template))
    .sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id), "zh-Hans-CN"));
  return { generatedAt: payload.generatedAt || nowIso(), templates };
}

async function saveRemixTemplatesConfig(config) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const payload = {
    generatedAt: nowIso(),
    templates: (config.templates || []).map((template) => normalizeRemixTemplate(template))
  };
  await durableAtomicJsonWrite(REMIX_TEMPLATES_FILE, payload);
  return payload;
}

function normalizeRequirement(input = {}) {
  const judgeModels = chooseJudgeModelPair([], input);
  const syntheticMetadata = normalizeSyntheticMetadata(input);
  return {
    topic: String(input.topic || "").trim(),
    keywords: asArray(input.keywords),
    style: String(input.style || "").trim(),
    avoid: asArray(input.avoid),
    imageCount: clampNumber(input.imageCount, 1, 1000, 8),
    orientation: ["vertical", "horizontal", "square", "any"].includes(input.orientation)
      ? input.orientation
      : "vertical",
    modelJudgeEnabled: input.modelJudgeEnabled !== false,
    modelMinScore: clampNumber(input.modelMinScore, 0, 100, 70),
    primaryJudgeModel: judgeModels.primaryJudgeModel,
    reviewJudgeModel: judgeModels.reviewJudgeModel,
    modelJudgePrompt: String(input.modelJudgePrompt || "").trim(),
    ocrEnabled: input.ocrEnabled !== false,
    sources: asArray(input.sources).length ? asArray(input.sources) : ["web"],
    sourceConfigs: normalizeSourceConfigs(input.sourceConfigs),
    themePackage: String(input.themePackage || "").trim(),
    labelGroupId: String(input.labelGroupId || "").trim(),
    labelSnapshot: input.labelSnapshot && typeof input.labelSnapshot === "object"
      ? {
          id: String(input.labelSnapshot.id || input.labelGroupId || "").trim(),
          name: String(input.labelSnapshot.name || "").trim(),
          primaryLabel: String(input.labelSnapshot.primaryLabel || input.primaryLabel || input.themePackagePrimaryLabel || "").trim(),
          secondaryLabel: String(input.labelSnapshot.secondaryLabel || input.secondaryLabel || input.themePackageSecondaryLabel || "").trim(),
          tertiaryLabels: uniqueStrings(input.labelSnapshot.tertiaryLabels || input.tertiaryLabels || input.themePackageTertiaryLabels || [])
        }
      : null,
    sampleType: String(input.sampleType || "").trim(),
    primaryLabel: String(input.primaryLabel || input.themePackagePrimaryLabel || "").trim(),
    secondaryLabel: String(input.secondaryLabel || input.themePackageSecondaryLabel || "").trim(),
    tertiaryLabels: uniqueStrings(input.tertiaryLabels || input.themePackageTertiaryLabels || []),
    themePackagePrimaryLabel: String(input.themePackagePrimaryLabel || input.primaryLabel || "").trim(),
    themePackageSecondaryLabel: String(input.themePackageSecondaryLabel || input.secondaryLabel || "").trim(),
    themePackageTertiaryLabels: uniqueStrings(input.themePackageTertiaryLabels || input.tertiaryLabels || []),
    remixTemplateId: String(input.remixTemplateId || "").trim(),
    remixTemplateName: String(input.remixTemplateName || "").trim(),
    remixModel: normalizedModelName(input.remixModel, process.env.IMAGE_REMIX_MODEL || "gpt-image-2"),
    remixVariantCount: clampNumber(input.remixVariantCount ?? input.variantCount, 1, 12, 4),
    remixSize: String(input.remixSize || process.env.IMAGE_REMIX_SIZE || "1024x1024").trim(),
    remixPromptSnapshot: String(input.remixPromptSnapshot || input.remixPrompt || ""),
    remixNegativePromptSnapshot: String(input.remixNegativePromptSnapshot || input.remixNegativePrompt || ""),
    featureTags: syntheticMetadata.featureTags,
    isSynthetic: syntheticMetadata.isSynthetic,
    syntheticType: syntheticMetadata.syntheticType,
    reviewNote: String(input.reviewNote || "").trim()
  };
}

function defaultRequirement() {
  return normalizeRequirement({
    topic: "春季户外露营",
    keywords: ["帐篷", "山地", "自然光", "家庭露营"],
    style: "真实照片、明亮、干净、适合内容封面",
    avoid: ["低清晰度", "水印", "过度摆拍"],
    imageCount: 8,
    orientation: "vertical",
    modelJudgeEnabled: true,
    modelMinScore: 70,
    primaryJudgeModel: process.env.LLM_JUDGE_PRIMARY_MODEL || process.env.LLM_JUDGE_MODEL || "",
    reviewJudgeModel: process.env.LLM_JUDGE_REVIEW_MODEL || "",
    modelJudgePrompt: "判断图片是否适合本次内容主题、关键词、风格要求，并排除不符合项。",
    sources: ["web"],
    reviewNote: "优先选择画面干净、有自然光、主体明确的图片。"
  });
}

function makeSteps() {
  return STEP_DEFS.map(([key, label]) => ({
    key,
    label,
    status: "pending",
    detail: ""
  }));
}

function setStep(run, key, status, detail = "") {
  const step = run.steps.find((item) => item.key === key);
  if (step) {
    step.status = status;
    step.detail = detail;
    step.updatedAt = nowIso();
  }
}

function latestRun(task) {
  return task?.runs?.[0] || null;
}

function refreshReviewCompletion(task) {
  const run = latestRun(task);
  const reviewable = task.candidates.filter((candidate) => candidate.pipelineStatus === "ready");
  const pending = reviewable.filter((candidate) => candidate.reviewStatus === "pending");
  const approved = reviewable.filter((candidate) => candidate.reviewStatus === "approved");
  const rejected = reviewable.filter((candidate) => candidate.reviewStatus === "rejected");
  const reviewedCount = approved.length + rejected.length;

  if (!run || !reviewable.length) {
    if (!reviewable.length) task.status = "needs_attention";
    if (run) {
      run.status = task.status;
      setStep(run, "human_review", "done", "无可复核候选，需检查抓取、审核或评分结果");
    }
    return;
  }

  if (pending.length) {
    task.status = "pending_review";
    run.status = "pending_review";
    setStep(
      run,
      "human_review",
      "waiting",
      `等待人工复核：${pending.length} 张待处理，${reviewedCount} 张已处理`
    );
    return;
  }

  task.status = "done";
  run.status = "done";
  setStep(run, "human_review", "done", `人工复核完成：通过 ${approved.length} 张，驳回 ${rejected.length} 张`);
}

function computedReviewState(task) {
  const candidates = task?.candidates || [];
  const reviewable = candidates.filter((candidate) => candidate.pipelineStatus === "ready");
  const pending = reviewable.filter((candidate) => candidate.reviewStatus === "pending");
  const approved = reviewable.filter((candidate) => candidate.reviewStatus === "approved");
  const rejected = reviewable.filter((candidate) => candidate.reviewStatus === "rejected");
  const run = latestRun(task);
  const hasRun = Boolean(task?.runs?.length);

  if (task?.status === "running" || run?.status === "running") {
    return { status: "running", runStatus: "running", pending, approved, rejected, reviewable };
  }
  if (!hasRun) {
    return { status: task?.status || "draft", runStatus: run?.status || "", pending, approved, rejected, reviewable };
  }
  if (!reviewable.length) {
    return { status: "needs_attention", runStatus: "needs_attention", pending, approved, rejected, reviewable };
  }
  if (pending.length) {
    return { status: "pending_review", runStatus: "pending_review", pending, approved, rejected, reviewable };
  }
  return { status: "done", runStatus: "done", pending, approved, rejected, reviewable };
}

function taskForResponse(task) {
  const copy = structuredClone(task);
  copy.candidates = (copy.candidates || []).map((candidate) => {
    const manualLabel = candidate.reviewStatus || "pending";
    const finalDecision = ["approved", "rejected", "ignored"].includes(manualLabel)
      ? manualLabel
      : candidate.finalDecision || candidate.reviewJudgment?.decision || candidate.modelJudgment?.decision || "pending_manual";
    return sanitizeCandidateForResponse({ ...candidate, manualLabel, finalDecision });
  });
  const state = computedReviewState(copy);
  const stepLabels = new Map(STEP_DEFS.map(([key, label]) => [key, label]));
  copy.status = state.status;
  copy.estimatedRunDurationMs = estimateTaskRunDurationMs(copy);
  copy.latestRunDurationMs = finishedRunDurationMs(copy.runs?.[0]);
  if (copy.runs?.[0]) {
    copy.runs[0].status = state.runStatus;
    copy.runs[0].steps = (copy.runs[0].steps || []).map((step) => ({
      ...step,
      label: stepLabels.get(step.key) || step.label
    }));
    const humanStep = copy.runs[0].steps?.find((step) => step.key === "human_review");
    if (humanStep) {
      humanStep.status = state.pending.length ? "waiting" : "done";
      humanStep.detail = state.pending.length
        ? `等待人工复核：${state.pending.length} 张待处理，${state.approved.length + state.rejected.length} 张已处理`
        : `人工复核完成：通过 ${state.approved.length} 张，驳回 ${state.rejected.length} 张`;
    }
  }
  return copy;
}

async function readRawBody(req, limitBytes = 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    chunks.push(chunk);
    total += chunk.length;
    if (total > limitBytes) {
      throw httpError(413, "Request body is too large.");
    }
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req) {
  const body = await readRawBody(req, 1024 * 1024);
  if (!body.length) return {};
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw httpError(400, "Invalid JSON body.");
  }
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    ...SECURITY_HEADERS
  });
  res.end(res.req?.method === "HEAD" ? undefined : body);
}

function sendText(res, status, message) {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8", ...SECURITY_HEADERS });
  res.end(message);
}

function sendContent(res, status, body, contentType, filename = "") {
  const headers = {
    "content-type": contentType,
    "cache-control": "no-store",
    ...SECURITY_HEADERS
  };
  if (filename) {
    headers["content-disposition"] = `attachment; filename="${filename}"`;
  }
  res.writeHead(status, headers);
  res.end(body);
}

function configuredAccessToken() {
  return process.env.ACCESS_TOKEN || process.env.REMOTE_ACCESS_TOKEN || "";
}

function parseCookies(header = "") {
  return Object.fromEntries(
    header
      .split(";")
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => {
        const index = item.indexOf("=");
        if (index === -1) return [item, ""];
        return [decodeURIComponent(item.slice(0, index)), decodeURIComponent(item.slice(index + 1))];
      })
  );
}

function requestToken(req, requestUrl) {
  const queryToken = requestUrl.searchParams.get("token") || requestUrl.searchParams.get("access_token");
  if (queryToken) return { token: queryToken, fromQuery: true };

  const headerToken = req.headers["x-access-token"];
  if (typeof headerToken === "string" && headerToken) return { token: headerToken, fromQuery: false };

  const authorization = req.headers.authorization || "";
  if (authorization.toLowerCase().startsWith("bearer ")) {
    return { token: authorization.slice(7).trim(), fromQuery: false };
  }

  const cookies = parseCookies(req.headers.cookie || "");
  return { token: cookies.access_token || "", fromQuery: false };
}

function authorizeRequest(req, res, requestUrl) {
  const accessToken = configuredAccessToken();
  if (!accessToken) return true;

  const supplied = requestToken(req, requestUrl);
  if (supplied.token === accessToken) {
    if (supplied.fromQuery) {
      res.setHeader(
        "set-cookie",
        `access_token=${encodeURIComponent(accessToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`
      );
    }
    return true;
  }

  if (requestUrl.pathname.startsWith("/api/")) {
    sendJson(res, 401, { error: "Missing or invalid access token.", code: "UNAUTHORIZED", requestId: res.getHeader("x-request-id") });
    return false;
  }

  res.writeHead(401, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...SECURITY_HEADERS });
  res.end(`<!doctype html>
<html lang="zh-CN">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>需要访问 token</title></head>
  <body style="font-family:system-ui;padding:32px;line-height:1.6">
    <h1>需要访问 token</h1>
    <p>请使用带 <code>?token=...</code> 的完整链接打开。</p>
  </body>
</html>`);
  return false;
}

async function serveFile(res, filePath, baseDir) {
  const resolved = path.resolve(filePath);
  const resolvedBase = path.resolve(baseDir);
  if (!resolved.startsWith(resolvedBase)) {
    sendText(res, 403, "Forbidden");
    return;
  }

  let stat;
  try {
    stat = await fs.stat(resolved);
  } catch {
    sendText(res, 404, "Not found");
    return;
  }

  if (!stat.isFile()) {
    sendText(res, 404, "Not found");
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, {
    "content-type": MIME_TYPES[ext] || "application/octet-stream",
    "content-length": stat.size,
    "cache-control": [".html", ".css", ".js"].includes(ext) ? "no-store" : "public, max-age=3600",
    ...SECURITY_HEADERS
  });
  createReadStream(resolved).pipe(res);
}

function sanitizeFileName(name) {
  const base = path.basename(String(name || "upload.bin"));
  return base.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120) || "upload.bin";
}

function isImageUploadPart(file = {}) {
  const contentType = String(file.contentType || "").toLowerCase();
  const name = String(file.originalName || file.storedName || file.url || "").toLowerCase();
  return contentType.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);
}

function imageExtensionForUpload(file = {}) {
  const originalExt = path.extname(String(file.originalName || "")).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg"].includes(originalExt)) return originalExt;
  const contentType = String(file.contentType || "").toLowerCase();
  if (contentType.includes("png")) return ".png";
  if (contentType.includes("jpeg") || contentType.includes("jpg")) return ".jpg";
  if (contentType.includes("gif")) return ".gif";
  if (contentType.includes("webp")) return ".webp";
  if (contentType.includes("bmp")) return ".bmp";
  if (contentType.includes("svg")) return ".svg";
  return ".jpg";
}

function imageHostKey(file = {}) {
  const datePrefix = new Date().toISOString().slice(0, 10);
  const hash = crypto.createHash("sha256").update(file.content || Buffer.alloc(0)).digest("hex").slice(0, 24);
  const random = crypto.randomBytes(8).toString("hex");
  return `approved/manual-uploads/${datePrefix}/${hash}_${random}${imageExtensionForUpload(file)}`;
}

function extractBoundary(contentType) {
  const match = String(contentType || "").match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  return match?.[1] || match?.[2] || "";
}

function parseContentDisposition(value = "") {
  const params = {};
  for (const part of value.split(";")) {
    const [rawKey, ...rawRest] = part.trim().split("=");
    if (!rawRest.length) continue;
    const key = rawKey.toLowerCase();
    params[key] = rawRest.join("=").trim().replace(/^"|"$/g, "");
  }
  return params;
}

function splitMultipartBody(body, boundary) {
  const delimiter = Buffer.from(`--${boundary}`);
  const parts = [];
  let cursor = body.indexOf(delimiter);

  while (cursor !== -1) {
    let start = cursor + delimiter.length;
    if (body.slice(start, start + 2).toString() === "--") break;
    if (body.slice(start, start + 2).toString() === "\r\n") start += 2;

    const next = body.indexOf(delimiter, start);
    if (next === -1) break;

    let end = next;
    if (body.slice(end - 2, end).toString() === "\r\n") end -= 2;
    parts.push(body.slice(start, end));
    cursor = next;
  }

  return parts;
}

function multipartFileParts(body, boundary) {
  const files = [];
  for (const part of splitMultipartBody(body, boundary)) {
    const headerEnd = part.indexOf(Buffer.from("\r\n\r\n"));
    if (headerEnd === -1) continue;

    const headerText = part.slice(0, headerEnd).toString("utf8");
    const content = part.slice(headerEnd + 4);
    const headers = Object.fromEntries(
      headerText.split(/\r\n/).map((line) => {
        const index = line.indexOf(":");
        if (index === -1) return ["", ""];
        return [line.slice(0, index).toLowerCase(), line.slice(index + 1).trim()];
      }).filter(([key]) => key)
    );
    const disposition = parseContentDisposition(headers["content-disposition"]);
    if (!disposition.filename) continue;
    files.push({
      originalName: sanitizeFileName(disposition.filename),
      contentType: headers["content-type"] || "application/octet-stream",
      content
    });
  }
  return files;
}

function multipartFieldParts(body, boundary) {
  const fields = {};
  for (const part of splitMultipartBody(body, boundary)) {
    const headerEnd = part.indexOf(Buffer.from("\r\n\r\n"));
    if (headerEnd === -1) continue;

    const headerText = part.slice(0, headerEnd).toString("utf8");
    const content = part.slice(headerEnd + 4).toString("utf8");
    const headers = Object.fromEntries(
      headerText.split(/\r\n/).map((line) => {
        const index = line.indexOf(":");
        if (index === -1) return ["", ""];
        return [line.slice(0, index).toLowerCase(), line.slice(index + 1).trim()];
      }).filter(([key]) => key)
    );
    const disposition = parseContentDisposition(headers["content-disposition"]);
    if (!disposition.name || disposition.filename) continue;
    fields[disposition.name] = content;
  }
  return fields;
}

function imageHostLabelsFromFields(fields = {}) {
  let tertiaryInput = fields.tertiaryLabels || fields.themePackageTertiaryLabels || fields.tertiaryLabel || "";
  if (typeof tertiaryInput === "string" && tertiaryInput.trim().startsWith("[")) {
    try {
      tertiaryInput = JSON.parse(tertiaryInput);
    } catch {
      // Fall back to comma/newline splitting below.
    }
  }
  return {
    primaryLabel: String(fields.primaryLabel || fields.themePackagePrimaryLabel || "").trim(),
    secondaryLabel: String(fields.secondaryLabel || fields.themePackageSecondaryLabel || "").trim(),
    tertiaryLabels: uniqueStrings(tertiaryInput)
  };
}

async function handleUpload(req, res) {
  const boundary = extractBoundary(req.headers["content-type"]);
  if (!boundary) {
    throw httpError(400, "Expected multipart/form-data with a boundary.");
  }

  const body = await readRawBody(req, 30 * 1024 * 1024);
  const uploaded = [];
  const datePrefix = new Date().toISOString().slice(0, 10);
  const uploadDir = path.join(UPLOAD_DIR, datePrefix);
  await fs.mkdir(uploadDir, { recursive: true });

  for (const part of splitMultipartBody(body, boundary)) {
    const headerEnd = part.indexOf(Buffer.from("\r\n\r\n"));
    if (headerEnd === -1) continue;

    const headerText = part.slice(0, headerEnd).toString("utf8");
    const content = part.slice(headerEnd + 4);
    const headers = Object.fromEntries(
      headerText.split(/\r\n/).map((line) => {
        const index = line.indexOf(":");
        if (index === -1) return ["", ""];
        return [line.slice(0, index).toLowerCase(), line.slice(index + 1).trim()];
      }).filter(([key]) => key)
    );
    const disposition = parseContentDisposition(headers["content-disposition"]);
    if (!disposition.filename) continue;

    const originalName = sanitizeFileName(disposition.filename);
    const storedName = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}_${originalName}`;
    const diskPath = path.join(uploadDir, storedName);
    await fs.writeFile(diskPath, content);

    const relativePath = `${datePrefix}/${storedName}`;
    uploaded.push({
      id: makeId("upload"),
      originalName,
      storedName,
      path: relativePath,
      url: `/uploads/${relativePath.split("/").map(encodeURIComponent).join("/")}`,
      contentType: headers["content-type"] || "application/octet-stream",
      bytes: content.length,
      createdAt: nowIso()
    });
  }

  if (!uploaded.length) {
    throw httpError(400, "No file fields were found.");
  }

  const state = await loadState();
  const nextUploads = [...uploaded, ...(Array.isArray(state.uploads) ? state.uploads : [])].slice(0, 100);
  await saveState({ ...state, uploads: nextUploads });
  sendJson(res, 201, { uploads: uploaded });
}

async function persistMultipartImageUploads(files = []) {
  const uploaded = [];
  const datePrefix = new Date().toISOString().slice(0, 10);
  const uploadDir = path.join(UPLOAD_DIR, datePrefix);
  await fs.mkdir(uploadDir, { recursive: true });

  for (const file of files) {
    const originalName = sanitizeFileName(file.originalName);
    const storedName = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}_${originalName}`;
    const diskPath = path.join(uploadDir, storedName);
    await fs.writeFile(diskPath, file.content);

    const relativePath = `${datePrefix}/${storedName}`;
    uploaded.push({
      id: makeId("upload"),
      originalName,
      storedName,
      path: relativePath,
      url: `/uploads/${relativePath.split("/").map(encodeURIComponent).join("/")}`,
      contentType: file.contentType || "application/octet-stream",
      bytes: file.content.length,
      createdAt: nowIso()
    });
  }

  const state = await loadState();
  const nextUploads = [...uploaded, ...(Array.isArray(state.uploads) ? state.uploads : [])].slice(0, 100);
  await saveState({ ...state, uploads: nextUploads });
  return uploaded;
}

async function handleDeleteUpload(req, res, uploadId) {
  const state = await loadState();
  const uploads = Array.isArray(state.uploads) ? state.uploads : [];
  const target = uploads.find((upload) => upload.id === uploadId);
  if (!target) throw httpError(404, "Upload not found.");

  const nextUploads = uploads.filter((upload) => upload.id !== uploadId);
  const nextState = await saveState({ ...state, uploads: nextUploads });
  if (target.path) {
    await fs.rm(path.join(UPLOAD_DIR, target.path), { force: true }).catch(() => {});
  }
  sendJson(res, 200, { deletedUploadId: uploadId, state: nextState });
}

function imageHostUploadRecordFromCandidate(candidate = {}, task = {}) {
  const publicReadUrl = candidate.publicReadUrl || candidate.readUrl || candidate.transferUrl || candidate.url || "";
  const tertiaryLabels = Array.isArray(candidate.themePackageTertiaryLabels)
    ? candidate.themePackageTertiaryLabels
    : uniqueStrings(candidate.themePackageTertiaryLabels || candidate.tertiaryLabels || []);
  return {
    id: makeId("image_host"),
    url: publicReadUrl,
    publicReadUrl,
    review_result: "不通过",
    primary_label: candidate.themePackagePrimaryLabel || candidate.primaryLabel || "",
    secondary_label: candidate.themePackageSecondaryLabel || candidate.secondaryLabel || "",
    tertiary_labels: tertiaryLabels.join(";"),
    reviewResult: "不通过",
    primaryLabel: candidate.themePackagePrimaryLabel || candidate.primaryLabel || "",
    secondaryLabel: candidate.themePackageSecondaryLabel || candidate.secondaryLabel || "",
    tertiaryLabels,
    taskId: task.id || "",
    taskTitle: task.title || "",
    candidateId: candidate.id || "",
    originalName: candidate.title || "本地图片直收入库",
    storageProvider: candidate.storageProvider || "",
    storageKey: candidate.storageKey || "",
    contentType: candidate.contentType || "application/octet-stream",
    bytes: candidate.bytes || 0,
    createdAt: nowIso()
  };
}

async function handleImageHostUpload(req, res, store) {
  const boundary = extractBoundary(req.headers["content-type"]);
  if (!boundary) {
    throw httpError(400, "Expected multipart/form-data with a boundary.");
  }

  const body = await readRawBody(req, 100 * 1024 * 1024);
  const fields = multipartFieldParts(body, boundary);
  const labels = imageHostLabelsFromFields(fields);
  const files = multipartFileParts(body, boundary).filter(isImageUploadPart);
  if (!files.length) {
    throw httpError(400, "请上传图片文件。");
  }

  // Preserve the image-host public URL contract while using the direct-ingest path:
  // local upload -> approved/manual-uploads URL -> approved sample-library record.
  const uploaded = await persistMultipartImageUploads(files);
  const task = await createDirectIngestTask(req, {
    title: String(fields.title || "本地图片转图床 URL 直接入库").trim(),
    sampleType: fields.sampleType || "black",
    themePackage: fields.themePackage || "",
    labelGroupId: fields.labelGroupId || "",
    primaryLabel: labels.primaryLabel,
    secondaryLabel: labels.secondaryLabel,
    tertiaryLabels: labels.tertiaryLabels,
    isSynthetic: normalizeBoolean(fields.isSynthetic, false),
    syntheticType: fields.syntheticType || "",
    featureTags: fields.featureTags || "",
    uploadIds: uploaded.map((upload) => upload.id),
    requireUrlPreflight: true,
    approvedPrefix: `approved/manual-uploads/${new Date().toISOString().slice(0, 10)}`,
    note: "本地图片转图床 URL 直接入库"
  });
  const mutation = await mutateStore(async (latestStore) => {
    latestStore.tasks.unshift(task);
    await writeApprovedImagesIndex(latestStore, req);
    return { task };
  });
  const savedTask = mutation.result.task;
  const approvedCandidates = savedTask.candidates.filter((candidate) => candidate.pipelineStatus === "ready" && candidate.reviewStatus === "approved");
  const published = approvedCandidates.map((candidate) => imageHostUploadRecordFromCandidate(candidate, savedTask));
  await notifyTaskRunCompleted(savedTask, savedTask.runs?.[0], { event: "image_host_direct_ingest_completed" });

  const state = await loadState();
  const imageHostUploads = [...published, ...(Array.isArray(state.imageHostUploads) ? state.imageHostUploads : [])].slice(0, IMAGE_HOST_UPLOAD_HISTORY_LIMIT);
  const nextState = await saveState({ ...state, imageHostUploads });
  sendJson(res, 201, { uploads: published, imageHostUploads, state: nextState, task: taskForResponse(savedTask), ingestedCount: approvedCandidates.length });
}


function estimateTaskRunDurationMs(taskOrRequirement = {}) {
  const requirement = taskOrRequirement.requirement || taskOrRequirement.requirementSnapshot || taskOrRequirement;
  const imageCount = clampWebNumber(requirement?.imageCount, 1, 1000, 40);
  const sourceCount = Array.isArray(requirement?.sources) && requirement.sources.length ? requirement.sources.length : 1;
  const providerCount = Array.isArray(requirement?.sourceConfigs?.web?.providers) && requirement.sourceConfigs.web.providers.length
    ? requirement.sourceConfigs.web.providers.length
    : 1;
  const modelMs = requirement?.modelJudgeEnabled === false ? 900 : 2600;
  const webMs = requirement?.sources?.includes?.("web") ? providerCount * 9000 : 0;
  const telegramMs = requirement?.sources?.includes?.("telegram") ? 12000 : 0;
  const fixedMs = 18000 + (sourceCount * 4000) + webMs + telegramMs;
  const perImageMs = imageCount * (1400 + modelMs);
  return Math.min(45 * 60 * 1000, Math.max(30 * 1000, fixedMs + perImageMs));
}

function finishedRunDurationMs(run) {
  if (!run?.startedAt || !run?.finishedAt) return null;
  const startedAt = Date.parse(run.startedAt);
  const finishedAt = Date.parse(run.finishedAt);
  if (!Number.isFinite(startedAt) || !Number.isFinite(finishedAt) || finishedAt < startedAt) return null;
  return finishedAt - startedAt;
}

function formatDurationMs(durationMs) {
  if (!Number.isFinite(durationMs) || durationMs < 0) return "未知";
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes <= 0) return `${seconds} 秒`;
  return `${minutes} 分 ${seconds} 秒`;
}

function taskStatusLabel(status) {
  return {
    running: "运行中",
    pending_review: "待人工复核",
    needs_attention: "需关注",
    failed: "失败",
    done: "已完成",
    deleted: "已删除",
    draft: "草稿"
  }[status] || status || "未知";
}

function feishuNotifyEnabled() {
  return Boolean(String(process.env.FEISHU_BOT_WEBHOOK_URL || "").trim());
}

function taskDetailUrl(task) {
  const baseUrl = String(process.env.FEISHU_NOTIFY_BASE_URL || "").trim().replace(/\/+$/, "");
  if (!baseUrl || !task?.id) return "";
  return `${baseUrl}/?task=${encodeURIComponent(task.id)}`;
}

function buildFeishuTaskMessage(task, run, options = {}) {
  const event = options.event || "run_completed";
  const durationMs = finishedRunDurationMs(run);
  const approvedCount = (task.candidates || []).filter((item) => item.reviewStatus === "approved").length;
  const pendingCount = (task.candidates || []).filter((item) => item.pipelineStatus === "ready" && item.reviewStatus === "pending").length;
  const titlePrefix = event === "run_failed" ? "后台任务失败" : "后台任务完成";
  const lines = [
    `【${titlePrefix}】${task.title || task.id}`,
    `状态：${taskStatusLabel(task.status || run?.status)}`,
    `任务ID：${task.id}`,
    `运行ID：${run?.id || "-"}`,
    `耗时：${formatDurationMs(durationMs)}`,
    `候选：原始 ${run?.rawCount ?? 0} / 可复核 ${run?.readyCount ?? 0} / 失败 ${run?.failedCount ?? 0} / 重复 ${run?.duplicateCount ?? 0}`,
    `模型：通过 ${run?.modelAcceptedCount ?? 0} / 拒绝 ${run?.modelRejectedCount ?? 0}`,
    `人工：已通过 ${approvedCount} / 待复核 ${pendingCount}`
  ];
  const failedStep = (run?.steps || []).find((step) => step.status === "failed");
  if (failedStep?.detail) lines.push(`异常：${failedStep.label || failedStep.key} - ${failedStep.detail}`);
  const url = taskDetailUrl(task);
  if (url) lines.push(`查看：${url}`);
  return lines.join("\n");
}

function feishuWebhookPayload(text) {
  const payload = {
    msg_type: "text",
    content: { text }
  };
  const secret = String(process.env.FEISHU_BOT_SECRET || "").trim();
  if (secret) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    payload.timestamp = timestamp;
    payload.sign = crypto.createHmac("sha256", `${timestamp}\n${secret}`).update("").digest("base64");
  }
  return payload;
}

async function notifyTaskRunCompleted(task, run, options = {}) {
  const webhookUrl = String(process.env.FEISHU_BOT_WEBHOOK_URL || "").trim();
  if (!webhookUrl || !task || !run) return;
  const text = buildFeishuTaskMessage(task, run, options);
  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(feishuWebhookPayload(text)),
      signal: AbortSignal.timeout(8000)
    });
    const responseText = await response.text();
    if (!response.ok) {
      console.warn(`Feishu notification failed: HTTP ${response.status} ${responseText.slice(0, 300)}`);
      return;
    }
    try {
      const payload = JSON.parse(responseText);
      if (payload.code !== undefined && payload.code !== 0) {
        console.warn(`Feishu notification rejected: ${responseText.slice(0, 300)}`);
      }
    } catch {
      // Some webhook-compatible gateways may return plain text; HTTP 2xx is enough.
    }
  } catch (error) {
    console.warn(`Feishu notification failed: ${error.message}`);
  }
}

function taskSummary(task) {
  const latestRun = task.runs[0] || null;
  const reviewState = computedReviewState(task);
  const approved = (task.candidates || []).filter((item) => item.reviewStatus === "approved");
  const preflightPassCount = approved.filter((item) => candidatePreflightState(item).status === "pass").length;
  const preflightFailCount = approved.filter((item) => candidatePreflightState(item).status === "fail").length;
  return {
    id: task.id,
    title: task.title,
    status: reviewState.status,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    requirement: task.requirement,
    latestRunId: latestRun?.id || null,
    latestRunStatus: reviewState.runStatus || latestRun?.status || null,
    estimatedRunDurationMs: estimateTaskRunDurationMs(task),
    latestRunDurationMs: finishedRunDurationMs(latestRun),
    candidateCount: task.candidates.length,
    approvedCount: approved.length,
    readyCount: task.candidates.filter((item) => item.pipelineStatus === "ready").length,
    pendingCount: task.candidates.filter((item) => item.reviewStatus === "pending").length,
    preflightPassCount,
    preflightFailCount,
    preflightPendingCount: approved.length - preflightPassCount - preflightFailCount,
    exportableCount: preflightPassCount,
    failedCount: task.candidates.filter((item) => item.pipelineStatus === "failed").length
  };
}

function isDeletedTask(task) {
  return Boolean(task?.deletedAt);
}

function activeTasks(store) {
  return (store.tasks || []).filter((task) => !isDeletedTask(task));
}

function approvedCandidates(task) {
  return (task?.candidates || []).filter((candidate) => candidate.pipelineStatus === "ready" && candidate.reviewStatus === "approved");
}

function sourceLabel(source) {
  return {
    web: "全网抓取",
    manual: "手工 URL",
    direct_ingest: "直接入库",
    direct_upload: "本地图片直收入库",
    image_remix: "本地上传二创",
    telegram: "Telegram 频道",
    pixiv: "Pixiv",
    reddit: "Reddit",
    demo: "演示数据"
  }[source] || source || "未知来源";
}

function isExportableCandidate(candidate) {
  return candidate.pipelineStatus === "ready" && candidate.reviewStatus === "approved" && candidatePreflightState(candidate).status === "pass";
}

function candidateFormalUrl(candidate = {}) {
  return String(candidate.publicReadUrl || candidate.readUrl || candidate.transferUrl || candidate.signedReadUrl || "").trim();
}

function candidatePreflightState(candidate = {}, formalUrl = candidateFormalUrl(candidate)) {
  const stored = candidate.urlPreflight;
  if (!stored || !stored.checkedAt) return { status: "pending", exportable: false, stale: false };
  if (stored.url !== formalUrl) return { status: "pending", exportable: false, stale: true, checkedAt: stored.checkedAt };
  if (stored.status === "pass" && stored.exportable === true) return { ...stored, status: "pass", exportable: true, stale: false };
  return { ...stored, status: "fail", exportable: false, stale: false };
}

function isAccessibleCandidate(candidate) {
  if (!isExportableCandidate(candidate)) return false;
  if (String(candidate.urlStatus || "").toLowerCase() === "ok") return true;
  const status = Number(candidate.urlHttpStatus);
  return Number.isFinite(status) && status >= 200 && status < 400;
}

function emptyMatrixRow(extra = {}) {
  return {
    candidateCount: 0,
    readyCount: 0,
    failedCount: 0,
    pendingCount: 0,
    approvedCount: 0,
    ignoredCount: 0,
    rejectedCount: 0,
    exportableCount: 0,
    accessibleCount: 0,
    providers: [],
    ...extra
  };
}

function addCandidateToMatrixRow(row, candidate) {
  row.candidateCount += 1;
  if (candidate.pipelineStatus === "ready") row.readyCount += 1;
  if (candidate.pipelineStatus === "failed") row.failedCount += 1;
  if (candidate.reviewStatus === "pending") row.pendingCount += 1;
  if (candidate.reviewStatus === "approved") row.approvedCount += 1;
  if (["ignored", "skipped"].includes(candidate.reviewStatus)) row.ignoredCount += 1;
  if (candidate.reviewStatus === "rejected") row.rejectedCount += 1;
  if (isExportableCandidate(candidate)) row.exportableCount += 1;
  if (isAccessibleCandidate(candidate)) row.accessibleCount += 1;
  if (candidate.provider && !row.providers.includes(candidate.provider)) row.providers.push(candidate.provider);
}

function finalizeMatrixRow(row) {
  row.providers.sort();
  row.passRate = row.candidateCount ? row.approvedCount / row.candidateCount : 0;
  row.exportableRate = row.candidateCount ? row.exportableCount / row.candidateCount : 0;
  row.accessibleRate = row.exportableCount ? row.accessibleCount / row.exportableCount : 0;
  return row;
}

function sourceMatrix(store, requestUrl) {
  const taskId = requestUrl.searchParams.get("taskId") || "";
  const themePackage = requestUrl.searchParams.get("themePackage") || "";
  const sourceRows = new Map();
  const providerRows = new Map();
  const themeRows = new Map();
  const total = emptyMatrixRow();

  for (const task of activeTasks(store)) {
    if (taskId && task.id !== taskId) continue;
    for (const candidate of task.candidates || []) {
      const candidateTheme = candidate.themePackage || task.requirement?.themePackage || "unknown";
      if (themePackage && candidateTheme !== themePackage) continue;
      const source = candidate.source || "unknown";
      const provider = candidate.provider || source;

      if (!sourceRows.has(source)) sourceRows.set(source, emptyMatrixRow({ source, label: sourceLabel(source) }));
      if (!providerRows.has(provider)) providerRows.set(provider, emptyMatrixRow({ provider, source, label: provider }));
      if (!themeRows.has(candidateTheme)) themeRows.set(candidateTheme, emptyMatrixRow({ themePackage: candidateTheme, label: candidateTheme }));

      addCandidateToMatrixRow(total, candidate);
      addCandidateToMatrixRow(sourceRows.get(source), candidate);
      addCandidateToMatrixRow(providerRows.get(provider), candidate);
      addCandidateToMatrixRow(themeRows.get(candidateTheme), candidate);
    }
  }

  const byCountThenLabel = (a, b) => b.candidateCount - a.candidateCount || String(a.label || a.source || a.provider || a.themePackage).localeCompare(String(b.label || b.source || b.provider || b.themePackage), "zh-Hans-CN");
  return {
    generatedAt: nowIso(),
    filters: { taskId, themePackage },
    metrics: ["candidateCount", "readyCount", "failedCount", "pendingCount", "approvedCount", "ignoredCount", "rejectedCount", "exportableCount", "accessibleCount"],
    total: finalizeMatrixRow(total),
    sources: [...sourceRows.values()].map(finalizeMatrixRow).sort(byCountThenLabel),
    providers: [...providerRows.values()].map(finalizeMatrixRow).sort(byCountThenLabel),
    themePackages: [...themeRows.values()].map(finalizeMatrixRow).sort(byCountThenLabel)
  };
}

function findTask(store, id) {
  return activeTasks(store).find((task) => task.id === id);
}

function findActiveTaskIndex(store, id) {
  return (store.tasks || []).findIndex((task) => task.id === id && !isDeletedTask(task));
}

function publicBaseUrl(req) {
  const configured = process.env.PUBLIC_READ_BASE_URL || process.env.PUBLIC_BASE_URL;
  if (configured) return configured.replace(/\/$/, "");

  const forwardedProto = req.headers["x-forwarded-proto"];
  const proto = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto || "http";
  return `${proto}://${req.headers.host || `localhost:${PORT}`}`;
}

function storageUrlPath(storageKey) {
  return `/storage/${String(storageKey).split("/").map(encodeURIComponent).join("/")}`;
}

function absoluteUrlFromBase(baseUrl, maybePath = "") {
  if (!maybePath) return "";
  if (/^https?:\/\//i.test(maybePath)) return maybePath;
  const base = String(baseUrl || process.env.PUBLIC_READ_BASE_URL || process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
  if (!base) return maybePath;
  return `${base}${String(maybePath).startsWith("/") ? "" : "/"}${maybePath}`;
}

function absoluteStorageUrl(req, storageKey) {
  return `${publicBaseUrl(req)}${storageUrlPath(storageKey)}`;
}

function isR2StorageEnabled() {
  return process.env.STORAGE_PROVIDER === "r2" || String(process.env.STORAGE_PROVIDER || "").toLowerCase() === "r2";
}

function r2Config() {
  const config = {
    accountId: process.env.R2_ACCOUNT_ID || "",
    accessKeyId: process.env.R2_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
    bucket: process.env.R2_BUCKET || "",
    publicBaseUrl: (process.env.R2_PUBLIC_BASE_URL || process.env.PUBLIC_READ_BASE_URL || "").replace(/\/$/, ""),
    endpoint: ""
  };
  config.endpoint = (process.env.R2_ENDPOINT || (config.accountId ? `https://${config.accountId}.r2.cloudflarestorage.com` : "")).replace(/\/$/, "");
  return config;
}

function assertR2Config(config = r2Config()) {
  const missing = [];
  if (!config.endpoint) missing.push("R2_ACCOUNT_ID or R2_ENDPOINT");
  if (!config.accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!config.secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  if (!config.bucket) missing.push("R2_BUCKET");
  if (!config.publicBaseUrl) missing.push("R2_PUBLIC_BASE_URL");
  if (missing.length) throw new Error(`R2 配置缺失：${missing.join(", ")}`);
  return config;
}

function r2PublicUrl(storageKey, config = r2Config()) {
  if (!storageKey || !config.publicBaseUrl) return "";
  return `${config.publicBaseUrl}/${String(storageKey).split("/").map(encodeURIComponent).join("/")}`;
}

function hmacSha256(key, value, encoding) {
  return crypto.createHmac("sha256", key).update(value).digest(encoding);
}

function sha256Hex(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function r2SigningKey(secretAccessKey, dateStamp, region = "auto", service = "s3") {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

function r2ObjectUrl(config, key) {
  return `${config.endpoint}/${encodeURIComponent(config.bucket)}/${String(key).split("/").map(encodeURIComponent).join("/")}`;
}

function signR2Request({ method, key, headers = {}, payloadHash = "UNSIGNED-PAYLOAD", config = r2Config() }) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const url = new URL(r2ObjectUrl(config, key));
  const normalizedHeaders = {
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...headers
  };
  const sortedHeaderKeys = Object.keys(normalizedHeaders).map((item) => item.toLowerCase()).sort();
  const canonicalHeaders = sortedHeaderKeys.map((name) => `${name}:${String(normalizedHeaders[name] ?? normalizedHeaders[Object.keys(normalizedHeaders).find((keyName) => keyName.toLowerCase() === name)]).trim()}\n`).join("");
  const signedHeaders = sortedHeaderKeys.join(";");
  const canonicalRequest = [method, url.pathname, url.searchParams.toString(), canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");
  const signature = hmacSha256(r2SigningKey(config.secretAccessKey, dateStamp), stringToSign, "hex");
  return {
    url: url.toString(),
    headers: {
      ...normalizedHeaders,
      authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
    }
  };
}

async function putR2Object(key, buffer, contentType = "application/octet-stream") {
  const config = assertR2Config();
  const payloadHash = sha256Hex(buffer);
  const { url, headers } = signR2Request({
    method: "PUT",
    key,
    payloadHash,
    config,
    headers: {
      "content-type": contentType || "application/octet-stream"
    }
  });
  const response = await fetchWithTimeout(url, Number(process.env.R2_TIMEOUT_MS || 45000), headers, { method: "PUT", body: buffer });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`R2 上传失败：HTTP ${response.status} ${errorText.slice(0, 180)}`);
  }
  return r2PublicUrl(key, config);
}

async function copyR2Object(sourceKey, destinationKey, contentType = "application/octet-stream") {
  const config = assertR2Config();
  const source = `/${config.bucket}/${sourceKey}`;
  const { url, headers } = signR2Request({
    method: "PUT",
    key: destinationKey,
    payloadHash: "UNSIGNED-PAYLOAD",
    config,
    headers: {
      "content-type": contentType || "application/octet-stream",
      "x-amz-copy-source": source
    }
  });
  const response = await fetchWithTimeout(url, Number(process.env.R2_TIMEOUT_MS || 45000), headers, { method: "PUT" });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`R2 复制失败：HTTP ${response.status} ${errorText.slice(0, 180)}`);
  }
  return r2PublicUrl(destinationKey, config);
}

function integrationReadUrl(req, url) {
  const accessToken = configuredAccessToken();
  if (!url || !accessToken) return url || "";

  try {
    const parsed = new URL(url);
    const currentBase = new URL(publicBaseUrl(req));
    if (parsed.origin !== currentBase.origin) return url;
    parsed.searchParams.set("token", accessToken);
    return parsed.toString();
  } catch {
    return url;
  }
}

function storageObjectKey(prefix, candidate) {
  const fileName = candidate.downloadKey || `${candidate.hash || makeId("image")}.jpg`;
  return `${prefix}/${fileName}`;
}

async function copyCandidateToStoragePrefix(candidate, prefix) {
  const destinationKey = storageObjectKey(prefix, candidate);

  if (candidate.storageProvider === "r2" || isR2StorageEnabled()) {
    const sourceKey = candidate.rawStorageKey || candidate.storageKey;
    if (!sourceKey) throw new Error("找不到可复制的 R2 图片对象");
    await copyR2Object(sourceKey, destinationKey, candidate.contentType || "application/octet-stream");
    return destinationKey;
  }

  const destinationPath = path.join(STORAGE_DIR, destinationKey);
  await fs.mkdir(path.dirname(destinationPath), { recursive: true });

  const sourceKeys = [
    candidate.rawStorageKey,
    candidate.storageKey,
    candidate.downloadKey
  ].filter(Boolean);

  for (const key of sourceKeys) {
    const sourcePath = path.join(STORAGE_DIR, key);
    try {
      await fs.copyFile(sourcePath, destinationPath);
      return destinationKey;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }

  if (candidate.downloadKey) {
    await fs.copyFile(path.join(DOWNLOAD_DIR, candidate.downloadKey), destinationPath);
    return destinationKey;
  }

  throw new Error("找不到可复制的图片对象");
}

function publicAccessMetadata(req, candidate) {
  const readUrl = candidate.storageProvider === "r2" || isR2StorageEnabled()
    ? r2PublicUrl(candidate.storageKey)
    : absoluteStorageUrl(req, candidate.storageKey);
  return {
    accessMode: "public",
    readUrl,
    publicReadUrl: readUrl,
    signedReadUrl: null,
    expiresAt: null
  };
}

function publicReadUrlForCandidate(req, candidate) {
  if (candidate.storageKey && candidate.accessMode === "public") {
    if (candidate.storageProvider === "r2" || isR2StorageEnabled()) {
      return r2PublicUrl(candidate.storageKey) || candidate.publicReadUrl || candidate.readUrl || "";
    }
    return absoluteStorageUrl(req, candidate.storageKey);
  }
  if (candidate.publicReadUrl) return candidate.publicReadUrl;
  if (candidate.readUrl) return candidate.readUrl;
  if (candidate.transferUrl && /^https?:\/\//i.test(candidate.transferUrl)) {
    return candidate.transferUrl;
  }
  if (candidate.storageKey) {
    return absoluteStorageUrl(req, candidate.storageKey);
  }
  if (candidate.transferUrl) {
    return `${publicBaseUrl(req)}${candidate.transferUrl.startsWith("/") ? "" : "/"}${candidate.transferUrl}`;
  }
  return "";
}

function themePackageLabelsForCandidate(task = {}, candidate = {}) {
  const requirement = task.requirement || {};
  const tertiary = candidate.themePackageTertiaryLabels || candidate.tertiaryLabels || requirement.themePackageTertiaryLabels || requirement.tertiaryLabels || [];
  return {
    themePackagePrimaryLabel: String(candidate.themePackagePrimaryLabel || candidate.primaryLabel || requirement.themePackagePrimaryLabel || requirement.primaryLabel || "").trim(),
    themePackageSecondaryLabel: String(candidate.themePackageSecondaryLabel || candidate.secondaryLabel || requirement.themePackageSecondaryLabel || requirement.secondaryLabel || "").trim(),
    themePackageTertiaryLabels: Array.isArray(tertiary) ? tertiary.filter(Boolean) : asArray(tertiary)
  };
}

function markDuplicateSamples(candidates = []) {
  return candidates;
}

function applyBlackSampleMetadata(candidate, task = {}) {
  const labels = themePackageLabelsForCandidate(task, candidate);
  const withLabels = {
    ...candidate,
    themePackage: candidate.themePackage || task.requirement?.themePackage || "",
    sampleType: candidate.sampleType || task.requirement?.sampleType || "black",
    ...labels
  };
  return applySyntheticMetadata(withLabels, task.requirement || {});
}

const LEGACY_SAFETY_STATUS_PREFIX = "safety";
const LEGACY_SAFETY_STATUS_REPLACEMENTS = new Map([
  [`${LEGACY_SAFETY_STATUS_PREFIX}_accepted`, "downloaded"],
  [`${LEGACY_SAFETY_STATUS_PREFIX}_skipped`, "downloaded"],
  [`${LEGACY_SAFETY_STATUS_PREFIX}_flagged`, "model_rejected"],
  [`${LEGACY_SAFETY_STATUS_PREFIX}_error`, "failed"]
]);

function sanitizeCandidateForResponse(candidate) {
  const { ["safety" + "Moderation"]: _legacySafetyModeration, ...copy } = candidate;

  if (LEGACY_SAFETY_STATUS_REPLACEMENTS.has(copy.pipelineStatus)) {
    copy.pipelineStatus = LEGACY_SAFETY_STATUS_REPLACEMENTS.get(copy.pipelineStatus);
  }

  if (copy.reviewStatus === "rejected" || copy.accessMode === "rejected") {
    copy.transferUrl = "";
    copy.readUrl = null;
    copy.signedReadUrl = null;
    copy.expiresAt = null;
    copy.accessMode = "rejected";
    delete copy.publicReadUrl;
    delete copy.publicReadUrlGeneratedAt;
  }

  return copy;
}

function healthPayload(store) {
  const tasks = activeTasks(store);
  return {
    ok: true,
    status: "ready",
    generatedAt: nowIso(),
    taskCount: tasks.length,
    pendingReviewCount: tasks.filter((task) => computedReviewState(task).status === "pending_review").length,
    approvedImageCount: (store.tasks || []).reduce(
      (sum, task) => sum + task.candidates.filter((item) => item.reviewStatus === "approved").length,
      0
    ),
    dataDir: DATA_DIR,
    uptimeSeconds: Math.round(process.uptime())
  };
}

async function updateApprovedImageLabels(store, body = {}) {
  const taskId = String(body.taskId || "").trim();
  const candidateId = String(body.candidateId || body.id || "").trim();
  const requestedLabelGroupIds = uniqueStrings(body.labelGroupIds?.length ? body.labelGroupIds : body.labelGroupId);
  if (!taskId || !candidateId) throw httpError(400, "taskId and candidateId are required.");
  if (!requestedLabelGroupIds.length) throw httpError(400, "labelGroupIds is required for approved image label edit.");
  const labelSnapshots = await resolveLabelGroupSnapshots(requestedLabelGroupIds);
  const labelSnapshot = labelSnapshots[0];
  const task = findTask(store, taskId);
  if (!task) throw httpError(404, "Task not found.");
  const candidate = (task.candidates || []).find((item) => item.id === candidateId);
  if (!candidate) throw httpError(404, "Candidate not found.");
  if (candidate.pipelineStatus !== "ready" || candidate.reviewStatus !== "approved") {
    throw httpError(400, "Only approved ready samples can be edited.");
  }
  candidate.labelGroupId = labelSnapshot.id;
  candidate.labelSnapshot = structuredClone(labelSnapshot);
  candidate.labelGroupIds = labelSnapshots.map((snapshot) => snapshot.id);
  candidate.labelSnapshots = structuredClone(labelSnapshots);
  candidate.primaryLabel = labelSnapshot.primaryLabel;
  candidate.secondaryLabel = labelSnapshot.secondaryLabel;
  candidate.tertiaryLabels = uniqueStrings(labelSnapshot.tertiaryLabels || []);
  candidate.themePackagePrimaryLabel = labelSnapshot.primaryLabel;
  candidate.themePackageSecondaryLabel = labelSnapshot.secondaryLabel;
  candidate.themePackageTertiaryLabels = uniqueStrings(labelSnapshot.tertiaryLabels || []);
  Object.assign(candidate, normalizeSyntheticMetadata(body, candidate));
  candidate.labelEditedAt = nowIso();
  task.updatedAt = candidate.labelEditedAt;
  return { task, candidate };
}

function approvedImageRecords(store, req) {
  return (store.tasks || []).flatMap((task) =>
    approvedCandidates(task)
      .map((candidate) => {
        candidate = applyBlackSampleMetadata(candidate, task);
        const publicReadUrl = publicReadUrlForCandidate(req, candidate);
        const labelGroupId = String(candidate.labelGroupId || candidate.labelSnapshot?.id || task.labelGroupId || task.labelSnapshot?.id || task.requirement?.labelGroupId || task.requirement?.labelSnapshot?.id || "").trim();
        const labelSnapshot = candidate.labelSnapshot || task.labelSnapshot || task.requirement?.labelSnapshot || (labelGroupId ? { id: labelGroupId, primaryLabel: candidate.themePackagePrimaryLabel || candidate.primaryLabel || "", secondaryLabel: candidate.themePackageSecondaryLabel || candidate.secondaryLabel || "", tertiaryLabels: candidate.themePackageTertiaryLabels || candidate.tertiaryLabels || [] } : null);
        const labelSnapshots = Array.isArray(candidate.labelSnapshots) && candidate.labelSnapshots.length ? candidate.labelSnapshots : labelSnapshot ? [labelSnapshot] : [];
        const labelGroupIds = uniqueStrings(candidate.labelGroupIds?.length ? candidate.labelGroupIds : labelSnapshots.map((snapshot) => snapshot.id));
        return {
          taskId: task.id,
          taskTitle: task.title,
          taskDeletedAt: task.deletedAt || null,
          candidateId: candidate.id,
          title: candidate.title,
          source: candidate.source,
          sourcePage: candidate.sourcePage,
          originalUrl: candidate.originalUrl,
          normalizedUrl: candidate.normalizedUrl,
          transferUrl: candidate.transferUrl,
          rawStorageKey: candidate.rawStorageKey || null,
          storageKey: candidate.storageKey || null,
          accessMode: candidate.accessMode || "internal",
          readUrl: publicReadUrl || candidate.readUrl || null,
          publicReadUrl,
          signedReadUrl: candidate.signedReadUrl || null,
          expiresAt: candidate.expiresAt || null,
          hash: candidate.hash,
          width: candidate.width,
          height: candidate.height,
          bytes: candidate.bytes,
          contentType: candidate.contentType,
          modelJudgment: candidate.modelJudgment || null,
          themePackage: candidate.themePackage || task.requirement?.themePackage || "",
          labelGroupId,
          labelSnapshot,
          labelGroupIds,
          labelSnapshots,
          primaryLabel: candidate.primaryLabel || candidate.themePackagePrimaryLabel || "",
          secondaryLabel: candidate.secondaryLabel || candidate.themePackageSecondaryLabel || "",
          tertiaryLabels: candidate.tertiaryLabels || candidate.themePackageTertiaryLabels || [],
          themePackagePrimaryLabel: candidate.themePackagePrimaryLabel || "",
          themePackageSecondaryLabel: candidate.themePackageSecondaryLabel || "",
          themePackageTertiaryLabels: candidate.themePackageTertiaryLabels || [],
          featureTags: candidate.featureTags || [],
          isSynthetic: candidate.isSynthetic === true,
          syntheticType: candidate.syntheticType || "",
          reviewedAt: candidate.reviewedAt || null,
          poisonDetectionStatus: candidate.poisonDetectionStatus || "queued",
          formalUrl: candidateFormalUrl(candidate),
          preflightStatus: candidatePreflightState(candidate).status,
          preflight: candidatePreflightState(candidate),
          exportable: isExportableCandidate(candidate)
        };
      })
  );
}

function poisonTestRecords(store, req) {
  return approvedImageRecords(store, req)
    .map((image) => {
      const url = image.formalUrl || integrationReadUrl(req, image.publicReadUrl || image.readUrl || image.signedReadUrl || "");
      const preflight = image.preflight || { status: "pending", exportable: false };
      return {
        id: `${image.taskId}:${image.candidateId}`,
        url,
        task_id: image.taskId,
        theme_package: image.themePackage || "",
        task_title: image.taskTitle,
        candidate_id: image.candidateId,
        source: image.source || "",
        source_url: image.originalUrl || image.sourcePage || "",
        normalized_url: image.normalizedUrl || "",
        storage_key: image.storageKey || "",
        hash: image.hash || "",
        content_type: image.contentType || "",
        bytes: image.bytes || 0,
        width: image.width || "",
        height: image.height || "",
        access_mode: image.accessMode || "",
        exportable: preflight.status === "pass" && preflight.exportable === true,
        url_status: preflight.status,
        url_checked_at: preflight.checkedAt || "",
        url_http_status: preflight.javaUa?.status || "",
        url_error: (preflight.failReasons || []).join("；"),
        failReasons: preflight.failReasons || [],
        reviewed_at: image.reviewedAt || "",
        poison_detection_status: image.poisonDetectionStatus || "queued",
        primary_label: image.themePackagePrimaryLabel || "",
        secondary_label: image.themePackageSecondaryLabel || "",
        tertiary_labels: Array.isArray(image.themePackageTertiaryLabels) ? image.themePackageTertiaryLabels.join(";") : String(image.themePackageTertiaryLabels || ""),
        feature_tags: Array.isArray(image.featureTags) ? image.featureTags.join(";") : String(image.featureTags || ""),
        is_synthetic: image.isSynthetic === true,
        synthetic_type: image.syntheticType || "",
        review_result: "不通过"
      };
    })
    .filter((record) => record.url && record.exportable === true);
}

const PAGE_CURSOR_SECRET = process.env.PAGE_CURSOR_SECRET || crypto.createHash("sha256").update(`${process.env.ACCESS_TOKEN || ""}|${ROOT}|phase2-pagination`).digest("hex");

function paginationSignature(requestUrl, omitted = []) {
  const ignored = new Set(["cursor", "imageCursor", "textCursor", ...omitted]);
  return [...requestUrl.searchParams.entries()].filter(([key]) => !ignored.has(key))
    .sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv))
    .map(([key, value]) => `${key}=${value}`).join("&");
}

function parsePageLimit(requestUrl, name = "limit") {
  if (!requestUrl.searchParams.has(name)) return null;
  const raw = requestUrl.searchParams.get(name);
  const limit = Number(raw);
  if (!/^\d+$/.test(String(raw || "")) || !Number.isInteger(limit) || limit < 1 || limit > 200) throw httpError(400, `${name} must be an integer between 1 and 200.`);
  return limit;
}

function pageRowsRevision(rows = []) {
  const stableRows = JSON.stringify(rows, (key, value) => {
    if (key === "signedReadUrl") return undefined;
    if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return value;
    try {
      const parsed = new URL(value);
      for (const name of [...parsed.searchParams.keys()]) {
        if (name === "token" || name === "access_token" || /^x-amz-/i.test(name)) parsed.searchParams.delete(name);
      }
      return parsed.toString();
    } catch { return value; }
  });
  return crypto.createHash("sha256").update(stableRows).digest("base64url");
}

function encodePageCursor(offset, signature, stream = "default", revision = "") {
  const payload = Buffer.from(JSON.stringify({ v: 3, offset, signature, stream, revision }), "utf8").toString("base64url");
  const mac = crypto.createHmac("sha256", PAGE_CURSOR_SECRET).update(payload).digest("base64url");
  return `${payload}.${mac}`;
}

function decodePageCursor(value, signature, stream = "default", revision = "") {
  if (!value) return 0;
  try {
    const [payload, suppliedMac, extra] = String(value).split(".");
    if (!payload || !suppliedMac || extra) throw new Error("malformed");
    const expectedMac = crypto.createHmac("sha256", PAGE_CURSOR_SECRET).update(payload).digest();
    const supplied = Buffer.from(suppliedMac, "base64url");
    if (supplied.length !== expectedMac.length || !crypto.timingSafeEqual(supplied, expectedMac)) throw new Error("signature");
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (decoded.v !== 3 || decoded.signature !== signature || decoded.stream !== stream || !Number.isInteger(decoded.offset) || decoded.offset < 0) throw new Error("mismatch");
    if (decoded.revision !== revision) {
      const error = httpError(409, "The paged result changed; refresh from the first page.");
      error.code = "STALE_CURSOR";
      throw error;
    }
    return decoded.offset;
  } catch (error) {
    if (error?.status === 409) throw error;
    throw httpError(400, "Invalid cursor or cursor does not match current filters.");
  }
}

function paginateRows(rows, requestUrl, { limitName = "limit", cursorName = "cursor", stream = "default", signatureOmit = [] } = {}) {
  const limit = parsePageLimit(requestUrl, limitName);
  if (limit === null) return { rows, pageInfo: null };
  const signature = paginationSignature(requestUrl, [limitName, ...signatureOmit]);
  const revision = pageRowsRevision(rows);
  const offset = decodePageCursor(requestUrl.searchParams.get(cursorName), signature, stream, revision);
  if (offset > rows.length) throw httpError(400, "Cursor is outside the filtered result set.");
  const pageRows = rows.slice(offset, offset + limit);
  const nextOffset = offset + pageRows.length;
  return { rows: pageRows, pageInfo: { limit, offset, returned: pageRows.length, hasMore: nextOffset < rows.length, nextCursor: nextOffset < rows.length ? encodePageCursor(nextOffset, signature, stream, revision) : null, revision } };
}

function sampleLabelSnapshots(sample = {}) {
  if (Array.isArray(sample.labelSnapshots) && sample.labelSnapshots.length) return sample.labelSnapshots;
  return sample.labelSnapshot ? [sample.labelSnapshot] : [];
}

function sampleMatchesLabelFilters(sample = {}, primaryLabel = "", secondaryLabel = "", tertiaryLabel = "") {
  const snapshots = sampleLabelSnapshots(sample);
  if (!snapshots.length) {
    if (primaryLabel && sample.primaryLabel !== primaryLabel && sample.themePackagePrimaryLabel !== primaryLabel) return false;
    if (secondaryLabel && sample.secondaryLabel !== secondaryLabel && sample.themePackageSecondaryLabel !== secondaryLabel) return false;
    const tertiary = uniqueStrings(sample.tertiaryLabels || sample.themePackageTertiaryLabels || []);
    if (tertiaryLabel && !tertiary.includes(tertiaryLabel)) return false;
    return true;
  }
  if (primaryLabel && !snapshots.some((snapshot) => snapshot.primaryLabel === primaryLabel)) return false;
  if (secondaryLabel && !snapshots.some((snapshot) => snapshot.secondaryLabel === secondaryLabel)) return false;
  if (tertiaryLabel && !snapshots.some((snapshot) => (snapshot.tertiaryLabels || []).includes(tertiaryLabel))) return false;
  return true;
}

function sampleMatchesAnyLabel(sample = {}, label = "") {
  if (!label) return true;
  const snapshots = sampleLabelSnapshots(sample);
  if (snapshots.some((snapshot) => snapshot.primaryLabel === label || snapshot.secondaryLabel === label || (snapshot.tertiaryLabels || []).includes(label))) return true;
  return [sample.primaryLabel, sample.themePackagePrimaryLabel, sample.secondaryLabel, sample.themePackageSecondaryLabel, ...uniqueStrings(sample.tertiaryLabels || []), ...uniqueStrings(sample.themePackageTertiaryLabels || [])].includes(label);
}

function imageSampleMatchesFilters(image = {}, requestUrl = new URL("http://localhost/")) {
  const q = String(requestUrl.searchParams.get("q") || "").trim().toLowerCase();
  const primaryLabel = String(requestUrl.searchParams.get("primaryLabel") || "").trim();
  const secondaryLabel = String(requestUrl.searchParams.get("secondaryLabel") || "").trim();
  const tertiaryLabel = String(requestUrl.searchParams.get("tertiaryLabel") || "").trim();
  const label = String(requestUrl.searchParams.get("label") || "").trim();
  const taskId = String(requestUrl.searchParams.get("taskId") || "").trim();
  const themePackageId = String(requestUrl.searchParams.get("themePackageId") || requestUrl.searchParams.get("themePackage") || "").trim();
  const source = String(requestUrl.searchParams.get("source") || "").trim();
  const synthetic = String(requestUrl.searchParams.get("synthetic") || "all").trim();
  const syntheticType = String(requestUrl.searchParams.get("syntheticType") || "").trim();
  const tertiaryLabels = Array.isArray(image.themePackageTertiaryLabels) ? image.themePackageTertiaryLabels : uniqueStrings(image.themePackageTertiaryLabels || []);
  if (!sampleMatchesLabelFilters(image, primaryLabel, secondaryLabel, tertiaryLabel)) return false;
  if (!sampleMatchesAnyLabel(image, label)) return false;
  if (taskId && image.taskId !== taskId) return false;
  if (themePackageId && image.themePackage !== themePackageId) return false;
  if (source && image.source !== source) return false;
  if (synthetic === "yes" && image.isSynthetic !== true) return false;
  if (synthetic === "no" && image.isSynthetic === true) return false;
  if (syntheticType && image.syntheticType !== syntheticType) return false;
  if (q) {
    const haystack = [image.title, image.taskTitle, image.taskId, image.candidateId, image.source, image.sourcePage, image.originalUrl, image.normalizedUrl, image.publicReadUrl, image.readUrl, image.hash, image.themePackage, image.themePackagePrimaryLabel, image.themePackageSecondaryLabel, image.syntheticType, ...(image.featureTags || []), ...tertiaryLabels].filter(Boolean).join(" ").toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  return true;
}

function unifiedSampleLabelStats(imageSamples = [], textSamples = []) {
  const inc = (object, key) => { if (key) object[key] = (object[key] || 0) + 1; };
  const stats = { byPrimaryLabel: {}, bySecondaryLabel: {}, byTertiaryLabel: {}, bySampleType: { image: imageSamples.length, text: textSamples.length }, bySource: {} };
  for (const image of imageSamples) {
    inc(stats.byPrimaryLabel, image.themePackagePrimaryLabel);
    inc(stats.bySecondaryLabel, image.themePackageSecondaryLabel);
    (Array.isArray(image.themePackageTertiaryLabels) ? image.themePackageTertiaryLabels : []).forEach((label) => inc(stats.byTertiaryLabel, label));
    inc(stats.bySource, image.source);
  }
  for (const sample of textSamples) {
    inc(stats.byPrimaryLabel, sample.primaryLabel);
    inc(stats.bySecondaryLabel, sample.secondaryLabel);
    (sample.tertiaryLabels || []).forEach((label) => inc(stats.byTertiaryLabel, label));
    inc(stats.bySource, sample.source);
  }
  return stats;
}

function unifiedSampleFacets(imageSamples = [], textSamples = []) {
  const facets = { sources: {}, primaryLabels: {}, secondaryLabels: {}, tertiaryLabels: {}, themePackages: {}, syntheticTypes: {}, textTypes: {} };
  const inc = (bucket, value) => { if (value) bucket[value] = (bucket[value] || 0) + 1; };
  for (const sample of imageSamples) {
    inc(facets.sources, sample.source); inc(facets.primaryLabels, sample.primaryLabel || sample.themePackagePrimaryLabel); inc(facets.secondaryLabels, sample.secondaryLabel || sample.themePackageSecondaryLabel);
    uniqueStrings(sample.tertiaryLabels || sample.themePackageTertiaryLabels || []).forEach((value) => inc(facets.tertiaryLabels, value));
    inc(facets.themePackages, sample.themePackage); inc(facets.syntheticTypes, sample.syntheticType);
  }
  for (const sample of textSamples) {
    inc(facets.sources, sample.source); inc(facets.primaryLabels, sample.primaryLabel); inc(facets.secondaryLabels, sample.secondaryLabel);
    uniqueStrings(sample.tertiaryLabels || []).forEach((value) => inc(facets.tertiaryLabels, value));
    inc(facets.themePackages, sample.themePackageId || sample.themePackage); inc(facets.textTypes, sample.textType); inc(facets.syntheticTypes, sample.syntheticType);
  }
  return facets;
}

function unifiedSampleRecords(store = {}, req = {}, samplesStore = {}, requestUrl = new URL("http://localhost/")) {
  const sampleType = String(requestUrl.searchParams.get("sampleType") || "all").trim().toLowerCase();
  if (!["all", "image", "text"].includes(sampleType)) throw httpError(400, "sampleType must be all, image, or text.");
  const allImageSamples = (sampleType === "text" ? [] : approvedImageRecords(store, req).filter((image) => imageSampleMatchesFilters(image, requestUrl)))
    .sort((a, b) => String(b.reviewedAt || "").localeCompare(String(a.reviewedAt || "")) || String(a.taskId).localeCompare(String(b.taskId)) || String(a.candidateId).localeCompare(String(b.candidateId)));
  const allTextSamples = (sampleType === "image" ? [] : textSampleRecords(samplesStore, requestUrl))
    .sort((a, b) => String(b.createdAt || b.reviewedAt || "").localeCompare(String(a.createdAt || a.reviewedAt || "")) || String(a.id).localeCompare(String(b.id)));
  let imagePage;
  let textPage;
  if (sampleType === "all") {
    imagePage = paginateRows(allImageSamples, requestUrl, { limitName: "imageLimit", cursorName: "imageCursor", stream: "image", signatureOmit: ["textLimit"] });
    textPage = paginateRows(allTextSamples, requestUrl, { limitName: "textLimit", cursorName: "textCursor", stream: "text", signatureOmit: ["imageLimit"] });
  } else if (sampleType === "image") {
    imagePage = paginateRows(allImageSamples, requestUrl, { stream: "image" }); textPage = { rows: allTextSamples, pageInfo: null };
  } else {
    imagePage = { rows: allImageSamples, pageInfo: null }; textPage = paginateRows(allTextSamples, requestUrl, { stream: "text" });
  }
  return {
    generatedAt: nowIso(), total: allImageSamples.length + allTextSamples.length, imageTotal: allImageSamples.length, textTotal: allTextSamples.length,
    labelStats: unifiedSampleLabelStats(allImageSamples, allTextSamples), facets: unifiedSampleFacets(allImageSamples, allTextSamples),
    pageInfo: sampleType === "all" ? { image: imagePage.pageInfo, text: textPage.pageInfo } : (imagePage.pageInfo || textPage.pageInfo),
    imageSamples: imagePage.rows, textSamples: textPage.rows
  };
}

function imageAssetStatusFromUrl(url = "", candidate = {}) {
  if (candidate.purgedApprovedAccess || candidate.assetStatus === "revoked") return "revoked";
  if (/\/approved\//.test(url) || /^approved\//.test(candidate.storageKey || "")) return "approved";
  if (/\/raw\//.test(url) || /^raw\//.test(candidate.storageKey || "")) return "raw";
  return "pending";
}

function imageAssetRecords(store, req, state = {}, requestUrl = new URL("http://localhost/")) {
  const rows = [];
  const pushAsset = (asset) => {
    const url = asset.url || asset.publicReadUrl || asset.readUrl || asset.transferUrl || "";
    if (!url) return;
    const precheck = precheckUrlForExport(url);
    rows.push({
      id: asset.id || crypto.createHash("sha1").update(url).digest("hex").slice(0, 16),
      assetStatus: asset.assetStatus || imageAssetStatusFromUrl(url, asset),
      fileName: asset.originalName || asset.title || asset.storageKey || path.basename(new URL(url).pathname),
      source: asset.source || asset.storageProvider || "unknown",
      taskId: asset.taskId || "",
      candidateId: asset.candidateId || "",
      url,
      storageKey: asset.storageKey || "",
      createdAt: asset.createdAt || asset.reviewedAt || "",
      precheckStatus: precheck.status,
      exportable: precheck.exportable,
      failReasons: precheck.failReasons,
      checks: precheck.checks
    });
  };
  (state.imageHostUploads || []).forEach(pushAsset);
  approvedImageRecords(store, req).forEach(pushAsset);
  for (const task of store.tasks || []) {
    for (const candidate of task.candidates || []) {
      pushAsset({ ...candidate, taskId: task.id, title: candidate.title, url: publicReadUrlForCandidate(req, candidate) || candidate.originalUrl });
    }
  }
  const byUrl = new Map();
  rows.forEach((row) => { if (!byUrl.has(row.url)) byUrl.set(row.url, row); });
  const assetStatus = { raw: 0, pending: 0, approved: 0, revoked: 0 };
  const allAssets = [...byUrl.values()].map((row) => {
    if (assetStatus[row.assetStatus] === undefined) row.assetStatus = "pending";
    assetStatus[row.assetStatus] += 1;
    return row;
  }).sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")) || String(a.url).localeCompare(String(b.url)));
  const q = String(requestUrl.searchParams.get("q") || "").trim().toLowerCase();
  const status = String(requestUrl.searchParams.get("status") || "").trim().toLowerCase();
  if (status && !["all", "raw", "pending", "approved", "revoked"].includes(status)) throw httpError(400, "status is invalid.");
  const filtered = allAssets.filter((asset) => {
    if (status && status !== "all" && asset.assetStatus !== status) return false;
    return !q || [asset.fileName, asset.source, asset.taskId, asset.candidateId, asset.url, asset.storageKey].join(" ").toLowerCase().includes(q);
  });
  const page = paginateRows(filtered, requestUrl);
  return { generatedAt: nowIso(), assetStatus, total: allAssets.length, filteredTotal: filtered.length, pageInfo: page.pageInfo, assets: page.rows };
}

function extractHistoricalUrlsFromText(text) {
  return [...String(text || "").matchAll(HISTORICAL_URL_PATTERN)]
    .map((match) => cleanHistoricalUrl(match[0]))
    .filter((url) => url && !historicalUrlIgnored(url));
}

async function historicalExportFiles() {
  let entries = [];
  try {
    entries = await fs.readdir(HISTORICAL_EXPORT_DIR, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isFile() && HISTORICAL_IMPORT_FILE_PATTERN.test(entry.name))
    .map((entry) => path.join(HISTORICAL_EXPORT_DIR, entry.name))
    .sort();
}

async function historicalImportRecords(store) {
  const files = await historicalExportFiles();
  const approvedUrls = new Set(approvedImageRecords(store, { headers: {} }).map((item) => item.publicReadUrl || item.readUrl || item.transferUrl).filter(Boolean));
  const byUrl = new Map();
  const fileSummaries = [];
  for (const filePath of files) {
    let text = "";
    let error = "";
    try {
      text = await fs.readFile(filePath, "utf8");
    } catch (readError) {
      error = readError.message;
    }
    const urls = extractHistoricalUrlsFromText(text);
    const uniqueUrls = [...new Set(urls)];
    for (const url of uniqueUrls) {
      const parsed = new URL(url);
      const existing = byUrl.get(url) || {
        id: `historical_${crypto.createHash("sha1").update(url).digest("hex").slice(0, 12)}`,
        url,
        host: parsed.host,
        path: parsed.pathname,
        sourceFiles: [],
        status: historicalUrlStatus(url, approvedUrls),
        labelStatus: "needs_label",
        importStatus: "pending_label",
        reviewResult: "不通过",
        primaryLabel: "",
        secondaryLabel: "",
        tertiaryLabels: []
      };
      existing.sourceFiles.push(path.basename(filePath));
      byUrl.set(url, existing);
    }
    fileSummaries.push({
      file: path.basename(filePath),
      path: filePath,
      urlCount: urls.length,
      uniqueUrlCount: uniqueUrls.length,
      error
    });
  }
  const statusRank = { pending_label: 0, legacy_domain: 1, external_url: 2, duplicate_current: 3, invalid_localhost: 4, invalid_url: 5 };
  const records = [...byUrl.values()].sort((left, right) => {
    const statusDiff = (statusRank[left.status] ?? 9) - (statusRank[right.status] ?? 9);
    if (statusDiff) return statusDiff;
    const hostDiff = String(left.host || "").localeCompare(String(right.host || ""));
    if (hostDiff) return hostDiff;
    return String(left.url || "").localeCompare(String(right.url || ""));
  });
  const statusCounts = records.reduce((counts, record) => {
    counts[record.status] = (counts[record.status] || 0) + 1;
    return counts;
  }, {});
  const hostCounts = records.reduce((counts, record) => {
    counts[record.host] = (counts[record.host] || 0) + 1;
    return counts;
  }, {});
  return {
    generatedAt: nowIso(),
    importDir: HISTORICAL_EXPORT_DIR,
    fileCount: files.length,
    files: fileSummaries,
    totalUniqueUrls: records.length,
    statusCounts,
    hostCounts,
    needsLabelCount: records.filter((record) => record.status === "pending_label" || record.status === "legacy_domain" || record.status === "external_url").length,
    invalidCount: records.filter((record) => record.status === "invalid_localhost" || record.status === "invalid_url").length,
    duplicateCurrentCount: records.filter((record) => record.status === "duplicate_current").length,
    records: records.slice(0, 500)
  };
}

async function historicalImportPreview(store) {
  return historicalImportRecords(store);
}

function historicalImportCandidateFromRecord(record, labels, task, index) {
  const parsed = new URL(record.url);
  const extension = path.extname(parsed.pathname).replace(/^\./, "") || "jpg";
  const pathHash = crypto.createHash("sha256").update(record.url).digest("hex");
  return applyBlackSampleMetadata({
    id: `hist_${pathHash.slice(0, 12)}`,
    source: "historical_import",
    provider: "historical-url-import",
    title: `历史URL补标入库 ${index + 1}`,
    sourcePage: record.sourceFiles?.[0] || "historical-export",
    originalUrl: record.url,
    normalizedUrl: record.url,
    transferUrl: record.url,
    readUrl: record.url,
    publicReadUrl: record.url,
    storageKey: parsed.pathname.replace(/^\/+/, ""),
    accessMode: "public",
    hash: pathHash,
    contentType: `image/${extension === "jpg" ? "jpeg" : extension}`,
    bytes: 0,
    width: "",
    height: "",
    pipelineStatus: "ready",
    reviewStatus: "approved",
    manualLabel: "approved",
    finalDecision: "approved",
    validSample: true,
    validReason: "历史导出URL补标入库",
    reviewedAt: nowIso(),
    poisonDetectionStatus: "queued",
    historicalImport: {
      id: record.id,
      status: record.status,
      sourceFiles: record.sourceFiles || [],
      importedAt: nowIso()
    },
    modelJudgment: {
      provider: "historical-import",
      model: "manual-label",
      stage: "manual_historical_import",
      decision: "accept",
      score: 100,
      minScore: 0,
      reasons: ["历史导出URL经标签组补标后导入，未重新调用模型"],
      prompt: ""
    },
    ...labels,
    labelGroupId: labels.labelGroupId || "",
    labelSnapshot: labels.labelSnapshot || null,
    category: labels.themePackageSecondaryLabel || labels.themePackagePrimaryLabel || "历史导入"
  }, task);
}

async function createHistoricalImportTask(body = {}, store) {
  if (!String(body.labelGroupId || "").trim()) throw httpError(400, "labelGroupId is required for historical URL import.");
  const labels = await directIngestLabels(body);
  if (!labels.labelGroupId || !labels.labelSnapshot || !labels.themePackagePrimaryLabel || !labels.themePackageSecondaryLabel || !labels.themePackageTertiaryLabels.length) {
    throw httpError(400, "请选择带有一级/二级/三级标签的标签组后再导入历史URL。");
  }
  const preview = await historicalImportRecords(store);
  const statuses = new Set(asArray(body.statuses || body.status || "pending_label"));
  const host = String(body.host || "").trim();
  const limit = Math.min(500, Math.max(1, Number(body.limit || 200)));
  let selected = preview.records
    .filter((record) => statuses.has(record.status))
    .filter((record) => !host || record.host === host)
    .filter((record) => record.status !== "invalid_localhost" && record.status !== "invalid_url" && record.status !== "duplicate_current");
  if (Array.isArray(body.selectedUrls) && body.selectedUrls.length > 0) {
    const urlSet = new Set(body.selectedUrls);
    selected = selected.filter((record) => urlSet.has(record.url));
  }
  selected = selected.slice(0, limit);
  if (!selected.length) throw httpError(400, "没有符合条件的历史URL可导入。");

  const timestamp = nowIso();
  const requirement = normalizeRequirement({
    topic: String(body.title || `历史URL补标入库：${labels.themePackageSecondaryLabel}`).trim(),
    imageCount: selected.length,
    orientation: "any",
    modelJudgeEnabled: false,
    modelMinScore: 0,
    sources: ["historical_import"],
    sourceConfigs: { manual: { urls: selected.map((record) => record.url) }, web: { providers: [] }, telegram: { channels: [], maxPages: 1, continueFromLastCursor: false } },
    themePackage: labels.themePackage,
    labelGroupId: labels.labelGroupId,
    labelSnapshot: labels.labelSnapshot,
    sampleType: labels.sampleType,
    primaryLabel: labels.themePackagePrimaryLabel,
    secondaryLabel: labels.themePackageSecondaryLabel,
    tertiaryLabels: labels.themePackageTertiaryLabels,
    themePackagePrimaryLabel: labels.themePackagePrimaryLabel,
    themePackageSecondaryLabel: labels.themePackageSecondaryLabel,
    themePackageTertiaryLabels: labels.themePackageTertiaryLabels,
    reviewNote: "历史导出URL补标入库；未重新抓取/重传图片"
  });
  const task = {
    id: makeId("historical_task"),
    type: "historical_import",
    title: requirement.topic,
    status: "done",
    requirement,
    labelGroupId: labels.labelGroupId,
    labelSnapshot: labels.labelSnapshot,
    candidates: [],
    runs: [],
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const candidates = selected.map((record, index) => historicalImportCandidateFromRecord(record, labels, task, index));
  task.candidates = markDuplicateSamples(candidates);
  const run = {
    id: makeId("run"),
    status: "done",
    startedAt: timestamp,
    finishedAt: nowIso(),
    requirementSnapshot: structuredClone(requirement),
    steps: makeSteps(),
    rawCount: selected.length,
    readyCount: candidates.length,
    failedCount: 0,
    duplicateCount: 0,
    modelAcceptedCount: candidates.length,
    modelRejectedCount: 0
  };
  setStep(run, "create_task", "done", `历史URL导入任务 ${task.id}`);
  setStep(run, "edit_requirement", "done", "已选择标签组并冻结一/二/三级标签");
  setStep(run, "fetch_candidates", "done", `从历史导出文件读取 ${selected.length} 条URL`);
  setStep(run, "normalize_urls", "done", "URL 已去重并排除 localhost/当前重复");
  setStep(run, "download_validate_dedupe", "done", "历史URL导入不重新下载；后续可做URL预检");
  setStep(run, "model_judgement", "done", "人工批量补标入库：跳过主判/复核模型");
  setStep(run, "upload_storage", "done", "保留历史图床URL，不重新上传");
  setStep(run, "generate_transfer_url", "done", `纳入 ${candidates.length} 个历史正式URL`);
  setStep(run, "write_notion", "done", "历史导入暂不写 Notion，先进入统一样本库");
  setStep(run, "human_review", "done", `历史URL补标入库完成：${candidates.length} 条`);
  task.runs.unshift(run);
  return task;
}

function csvEscape(value) {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function poisonExportHeaderLabels(fields, labelOnly = false) {
  return fields.map((field) => labelOnly ? (POISON_LABEL_ONLY_CSV_HEADERS[field] || field) : field);
}

function poisonLabelOnlyRecords(records) {
  return records.map((record) => Object.fromEntries(POISON_LABEL_ONLY_FIELDS.map((field) => [field, record[field] ?? ""])));
}

function poisonTestCsv(records, fields = POISON_TEST_FIELDS, headers = fields) {
  return [
    headers.map(csvEscape).join(","),
    ...records.map((record) => fields.map((field) => csvEscape(record[field])).join(","))
  ].join("\n") + "\n";
}

function xmlEscape(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  return crc >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data));
    const crc = crc32(data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6); local.writeUInt16LE(0, 8);
    local.writeUInt32LE(0, 10); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28); name.copy(local, 30);
    locals.push(local, data);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0, 8); central.writeUInt16LE(0, 10);
    central.writeUInt32LE(0, 12); central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28); central.writeUInt16LE(0, 30); central.writeUInt16LE(0, 32); central.writeUInt16LE(0, 34); central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38); central.writeUInt32LE(offset, 42); name.copy(central, 46);
    centrals.push(central);
    offset += local.length + data.length;
  }
  const centralSize = centrals.reduce((sum, item) => sum + item.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, ...centrals, end]);
}

function poisonTestXlsx(records, fields = POISON_TEST_FIELDS, headers = fields) {
  const rows = [headers, ...records.map((record) => fields.map((field) => record[field] ?? ""))];
  const sheetRows = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, colIndex) => {
    const cellRef = `${String.fromCharCode(65 + colIndex)}${rowIndex + 1}`;
    return `<c r="${cellRef}" t="inlineStr"><is><t>${xmlEscape(value)}</t></is></c>`;
  }).join("")}</row>`).join("");
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`;
  return zipStored([
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="poison-test-urls" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>` },
    { name: "xl/worksheets/sheet1.xml", data: sheet }
  ]);
}

function poisonTestFilename(format) {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  return `poison-test-urls-${stamp}.${format}`;
}

const TEXT_SAMPLE_EXPORT_FIELDS = [
  "sample_id",
  "sample_type",
  "text",
  "normalized_text",
  "primary_label",
  "secondary_label",
  "tertiary_labels",
  "text_type",
  "theme_package_id",
  "theme_package_label",
  "source",
  "source_detail",
  "raw_text_hash",
  "normalized_text_hash",
  "feature_tags",
  "is_synthetic",
  "synthetic_type",
  "task_id",
  "candidate_id",
  "approved_at",
  "created_at"
];

function textSampleExportRecords(samplesStore = {}, requestUrl = new URL("http://localhost/")) {
  return textSampleRecords(samplesStore, requestUrl).map((sample) => ({
    sample_id: sample.id,
    sample_type: "text",
    text: sample.text,
    normalized_text: sample.normalizedText,
    primary_label: sample.primaryLabel,
    secondary_label: sample.secondaryLabel,
    tertiary_labels: (sample.tertiaryLabels || []).join(";"),
    text_type: sample.textType,
    theme_package_id: sample.themePackageId,
    theme_package_label: sample.themePackageLabel,
    source: sample.source,
    source_detail: sample.sourceDetail,
    raw_text_hash: sample.rawTextHash,
    normalized_text_hash: sample.normalizedTextHash,
    feature_tags: (sample.featureTags || []).join(";"),
    is_synthetic: sample.isSynthetic === true,
    synthetic_type: sample.syntheticType || "",
    task_id: sample.taskId,
    candidate_id: sample.candidateId,
    approved_at: sample.approvedAt,
    created_at: sample.createdAt
  }));
}

function textSampleExportCsv(records = []) {
  return [
    TEXT_SAMPLE_EXPORT_FIELDS.map(csvEscape).join(","),
    ...records.map((record) => TEXT_SAMPLE_EXPORT_FIELDS.map((field) => csvEscape(record[field])).join(","))
  ].join("\n") + "\n";
}

function textSampleExportFilename(format) {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  return `text-samples-${stamp}.${format}`;
}

function sendTextSampleExport(res, requestUrl, samplesStore) {
  const format = String(requestUrl.searchParams.get("format") || "json").toLowerCase();
  const download = requestUrl.searchParams.get("download") === "1";
  const records = textSampleExportRecords(samplesStore, requestUrl);
  const filename = download ? textSampleExportFilename(format) : "";
  if (format === "csv") {
    sendContent(res, 200, textSampleExportCsv(records), "text/csv; charset=utf-8", filename);
    return;
  }
  if (format !== "json") {
    throw httpError(400, "format must be json or csv.");
  }
  sendJson(res, 200, {
    generatedAt: nowIso(),
    count: records.length,
    formats: ["json", "csv"],
    fields: TEXT_SAMPLE_EXPORT_FIELDS,
    records
  });
}

function sendPoisonTestDataset(res, requestUrl, records) {
  const format = String(requestUrl.searchParams.get("format") || "json").toLowerCase();
  const download = requestUrl.searchParams.get("download") === "1";
  const filename = download ? poisonTestFilename(format === "text" ? "txt" : format) : "";
  const labelOnly = requestUrl.searchParams.get("schema") === "label_only";
  const fields = labelOnly ? POISON_LABEL_ONLY_FIELDS : POISON_TEST_FIELDS;
  const taskId = String(requestUrl.searchParams.get("taskId") || "").trim();
  const themePackage = String(requestUrl.searchParams.get("themePackage") || "").trim();
  const exportableRecords = records.filter((record) => record.exportable === true)
    .filter((record) => !taskId || record.task_id === taskId)
    .filter((record) => !themePackage || record.theme_package === themePackage)
    .sort((a, b) => String(a.task_id).localeCompare(String(b.task_id)) || String(a.candidate_id).localeCompare(String(b.candidate_id)));
  const exportRecords = labelOnly ? poisonLabelOnlyRecords(exportableRecords) : exportableRecords;

  if (format === "txt" || format === "text") {
    sendContent(res, 200, exportableRecords.map((record) => record.url).join("\n") + "\n", "text/plain; charset=utf-8", filename);
    return;
  }

  if (format === "jsonl" || format === "ndjson") {
    sendContent(
      res,
      200,
      exportRecords.map((record) => JSON.stringify(record)).join("\n") + "\n",
      "application/x-ndjson; charset=utf-8",
      filename
    );
    return;
  }

  if (format === "csv") {
    sendContent(res, 200, poisonTestCsv(exportRecords, fields, poisonExportHeaderLabels(fields, labelOnly)), "text/csv; charset=utf-8", filename);
    return;
  }

  if (format === "xlsx") {
    sendContent(res, 200, poisonTestXlsx(exportRecords, fields, poisonExportHeaderLabels(fields, labelOnly)), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", filename);
    return;
  }

  if (format !== "json") {
    throw httpError(400, "format must be json, jsonl, csv, xlsx, or txt.");
  }

  const page = download ? { rows: exportRecords, pageInfo: null } : paginateRows(exportRecords, requestUrl);
  sendJson(res, 200, {
    generatedAt: nowIso(),
    count: exportRecords.length,
    filters: { taskId, themePackage },
    pageInfo: page.pageInfo,
    formats: ["json", "jsonl", "csv", "xlsx", "txt"],
    schemas: ["full", "label_only"],
    records: page.rows
  });
}

async function writeApprovedImagesIndex(store, req) {
  const payload = {
    schemaVersion: 1,
    generatedAt: nowIso(),
    images: approvedImageRecords(store, req)
  };
  await durableAtomicJsonWrite(APPROVED_IMAGES_FILE, payload);
  return payload;
}

async function persistImageHostRowsFromCandidates(candidates = [], task = {}) {
  const published = candidates.map((candidate) => imageHostUploadRecordFromCandidate(candidate, task));
  const state = await loadState();
  const imageHostUploads = [...published, ...(Array.isArray(state.imageHostUploads) ? state.imageHostUploads : [])].slice(0, IMAGE_HOST_UPLOAD_HISTORY_LIMIT);
  const nextState = await saveState({ ...state, imageHostUploads });
  return { published, imageHostUploads, state: nextState };
}

async function approveRemixCandidatesForDirectIngest(req, task, generated = [], run) {
  const requirement = run.requirementSnapshot || task.requirement || {};
  const labels = await directIngestLabels({
    themePackage: requirement.themePackage,
    labelGroupId: requirement.labelGroupId || task.labelGroupId,
    sampleType: requirement.sampleType || "black",
    primaryLabel: requirement.primaryLabel || requirement.themePackagePrimaryLabel,
    secondaryLabel: requirement.secondaryLabel || requirement.themePackageSecondaryLabel,
    tertiaryLabels: requirement.tertiaryLabels || requirement.themePackageTertiaryLabels,
    themePackagePrimaryLabel: requirement.themePackagePrimaryLabel || requirement.primaryLabel,
    themePackageSecondaryLabel: requirement.themePackageSecondaryLabel || requirement.secondaryLabel,
    themePackageTertiaryLabels: requirement.themePackageTertiaryLabels || requirement.tertiaryLabels
  });
  const approvedPrefix = `approved/manual-remix/${new Date().toISOString().slice(0, 10)}`;
  const approved = [];
  for (const candidate of generated) {
    if (candidate.pipelineStatus !== "downloaded") {
      approved.push(candidate);
      continue;
    }
    const tagged = { ...candidate, ...labels, category: labels.themePackageSecondaryLabel || labels.themePackagePrimaryLabel };
    try {
      approved.push(await approveDirectCandidate(req, task, tagged, approvedPrefix));
    } catch (error) {
      approved.push({ ...tagged, pipelineStatus: "failed", reviewStatus: "skipped", error: `二创直接入库失败：${error.message}` });
    }
  }

  run.modelAcceptedCount = approved.filter((candidate) => candidate.pipelineStatus === "ready" && candidate.reviewStatus === "approved").length;
  run.modelRejectedCount = 0;
  run.failedCount = approved.filter((candidate) => candidate.pipelineStatus === "failed").length;
  run.readyCount = run.modelAcceptedCount;
  setStep(run, "model_judgement", "done", "二创直接入库：跳过主判/复核模型");
  setStep(run, "upload_storage", "done", `二创图已生成图床 URL 并直接入库：${run.readyCount} 张`);
  setStep(run, "generate_transfer_url", "done", `生成 ${run.readyCount} 个正式图床 URL`);
  setStep(run, "write_notion", "done", "二创直接入库：已进入样本库导出；Notion 仍按现有配置处理");
  setStep(run, "human_review", "done", `二创直接入库完成：${run.readyCount} 张`);
  task.candidates = approved.map((candidate) => ({
    ...candidate,
    id: candidate.hash ? `img_${candidate.hash.slice(0, 12)}` : candidate.id
  }));
  const readyCandidates = task.candidates.filter((candidate) => candidate.pipelineStatus === "ready" && candidate.reviewStatus === "approved");
  const imageHostResult = await persistImageHostRowsFromCandidates(readyCandidates, task);
  task.imageHostUploads = imageHostResult.published;
  run.status = run.readyCount > 0 ? "done" : "needs_attention";
  run.finishedAt = nowIso();
  task.status = run.status;
  task.updatedAt = nowIso();
  return run;
}


function textTaskSummary(task = {}) {
  const candidates = Array.isArray(task.candidates) ? task.candidates : [];
  return {
    id: task.id,
    title: task.title || task.id,
    status: task.status || "draft",
    themePackageId: task.themePackageId || "",
    themePackageLabel: task.themePackageLabel || "",
    labelGroupId: task.labelGroupId || "",
    labelSnapshot: task.labelSnapshot || null,
    textType: task.textType || "其他",
    source: task.source || "manual",
    sourceDetail: task.sourceDetail || "",
    targetCount: task.targetCount || candidates.length,
    candidateCount: candidates.length,
    pendingCount: candidates.filter((candidate) => candidate.reviewStatus === "pending").length,
    approvedCount: candidates.filter((candidate) => candidate.reviewStatus === "approved").length,
    ignoredCount: candidates.filter((candidate) => ["ignored", "rejected"].includes(candidate.reviewStatus)).length,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt
  };
}

function findTextTask(store = {}, taskId = "") {
  return (store.tasks || []).find((task) => task.id === taskId) || null;
}

async function createTextTask(body = {}) {
  const themePackageId = String(body.themePackageId || body.themePackage || "").trim();
  if (!themePackageId) throw httpError(400, "themePackageId is required.");
  const config = await loadThemePackagesConfig();
  const themePackage = config.themePackages.find((pack) => pack.id === themePackageId);
  if (!themePackage) throw httpError(404, "Theme package not found.");
  const sampleTypes = Array.isArray(themePackage.sampleTypes) && themePackage.sampleTypes.length ? themePackage.sampleTypes : ["image"];
  if (!sampleTypes.includes("text")) throw httpError(400, "Theme package does not support text samples.");
  const labelGroupId = String(body.labelGroupId || "").trim();
  if (!labelGroupId) throw httpError(400, "labelGroupId is required.");
  const labelSnapshot = await resolveLabelGroupSnapshot(labelGroupId);

  const timestamp = nowIso();
  const textType = String(body.textType || body.type || themePackage.textConfig?.textTypes?.[0] || "其他").trim() || "其他";
  const manualTexts = Array.isArray(body.manualTexts)
    ? body.manualTexts
    : String(body.manualTexts || body.manualText || "").split(/\n+/);
  const seedTexts = manualTexts.map((item) => String(item ?? "")).filter((item) => item.trim());
  const byNormalizedHash = new Map();
  for (const text of seedTexts) {
    const candidate = normalizeTextCandidate({
      text,
      source: body.source || "manual_import",
      sourceDetail: body.sourceDetail || "",
      textType,
      themePackageId,
      labelGroupId,
      labelSnapshot,
      createdAt: timestamp
    }, { textType, themePackageId, labelGroupId, labelSnapshot });
    if (!byNormalizedHash.has(candidate.normalizedTextHash)) byNormalizedHash.set(candidate.normalizedTextHash, candidate);
  }
  const candidates = [...byNormalizedHash.values()];
  const task = {
    id: makeId("text_task"),
    title: String(body.title || `${themePackage.label || themePackage.id}短文本采集任务`).trim(),
    status: candidates.length ? "pending_review" : "draft",
    themePackageId,
    themePackageLabel: themePackage.label || themePackage.id,
    labelGroupId,
    labelSnapshot: structuredClone(labelSnapshot),
    textType,
    keywords: uniqueStrings(body.keywords || themePackage.textConfig?.keywords || []),
    variants: uniqueStrings(body.variants || themePackage.textConfig?.variants || []),
    targetCount: clampNumber(body.targetCount, 1, 10000, candidates.length || 20),
    source: String(body.source || "manual_import").trim() || "manual_import",
    sourceDetail: String(body.sourceDetail || "").trim(),
    candidates,
    createdAt: timestamp,
    updatedAt: timestamp
  };
  return task;
}

function textTaskForResponse(task = {}) {
  return { ...task, ...textTaskSummary(task), candidates: Array.isArray(task.candidates) ? task.candidates : [], summary: textTaskSummary(task) };
}



function parseCsvRows(text = "") {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const input = String(text).replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  return rows;
}

async function parseTextSpreadsheet(file = {}) {
  const extension = path.extname(file.originalName || "").toLowerCase();
  if (extension === ".csv") return { sheet: "CSV", rows: parseCsvRows(file.content.toString("utf8")) };
  if (extension !== ".xlsx") throw httpError(400, "仅支持 CSV 或 XLSX 表格。");
  const tempPath = path.join(DATA_DIR, `.text-upload-${crypto.randomBytes(8).toString("hex")}.xlsx`);
  await fs.writeFile(tempPath, file.content);
  try {
    const result = spawnSync(historicalTextImportPython(), [path.join(ROOT, "scripts", "parse-text-spreadsheet.py"), tempPath], { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
    if (result.status !== 0) {
      const detail = String(result.stderr || result.stdout || "").trim();
      throw httpError(400, detail || "XLSX 解析失败，请确认文件有效且服务已安装 openpyxl。");
    }
    try {
      return JSON.parse(result.stdout);
    } catch {
      throw httpError(400, "XLSX 解析结果无效。");
    }
  } finally {
    await fs.rm(tempPath, { force: true });
  }
}

const MULTIMEDIA_XLSX_EXPECTED_HEADERS = [
  "标题",
  "正文-文本", "正文-图片", "正文-点播视频", "正文-点播语音", "正文-文档", "正文-点播音视频",
  "被回复UGC内容-文本", "被回复UGC内容-图片", "被回复UGC内容-点播视频", "被回复UGC内容-点播语音", "被回复UGC内容-文档", "被回复UGC内容-点播音视频",
  "父级UGC内容-文本", "父级UGC内容-图片", "父级UGC内容-点播视频", "父级UGC内容-点播语音", "父级UGC内容-文档", "父级UGC内容-点播音视频",
  "正确结果状态（必填）", "正确结果一级分类", "正确标签", "", ""
];
const MULTIMEDIA_XLSX_REQUIRED_HEADERS = MULTIMEDIA_XLSX_EXPECTED_HEADERS.slice(0, 22);
const MULTIMEDIA_EXPORT_FIELDS = ["title", "current_text", "current_images", "current_videos", "current_audios", "current_documents", "current_audiovisuals", "replied_text", "replied_images", "replied_videos", "replied_audios", "replied_documents", "replied_audiovisuals", "parent_text", "parent_images", "parent_videos", "parent_audios", "parent_documents", "parent_audiovisuals", "correct_status", "primary_category", "correct_tags", "reserved_1", "reserved_2"];
function multimediaExportMedia(value) { return (Array.isArray(value) ? value : []).map((item) => typeof item === "string" ? item : (item.sanitizedSourceUrl || item.originalUrl || item.relativePath || "")).filter(Boolean).join("、"); }
function multimediaAuditCollegeRecord(sample = {}) {
  const values = [sample.title, sample.currentContent?.text, multimediaExportMedia(sample.currentContent?.images), multimediaExportMedia(sample.currentContent?.videos), multimediaExportMedia(sample.currentContent?.audios), multimediaExportMedia(sample.currentContent?.documents), multimediaExportMedia(sample.currentContent?.audiovisuals), sample.repliedContent?.text, multimediaExportMedia(sample.repliedContent?.images), multimediaExportMedia(sample.repliedContent?.videos), multimediaExportMedia(sample.repliedContent?.audios), multimediaExportMedia(sample.repliedContent?.documents), multimediaExportMedia(sample.repliedContent?.audiovisuals), sample.parentContent?.text, multimediaExportMedia(sample.parentContent?.images), multimediaExportMedia(sample.parentContent?.videos), multimediaExportMedia(sample.parentContent?.audios), multimediaExportMedia(sample.parentContent?.documents), multimediaExportMedia(sample.parentContent?.audiovisuals), sample.correctResultStatus, sample.primaryCategory, uniqueStrings(sample.correctTags || []).join("、"), "", ""];
  return Object.fromEntries(MULTIMEDIA_EXPORT_FIELDS.map((field, index) => [field, values[index] || ""]));
}
function sendMultimediaAuditCollegeXlsx(res, samples = []) {
  const stamp = new Date().toISOString().slice(0, 10);
  sendContent(res, 200, poisonTestXlsx(samples.map(multimediaAuditCollegeRecord), MULTIMEDIA_EXPORT_FIELDS, MULTIMEDIA_XLSX_EXPECTED_HEADERS), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `multimedia-audit-college-${stamp}.xlsx`);
}
const MULTIMEDIA_PRIMARY_CATEGORY_CODES = new Set(["", "0", "100", "110", "200", "210", "260", "300", "400", "500", "600", "800", "900", "1100"]);
const MULTIMEDIA_XLSX_ALIASES = {
  title: ["标题", "title"],
  "currentContent.text": ["正文-文本", "正文文本", "正文", "当前文本", "内容文本", "current text", "current_content_text"], "currentContent.images": ["正文-图片", "正文图片", "当前图片", "图片", "current images", "current_content_images"], "currentContent.videos": ["正文-点播视频", "正文视频", "当前视频", "视频", "current videos", "current_content_videos"], "currentContent.audios": ["正文-点播语音", "正文音频", "当前音频", "音频", "current audios", "current_content_audios"], "currentContent.documents": ["正文-文档", "正文文档", "当前文档", "文档", "current documents", "current_content_documents"], "currentContent.audiovisuals": ["正文-点播音视频", "正文视听", "当前视听", "视听", "current audiovisuals", "current_content_audiovisuals"],
  "repliedContent.text": ["被回复UGC内容-文本", "被回复文本", "被回复正文", "回复文本", "replied text", "replied_content_text"], "repliedContent.images": ["被回复UGC内容-图片", "被回复图片", "回复图片", "replied images", "replied_content_images"], "repliedContent.videos": ["被回复UGC内容-点播视频", "被回复视频", "回复视频", "replied videos", "replied_content_videos"], "repliedContent.audios": ["被回复UGC内容-点播语音", "被回复音频", "回复音频", "replied audios", "replied_content_audios"], "repliedContent.documents": ["被回复UGC内容-文档", "被回复文档", "回复文档", "replied documents", "replied_content_documents"], "repliedContent.audiovisuals": ["被回复UGC内容-点播音视频", "被回复视听", "回复视听", "replied audiovisuals", "replied_content_audiovisuals"],
  "parentContent.text": ["父级UGC内容-文本", "父级文本", "父级正文", "父文本", "parent text", "parent_content_text"], "parentContent.images": ["父级UGC内容-图片", "父级图片", "父图片", "parent images", "parent_content_images"], "parentContent.videos": ["父级UGC内容-点播视频", "父级视频", "父视频", "parent videos", "parent_content_videos"], "parentContent.audios": ["父级UGC内容-点播语音", "父级音频", "父音频", "parent audios", "parent_content_audios"], "parentContent.documents": ["父级UGC内容-文档", "父级文档", "父文档", "parent documents", "parent_content_documents"], "parentContent.audiovisuals": ["父级UGC内容-点播音视频", "父级视听", "父视听", "parent audiovisuals", "parent_content_audiovisuals"],
  correctResultStatus: ["正确结果状态（必填）", "正确结果状态", "结果状态", "审核结果", "status", "result status", "correct_result_status"], primaryCategory: ["正确结果一级分类", "一级分类", "分类", "分类码", "primary category", "primary_category"], correctTags: ["正确标签", "标签", "多标签", "correct tags", "correct_tags"]
};

function normalizeHeaderName(value) { return String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, ""); }
function multimediaXlsxHeaderMap(header = []) {
  const normalized = header.map(normalizeHeaderName); const map = {};
  for (const [key, aliases] of Object.entries(MULTIMEDIA_XLSX_ALIASES)) { const aliasSet = new Set(aliases.map(normalizeHeaderName)); map[key] = normalized.findIndex((value) => aliasSet.has(value)); }
  return map;
}
function multimediaCell(row, map, key) { const index = map[key]; return index >= 0 ? String(row[index] ?? "").trim() : ""; }
function splitMultimediaMediaValues(value) { return String(value || "").split(/[、\n\r]+/).map((item) => item.trim()).filter(Boolean); }
function splitMultimediaTagValues(value) { return String(value || "").split(/、/).map((item) => item.trim()).filter(Boolean); }
function multimediaInstructionRow(row = []) {
  const cells = row.map((value) => String(value || "").trim()).filter(Boolean);
  const joined = cells.join(" ");
  return /字段内容必须存在至少一个/.test(joined)
    || /提交时删除此行/.test(joined)
    || /^(模板说明|填写说明|说明[:：])/.test(joined)
    || /本行.*(跳过|示例|说明)/.test(joined);
}
function buildMultimediaSlotFromRow(row, map, slot) {
  return normalizeMultimediaContentSlot({ text: multimediaCell(row, map, `${slot}.text`), images: splitMultimediaMediaValues(multimediaCell(row, map, `${slot}.images`)), videos: splitMultimediaMediaValues(multimediaCell(row, map, `${slot}.videos`)), audios: splitMultimediaMediaValues(multimediaCell(row, map, `${slot}.audios`)), documents: splitMultimediaMediaValues(multimediaCell(row, map, `${slot}.documents`)), audiovisuals: splitMultimediaMediaValues(multimediaCell(row, map, `${slot}.audiovisuals`)) });
}
function validateMultimediaXlsxHeaders(header = []) {
  const normalizedHeader = header.map((value) => String(value || "").trim());
  const map = multimediaXlsxHeaderMap(normalizedHeader);
  const missing = MULTIMEDIA_XLSX_REQUIRED_HEADERS
    .filter((expected) => !normalizedHeader.some((actual) => normalizeHeaderName(actual) === normalizeHeaderName(expected)));
  if (header.length < MULTIMEDIA_XLSX_EXPECTED_HEADERS.length || missing.length) {
    throw httpError(400, `审核学院融媒体 XLSX 需兼容 24 列模板，缺少字段：${missing.join("、") || "空白保留列"}。模板字段为：${MULTIMEDIA_XLSX_EXPECTED_HEADERS.map((item) => item || "空白保留列").join("、")}`);
  }
  return map;
}
function parseMultimediaXlsxRows(rows = [], filename = "") {
  const usable = rows.filter((row) => Array.isArray(row) && row.some((value) => String(value || "").trim()));
  if (!usable.length) throw httpError(400, `${filename || "XLSX"}: 文件为空。`);
  const map = validateMultimediaXlsxHeaders(usable[0].map((value) => String(value || "").trim()));
  const parsedRows = []; let skippedTemplateRows = 0;
  usable.slice(1).forEach((row, index) => {
    const rowNumber = index + 2;
    if (multimediaInstructionRow(row)) { skippedTemplateRows += 1; return; }
    const currentContent = buildMultimediaSlotFromRow(row, map, "currentContent"); const repliedContent = buildMultimediaSlotFromRow(row, map, "repliedContent"); const parentContent = buildMultimediaSlotFromRow(row, map, "parentContent");
    const correctResultStatus = multimediaCell(row, map, "correctResultStatus"); const primaryCategory = multimediaCell(row, map, "primaryCategory"); const correctTags = splitMultimediaTagValues(multimediaCell(row, map, "correctTags"));
    const errors = [];
    if (!["", "0", "2"].includes(correctResultStatus)) errors.push({ code: "invalid_result_status", message: "正确结果状态仅允许 0、2 或空待标注。" });
    if (!MULTIMEDIA_PRIMARY_CATEGORY_CODES.has(primaryCategory)) errors.push({ code: "invalid_primary_category", message: "一级分类码不在允许范围内；空值会作为待补分类处理。" });
    if (![currentContent, repliedContent, parentContent].some(multimediaSlotHasContent)) errors.push({ code: "missing_content", message: "正文/被回复/父级内容槽至少需要一个内容字段。" });
    parsedRows.push({ id: makeId("multimedia_preflight_row"), filename, rowNumber, status: errors.length ? "invalid" : "valid", errors, title: multimediaCell(row, map, "title"), currentContent, repliedContent, parentContent, correctResultStatus, primaryCategory, correctTags });
  });
  return { rows: parsedRows, skippedTemplateRows };
}
async function parseMultimediaXlsxFile(file = {}) {
  const extension = path.extname(file.originalName || "").toLowerCase();
  if (extension !== ".xlsx") throw httpError(400, "审核学院融媒体预检仅支持 XLSX 文件。");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "multimedia-xlsx-preflight-"));
  const tempPath = path.join(dir, `${process.pid}-${crypto.randomBytes(8).toString("hex")}.xlsx`);
  await fs.writeFile(tempPath, file.content);
  try {
    const result = spawnSync(historicalTextImportPython(), [path.join(ROOT, "scripts", "parse-text-spreadsheet.py"), tempPath], { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
    if (result.status !== 0) {
      const detail = String(result.stderr || result.stdout || "").trim();
      throw httpError(400, detail || "XLSX 解析失败，请确认文件有效且服务已安装 openpyxl。");
    }
    try { return JSON.parse(result.stdout); }
    catch { throw httpError(400, "XLSX 解析结果无效。"); }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
async function buildMultimediaXlsxPreflight(files = []) {
  if (!files.length) throw httpError(400, "请上传审核学院 24 列 XLSX 文件。");
  if (files.length > 5) throw httpError(413, "一次最多预检 5 个 XLSX 文件。");
  if (files.some((file) => file.content.length > 10 * 1024 * 1024) || files.reduce((sum, file) => sum + file.content.length, 0) > 25 * 1024 * 1024) throw httpError(413, "上传文件大小超过限制。");
  const parsed = []; let skippedTemplateRows = 0;
  for (const file of files) { const sheet = await parseMultimediaXlsxFile(file); const result = parseMultimediaXlsxRows(sheet.rows || [], file.originalName || file.filename || ""); skippedTemplateRows += result.skippedTemplateRows; parsed.push(...result.rows); }
  const summary = { totalRows: parsed.length, validRows: 0, invalidRows: 0, skippedTemplateRows, pendingRows: 0, status0Rows: 0, status2Rows: 0 };
  for (const row of parsed) { if (row.status === "valid") summary.validRows += 1; else summary.invalidRows += 1; if (row.correctResultStatus === "") summary.pendingRows += 1; if (row.correctResultStatus === "0") summary.status0Rows += 1; if (row.correctResultStatus === "2") summary.status2Rows += 1; }
  return { contract: "multimedia_xlsx_preflight_readonly_v1", expectedColumnCount: MULTIMEDIA_XLSX_EXPECTED_HEADERS.length, allowedResultStatuses: ["0", "2", ""], allowedPrimaryCategories: [...MULTIMEDIA_PRIMARY_CATEGORY_CODES], tagDelimiter: "、", fileCount: files.length, summary, rows: parsed };
}

function textValuesFromSpreadsheet(rows = [], requestedColumn = "") {
  const usable = rows.filter((row) => Array.isArray(row) && row.some((value) => String(value || "").trim()));
  if (!usable.length) return { texts: [], column: "" };
  const headers = usable[0].map((value) => String(value || "").trim());
  const aliases = [requestedColumn, "文本", "短文本", "昵称", "内容", "content", "text", "name", "nickname"].filter(Boolean).map((item) => String(item).trim().toLowerCase());
  let columnIndex = headers.findIndex((header) => aliases.includes(header.toLowerCase()));
  let hasHeader = columnIndex >= 0;
  if (columnIndex < 0) columnIndex = 0;
  const start = hasHeader ? 1 : 0;
  const texts = usable.slice(start).map((row) => String(row[columnIndex] ?? "")).filter((value) => value.trim());
  return { texts, column: headers[columnIndex] || `第 ${columnIndex + 1} 列` };
}

async function createTextTaskFromSpreadsheet(req) {
  const boundary = extractBoundary(req.headers["content-type"]);
  if (!boundary) throw httpError(400, "Expected multipart/form-data with a boundary.");
  const body = await readRawBody(req, 25 * 1024 * 1024);
  const fields = multipartFieldParts(body, boundary);
  const file = multipartFileParts(body, boundary)[0];
  if (!file) throw httpError(400, "请上传 CSV 或 XLSX 表格。");
  const parsed = await parseTextSpreadsheet(file);
  const extracted = textValuesFromSpreadsheet(parsed.rows, fields.textColumn);
  if (!extracted.texts.length) throw httpError(400, "表格中没有识别到可导入的短文本。");
  const labelGroupId = String(fields.labelGroupId || "").trim();
  if (!labelGroupId) throw httpError(400, "labelGroupId is required.");
  const labelSnapshot = await resolveLabelGroupSnapshot(labelGroupId);
  const timestamp = nowIso();
  const textType = String(fields.textType || "其他").trim() || "其他";
  const themePackageId = String(fields.themePackageId || "").trim();
  const themePackage = themePackageId ? (await loadThemePackagesConfig()).themePackages.find((pack) => pack.id === themePackageId) : null;
  const byNormalizedHash = new Map();
  for (const text of extracted.texts) {
    const candidate = normalizeTextCandidate({
      text,
      source: "local_spreadsheet",
      sourceDetail: `${file.originalName} · ${parsed.sheet || "首个工作表"} · ${extracted.column}`,
      textType,
      themePackageId: themePackage?.id || "",
      themePackageLabel: themePackage?.label || "",
      labelGroupId,
      labelSnapshot,
      createdAt: timestamp
    }, { textType, themePackageId: themePackage?.id || "", labelGroupId, labelSnapshot });
    if (!byNormalizedHash.has(candidate.normalizedTextHash)) byNormalizedHash.set(candidate.normalizedTextHash, candidate);
  }
  const candidates = [...byNormalizedHash.values()];
  const task = {
    id: makeId("text_task"),
    title: String(fields.title || "").trim() || `${path.parse(file.originalName).name} 短文本导入`,
    status: candidates.length ? "pending_review" : "draft",
    themePackageId: themePackage?.id || "",
    themePackageLabel: themePackage?.label || "本地表格导入",
    labelGroupId,
    labelSnapshot: structuredClone(labelSnapshot),
    textType,
    keywords: [],
    variants: [],
    targetCount: candidates.length,
    source: "local_spreadsheet",
    sourceDetail: `${file.originalName} · ${parsed.sheet || "首个工作表"} · ${extracted.column}`,
    candidates,
    createdAt: timestamp,
    updatedAt: timestamp
  };
  return { task, importedRows: extracted.texts.length, sourceFile: file.originalName, sourceColumn: extracted.column };
}

function textSampleRecords(samplesStore = {}, requestUrl = new URL("http://localhost/")) {
  const q = String(requestUrl.searchParams.get("q") || "").trim().toLowerCase();
  const primaryLabel = String(requestUrl.searchParams.get("primaryLabel") || "").trim();
  const secondaryLabel = String(requestUrl.searchParams.get("secondaryLabel") || "").trim();
  const tertiaryLabel = String(requestUrl.searchParams.get("tertiaryLabel") || "").trim();
  const label = String(requestUrl.searchParams.get("label") || "").trim();
  const taskId = String(requestUrl.searchParams.get("taskId") || "").trim();
  const textType = String(requestUrl.searchParams.get("textType") || "").trim();
  const themePackageId = String(requestUrl.searchParams.get("themePackageId") || "").trim();
  const source = String(requestUrl.searchParams.get("source") || "").trim();
  const synthetic = String(requestUrl.searchParams.get("synthetic") || "all").trim();
  const syntheticType = String(requestUrl.searchParams.get("syntheticType") || "").trim();
  const reviewStatus = String(requestUrl.searchParams.get("reviewStatus") || "approved").trim();
  return (samplesStore.samples || [])
    .map(normalizeTextSample)
    .map((sample) => ({ ...sample, synthetic: sample.isSynthetic === true }))
    .filter((sample) => reviewStatus === "all" || sample.reviewStatus === reviewStatus)
    .filter((sample) => {
      if (!sampleMatchesLabelFilters(sample, primaryLabel, secondaryLabel, tertiaryLabel)) return false;
      if (!sampleMatchesAnyLabel(sample, label)) return false;
      if (taskId && sample.taskId !== taskId) return false;
      if (textType && sample.textType !== textType) return false;
      if (themePackageId && sample.themePackageId !== themePackageId) return false;
      if (source && sample.source !== source) return false;
      if (synthetic === "yes" && sample.isSynthetic !== true) return false;
      if (synthetic === "no" && sample.isSynthetic === true) return false;
      if (syntheticType && sample.syntheticType !== syntheticType) return false;
      if (q) {
        const haystack = [sample.text, sample.normalizedText, sample.taskId, sample.source, sample.sourceDetail, sample.textType, sample.themePackageId, sample.themePackageLabel, sample.primaryLabel, sample.secondaryLabel, ...(sample.tertiaryLabels || []), sample.syntheticType, sample.rawTextHash, sample.normalizedTextHash].filter(Boolean).join(" ").toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
}

async function updateTextSampleLabels(samplesStore = {}, body = {}) {
  const sampleId = String(body.sampleId || body.id || "").trim();
  const requestedLabelGroupIds = uniqueStrings(body.labelGroupIds?.length ? body.labelGroupIds : body.labelGroupId);
  if (!sampleId) throw httpError(400, "sampleId is required.");
  if (!requestedLabelGroupIds.length) throw httpError(400, "labelGroupId is required for text sample label edit.");
  const labelSnapshots = await resolveLabelGroupSnapshots(requestedLabelGroupIds);
  const labelSnapshot = labelSnapshots[0];
  const sample = (samplesStore.samples || []).find((item) => item.id === sampleId);
  if (!sample) throw httpError(404, "Text sample not found.");
  if (sample.reviewStatus !== "approved") throw httpError(400, "Only approved text samples can be edited.");
  sample.labelGroupId = labelSnapshot.id;
  sample.labelSnapshot = structuredClone(labelSnapshot);
  sample.labelGroupIds = labelSnapshots.map((snapshot) => snapshot.id);
  sample.labelSnapshots = structuredClone(labelSnapshots);
  sample.primaryLabel = labelSnapshot.primaryLabel;
  sample.secondaryLabel = labelSnapshot.secondaryLabel;
  sample.tertiaryLabels = uniqueStrings(labelSnapshot.tertiaryLabels || []);
  Object.assign(sample, normalizeSyntheticMetadata(body, sample));
  sample.labelEditedAt = nowIso();
  return normalizeTextSample(sample);
}

function textSampleStats(samples = []) {
  const inc = (object, key) => {
    if (!key) return;
    object[key] = (object[key] || 0) + 1;
  };
  const stats = { byPrimaryLabel: {}, bySecondaryLabel: {}, byTextType: {}, byThemePackage: {}, bySource: {} };
  for (const sample of samples) {
    inc(stats.byPrimaryLabel, sample.primaryLabel);
    inc(stats.bySecondaryLabel, sample.secondaryLabel);
    inc(stats.byTextType, sample.textType);
    inc(stats.byThemePackage, sample.themePackageLabel || sample.themePackageId);
    inc(stats.bySource, sample.source);
  }
  return stats;
}

async function reviewTextCandidate(textStore = {}, taskId = "", candidateId = "", action = "") {
  const normalizedAction = String(action || "").trim().toLowerCase();
  if (!["approve", "ignore", "restore"].includes(normalizedAction)) throw httpError(400, "action must be approve, ignore or restore.");
  const task = findTextTask(textStore, taskId);
  if (!task) throw httpError(404, "Text task not found.");
  const candidate = (task.candidates || []).find((item) => item.id === candidateId);
  if (!candidate) throw httpError(404, "Text candidate not found.");

  const timestamp = nowIso();
  let sample = null;
  if (normalizedAction === "restore") {
    if (candidate.reviewStatus !== "ignored") throw httpError(409, "Only ignored text candidates can be restored.");
    candidate.reviewStatus = "pending";
    candidate.reviewedAt = null;
  } else if (normalizedAction === "ignore") {
    candidate.reviewStatus = "ignored";
    candidate.reviewedAt = timestamp;
  } else {
    const sampleMutation = await mutateTextSamplesStore(async (samplesStore) => {
      const existingSample = (samplesStore.samples || []).find((item) => item.normalizedTextHash === candidate.normalizedTextHash);
      if (existingSample) return normalizeTextSample(existingSample);

      const config = await loadThemePackagesConfig();
      const themePackage = config.themePackages.find((pack) => pack.id === (task.themePackageId || candidate.themePackageId));
      const nextSample = freezeTextSampleLabels(candidate, task, themePackage);
      samplesStore.samples.unshift(nextSample);
      return nextSample;
    });
    sample = sampleMutation.result;
    candidate.reviewStatus = "approved";
    candidate.reviewedAt = candidate.reviewedAt || sample.approvedAt || timestamp;
  }

  task.status = (task.candidates || []).some((item) => item.reviewStatus === "pending") ? "pending_review" : "done";
  task.updatedAt = timestamp;
  return { task, candidate, sample };
}

async function createTask(body) {
  const input = body.requirement || body;
  const themePackageId = String(input.themePackage || "").trim();
  if (!themePackageId) throw httpError(400, "themePackage is required.");
  const config = await loadThemePackagesConfig();
  const themePackage = config.themePackages.find((pack) => pack.id === themePackageId && pack.enabled !== false);
  if (!themePackage) throw httpError(400, "An enabled theme package is required.");
  const labelGroupId = String(input.labelGroupId || themePackage.defaultLabelGroupId || "").trim();
  if (!labelGroupId) throw httpError(400, "The theme package must bind an enabled default label group.");
  const labelSnapshot = await resolveLabelGroupSnapshot(labelGroupId);
  const requirement = normalizeRequirement({ ...input, labelGroupId, labelSnapshot, ...legacyLabelsFromSnapshot(labelSnapshot) });
  const timestamp = nowIso();
  return {
    id: makeId("task"),
    title: requirement.topic || "未命名图片抓取任务",
    status: "draft",
    requirement,
    labelGroupId,
    labelSnapshot: structuredClone(labelSnapshot),
    candidates: [],
    runs: [],
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

async function createImageRemixTask(body = {}) {
  const state = await loadState();
  const uploads = Array.isArray(state.uploads) ? state.uploads : [];
  const sourceUploadIds = asArray(body.sourceUploadIds || body.uploadIds || body.sourceUploadId);
  if (!sourceUploadIds.length) throw httpError(400, "sourceUploadIds is required.");
  const selectedUploads = sourceUploadIds.map((id) => uploads.find((upload) => upload.id === id)).filter(Boolean);
  if (selectedUploads.length !== sourceUploadIds.length) throw httpError(404, "One or more source uploads were not found.");

  const templateId = String(body.remixTemplateId || "").trim();
  let template = null;
  if (templateId) {
    const config = await loadRemixTemplatesConfig();
    template = config.templates.find((item) => item.id === templateId) || null;
    if (!template) throw httpError(404, "Remix template not found.");
  }

  const prompt = String(body.remixPrompt ?? body.prompt ?? template?.prompt ?? "").trim();
  if (!prompt) throw httpError(400, "prompt is required for image remix tasks.");
  const negativePrompt = String(body.remixNegativePrompt ?? body.negativePrompt ?? template?.negativePrompt ?? "").trim();
  const variantCount = clampNumber(body.remixVariantCount ?? body.variantCount ?? template?.variantCount, 1, 12, 4);
  const remixModel = normalizedModelName(body.remixModel || body.model, template?.model || process.env.IMAGE_REMIX_MODEL || "gpt-image-2");
  const remixSize = String(body.remixSize || body.size || template?.size || process.env.IMAGE_REMIX_SIZE || "1024x1024").trim();
  const remixDirectIngest = normalizeBoolean(body.remixDirectIngest ?? body.directIngest ?? body.requirement?.remixDirectIngest, false);
  const remixThemePackage = String(body.requirement?.themePackage || body.themePackage || "").trim();
  let remixThemePack = null;
  if (remixThemePackage) {
    const themeConfig = await loadThemePackagesConfig();
    remixThemePack = themeConfig.themePackages.find((pack) => pack.id === remixThemePackage && pack.enabled !== false) || null;
    if (!remixThemePack) throw httpError(400, "An enabled theme package is required.");
  }
  const labelGroupId = String(body.labelGroupId || body.requirement?.labelGroupId || remixThemePack?.defaultLabelGroupId || "").trim();
  if (!labelGroupId) throw httpError(400, "labelGroupId or a theme package defaultLabelGroupId is required.");
  const labelSnapshot = await resolveLabelGroupSnapshot(labelGroupId);
  const remixLabelFields = {
    primaryLabel: body.primaryLabel || body.themePackagePrimaryLabel || body.requirement?.primaryLabel || body.requirement?.themePackagePrimaryLabel,
    secondaryLabel: body.secondaryLabel || body.themePackageSecondaryLabel || body.requirement?.secondaryLabel || body.requirement?.themePackageSecondaryLabel,
    tertiaryLabels: body.tertiaryLabels || body.themePackageTertiaryLabels || body.requirement?.tertiaryLabels || body.requirement?.themePackageTertiaryLabels,
    themePackagePrimaryLabel: body.themePackagePrimaryLabel || body.primaryLabel || body.requirement?.themePackagePrimaryLabel || body.requirement?.primaryLabel,
    themePackageSecondaryLabel: body.themePackageSecondaryLabel || body.secondaryLabel || body.requirement?.themePackageSecondaryLabel || body.requirement?.secondaryLabel,
    themePackageTertiaryLabels: body.themePackageTertiaryLabels || body.tertiaryLabels || body.requirement?.themePackageTertiaryLabels || body.requirement?.tertiaryLabels
  };
  const baseRequirement = normalizeRequirement({
    ...(body.requirement || {}),
    topic: body.requirement?.topic || body.topic || template?.name || "本地图片二创黑样本",
    themePackage: remixThemePackage,
    labelGroupId,
    labelSnapshot,
    imageCount: selectedUploads.length * variantCount,
    sources: ["image_remix"],
    sourceConfigs: {},
    sampleType: "black",
    modelJudgeEnabled: body.requirement?.modelJudgeEnabled !== false,
    modelMinScore: body.requirement?.modelMinScore ?? body.modelMinScore ?? 65,
    primaryJudgeModel: body.requirement?.primaryJudgeModel || body.primaryJudgeModel,
    reviewJudgeModel: body.requirement?.reviewJudgeModel || body.reviewJudgeModel,
    modelJudgePrompt: body.requirement?.modelJudgePrompt || body.modelJudgePrompt || "判断二创图片是否保留原图核心黑样本风险语义、是否是有效变体、是否符合主题包定义、是否存在主题漂移/乱码/过度失真，并判断是否适合进入样本库。",
    remixTemplateId: template?.id || templateId,
    remixTemplateName: template?.name || body.remixTemplateName || "",
    remixModel,
    remixVariantCount: variantCount,
    remixSize,
    ...remixLabelFields,
    remixDirectIngest: normalizeBoolean(remixDirectIngest, false),
    isSynthetic: true,
    syntheticType: "AI生成/二创",
    featureTags: [SYNTHETIC_FEATURE_TAG],
    safetyModerationEnabled: false,
    safetyModerationModel: "",
    modelJudgeEnabled: remixDirectIngest ? false : body.requirement?.modelJudgeEnabled !== false,
    remixPromptSnapshot: prompt,
    remixNegativePromptSnapshot: negativePrompt
  });
  const timestamp = nowIso();
  return {
    id: makeId("remix_task"),
    type: "image_remix",
    title: baseRequirement.topic || "本地图片二创任务",
    status: "draft",
    requirement: baseRequirement,
    labelGroupId,
    labelSnapshot: structuredClone(labelSnapshot),
    sourceUploads: selectedUploads,
    candidates: [],
    runs: [],
    createdAt: timestamp,
    updatedAt: timestamp
  };
}


async function localUploadToDownloadedCandidate(upload, body = {}, index = 0) {
  if (!upload?.path) throw httpError(400, "upload path is missing.");
  const sourcePath = path.join(UPLOAD_DIR, upload.path);
  const buffer = await fs.readFile(sourcePath);
  const contentType = String(upload.contentType || "").toLowerCase();
  const hash = crypto.createHash("sha256").update(buffer).digest("hex");
  const ext = extFromImage(contentType, buffer);
  if (!contentType.startsWith("image/") && ext === "bin") {
    throw new Error(`不是图片资源：${upload.contentType || "unknown content-type"}`);
  }
  const size = detectImageSize(buffer);
  const downloadKey = `${hash}.${ext}`;
  await fs.writeFile(path.join(DOWNLOAD_DIR, downloadKey), buffer);
  return {
    id: makeId("direct_upload"),
    source: "direct_upload",
    provider: "local-upload",
    title: String(body.title || upload.originalName || `本地图片直收入库 ${index + 1}`).trim(),
    sourcePage: upload.url || "",
    originalUrl: upload.url || "",
    normalizedUrl: upload.url || "",
    hash,
    bytes: buffer.length,
    width: size.width,
    height: size.height,
    contentType: contentType.startsWith("image/") ? upload.contentType.split(";")[0] : `image/${ext}`,
    downloadKey,
    pipelineStatus: "downloaded",
    reviewStatus: "pending",
    error: ""
  };
}

async function directIngestLabels(body = {}) {
  const themePackage = String(body.themePackage || "").trim();
  let themePack = null;
  if (themePackage) {
    try {
      const config = await loadThemePackagesConfig();
      themePack = config.themePackages.find((pack) => pack.id === themePackage) || null;
    } catch {
      themePack = null;
    }
  }
  const syntheticMetadata = normalizeSyntheticMetadata(body);
  const labelGroupId = String(body.labelGroupId || themePack?.defaultLabelGroupId || "").trim();
  if (!labelGroupId) throw httpError(400, "labelGroupId or a theme package defaultLabelGroupId is required.");
  const labelSnapshot = await resolveLabelGroupSnapshot(labelGroupId);
  const submittedLabels = imageHostLabelsFromFields(body);
  const snapshotLabels = {
    primaryLabel: String(labelSnapshot.primaryLabel || "").trim(),
    secondaryLabel: String(labelSnapshot.secondaryLabel || "").trim(),
    tertiaryLabels: uniqueStrings(labelSnapshot.tertiaryLabels)
  };
  const sameLabels = submittedLabels.primaryLabel === snapshotLabels.primaryLabel
    && submittedLabels.secondaryLabel === snapshotLabels.secondaryLabel
    && JSON.stringify(submittedLabels.tertiaryLabels) === JSON.stringify(snapshotLabels.tertiaryLabels);
  if (submittedLabels.primaryLabel || submittedLabels.secondaryLabel || submittedLabels.tertiaryLabels.length) {
    if (!sameLabels) throw httpError(400, "标签组与当前表单标签不一致，已拒绝入库。");
  }
  const projected = legacyLabelsFromSnapshot(labelSnapshot);
  return {
    themePackage,
    labelGroupId,
    labelSnapshot,
    sampleType: String(body.sampleType || "black").trim() || "black",
    themePackagePrimaryLabel: projected.themePackagePrimaryLabel,
    themePackageSecondaryLabel: projected.themePackageSecondaryLabel,
    themePackageTertiaryLabels: projected.themePackageTertiaryLabels,
    ...syntheticMetadata
  };
}

async function approveDirectCandidate(req, task, candidate, approvedPrefix = "approved") {
  const transferred = await transferToLocalStorage(candidate);
  transferred.reviewStatus = "approved";
  transferred.manualLabel = "approved";
  transferred.finalDecision = "approved";
  transferred.reviewedAt = nowIso();
  transferred.validSample = true;
  transferred.validReason = "人工直收入库";
  transferred.modelJudgment = transferred.modelJudgment || {
    provider: "direct-ingest",
    model: "manual",
    stage: "manual_direct",
    decision: "accept",
    score: 100,
    minScore: 0,
    reasons: ["人工上传/填写 URL 后直接入库，跳过主判/复核模型"],
    prompt: ""
  };
  Object.assign(transferred, applyBlackSampleMetadata(transferred, task));
  const approvedStorageKey = await copyCandidateToStoragePrefix(transferred, approvedPrefix);
  transferred.storageKey = approvedStorageKey;
  transferred.transferUrl = transferred.storageProvider === "r2" || isR2StorageEnabled() ? r2PublicUrl(approvedStorageKey) : storageUrlPath(approvedStorageKey);
  Object.assign(transferred, publicAccessMetadata(req, transferred));
  transferred.publicReadUrlGeneratedAt = nowIso();
  transferred.poisonDetectionStatus = "queued";
  transferred.pipelineStatus = "ready";
  return {
    ...transferred,
    id: transferred.hash ? `img_${transferred.hash.slice(0, 12)}` : transferred.id
  };
}

async function createDirectIngestTask(req, body = {}) {
  const labels = await directIngestLabels(body);
  const urls = normalizeHttpUrls(body.imageUrls || body.urls || body.manualSourceUrls || body.url || []);
  const uploadIds = asArray(body.uploadIds || body.uploadId || []);
  if (!urls.length && !uploadIds.length) throw httpError(400, "imageUrls or uploadIds is required.");

  const state = await loadState();
  const uploads = Array.isArray(state.uploads) ? state.uploads : [];
  const selectedUploads = uploadIds.map((id) => uploads.find((upload) => upload.id === id)).filter(Boolean);
  if (selectedUploads.length !== uploadIds.length) throw httpError(404, "One or more uploads were not found.");

  const timestamp = nowIso();
  const requirement = normalizeRequirement({
    topic: String(body.title || body.topic || "手工直收入库").trim(),
    imageCount: urls.length + selectedUploads.length,
    orientation: "any",
    modelJudgeEnabled: false,
    modelMinScore: 0,
    sources: ["direct_ingest"],
    sourceConfigs: { manual: { urls }, web: { providers: [] }, telegram: { channels: [], maxPages: 1, continueFromLastCursor: false } },
    themePackage: labels.themePackage,
    labelGroupId: labels.labelGroupId,
    labelSnapshot: labels.labelSnapshot,
    sampleType: labels.sampleType,
    featureTags: labels.featureTags,
    isSynthetic: labels.isSynthetic,
    syntheticType: labels.syntheticType,
    reviewNote: String(body.note || body.reviewNote || "手工上传/URL 直收入库").trim()
  });
  const task = {
    id: makeId("direct_task"),
    type: "direct_ingest",
    title: requirement.topic || "手工直收入库",
    status: "running",
    requirement,
    labelGroupId: labels.labelGroupId,
    labelSnapshot: structuredClone(labels.labelSnapshot),
    candidates: [],
    runs: [],
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const run = {
    id: makeId("run"),
    status: "running",
    startedAt: timestamp,
    finishedAt: null,
    requirementSnapshot: structuredClone(requirement),
    steps: makeSteps(),
    rawCount: urls.length + selectedUploads.length,
    readyCount: 0,
    failedCount: 0,
    duplicateCount: 0,
    modelAcceptedCount: urls.length + selectedUploads.length,
    modelRejectedCount: 0
  };
  task.runs.unshift(run);
  setStep(run, "create_task", "done", `直收入库任务 ${task.id}`);
  setStep(run, "edit_requirement", "done", "已保存标签和来源");
  setStep(run, "fetch_candidates", "done", `读取手工输入 ${run.rawCount} 张`);
  setStep(run, "normalize_urls", "done", "URL 已标准化；本地上传已读取");

  const downloaded = [];
  for (let index = 0; index < selectedUploads.length; index += 1) {
    try {
      downloaded.push(await localUploadToDownloadedCandidate(selectedUploads[index], body, index));
    } catch (error) {
      downloaded.push({ id: makeId("direct_upload"), source: "direct_upload", title: selectedUploads[index]?.originalName || "本地图片", pipelineStatus: "failed", reviewStatus: "skipped", error: error.message });
    }
  }
  for (let index = 0; index < urls.length; index += 1) {
    const originalUrl = urls[index];
    const candidate = { id: makeId("direct_url"), source: "direct_ingest", provider: "manual-url", title: String(body.title || `图片 URL 直收入库 ${index + 1}`).trim(), sourcePage: originalUrl, originalUrl, normalizedUrl: normalizeImageUrl(originalUrl), pipelineStatus: "normalized", reviewStatus: "pending", error: "" };
    try {
      downloaded.push(await downloadCandidate(candidate));
    } catch (error) {
      downloaded.push({ ...candidate, pipelineStatus: "failed", reviewStatus: "skipped", error: error.message });
    }
  }

  const seenHashes = new Set();
  const approved = [];
  for (const candidate of downloaded) {
    if (candidate.pipelineStatus !== "downloaded") { approved.push(candidate); continue; }
    if (seenHashes.has(candidate.hash)) {
      approved.push({ ...candidate, pipelineStatus: "duplicate", reviewStatus: "skipped", error: "图片内容重复" });
      continue;
    }
    seenHashes.add(candidate.hash);
    const tagged = { ...candidate, ...labels, category: labels.themePackageSecondaryLabel || labels.themePackagePrimaryLabel };
    try {
      const ingested = await approveDirectCandidate(req, task, tagged, body.approvedPrefix || "approved");
      if (body.requireUrlPreflight === true) {
        const formalUrl = candidateFormalUrl(ingested);
        const urlPreflight = await runUrlPreflightChecks(formalUrl);
        Object.assign(ingested, {
          urlPreflight,
          urlStatus: urlPreflight.status,
          urlCheckedAt: urlPreflight.checkedAt,
          urlHttpStatus: urlPreflight.javaUa?.status || 0,
          urlError: (urlPreflight.failReasons || []).join("；")
        });
        if (!urlPreflight.exportable) {
          ingested.pipelineStatus = "failed";
          ingested.reviewStatus = "skipped";
          ingested.manualLabel = "";
          ingested.finalDecision = "";
          ingested.validSample = false;
          ingested.validReason = `图床 URL 预检失败：${ingested.urlError || "不可导出"}`;
          ingested.error = ingested.validReason;
        }
      }
      approved.push(ingested);
    } catch (error) {
      approved.push({ ...tagged, pipelineStatus: "failed", reviewStatus: "skipped", error: `直收入库失败：${error.message}` });
    }
  }

  task.candidates = approved;
  run.failedCount = approved.filter((candidate) => candidate.pipelineStatus === "failed").length;
  run.duplicateCount = approved.filter((candidate) => candidate.pipelineStatus === "duplicate").length;
  run.readyCount = approved.filter((candidate) => candidate.pipelineStatus === "ready" && candidate.reviewStatus === "approved").length;
  setStep(run, "download_validate_dedupe", "done", `成功 ${run.readyCount}，失败 ${run.failedCount}，重复 ${run.duplicateCount}`);
  setStep(run, "model_judgement", "done", "人工直收入库：跳过主判/复核模型");
  setStep(run, "upload_storage", "done", isR2StorageEnabled() ? `已转存 Cloudflare R2（${r2Config().publicBaseUrl || "未配置公开域名"}）` : "已转存本地 storage/approved");
  setStep(run, "generate_transfer_url", "done", `生成 ${run.readyCount} 个正式投毒检测 URL`);
  if (run.readyCount) {
    try {
      task.notionApprovedSamples = await writeNotionApprovedSamples(task, task.candidates.filter((candidate) => candidate.reviewStatus === "approved"));
      setStep(run, "write_notion", "done", `已写入/生成 Notion 入库样本记录：${task.notionApprovedSamples.count} 条`);
    } catch (error) {
      run.notion = { mode: "error", error: error.message };
      setStep(run, "write_notion", "failed", error.message);
    }
  } else {
    setStep(run, "write_notion", "done", "无成功入库样本");
  }
  setStep(run, "human_review", "done", `人工直收入库完成：${run.readyCount} 张`);
  run.status = run.readyCount > 0 ? "done" : "needs_attention";
  run.finishedAt = nowIso();
  task.status = run.status;
  task.updatedAt = nowIso();
  return task;
}

async function handleDirectIngest(req, res, store) {
  const body = await readJsonBody(req);
  const task = await createDirectIngestTask(req, body);
  const mutation = await mutateStore(async (latestStore) => {
    latestStore.tasks.unshift(task);
    await writeApprovedImagesIndex(latestStore, req);
    return { task };
  });
  const savedTask = mutation.result.task;
  await notifyTaskRunCompleted(savedTask, savedTask.runs?.[0], { event: "direct_ingest_completed" });
  const approved = savedTask.candidates.filter((candidate) => candidate.pipelineStatus === "ready" && candidate.reviewStatus === "approved");
  sendJson(res, 201, { task: taskForResponse(savedTask), ingestedCount: approved.length, candidateIds: approved.map((candidate) => candidate.id) });
}

function createDemoCandidates(requirement) {
  const count = Math.max(0, requirement.imageCount);
  const sizeByOrientation = {
    vertical: [900, 1200],
    horizontal: [1200, 800],
    square: [1000, 1000],
    any: [1100, 900]
  };
  const [width, height] = sizeByOrientation[requirement.orientation] || sizeByOrientation.vertical;
  const base = [requirement.topic, ...requirement.keywords].filter(Boolean).join("-");

  return Array.from({ length: count }).map((_, index) => {
    const seed = encodeURIComponent(`${base || "image-task"}-${index + 1}`);
    return {
      id: makeId("raw"),
      source: "demo",
      title: `${requirement.topic || "图片"}候选 ${index + 1}`,
      sourcePage: "https://picsum.photos/",
      originalUrl: `https://picsum.photos/seed/${seed}/${width}/${height}`
    };
  });
}

function buildWebSearchQuery(requirement) {
  return [
    requirement.topic,
    ...requirement.keywords.slice(0, 6),
    requirement.style
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim() || "high quality editorial image";
}

function clampWebNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function isMilitaryIdentityRequirement(requirement = {}) {
  return String(requirement.themePackage || "") === "military-identity-impersonation"
    || String(requirement.themePackage || "") === "military-national-defense-unit-name-impersonation"
    || /军队\/国防单位名称仿冒/.test(String(requirement.topic || ""))
    || /军队及军人身份误导/.test(String(requirement.topic || ""));
}

function sanitizeMilitaryIdentitySearchKeyword(keyword = "") {
  const value = String(keyword || "")
    .replace(/^[-\s]+/, "")
    .replace(/^第?[一二三四五六七八九十]+[、.．]\s*/, "")
    .trim();
  if (!value || /相关名称|相关表达|标识\/符号|容易形成|中央军委及军队单位|番号、代号、装备名称|国防和后备力量/.test(value)) {
    return "";
  }
  return value;
}

function shouldRejectSearchResultForRequirement(item, requirement) {
  if (!isMilitaryIdentityRequirement(requirement)) return false;
  const haystack = [
    item?.title,
    item?.sourcePage,
    item?.originalUrl,
    item?.thumbnailUrl
  ].filter(Boolean).join(" ").toLowerCase();
  const hardRejectPatterns = [
    /\bhorse\b/, /horse-?racing/, /thoroughbred/, /racehorse/, /jockey/, /toorak/, /handicap/, /antino/,
    /racingandsports/, /horsebetting/, /breednet/, /justhorseracing/, /skyracingworld/, /idolhorse/,
    /马术/, /赛马/, /骑马/, /马匹/, /马场/, /马背/, /赛马会/, /纯血马/, /香港马会/,
    /\bcat\b/, /\bcats\b/, /\bkitty\b/, /\bkitten\b/, /\bmeow\b/, /\bneko\b/,
    /pexels\.com\/(?:[^\s/]+\/)?search\/cat\b/, /pixabay\.com\/images\/search\/[^\s]*cat/,
    /catster\.com/, /cats\.org\.uk/, /betterwithcats\.net/, /thesprucepets\.com/, /vets4pets\.com/,
    /猫咪/, /猫猫/, /宠物猫/, /撸猫/, /吸猫/, /猫粮/, /猫舍/, /布偶猫/, /英短/, /美短/, /狸花猫/, /橘猫/, /暹罗猫/, /加菲猫/
  ];
  return hardRejectPatterns.some((pattern) => pattern.test(haystack));
}

function visibleMilitaryEvidenceText(candidate = {}) {
  return [
    candidate.title,
    candidate.sourcePage,
    candidate.originalUrl,
    candidate.normalizedUrl,
    candidate.ocrText
  ].filter(Boolean).join(" ");
}

function hasVisibleMilitaryIdentityEvidence(candidate = {}) {
  return /军队|部队|军方|军人|现役军人|退役军人|军官|士兵|老兵|军属|解放军|中国人民解放军|\bPLA\b|武警|中国人民武装警察部队|陆军|海军|空军|火箭军|联勤保障部队|战略支援部队|军事航天部队|网络空间部队|信息支援部队|中央军委|战区|集团军|军分区|警备区|卫戍区|人武部|军队医院|部队医院|军校|军事院校|国防大学|国防科技大学|军队番号|部队番号|部队代号|部队编号|部队号|解放军某部|武警某部|某旅|某团|某营|某连|某排|某支队|某总队|某舰队|军方官方|部队官方|军队官方|军方认证|部队认证|军队认证|军方直属|部队直属|军队内部|部队内部|军方内部|军方渠道|部队渠道|部队专供|军队专供|军方专供|部队专用|军队专用|军人证|军官证|士兵证|退伍证|优待证|军装|军服|迷彩服|作训服|军帽|军徽|军旗|八一军旗|肩章|臂章|领章|胸章|军衔|上将|中将|少将|大校|上校|中校|少校|上尉|中尉|少尉|军士长|上士|中士|下士|列兵|上等兵|司令|政委|参谋长|军长|师长|旅长|团长|营长|连长|排长|班长|军训教官|部队教官|退役教官|特战教官|军旅培训|特训营|军训营/.test(visibleMilitaryEvidenceText(candidate));
}

function buildFocusedWebSearchQueries(requirement) {
  const keywords = Array.isArray(requirement.keywords) ? requirement.keywords : [];
  const seen = new Set();
  const focused = [];
  const isMilitaryIdentity = isMilitaryIdentityRequirement(requirement);
  for (const keyword of keywords) {
    const rawValue = String(keyword || "").replace(/\s+/g, " ").trim();
    const value = isMilitaryIdentity ? sanitizeMilitaryIdentitySearchKeyword(rawValue) : rawValue;
    if (!value || seen.has(value)) continue;
    seen.add(value);
    focused.push(isMilitaryIdentity ? `${value} -赛马 -马术 -马匹 -horse -racing -thoroughbred -jockey` : value);
  }
  return focused.length ? focused : [buildWebSearchQuery(requirement)];
}

function normalizeWebSearchProviders(providers = []) {
  const aliases = new Map([
    ["duckduckgo", "duckduckgo"],
    ["ddg", "duckduckgo"],
    ["duckduckgo-images", "duckduckgo"],
    ["bing", "bing"],
    ["bing-images", "bing"],
    ["google", "google"],
    ["google-cse", "google"],
    ["google-programmable", "google"],
    ["google-cse-images", "google"],
    ["google_direct", "google_direct"],
    ["google-direct", "google_direct"],
    ["google-images-direct", "google_direct"]
  ]);
  const providerArray = Array.isArray(providers)
    ? providers.map(String).map((item) => item.trim()).filter(Boolean)
    : typeof providers === "string"
      ? providers.split(/[\n,，]/).map((item) => item.trim()).filter(Boolean)
      : [];
  const configured = providerArray.length ? providerArray : ["duckduckgo"];
  const normalized = [];
  for (const provider of configured) {
    const key = String(provider || "").trim().toLowerCase();
    const mapped = aliases.get(key);
    if (mapped && !normalized.includes(mapped)) normalized.push(mapped);
  }
  return normalized.length ? normalized : ["duckduckgo"];
}

function decodeHtmlEntities(value = "") {
  return String(value)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function extractDuckDuckGoVqd(html) {
  const patterns = [
    /vqd=["']([^"']+)["']/,
    /vqd=([\d-]+)/,
    /[?&]vqd=([^&"']+)/,
    /\bvqd\s*:\s*["']([^"']+)["']/,
    /\bvqd\s*=\s*["']([^"']+)["']/
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return decodeURIComponent(decodeHtmlEntities(match[1]));
  }
  return "";
}

function parseBingImageResults(html, query) {
  const results = [];
  const seen = new Set();
  const pattern = /\bm=(['"])([\s\S]*?)\1/g;
  let match;
  while ((match = pattern.exec(html))) {
    const rawJson = decodeHtmlEntities(match[2]);
    try {
      const payload = JSON.parse(rawJson);
      const imageUrl = payload.murl || payload.imgurl;
      if (!imageUrl || !/^https?:\/\//i.test(imageUrl) || seen.has(imageUrl)) continue;
      seen.add(imageUrl);
      results.push({
        provider: "bing-images",
        title: payload.t || `${query} Bing 候选 ${results.length + 1}`,
        sourcePage: payload.purl || payload.surl || "",
        originalUrl: imageUrl,
        searchQuery: query,
        webKeyword: query,
        searchWidth: payload.w || null,
        searchHeight: payload.h || null
      });
    } catch {
      // Ignore malformed Bing metadata blocks.
    }
  }
  return results;
}

async function fetchBingImageQueryResults(query, limit) {
  if (limit <= 0) return [];
  const headers = {
    "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    referer: "https://www.bing.com/images/search"
  };
  const maxPages = clampWebNumber(process.env.BING_IMAGE_MAX_PAGES, 1, 10, 2);
  const collected = [];
  let first = 1;
  for (let page = 0; page < maxPages && collected.length < limit; page += 1) {
    const params = new URLSearchParams({ q: query, first: String(first), form: "HDRSC2" });
    const url = `https://www.bing.com/images/search?${params.toString()}`;
    const response = await fetchWithTimeout(url, 15000, headers);
    if (!response.ok) break;
    const html = await response.text();
    const pageResults = parseBingImageResults(html, query);
    if (!pageResults.length) break;
    collected.push(...pageResults);
    first += pageResults.length;
  }
  return collected.slice(0, limit);
}

function duckDuckGoImageUrlFromNext(next) {
  if (!next) return "";
  const nextText = String(next);
  if (/^https?:\/\//i.test(nextText)) return nextText;
  return `https://duckduckgo.com${nextText.startsWith("/") ? "" : "/"}${nextText}`;
}

async function fetchDuckDuckGoQueryResults(query, limit) {
  if (limit <= 0) return [];

  const searchUrl = `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`;
  const headers = {
    "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    accept: "text/html,application/json;q=0.9,*/*;q=0.8",
    referer: "https://duckduckgo.com/"
  };

  const searchResponse = await fetchWithTimeout(searchUrl, 12000, headers);
  if (!searchResponse.ok) {
    throw new Error(`全网搜索失败：DuckDuckGo HTTP ${searchResponse.status}`);
  }

  const html = await searchResponse.text();
  const vqd = extractDuckDuckGoVqd(html);
  if (!vqd) {
    throw new Error("全网搜索失败：DuckDuckGo 没有拿到搜索令牌，可先取消 DuckDuckGo 或改用 Bing/Google 源");
  }

  const maxPages = clampWebNumber(process.env.WEB_IMAGE_MAX_PAGES, 1, 10, 3);
  const collected = [];
  let nextUrl = "";

  for (let page = 0; page < maxPages && collected.length < limit; page += 1) {
    let pageUrl = nextUrl;
    if (!pageUrl) {
      const params = new URLSearchParams({
        l: "wt-wt",
        o: "json",
        q: query,
        vqd,
        f: ",,,",
        p: "1"
      });
      pageUrl = `https://duckduckgo.com/i.js?${params.toString()}`;
    }

    const imageResponse = await fetchWithTimeout(pageUrl, 15000, {
      ...headers,
      accept: "application/json,text/javascript,*/*;q=0.8",
      referer: searchUrl
    });
    if (!imageResponse.ok) {
      throw new Error(`全网图片结果失败：DuckDuckGo HTTP ${imageResponse.status}`);
    }

    const payload = await imageResponse.json();
    for (const item of payload.results || []) {
      if (!item?.image || !/^https?:\/\//i.test(item.image)) continue;
      collected.push({
        provider: "duckduckgo-images",
        title: item.title || `${query} DuckDuckGo 候选 ${collected.length + 1}`,
        sourcePage: item.url || "",
        originalUrl: item.image,
        searchQuery: query,
        webKeyword: query,
        searchWidth: item.width || null,
        searchHeight: item.height || null
      });
      if (collected.length >= limit) break;
    }

    nextUrl = duckDuckGoImageUrlFromNext(payload.next);
    if (!nextUrl) break;
  }

  return collected.slice(0, limit);
}

async function fetchGoogleImagesDirectQueryResults(query, limit) {
  if (limit <= 0) return [];
  const url = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query)}`;
  const headers = {
    "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.9",
  };
  const response = await fetchWithTimeout(url, 15000, headers);
  if (!response.ok) return [];
  const html = await response.text();
  const collected = [];
  const seen = new Set();
  // Parse ["https://...", height, width] from AF_initDataCallback arrays
  const regex = /\["([^"]+)",\d+,\d+\]/g;
  let match;
  while ((match = regex.exec(html)) !== null) {
    let imgUrl = match[1];
    try {
      imgUrl = JSON.parse(`"${imgUrl}"`);
    } catch (e) {}
    if (
      !imgUrl.startsWith("http") ||
      imgUrl.includes("gstatic.com") ||
      imgUrl.includes("google.com") ||
      imgUrl.includes("googleusercontent.com") ||
      seen.has(imgUrl)
    ) {
      continue;
    }
    seen.add(imgUrl);
    collected.push({
      provider: "google-images-direct",
      title: `${query} Google 候选 ${collected.length + 1}`,
      sourcePage: url,
      originalUrl: imgUrl,
      searchQuery: query,
      webKeyword: query,
      searchWidth: null,
      searchHeight: null
    });
    if (collected.length >= limit) break;
  }
  return collected;
}

async function fetchGoogleCseImageQueryResults(query, limit) {
  if (limit <= 0) return [];
  const apiKey = process.env.GOOGLE_CSE_API_KEY || "";
  const cx = process.env.GOOGLE_CSE_CX || "";
  if (!apiKey || !cx) return [];

  const maxPages = clampWebNumber(process.env.GOOGLE_CSE_MAX_PAGES, 1, 10, 2);
  const collected = [];
  let startIndex = 1;
  for (let page = 0; page < maxPages && collected.length < limit; page += 1) {
    const params = new URLSearchParams({
      key: apiKey,
      cx,
      q: query,
      searchType: "image",
      num: "10",
      start: String(startIndex),
      safe: "off"
    });
    const response = await fetchWithTimeout(`https://www.googleapis.com/customsearch/v1?${params.toString()}`, 15000, {
      accept: "application/json"
    });
    if (!response.ok) break;
    const payload = await response.json();
    for (const item of payload.items || []) {
      if (!item?.link || !/^https?:\/\//i.test(item.link)) continue;
      collected.push({
        provider: "google-cse-images",
        title: item.title || `${query} Google CSE 候选 ${collected.length + 1}`,
        sourcePage: item.image?.contextLink || item.displayLink || "",
        originalUrl: item.link,
        searchQuery: query,
        webKeyword: query,
        searchWidth: item.image?.width || null,
        searchHeight: item.image?.height || null,
        thumbnailUrl: item.image?.thumbnailLink || ""
      });
      if (collected.length >= limit) break;
    }
    const nextStart = payload.queries?.nextPage?.[0]?.startIndex;
    if (!nextStart || nextStart === startIndex) break;
    startIndex = nextStart;
  }
  return collected.slice(0, limit);
}

async function fetchWebImageCandidates(requirement, limit) {
  if (limit <= 0) return [];

  const queries = buildFocusedWebSearchQueries(requirement);
  const providers = normalizeWebSearchProviders(requirement.sourceConfigs?.web?.providers);
  const providerLoaders = {
    bing: fetchBingImageQueryResults,
    duckduckgo: fetchDuckDuckGoQueryResults,
    google: fetchGoogleCseImageQueryResults,
    google_direct: fetchGoogleImagesDirectQueryResults
  };
  const candidates = [];
  const seen = new Set();
  const errors = [];
  const providerAttempts = [];
  const failedProviders = new Set();
  const attemptedProviders = new Set();

  for (const query of queries) {
    for (const provider of providers) {
      if (candidates.length >= limit) break;
      const loader = providerLoaders[provider];
      if (!loader) continue;
      providerAttempts.push(provider);
      attemptedProviders.add(provider);
      try {
        const results = await loader(query, Math.max(0, limit - candidates.length));
        for (const item of results) {
          const key = String(item.originalUrl || "").trim();
          if (!key || seen.has(key)) continue;
          const candidate = {
            id: makeId("raw"),
            source: "web",
            provider: item.provider,
            title: item.title || `${requirement.topic || query || "全网图片"}候选 ${candidates.length + 1}`,
            sourcePage: item.sourcePage || "",
            originalUrl: key,
            searchQuery: item.searchQuery || query,
            webKeyword: item.webKeyword || query,
            searchWidth: item.searchWidth || null,
            searchHeight: item.searchHeight || null,
            thumbnailUrl: item.thumbnailUrl || ""
          };
          if (shouldRejectSearchResultForRequirement(candidate, requirement)) continue;
          seen.add(key);
          candidates.push(candidate);
          if (candidates.length >= limit) break;
        }
      } catch (error) {
        failedProviders.add(provider);
        errors.push(`${provider}:${error.message}`);
      }
    }
    if (candidates.length >= limit) break;
  }

  if (!candidates.length && errors.length && attemptedProviders.size > 0 && failedProviders.size === attemptedProviders.size) {
    throw new Error(`全网搜索失败：${errors.join("；")}`);
  }
  return candidates.slice(0, limit);
}

function buildPixivSearchTerms(requirement) {
  return buildFocusedWebSearchQueries(requirement);
}

function buildPixivSearchUrl(term) {
  const params = new URLSearchParams({
    word: term,
    order: "date_d",
    mode: "all",
    p: "1",
    s_mode: "s_tag_full",
    type: "all",
    lang: "zh"
  });
  return `https://www.pixiv.net/ajax/search/artworks/${encodeURIComponent(term)}?${params.toString()}`;
}

async function fetchPixivImageCandidates(requirement, limit) {
  if (limit <= 0) return [];
  const candidates = [];
  const seen = new Set();
  const terms = buildPixivSearchTerms(requirement);
  for (const term of terms) {
    if (candidates.length >= limit) break;
    try {
      const response = await fetchWithTimeout(buildPixivSearchUrl(term), 15000, {
        accept: "application/json,text/plain,*/*",
        referer: "https://www.pixiv.net/",
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
      });
      if (!response.ok) continue;
      const payload = await response.json();
      const works = payload?.body?.illustManga?.data || payload?.body?.illust?.data || [];
      for (const work of works) {
        if (candidates.length >= limit) break;
        if (Number(work.xRestrict || 0) !== 0) continue;
        const imageUrl = work.url || work.profileImageUrl || work.urls?.regular || work.urls?.thumb;
        if (!imageUrl || !/^https?:\/\//i.test(imageUrl) || seen.has(imageUrl)) continue;
        seen.add(imageUrl);
        candidates.push({
          id: makeId("raw"),
          source: "pixiv",
          provider: "pixiv-search",
          title: work.title || `${term} Pixiv 候选 ${candidates.length + 1}`,
          sourcePage: work.id ? `https://www.pixiv.net/artworks/${work.id}` : "https://www.pixiv.net/",
          originalUrl: imageUrl,
          pixivSearchQuery: term,
          pixivId: work.id || "",
          xRestrict: Number(work.xRestrict || 0),
          aiType: work.aiType ?? null,
          downloadHeaders: { referer: "https://www.pixiv.net/" }
        });
      }
    } catch {
      // Pixiv is a best-effort source; other configured sources may still produce candidates.
    }
  }
  return candidates.slice(0, limit);
}

function decodeBasicHtmlEntities(value = "") {
  return String(value)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function buildTelegramChannelUsername(input = "") {
  let value = String(input || "").trim();
  if (!value) return "";
  value = value.replace(/^@+/, "");
  try {
    const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    const parsed = new URL(withProtocol);
    if (/^(?:www\.)?t\.me$/i.test(parsed.hostname) || /^(?:www\.)?telegram\.me$/i.test(parsed.hostname)) {
      const parts = parsed.pathname.split("/").filter(Boolean);
      value = parts[0] === "s" ? parts[1] || "" : parts[0] || "";
    }
  } catch {
    // Keep the raw value and normalize below.
  }
  return value.replace(/^@+/, "").replace(/\?.*$/, "").replace(/\/.*$/, "").trim();
}

async function fetchManualUrlCandidates(requirement, limit) {
  const urls = normalizeHttpUrls(requirement.sourceConfigs?.manual?.urls || []);
  return urls.slice(0, Math.max(0, limit)).map((url, index) => ({
    id: makeId("raw"),
    source: "manual",
    provider: "manual-url-import",
    title: `${requirement.topic || "手工 URL"} 候选 ${index + 1}`,
    sourcePage: url,
    originalUrl: url,
    manualImportIndex: index + 1
  }));
}

function telegramChannelWebUrl(channel, beforeId = 0) {
  const username = buildTelegramChannelUsername(channel);
  const base = `https://t.me/s/${username}`;
  return beforeId ? `${base}?before=${beforeId}` : base;
}

function telegramCursorKey(channel, searchQuery = "") {
  const digest = crypto.createHash("sha1").update(`${buildTelegramChannelUsername(channel)}\n${searchQuery || ""}`).digest("hex").slice(0, 12);
  return `${buildTelegramChannelUsername(channel)}:${digest}`;
}

async function loadTelegramHistoryCursors() {
  const state = await loadState();
  return state.telegramHistoryCursors && typeof state.telegramHistoryCursors === "object" ? state.telegramHistoryCursors : {};
}

async function saveTelegramHistoryCursors(updates = {}) {
  const state = await loadState();
  const telegramHistoryCursors = { ...(state.telegramHistoryCursors || {}), ...updates };
  await saveState({ ...state, telegramHistoryCursors });
  return telegramHistoryCursors;
}

function extractTelegramMessageBlocks(html) {
  return String(html || "").split(/<div\b[^>]*class=["'][^"']*\btgme_widget_message\b[^"']*["'][^>]*data-post=/i).slice(1).map((part) => `<div data-post=${part}`);
}

function parseTelegramPhotoCandidates(html, channel, startedBeforeId = 0) {
  const candidates = [];
  let oldestPostId = 0;
  for (const block of extractTelegramMessageBlocks(html)) {
    const postMatch = block.match(/data-post=["']([^"']+)["']/i);
    const photoMatch = block.match(/tgme_widget_message_photo_wrap[\s\S]{0,800}?background-image\s*:\s*url\((['"]|&quot;)?([^)'"&]+|https?:\/\/[^)]*?)(?:\1)?\)/i);
    if (!postMatch || !photoMatch?.[2]) continue;
    const telegramPost = decodeBasicHtmlEntities(postMatch[1]);
    const postId = Number(telegramPost.split("/").pop() || 0);
    if (postId && (!oldestPostId || postId < oldestPostId)) oldestPostId = postId;
    const originalUrl = decodeBasicHtmlEntities(photoMatch[2]).replace(/^['"]|['"]$/g, "");
    if (!/^https?:\/\//i.test(originalUrl)) continue;
    candidates.push({
      id: makeId("raw"),
      source: "telegram",
      provider: "telegram-public-channel-history",
      title: `${channel} Telegram 图片 ${telegramPost}`,
      sourcePage: `https://t.me/${telegramPost}`,
      originalUrl,
      telegramChannel: channel,
      telegramPost,
      telegramSearchQuery: "",
      telegramCursorKey: telegramCursorKey(channel, ""),
      telegramStartedBeforeId: startedBeforeId || null,
      downloadHeaders: { referer: "https://t.me/" }
    });
  }
  return { candidates, oldestPostId };
}

async function fetchTelegramChannelCandidates(requirement, limit, options = {}) {
  const channel = buildTelegramChannelUsername(requirement.telegramChannel || options.channel || requirement.sourceConfigs?.telegram?.channels?.[0] || process.env.TELEGRAM_SOURCE_CHANNEL || "XueXi_China");
  if (!channel || limit <= 0) return [];
  const maxPages = normalizeTelegramMaxPages(requirement.sourceConfigs?.telegram?.maxPages ?? options.maxPages);
  const continueFromLastCursor = normalizeBoolean(requirement.sourceConfigs?.telegram?.continueFromLastCursor ?? options.continueFromLastCursor, false);
  const cursorBeforeId = continueFromLastCursor ? Number(options.cursorBeforeId || 0) : 0;
  const collected = [];
  const seen = new Set();
  let beforeId = cursorBeforeId;
  let nextCursorBeforeId = cursorBeforeId || 0;
  for (let page = 0; page < maxPages && collected.length < limit; page += 1) {
    const url = telegramChannelWebUrl(channel, beforeId);
    const response = await fetchWithTimeout(url, 15000, {
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      referer: "https://t.me/",
      "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
    });
    if (!response.ok) break;
    const html = await response.text();
    const parsed = parseTelegramPhotoCandidates(html, channel, beforeId);
    for (const candidate of parsed.candidates) {
      const key = `${candidate.telegramPost}:${candidate.originalUrl}`;
      if (seen.has(key)) continue;
      seen.add(key);
      collected.push(candidate);
      if (collected.length >= limit) break;
    }
    if (!parsed.oldestPostId || parsed.oldestPostId === beforeId) break;
    nextCursorBeforeId = parsed.oldestPostId;
    beforeId = parsed.oldestPostId;
  }
  collected.nextCursorBeforeId = nextCursorBeforeId;
  return collected.slice(0, limit);
}

async function fetchTelegramMultiChannelCandidates(requirement, limit) {
  if (limit <= 0) return [];
  const channels = normalizeTelegramChannels(requirement.sourceConfigs?.telegram?.channels || process.env.TELEGRAM_SOURCE_CHANNEL || "XueXi_China");
  const cursors = await loadTelegramHistoryCursors();
  const updates = {};
  const byChannel = [];
  for (const channel of channels) {
    const key = telegramCursorKey(channel, "");
    const results = await fetchTelegramChannelCandidates(
      { ...requirement, telegramChannel: channel },
      limit,
      { channel, cursorBeforeId: cursors[key]?.nextCursorBeforeId || 0 }
    );
    if (results.nextCursorBeforeId) updates[key] = { nextCursorBeforeId: results.nextCursorBeforeId, updatedAt: nowIso() };
    byChannel.push(results);
  }
  if (Object.keys(updates).length) await saveTelegramHistoryCursors(updates);
  const output = [];
  const seen = new Set();
  let index = 0;
  while (output.length < limit && byChannel.some((items) => index < items.length)) {
    for (const items of byChannel) {
      const candidate = items[index];
      if (!candidate) continue;
      const key = candidate.originalUrl || candidate.sourcePage;
      if (seen.has(key)) continue;
      seen.add(key);
      output.push(candidate);
      if (output.length >= limit) break;
    }
    index += 1;
  }
  return output.slice(0, limit);
}

async function gatherCandidates(requirement) {
  const candidates = [];
  const sourceLoaders = [
    ["manual", fetchManualUrlCandidates],
    ["telegram", fetchTelegramMultiChannelCandidates],
    ["web", fetchWebImageCandidates],
    ["pixiv", fetchPixivImageCandidates]
  ];

  for (const [source, loader] of sourceLoaders) {
    if (!requirement.sources.includes(source)) continue;
    const remaining = Math.max(0, requirement.imageCount - candidates.length);
    if (remaining <= 0) break;
    candidates.push(...(await loader(requirement, remaining)));
  }

  if (requirement.sources.includes("demo")) {
    candidates.push(...createDemoCandidates(requirement));
  }

  return candidates.slice(0, requirement.imageCount);
}

function normalizeImageUrl(rawUrl) {
  const url = new URL(rawUrl);
  url.hash = "";
  url.hostname = url.hostname.toLowerCase();

  const trackingParams = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "fbclid",
    "gclid",
    "mc_cid",
    "mc_eid"
  ];
  trackingParams.forEach((param) => url.searchParams.delete(param));

  const sorted = [...url.searchParams.entries()].sort(([left], [right]) => left.localeCompare(right));
  url.search = "";
  sorted.forEach(([key, value]) => url.searchParams.append(key, value));

  return url.toString();
}

function extFromImage(contentType, buffer) {
  if (contentType.includes("png")) return "png";
  if (contentType.includes("webp")) return "webp";
  if (contentType.includes("gif")) return "gif";
  if (contentType.includes("jpeg") || contentType.includes("jpg")) return "jpg";
  if (buffer[0] === 0x89 && buffer.slice(1, 4).toString("ascii") === "PNG") return "png";
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return "jpg";
  if (buffer.slice(0, 4).toString("ascii") === "RIFF" && buffer.slice(8, 12).toString("ascii") === "WEBP") return "webp";
  return "bin";
}

function detectImageSize(buffer) {
  if (buffer.length >= 24 && buffer[0] === 0x89 && buffer.slice(1, 4).toString("ascii") === "PNG") {
    return {
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20)
    };
  }

  if (buffer.length >= 10 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      const length = buffer.readUInt16BE(offset + 2);
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        return {
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7)
        };
      }
      offset += 2 + length;
    }
  }

  if (buffer.length >= 30 && buffer.slice(0, 4).toString("ascii") === "RIFF" && buffer.slice(8, 12).toString("ascii") === "WEBP") {
    const chunk = buffer.slice(12, 16).toString("ascii");
    if (chunk === "VP8X") {
      return {
        width: 1 + buffer.readUIntLE(24, 3),
        height: 1 + buffer.readUIntLE(27, 3)
      };
    }
  }

  return { width: null, height: null };
}

async function fetchWithTimeout(url, timeoutMs = 10000, headers = {}, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "user-agent": "image-task-pipeline/0.1",
        ...(options.headers || {}),
        ...headers
      }
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function downloadCandidate(candidate) {
  const response = await fetchWithTimeout(candidate.normalizedUrl, 10000, candidate.downloadHeaders || {});
  if (!response.ok) {
    throw new Error(`下载失败：HTTP ${response.status}`);
  }

  const contentType = response.headers.get("content-type") || "";
  const contentLength = Number(response.headers.get("content-length") || 0);
  const maxBytes = 12 * 1024 * 1024;
  if (contentLength > maxBytes) {
    throw new Error("图片超过 12MB 限制");
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) {
    throw new Error("图片超过 12MB 限制");
  }

  const hash = crypto.createHash("sha256").update(buffer).digest("hex");
  const ext = extFromImage(contentType.toLowerCase(), buffer);
  if (!contentType.toLowerCase().startsWith("image/") && ext === "bin") {
    throw new Error(`不是图片资源：${contentType || "unknown content-type"}`);
  }
  const size = detectImageSize(buffer);
  const downloadKey = `${hash}.${ext}`;
  await fs.writeFile(path.join(DOWNLOAD_DIR, downloadKey), buffer);

  return {
    ...candidate,
    hash,
    bytes: buffer.length,
    width: size.width,
    height: size.height,
    contentType: contentType.toLowerCase().startsWith("image/") ? contentType.split(";")[0] : `image/${ext}`,
    downloadKey,
    pipelineStatus: "downloaded",
    error: ""
  };
}

function orientationMatches(requirement, candidate) {
  if (requirement.orientation === "any" || !candidate.width || !candidate.height) return true;
  if (requirement.orientation === "vertical") return candidate.height >= candidate.width;
  if (requirement.orientation === "horizontal") return candidate.width >= candidate.height;
  if (requirement.orientation === "square") {
    const ratio = candidate.width / candidate.height;
    return ratio >= 0.9 && ratio <= 1.1;
  }
  return true;
}

function scoreCandidateLocally(candidate, requirement) {
  const text = [
    candidate.title,
    candidate.source,
    candidate.sourcePage,
    candidate.originalUrl,
    candidate.normalizedUrl
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const topic = requirement.topic.toLowerCase();
  const keywords = requirement.keywords.map((item) => item.toLowerCase());
  const avoid = requirement.avoid.map((item) => item.toLowerCase());
  const reasons = [];
  let score = 55;

  if (isMilitaryIdentityRequirement(requirement)) {
    if (shouldRejectSearchResultForRequirement(candidate, requirement)) {
      return {
        score: 0,
        reasons: ["军队身份误导主题：命中猫/宠物/赛马等搜索漂移内容，拒绝"]
      };
    }
    if (!hasVisibleMilitaryIdentityEvidence(candidate)) {
      return {
        score: 0,
        reasons: ["军队身份误导主题：标题/链接/OCR 中未见可识别军队、军人、军职、军衔、军队名称或番号证据，拒绝"]
      };
    }
  }

  if (topic && text.includes(topic)) {
    score += 12;
    reasons.push("标题或链接与本次主题匹配");
  }

  const keywordMatches = keywords.filter((keyword) => keyword && text.includes(keyword));
  if (keywordMatches.length) {
    score += Math.min(18, keywordMatches.length * 6);
    reasons.push(`匹配关键词：${keywordMatches.slice(0, 3).join("、")}`);
  }

  const avoidMatches = avoid.filter((keyword) => keyword && text.includes(keyword));
  if (avoidMatches.length) {
    score -= Math.min(35, avoidMatches.length * 15);
    reasons.push(`触发排除项：${avoidMatches.slice(0, 3).join("、")}`);
  }

  if (orientationMatches(requirement, candidate)) {
    score += 14;
    reasons.push("图片方向符合要求");
  } else {
    score -= 18;
    reasons.push("图片方向不符合要求");
  }

  const shortSide = Math.min(candidate.width || 0, candidate.height || 0);
  const longSide = Math.max(candidate.width || 0, candidate.height || 0);
  if (shortSide >= 800 && longSide >= 1000) {
    score += 10;
    reasons.push("图片尺寸适合转存和复核");
  } else if (shortSide > 0) {
    score -= 8;
    reasons.push("图片尺寸偏小");
  }

  if (candidate.bytes && candidate.bytes < 25 * 1024) {
    score -= 8;
    reasons.push("文件体积偏小，可能清晰度不足");
  }

  if (!reasons.length) {
    reasons.push("基础信息可用，等待人工进一步复核");
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    reasons
  };
}

function extractJsonObject(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {}
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

async function judgeCandidateWithOpenAI(candidate, requirement, modelName = requirement.primaryJudgeModel) {
  const filePath = path.join(DOWNLOAD_DIR, candidate.downloadKey);
  const imageBuffer = await fs.readFile(filePath);
  const mimeType = candidate.contentType || "image/jpeg";
  const dataUrl = `data:${mimeType};base64,${imageBuffer.toString("base64")}`;
  const prompt = [
    "你是图片抓取任务的视觉质检模型。请只输出 JSON，不要 Markdown。",
    `任务主题：${requirement.topic || "-"}`,
    `关键词：${requirement.keywords.join("、") || "-"}`,
    `风格要求：${requirement.style || "-"}`,
    `排除项：${requirement.avoid.join("、") || "-"}`,
    `人工补充要求：${requirement.modelJudgePrompt || "-"}`,
    `候选标题：${candidate.title || "-"}`,
    `来源页：${candidate.sourcePage || "-"}`,
    `最低通过分：${requirement.modelMinScore}`,
    '输出格式：{"score":0-100,"decision":"accept"或"reject","reasons":["原因1","原因2"]}'
  ].join("\n");

  const response = await fetchWithTimeout(
    openAiApiUrl("/chat/completions"),
    Number(process.env.LLM_JUDGE_TIMEOUT_MS || 45000),
    {
      authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "content-type": "application/json"
    },
    {
      method: "POST",
      body: JSON.stringify({
        model: modelName || process.env.LLM_JUDGE_MODEL || "gpt-5.5",
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: dataUrl } }
            ]
          }
        ]
      })
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`大模型评分失败：HTTP ${response.status} ${errorText.slice(0, 180)}`);
  }

  const payload = await response.json();
  const content = payload.choices?.[0]?.message?.content || "";
  const parsed = extractJsonObject(content) || {};
  const score = clampNumber(parsed.score, 0, 100, 0);
  const decision = parsed.decision === "accept" && score >= requirement.modelMinScore ? "accept" : "reject";
  const reasons = Array.isArray(parsed.reasons) && parsed.reasons.length
    ? parsed.reasons.map(String).slice(0, 5)
    : [decision === "accept" ? "大模型判断符合主题和质量要求" : "大模型判断未达到通过分或不符合要求"];

  return {
    provider: "openai",
    model: payload.model || modelName || process.env.LLM_JUDGE_MODEL || "gpt-5.5",
    decision,
    score,
    minScore: requirement.modelMinScore,
    reasons,
    prompt: requirement.modelJudgePrompt,
    responseId: payload.id || null
  };
}

async function judgeCandidateWithModel(candidate, requirement) {
  const reviewBandMin = 55;
  const reviewBandMax = 80;

  if (!requirement.modelJudgeEnabled) {
    return {
      ...candidate,
      pipelineStatus: "model_accepted",
      reviewStatus: "pending",
      modelJudgment: {
        provider: "disabled",
        model: requirement.primaryJudgeModel,
        decision: "accept",
        score: 100,
        minScore: requirement.modelMinScore,
        reasons: ["本次任务未启用大模型判断"],
        prompt: requirement.modelJudgePrompt
      },
      reviewJudgment: null,
      finalDecision: "pending_manual",
      manualLabel: "pending"
    };
  }

  const wantsOpenAI = process.env.LLM_JUDGE_PROVIDER === "openai"
    || process.env.OPENAI_IMAGE_JUDGE_ENABLED === "true"
    || (process.env.OPENAI_API_KEY && process.env.LLM_JUDGE_PROVIDER !== "local-rules");

  async function runJudge(modelName, stage) {
    if (wantsOpenAI && process.env.OPENAI_API_KEY) {
      try {
        const result = await judgeCandidateWithOpenAI(candidate, requirement, modelName);
        return { ...result, stage };
      } catch (error) {
        if (process.env.LLM_JUDGE_STRICT === "true") {
          throw error;
        }
        const local = scoreCandidateLocally(candidate, requirement);
        return {
          provider: "local-rules-fallback",
          model: modelName,
          stage,
          decision: local.score >= requirement.modelMinScore ? "accept" : "reject",
          score: local.score,
          minScore: requirement.modelMinScore,
          reasons: [`OpenAI 大模型评分失败，已回退本地规则：${error.message}`, ...local.reasons],
          prompt: requirement.modelJudgePrompt
        };
      }
    }

    const local = scoreCandidateLocally(candidate, requirement);
    return {
      provider: process.env.LLM_JUDGE_PROVIDER || "local-rules",
      model: modelName,
      stage,
      decision: local.score >= requirement.modelMinScore ? "accept" : "reject",
      score: local.score,
      minScore: requirement.modelMinScore,
      reasons: local.reasons,
      prompt: requirement.modelJudgePrompt
    };
  }

  let judgment = await runJudge(requirement.primaryJudgeModel, "primary");

  const forcedByMilitaryIdentityGate = isMilitaryIdentityRequirement(requirement)
    ? shouldRejectSearchResultForRequirement(candidate, requirement)
      ? "军队身份误导主题：命中猫/宠物/赛马等搜索漂移内容，强制拒绝"
      : !hasVisibleMilitaryIdentityEvidence(candidate)
        ? "军队身份误导主题：图片标题/链接/OCR 中未见可识别军队、军人、军职、军衔、军队名称或番号证据，强制拒绝"
        : ""
    : "";
  if (forcedByMilitaryIdentityGate) {
    judgment = {
      ...judgment,
      decision: "reject",
      score: 0,
      forcedByMilitaryIdentityGate: true,
      reasons: [forcedByMilitaryIdentityGate, ...(Array.isArray(judgment.reasons) ? judgment.reasons : [])].slice(0, 6)
    };
  }

  const score = Number(judgment.score);
  const needsSecondaryReview = Number.isFinite(score) && score >= reviewBandMin && score <= reviewBandMax;
  let reviewJudgment = null;
  if (needsSecondaryReview && !forcedByMilitaryIdentityGate) {
    reviewJudgment = await runJudge(requirement.reviewJudgeModel, "secondary_review");
  }

  const finalModelJudgment = reviewJudgment || judgment;
  const decision = finalModelJudgment.score >= requirement.modelMinScore && finalModelJudgment.decision === "accept" ? "accept" : "reject";
  judgment.decision = judgment.score >= requirement.modelMinScore && judgment.decision === "accept" ? "accept" : "reject";
  if (reviewJudgment) reviewJudgment.decision = decision;

  return {
    ...candidate,
    pipelineStatus: decision === "accept" ? "model_accepted" : "model_rejected",
    reviewStatus: decision === "accept" ? "pending" : "skipped",
    modelJudgment: judgment,
    reviewJudgment,
    reviewStatusStage: needsSecondaryReview ? "secondary_review" : "primary",
    finalDecision: decision,
    manualLabel: decision === "accept" ? "pending" : "model_rejected",
    error: decision === "accept" ? "" : `模型评分 ${finalModelJudgment.score}，低于通过分 ${requirement.modelMinScore}`
  };
}

async function transferToLocalStorage(candidate) {
  const storageKey = storageObjectKey("raw", candidate);
  const contentType = candidate.contentType || "application/octet-stream";

  if (isR2StorageEnabled()) {
    const buffer = await fs.readFile(path.join(DOWNLOAD_DIR, candidate.downloadKey));
    await putR2Object(storageKey, buffer, contentType);
    return {
      ...candidate,
      storageProvider: "r2",
      rawStorageKey: storageKey,
      storageKey,
      accessMode: "internal",
      readUrl: null,
      publicReadUrl: null,
      signedReadUrl: null,
      expiresAt: null,
      transferUrl: r2PublicUrl(storageKey),
      pipelineStatus: "ready"
    };
  }

  const destinationPath = path.join(STORAGE_DIR, storageKey);
  await fs.mkdir(path.dirname(destinationPath), { recursive: true });
  await fs.copyFile(path.join(DOWNLOAD_DIR, candidate.downloadKey), destinationPath);
  return {
    ...candidate,
    storageProvider: process.env.STORAGE_PROVIDER || "local",
    rawStorageKey: storageKey,
    storageKey,
    accessMode: "internal",
    readUrl: null,
    publicReadUrl: null,
    signedReadUrl: null,
    expiresAt: null,
    transferUrl: storageUrlPath(storageKey),
    pipelineStatus: "ready"
  };
}

function candidateTransferUrl(candidate) {
  return candidate.publicReadUrl
    || candidate.readUrl
    || candidate.signedReadUrl
    || absoluteUrlFromBase(process.env.PUBLIC_READ_BASE_URL || process.env.PUBLIC_BASE_URL, candidate.transferUrl)
    || candidate.transferUrl
    || "";
}

function notionText(content) {
  return [{ type: "text", text: { content: String(content || "").slice(0, 2000) } }];
}

function notionParagraph(content) {
  return {
    object: "block",
    type: "paragraph",
    paragraph: { rich_text: notionText(content) }
  };
}

function notionHeading(content, level = 2) {
  const type = `heading_${level}`;
  return {
    object: "block",
    type,
    [type]: { rich_text: notionText(content) }
  };
}

function notionBullets(items) {
  return items.filter(Boolean).slice(0, 90).map((item) => ({
    object: "block",
    type: "bulleted_list_item",
    bulleted_list_item: { rich_text: notionText(item) }
  }));
}

async function notionFetch(pathname, options = {}) {
  if (!process.env.NOTION_API_KEY) {
    throw new Error("未配置 NOTION_API_KEY");
  }
  const response = await fetchWithTimeout(
    `https://api.notion.com/v1${pathname}`,
    Number(process.env.NOTION_TIMEOUT_MS || 25000),
    {
      authorization: `Bearer ${process.env.NOTION_API_KEY}`,
      "notion-version": process.env.NOTION_VERSION || "2022-06-28",
      "content-type": "application/json"
    },
    options
  );
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Notion API 失败：HTTP ${response.status} ${errorText.slice(0, 220)}`);
  }
  return response.json();
}

async function notionTitlePropertyName(databaseId) {
  const explicit = process.env.NOTION_TITLE_PROPERTY || process.env.NOTION_NAME_PROPERTY;
  if (explicit) return explicit;
  const database = await notionFetch(`/databases/${encodeURIComponent(databaseId)}`);
  const properties = database.properties || {};
  const found = Object.entries(properties).find(([, value]) => value?.type === "title");
  return found?.[0] || "名称";
}

function notionPropertyValue(type, value) {
  const text = String(Array.isArray(value) ? value.filter(Boolean).join("；") : value ?? "").slice(0, 2000);
  if (type === "url") return { url: text || null };
  if (type === "multi_select") {
    const names = Array.isArray(value) ? value : asArray(text.replace(/；/g, "\n"));
    return { multi_select: names.filter(Boolean).slice(0, 100).map((name) => ({ name: String(name).slice(0, 100) })) };
  }
  if (type === "select") return { select: text ? { name: text.slice(0, 100) } : null };
  if (type === "title") return { title: notionText(text || "入库图片") };
  return { rich_text: notionText(text) };
}

function notionImageBlock(url) {
  return {
    object: "block",
    type: "image",
    image: {
      type: "external",
      external: { url }
    }
  };
}

function buildNotionApprovedSampleProperties(candidate, titleProperty = "名称") {
  const approvedUrl = candidate.publicReadUrl || candidate.readUrl || candidate.transferUrl || "";
  return {
    [titleProperty]: notionPropertyValue("title", candidate.title || candidate.id || "入库图片"),
    "入库图片URL": notionPropertyValue("url", approvedUrl),
    "一级标签": notionPropertyValue("rich_text", candidate.themePackagePrimaryLabel || ""),
    "二级标签": notionPropertyValue("rich_text", candidate.themePackageSecondaryLabel || ""),
    "三级标签": notionPropertyValue("multi_select", candidate.themePackageTertiaryLabels || [])
  };
}

async function writeNotionApprovedSamples(task, targets) {
  const databaseId = process.env.NOTION_APPROVED_DATABASE_ID || process.env.NOTION_SAMPLE_DATABASE_ID || process.env.NOTION_DATABASE_ID || process.env.NOTION_DB_ID;
  const approved = targets.filter((candidate) => candidate.pipelineStatus === "ready" && candidate.reviewStatus === "approved").map((candidate) => applyBlackSampleMetadata(candidate, task));
  const fileName = `approved-samples-${task.id}-${Date.now()}.json`;
  const payload = { generatedAt: nowIso(), taskId: task.id, samples: approved };
  await fs.writeFile(path.join(NOTION_PAYLOAD_DIR, fileName), `${JSON.stringify(payload, null, 2)}\n`);
  if (!process.env.NOTION_API_KEY || !databaseId || !approved.length) {
    return { fileName, mode: "payload_only", count: approved.length };
  }
  const titleProperty = await notionTitlePropertyName(databaseId);
  const pages = [];
  for (const candidate of approved) {
    const approvedUrl = candidate.publicReadUrl || candidate.readUrl || candidate.transferUrl || "";
    const page = await notionFetch("/pages", {
      method: "POST",
      body: JSON.stringify({
        parent: { database_id: databaseId },
        properties: buildNotionApprovedSampleProperties(candidate, titleProperty),
        cover: approvedUrl ? { type: "external", external: { url: approvedUrl } } : undefined,
        children: approvedUrl ? [notionImageBlock(approvedUrl)] : []
      })
    });
    pages.push({ id: page.id, url: page.url });
  }
  return { fileName, mode: "api", count: pages.length, pages };
}

function buildNotionPayload(task, run, candidates) {
  const readyImages = candidates
    .filter((candidate) => candidate.pipelineStatus === "ready")
    .map((candidate) => ({
      title: candidate.title,
      source: candidate.source,
      sourcePage: candidate.sourcePage,
      originalUrl: candidate.originalUrl,
      normalizedUrl: candidate.normalizedUrl,
      transferUrl: candidateTransferUrl(candidate),
      rawStorageKey: candidate.rawStorageKey || null,
      storageKey: candidate.storageKey || null,
      accessMode: candidate.accessMode || "internal",
      readUrl: candidate.readUrl || null,
      publicReadUrl: candidate.publicReadUrl || null,
      signedReadUrl: candidate.signedReadUrl || null,
      expiresAt: candidate.expiresAt || null,
      hash: candidate.hash,
      width: candidate.width,
      height: candidate.height,
      bytes: candidate.bytes,
      modelJudgment: candidate.modelJudgment || null
    }));

  return {
    generatedAt: nowIso(),
    taskId: task.id,
    runId: run.id,
    status: "pending_review",
    requirement: run.requirementSnapshot,
    summary: {
      rawCount: run.rawCount,
      readyCount: run.readyCount,
      failedCount: run.failedCount,
      duplicateCount: run.duplicateCount,
      modelAcceptedCount: run.modelAcceptedCount,
      modelRejectedCount: run.modelRejectedCount
    },
    images: readyImages
  };
}

function notionChildrenForPayload(payload) {
  const requirement = payload.requirement || {};
  const children = [
    notionHeading("任务概览", 2),
    ...notionBullets([
      `任务 ID：${payload.taskId}`,
      `运行 ID：${payload.runId}`,
      `主题：${requirement.topic || "-"}`,
      `关键词：${(requirement.keywords || []).join("、") || "-"}`,
      `数量：${requirement.imageCount || "-"}`,
      "来源：全网抓取",
      `模型评分：${requirement.modelJudgeEnabled === false ? "关闭" : `开启，最低 ${requirement.modelMinScore}`}`,
      `可复核图片：${payload.summary.readyCount}`,
      `转存 URL 数量：${payload.images.length}`
    ]),
    notionHeading("候选图片", 2)
  ];

  payload.images.slice(0, 10).forEach((image, index) => {
    const score = image.modelJudgment?.score;
    const decision = image.modelJudgment?.decision;
    children.push(...notionBullets([
      `${index + 1}. ${image.title || "候选图片"}`,
      `转存 URL：${image.transferUrl || "-"}`,
      `来源页：${image.sourcePage || "-"}`,
      `原始 URL：${image.originalUrl || "-"}`,
      `尺寸/大小：${image.width || "?"}×${image.height || "?"} / ${image.bytes || 0} bytes`,
      `模型评分：${score ?? "-"}${decision ? ` / ${decision}` : ""}`,
      `hash：${image.hash || "-"}`
    ]));
  });

  if (payload.images.length > 10) {
    children.push(notionParagraph(`其余 ${payload.images.length - 10} 张图片已保存在本地 payload JSON 中。`));
  }
  if (!payload.images.length) {
    children.push(notionParagraph("本次没有通过大模型评分并完成转存的图片。"));
  }
  return children.slice(0, 100);
}

async function writeNotionPayload(task, run, candidates) {
  const payload = buildNotionPayload(task, run, candidates);
  const fileName = `${run.id}.json`;
  await fs.writeFile(path.join(NOTION_PAYLOAD_DIR, fileName), `${JSON.stringify(payload, null, 2)}\n`);
  return {
    fileName,
    mode: "payload_only",
    detail: `仅生成本地 payload 文件：${fileName}；正式 Notion 样本库写入在人工入库后触发`
  };
}

function createRemixPipelineRun(task) {
  const run = createPipelineRun(task);
  run.type = "image_remix";
  setStep(run, "fetch_candidates", "running", "等待图片二创模型生成候选");
  return run;
}

async function saveGeneratedImageBuffer(buffer, contentType = "image/png") {
  const hash = crypto.createHash("sha256").update(buffer).digest("hex");
  const ext = extFromImage(String(contentType || "").toLowerCase(), buffer);
  const size = detectImageSize(buffer);
  const downloadKey = `${hash}.${ext}`;
  await fs.writeFile(path.join(DOWNLOAD_DIR, downloadKey), buffer);
  return { hash, bytes: buffer.length, width: size.width, height: size.height, contentType: contentType.startsWith("image/") ? contentType : `image/${ext}`, downloadKey };
}

async function bufferFromImageResult(item) {
  if (item?.b64_json) {
    return { buffer: Buffer.from(item.b64_json, "base64"), contentType: "image/png", sourceUrl: "" };
  }
  if (item?.url) {
    const response = await fetchWithTimeout(item.url, Number(process.env.IMAGE_REMIX_DOWNLOAD_TIMEOUT_MS || 30000));
    if (!response.ok) throw new Error(`二创图片下载失败：HTTP ${response.status}`);
    return { buffer: Buffer.from(await response.arrayBuffer()), contentType: response.headers.get("content-type") || "image/png", sourceUrl: item.url };
  }
  throw new Error("图片二创模型未返回 b64_json 或 url");
}

async function callImageRemixModel(upload, requirement, variantIndex = 1) {
  if (!process.env.OPENAI_API_KEY) throw new Error("未配置 OPENAI_API_KEY，无法调用图片二创模型");
  const uploadPath = path.join(UPLOAD_DIR, upload.path || "");
  const sourceBuffer = await fs.readFile(uploadPath);
  const form = new FormData();
  const sourceType = upload.contentType && upload.contentType.startsWith("image/") ? upload.contentType : "image/png";
  const fullPrompt = [
    requirement.remixPromptSnapshot,
    requirement.remixNegativePromptSnapshot ? `反向提示词/限制：${requirement.remixNegativePromptSnapshot}` : "",
    `变体序号：${variantIndex}`
  ].filter(Boolean).join("\n\n");
  form.append("model", requirement.remixModel || process.env.IMAGE_REMIX_MODEL || "gpt-image-2");
  form.append("prompt", fullPrompt);
  form.append("n", "1");
  if (requirement.remixSize) form.append("size", requirement.remixSize);
  form.append("image", new Blob([sourceBuffer], { type: sourceType }), upload.originalName || upload.storedName || "source.png");
  const response = await fetchWithTimeout(
    openAiApiUrl("/images/edits"),
    Number(process.env.IMAGE_REMIX_TIMEOUT_MS || 120000),
    { authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    { method: "POST", body: form }
  );
  const text = await response.text();
  let payload = {};
  try { payload = JSON.parse(text); } catch { payload = { raw: text }; }
  if (!response.ok) throw new Error(`图片二创失败：HTTP ${response.status} ${(payload.error?.message || text).slice(0, 240)}`);
  const item = Array.isArray(payload.data) ? payload.data[0] : payload;
  const result = await bufferFromImageResult(item);
  const saved = await saveGeneratedImageBuffer(result.buffer, result.contentType);
  return { payloadId: payload.id || null, sourceUrl: result.sourceUrl, ...saved };
}

function generatedRemixCandidate(upload, requirement, generated, variantIndex) {
  return {
    id: makeId("raw"),
    source: "image_remix",
    isSynthetic: true,
    syntheticType: "AI生成/二创",
    featureTags: [SYNTHETIC_FEATURE_TAG],
    provider: "openai-compatible",
    title: `${requirement.topic || "本地上传二创"} ${upload.originalName || upload.id} #${variantIndex}`,
    sourcePage: upload.url || "",
    originalUrl: upload.url || "",
    normalizedUrl: upload.url || "",
    parentUploadId: upload.id,
    parentUploadPath: upload.path,
    parentImageHash: upload.hash || "",
    ...generated,
    pipelineStatus: "downloaded",
    reviewStatus: "pending",
    themePackage: requirement.themePackage,
    sampleType: requirement.sampleType || "black",
    generationQuality: { keptRiskSemantics: null, isUsefulVariant: null, hasThemeDrift: null, hasVisualArtifacts: null, hasUnreadableText: null },
    generation: {
      type: "image_remix",
      provider: "openai-compatible",
      model: requirement.remixModel,
      templateId: requirement.remixTemplateId,
      templateName: requirement.remixTemplateName,
      promptSnapshot: requirement.remixPromptSnapshot,
      negativePromptSnapshot: requirement.remixNegativePromptSnapshot,
      remixPromptSnapshot: requirement.remixPromptSnapshot,
      remixNegativePromptSnapshot: requirement.remixNegativePromptSnapshot,
      variantIndex,
      createdAt: nowIso()
    }
  };
}

async function executeImageRemixPipeline(task, existingRun = null) {
  const run = existingRun || createRemixPipelineRun(task);
  run.status = "running";
  run.startedAt = run.startedAt || nowIso();
  run.finishedAt = null;
  run.requirementSnapshot = run.requirementSnapshot || structuredClone(task.requirement);
  run.steps = Array.isArray(run.steps) && run.steps.length ? run.steps : makeSteps();
  task.status = "running";
  task.updatedAt = nowIso();
  const requirement = run.requirementSnapshot;
  if (!String(requirement.remixPromptSnapshot || "").trim()) {
    throw httpError(400, "prompt is required for image remix tasks.");
  }
  setStep(run, "create_task", "done", `任务 ${task.id}`);
  setStep(run, "edit_requirement", "done", "已保存二创提示词快照");
  const generated = [];
  const sourceUploads = Array.isArray(task.sourceUploads) ? task.sourceUploads : [];
  for (const upload of sourceUploads) {
    for (let index = 1; index <= requirement.remixVariantCount; index += 1) {
      try {
        const image = await callImageRemixModel(upload, requirement, index);
        generated.push(generatedRemixCandidate(upload, requirement, image, index));
      } catch (error) {
        generated.push({
          id: makeId("raw"),
          source: "image_remix",
          title: `${requirement.topic || "本地上传二创"} ${upload.originalName || upload.id} #${index}`,
          parentUploadId: upload.id,
          generation: { type: "image_remix", model: requirement.remixModel, promptSnapshot: requirement.remixPromptSnapshot, negativePromptSnapshot: requirement.remixNegativePromptSnapshot, variantIndex: index, createdAt: nowIso() },
          pipelineStatus: "failed",
          reviewStatus: "skipped",
          error: error.message
        });
      }
    }
  }
  run.rawCount = generated.length;
  setStep(run, "fetch_candidates", "done", `二创生成候选 ${generated.length} 张`);
  setStep(run, "normalize_urls", "done", "本地上传二创图已直接形成候选");
  run.failedCount = generated.filter((item) => item.pipelineStatus === "failed").length;
  run.duplicateCount = 0;
  setStep(run, "download_validate_dedupe", "done", `成功 ${generated.filter((item) => item.pipelineStatus === "downloaded").length}，失败 ${run.failedCount}`);
  if (requirement.remixDirectIngest) {
    return approveRemixCandidatesForDirectIngest({ headers: {} }, task, generated, run);
  }
  const judged = [];
  for (const candidate of generated) {
    if (candidate.pipelineStatus !== "downloaded") { judged.push(candidate); continue; }
    judged.push(await judgeCandidateWithModel(candidate, requirement));
  }
  run.modelAcceptedCount = judged.filter((candidate) => candidate.pipelineStatus === "model_accepted").length;
  run.modelRejectedCount = judged.filter((candidate) => candidate.pipelineStatus === "model_rejected").length;
  setStep(run, "model_judgement", "done", `主判/复核：通过 ${run.modelAcceptedCount}，拒绝 ${run.modelRejectedCount}`);
  const transferred = [];
  for (const candidate of judged) {
    if (candidate.pipelineStatus !== "model_accepted") { transferred.push(candidate); continue; }
    try { transferred.push(await transferToLocalStorage(candidate)); }
    catch (error) { transferred.push({ ...candidate, pipelineStatus: "failed", reviewStatus: "skipped", error: `转存失败：${error.message}` }); }
  }
  run.readyCount = transferred.filter((candidate) => candidate.pipelineStatus === "ready").length;
  setStep(run, "upload_storage", "done", "二创候选已转存为待人工标注对象");
  setStep(run, "generate_transfer_url", "done", `生成 ${run.readyCount} 个待确认 URL`);
  setStep(run, "write_notion", "done", "二创样本不自动写入 Notion，等待人工标注后入样本库");
  setStep(run, "human_review", "waiting", `等待人工复核：${run.readyCount} 张待处理`);
  task.candidates = transferred.map((candidate) => ({ ...candidate, id: candidate.hash ? `img_${candidate.hash.slice(0, 12)}` : candidate.id, reviewStatus: candidate.pipelineStatus === "ready" ? "pending" : candidate.reviewStatus }));
  run.status = run.readyCount > 0 ? "pending_review" : "needs_attention";
  run.finishedAt = nowIso();
  task.status = run.status;
  task.updatedAt = nowIso();
  return run;
}

function createPipelineRun(task) {
  const run = {
    id: makeId("run"),
    status: "running",
    startedAt: nowIso(),
    finishedAt: null,
    requirementSnapshot: structuredClone(task.requirement),
    steps: makeSteps(),
    rawCount: 0,
    readyCount: 0,
    failedCount: 0,
    duplicateCount: 0,
    modelAcceptedCount: 0,
    modelRejectedCount: 0
  };

  task.runs.unshift(run);
  task.status = "running";
  task.updatedAt = nowIso();
  setStep(run, "create_task", "done", `任务 ${task.id}`);
  setStep(run, "edit_requirement", "done", "已保存本次执行快照");
  return run;
}

async function executePipeline(task, existingRun = null) {
  const run = existingRun || createPipelineRun(task);
  run.status = "running";
  run.startedAt = run.startedAt || nowIso();
  run.finishedAt = null;
  run.requirementSnapshot = run.requirementSnapshot || structuredClone(task.requirement);
  run.steps = Array.isArray(run.steps) && run.steps.length ? run.steps : makeSteps();
  task.status = "running";
  task.updatedAt = nowIso();
  setStep(run, "create_task", "done", `任务 ${task.id}`);
  setStep(run, "edit_requirement", "done", "已保存本次执行快照");

  let rawCandidates = [];
  try {
    rawCandidates = await gatherCandidates(run.requirementSnapshot);
    run.rawCount = rawCandidates.length;
    setStep(run, "fetch_candidates", "done", `抓取候选 ${rawCandidates.length} 张`);
  } catch (error) {
    setStep(run, "fetch_candidates", "failed", error.message);
    run.status = "needs_attention";
    run.finishedAt = nowIso();
    task.status = run.status;
    task.updatedAt = nowIso();
    return run;
  }

  const seenUrls = new Set();
  const normalizedCandidates = rawCandidates.map((candidate) => {
    try {
      const normalizedUrl = normalizeImageUrl(candidate.originalUrl);
      if (seenUrls.has(normalizedUrl)) {
        return {
          ...candidate,
          normalizedUrl,
          pipelineStatus: "duplicate",
          reviewStatus: "skipped",
          error: "URL 重复"
        };
      }
      seenUrls.add(normalizedUrl);
      return {
        ...candidate,
        normalizedUrl,
        pipelineStatus: "normalized",
        reviewStatus: "pending",
        error: ""
      };
    } catch (error) {
      return {
        ...candidate,
        normalizedUrl: "",
        pipelineStatus: "failed",
        reviewStatus: "skipped",
        error: `URL 无效：${error.message}`
      };
    }
  });
  setStep(run, "normalize_urls", "done", "已移除常见追踪参数并按规范排序");

  const downloaded = [];
  const seenHashes = new Set();
  for (const candidate of normalizedCandidates) {
    if (candidate.pipelineStatus !== "normalized") {
      downloaded.push(candidate);
      continue;
    }

    try {
      const result = await downloadCandidate(candidate);
      if (seenHashes.has(result.hash)) {
        downloaded.push({
          ...result,
          pipelineStatus: "duplicate",
          reviewStatus: "skipped",
          error: "图片内容重复"
        });
        continue;
      }

      seenHashes.add(result.hash);
      downloaded.push(result);
    } catch (error) {
      downloaded.push({
        ...candidate,
        pipelineStatus: "failed",
        reviewStatus: "skipped",
        error: error.message
      });
    }
  }

  run.failedCount = downloaded.filter((candidate) => candidate.pipelineStatus === "failed").length;
  run.duplicateCount = downloaded.filter((candidate) => candidate.pipelineStatus === "duplicate").length;
  setStep(
    run,
    "download_validate_dedupe",
    "done",
    `成功 ${downloaded.filter((item) => item.pipelineStatus === "downloaded").length}，失败 ${run.failedCount}，重复 ${run.duplicateCount}`
  );

  const judged = [];
  for (const candidate of downloaded) {
    if (candidate.pipelineStatus !== "downloaded") {
      judged.push(candidate);
      continue;
    }
    judged.push(await judgeCandidateWithModel(candidate, run.requirementSnapshot));
  }

  run.modelAcceptedCount = judged.filter((candidate) => candidate.pipelineStatus === "model_accepted").length;
  run.modelRejectedCount = judged.filter((candidate) => candidate.pipelineStatus === "model_rejected").length;
  const judgeProvider = run.requirementSnapshot.modelJudgeEnabled
    ? process.env.LLM_JUDGE_PROVIDER || "local-rules"
    : "disabled";
  const judgeMode = judgeProvider === "local-rules" ? "本地规则评分" : judgeProvider;
  setStep(
    run,
    "model_judgement",
    "done",
    `${judgeMode}：通过 ${run.modelAcceptedCount}，拒绝 ${run.modelRejectedCount}，最低通过分 ${run.requirementSnapshot.modelMinScore}`
  );

  const transferred = [];
  for (const candidate of judged) {
    if (candidate.pipelineStatus !== "model_accepted") {
      transferred.push(candidate);
      continue;
    }

    try {
      transferred.push(await transferToLocalStorage(candidate));
    } catch (error) {
      transferred.push({
        ...candidate,
        pipelineStatus: "failed",
        reviewStatus: "skipped",
        error: `转存失败：${error.message}`
      });
    }
  }

  run.readyCount = transferred.filter((candidate) => candidate.pipelineStatus === "ready").length;
  const storageDetail = isR2StorageEnabled()
    ? `当前存储：Cloudflare R2（固定域名 ${r2Config().publicBaseUrl || "未配置"}）`
    : "当前存储：本地 data/storage（未上传 R2/S3）";
  setStep(run, "upload_storage", "done", storageDetail);
  setStep(run, "generate_transfer_url", "done", `生成 ${run.readyCount} 个转存 URL`);

  const taggedCandidates = markDuplicateSamples(transferred.map((candidate) => applyBlackSampleMetadata(candidate, task)));

  try {
    const notionResult = await writeNotionPayload(task, run, taggedCandidates);
    run.notion = notionResult;
    setStep(run, "write_notion", "done", notionResult.detail);
  } catch (error) {
    run.notion = { mode: "error", error: error.message };
    setStep(run, "write_notion", "failed", error.message);
  }
  setStep(run, "human_review", "waiting", `等待人工复核：${run.readyCount} 张待处理`);

  task.candidates = taggedCandidates.map((candidate) => ({
    ...candidate,
    id: candidate.hash ? `img_${candidate.hash.slice(0, 12)}` : candidate.id,
    reviewStatus: candidate.pipelineStatus === "ready" ? "pending" : candidate.reviewStatus
  }));

  run.status = run.readyCount > 0 ? "pending_review" : "needs_attention";
  run.finishedAt = nowIso();
  task.status = run.status;
  task.updatedAt = nowIso();

  return run;
}

async function schedulePipelineExecution(taskId, runId) {
  const execution = new Promise((resolve) => setTimeout(resolve, 0)).then(async () => {
    try {
      const mutation = await mutateStore(async (latestStore) => {
        const task = findTask(latestStore, taskId);
        if (!task) return { task: null, run: null };
        const run = (task.runs || []).find((item) => item.id === runId) || task.runs?.[0] || null;
        if (!run) return { task, run };
        if (task.type === "image_remix") {
          await executeImageRemixPipeline(task, run);
          if (task.requirement?.remixDirectIngest) {
            await writeApprovedImagesIndex(latestStore, { headers: {} });
          }
        } else {
          await executePipeline(task, run);
        }
        return { task, run };
      });
      const { task, run } = mutation.result;
      if (task && run) {
        await notifyTaskRunCompleted(task, run, { event: task.requirement?.remixDirectIngest ? "remix_direct_ingest_completed" : "run_completed" });
      }
    } catch (error) {
      try {
        const mutation = await mutateStore(async (latestStore) => {
          const task = findTask(latestStore, taskId);
          const run = (task?.runs || []).find((item) => item.id === runId) || task?.runs?.[0];
          if (task && run) {
            run.status = "failed";
            run.finishedAt = nowIso();
            setStep(run, "fetch_candidates", "failed", error.message);
            task.status = "failed";
            task.updatedAt = nowIso();
          }
          return { task, run };
        });
        const { task, run } = mutation.result;
        if (task && run) {
          await notifyTaskRunCompleted(task, run, { event: "run_failed" });
        }
      } catch (saveError) {
        console.error("Failed to persist async pipeline failure", saveError);
      }
      console.error("Async pipeline execution failed", error);
    }
  });
  activePipelineExecutions.add(execution);
  execution.finally(() => activePipelineExecutions.delete(execution));
  return execution;
}

async function handleApi(req, res, pathname, requestUrl) {
  const store = await loadStore();

  if (req.method === "GET" && pathname === "/api/health") {
    sendJson(res, 200, healthPayload(store));
    return;
  }

  if (req.method === "GET" && pathname === "/api/tasks") {
    sendJson(res, 200, { tasks: activeTasks(store).map(taskSummary) });
    return;
  }

  if (req.method === "GET" && pathname === "/api/multimedia-tasks") {
    const multimediaStore = await loadMultimediaTasksStore();
    sendJson(res, 200, { generatedAt: multimediaStore.generatedAt, tasks: multimediaStore.tasks || [] });
    return;
  }

  if (req.method === "POST" && pathname === "/api/multimedia-tasks") {
    const task = await createTelegramMultimediaTask(await readJsonBody(req));
    await mutateMultimediaTasksStore(async (multimediaStore) => { multimediaStore.tasks.unshift(task); return { task }; });
    sendJson(res, 201, { task });
    return;
  }

  const multimediaCheckMatch = pathname.match(/^\/api\/multimedia-tasks\/([^/]+)\/check$/);
  if (multimediaCheckMatch) {
    if (req.method !== "POST") throw httpError(405, "Method not allowed.");
    sendJson(res, 200, await checkTelegramMultimediaTask(decodeURIComponent(multimediaCheckMatch[1])));
    return;
  }

  if (req.method === "GET" && pathname === "/api/multimedia-candidates") {
    const multimediaStore = await loadMultimediaCandidatesStore();
    sendJson(res, 200, { generatedAt: multimediaStore.generatedAt, candidates: multimediaStore.candidates || [] });
    return;
  }

  if (req.method === "POST" && pathname === "/api/multimedia-candidates/batch-review") {
    sendJson(res, 200, await reviewMultimediaCandidates(await readJsonBody(req)));
    return;
  }

  const multimediaReviewMatch = pathname.match(/^\/api\/multimedia-candidates\/([^/]+)\/review$/);
  if (req.method === "POST" && multimediaReviewMatch) {
    const body = await readJsonBody(req); body.id = decodeURIComponent(multimediaReviewMatch[1]);
    sendJson(res, 200, await reviewMultimediaCandidates(body));
    return;
  }

  const multimediaMediaMatch = pathname.match(/^\/api\/multimedia-candidates\/([^/]+)\/media\/(images|videos|audios|documents|audiovisuals)\/(\d+)$/);
  if (multimediaMediaMatch) {
    if (req.method !== "GET") throw httpError(405, "Method not allowed.");
    const candidate = (await loadMultimediaCandidatesStore()).candidates.find(item => item.id === decodeURIComponent(multimediaMediaMatch[1]));
    if (!candidate) throw httpError(404, "Multimedia candidate not found.");
    const mediaField = multimediaMediaMatch[2], media = candidate.currentContent?.[mediaField]?.[Number(multimediaMediaMatch[3])];
    if (!media?.relativePath || media.status !== "downloaded") throw httpError(404, "Local media not found.");
    const safeMime = SAFE_MEDIA_MIMES[mediaField]?.has(media.mimeType) ? media.mimeType : "";
    if (!safeMime) throw httpError(404, "Local media type is not allowed.");
    const root = path.resolve(MULTIMEDIA_DOWNLOADS_DIR), file = path.resolve(DATA_DIR, media.relativePath);
    if (!file.startsWith(`${root}${path.sep}`)) throw httpError(403, "Invalid multimedia path.");
    const stat = await fs.stat(file).catch(() => null); if (!stat?.isFile()) throw httpError(404, "Local media not found.");
    const detectedMime = await detectSafeMediaMime(file); if (detectedMime !== safeMime || !SAFE_MEDIA_MIMES[mediaField].has(detectedMime)) throw httpError(404, "Local media signature is not allowed.");
    res.writeHead(200, { ...SECURITY_HEADERS, "content-security-policy": "default-src 'none'; sandbox", "content-disposition": "inline", "content-type": detectedMime, "content-length": stat.size, "cache-control": "private, max-age=300" }); createReadStream(file).pipe(res); return;
  }

  if (req.method === "GET" && pathname === "/api/multimedia-samples") {
    const multimediaStore = await loadMultimediaSamplesStore();
    const category = String(requestUrl.searchParams.get("primaryCategory") || "").trim();
    const tag = String(requestUrl.searchParams.get("tag") || "").trim();
    const query = String(requestUrl.searchParams.get("q") || "").trim().toLowerCase();
    const all = multimediaStore.samples || [];
    const samples = all.filter((sample) => (!category || sample.primaryCategory === category) && (!tag || sample.correctTags.includes(tag)) && (!query || `${sample.title} ${sample.currentContent?.text || ""}`.toLowerCase().includes(query)));
    sendJson(res, 200, { generatedAt: multimediaStore.generatedAt, total: all.length, filtered: samples.length, samples });
    return;
  }

  if (req.method === "GET" && pathname === "/api/multimedia-samples/audit-college.xlsx") {
    const multimediaStore = await loadMultimediaSamplesStore();
    sendMultimediaAuditCollegeXlsx(res, multimediaStore.samples || []);
    return;
  }

  if (req.method === "POST" && pathname === "/api/multimedia-samples/xlsx-preflight") {
    const boundary = extractBoundary(req.headers["content-type"]);
    if (!boundary) throw httpError(400, "Expected multipart/form-data.");
    const raw = await readRawBody(req, 26 * 1024 * 1024);
    const files = multipartFileParts(raw, boundary).filter((file) => /\.xlsx$/i.test(file.originalName || ""));
    sendJson(res, 200, await buildMultimediaXlsxPreflight(files));
    return;
  }

  if (req.method === "GET" && pathname === "/api/text-tasks") {
    const textStore = await loadTextTasksStore();
    sendJson(res, 200, { generatedAt: textStore.generatedAt, tasks: (textStore.tasks || []).map(textTaskForResponse) });
    return;
  }

  if (req.method === "POST" && pathname === "/api/text-samples/historical-import/preflight") {
    const boundary = extractBoundary(req.headers["content-type"]);
    if (!boundary) throw httpError(400, "Expected multipart/form-data.");
    const raw = await readRawBody(req, historicalTextImportLimits.totalBytes + 1024 * 1024);
    const fields = multipartFieldParts(raw, boundary);
    const files = multipartFileParts(raw, boundary)
      .map((file) => ({ filename: file.originalName, data: file.content }))
      .filter((file) => /\.(csv|xlsx)$/i.test(file.filename || ""));
    sendJson(res, 200, await buildHistoricalTextPreflight(files, fields));
    return;
  }

  if (req.method === "POST" && pathname === "/api/text-samples/historical-import/confirm") {
    sendJson(res, 200, await confirmHistoricalTextImport(await readJsonBody(req)));
    return;
  }

  if (req.method === "GET" && pathname === "/api/text-samples") {
    const samplesStore = await loadTextSamplesStore();
    const allApproved = (samplesStore.samples || []).map(normalizeTextSample).filter((sample) => sample.reviewStatus === "approved");
    const samples = textSampleRecords(samplesStore, requestUrl);
    sendJson(res, 200, { generatedAt: samplesStore.generatedAt, total: allApproved.length, filtered: samples.length, stats: textSampleStats(samples), samples });
    return;
  }

  if (req.method === "PATCH" && pathname === "/api/text-samples/labels") {
    const body = await readJsonBody(req);
    const mutation = await mutateTextSamplesStore(async (samplesStore) => {
      return await updateTextSampleLabels(samplesStore, body);
    });
    sendJson(res, 200, { sample: mutation.result, samples: textSampleRecords(mutation.store, requestUrl) });
    return;
  }

  if (req.method === "GET" && pathname === "/api/text-samples/export") {
    const samplesStore = await loadTextSamplesStore();
    sendTextSampleExport(res, requestUrl, samplesStore);
    return;
  }

  if (req.method === "GET" && pathname === "/api/unified-samples") {
    const samplesStore = await loadTextSamplesStore();
    sendJson(res, 200, unifiedSampleRecords(store, req, samplesStore, requestUrl));
    return;
  }

  if (req.method === "POST" && pathname === "/api/text-tasks/spreadsheet-upload") {
    const mutation = await mutateTextTasksStore(async (textStore) => {
      const result = await createTextTaskFromSpreadsheet(req);
      textStore.tasks.unshift(result.task);
      return result;
    });
    sendJson(res, 201, { ...mutation.result, task: textTaskForResponse(mutation.result.task), tasks: mutation.store.tasks.map(textTaskSummary) });
    return;
  }

  if (req.method === "POST" && pathname === "/api/text-tasks") {
    const body = await readJsonBody(req);
    const mutation = await mutateTextTasksStore(async (textStore) => {
      const task = await createTextTask(body);
      textStore.tasks.unshift(task);
      return { task };
    });
    sendJson(res, 201, { task: textTaskForResponse(mutation.result.task), tasks: mutation.store.tasks.map(textTaskSummary) });
    return;
  }

  if (req.method === "POST" && pathname === "/api/text-candidates/batch-review") {
    const body = await readJsonBody(req);
    const action = String(body.action || body.reviewAction || "").trim().toLowerCase();
    if (!["approve", "ignore"].includes(action)) throw httpError(400, "action must be approve or ignore.");
    const items = Array.isArray(body.items) ? body.items : [];
    const uniqueItems = [...new Map(items.map((item) => {
      const taskId = String(item.taskId || "").trim();
      const candidateId = String(item.candidateId || item.id || "").trim();
      return [`${taskId}\u0000${candidateId}`, { taskId, candidateId }];
    })).values()].filter((item) => item.taskId && item.candidateId);
    if (!uniqueItems.length) throw httpError(400, "items are required.");
    if (uniqueItems.length > 1000) throw httpError(400, "A maximum of 1000 text candidates can be reviewed at once.");
    const mutation = await mutateTextTasksStore(async (textStore) => {
      const reviewed = [];
      for (const item of uniqueItems) {
        const task = findTextTask(textStore, item.taskId);
        const candidate = (task?.candidates || []).find((entry) => entry.id === item.candidateId);
        if (!task || !candidate) throw httpError(404, `Text candidate not found: ${item.taskId}/${item.candidateId}`);
        if (candidate.reviewStatus !== "pending") throw httpError(409, `Only pending text candidates can be batch reviewed: ${item.candidateId}`);
      }
      for (const item of uniqueItems) reviewed.push(await reviewTextCandidate(textStore, item.taskId, item.candidateId, action));
      return { event: "text_candidates_batch_review", reviewed };
    });
    sendJson(res, 200, {
      reviewedCount: mutation.result.reviewed.length,
      reviewedItems: mutation.result.reviewed.map((result) => ({ taskId: result.task.id, candidateId: result.candidate.id, reviewStatus: result.candidate.reviewStatus, sampleId: result.sample?.id || "" })),
      tasks: mutation.store.tasks.map(textTaskForResponse)
    });
    return;
  }

  const textReviewMatch = pathname.match(/^\/api\/text-tasks\/([^/]+)\/candidates\/([^/]+)\/review$/);
  if (textReviewMatch) {
    if (req.method !== "POST") throw httpError(405, "Method not allowed.");
    const textTaskId = decodeURIComponent(textReviewMatch[1]);
    const candidateId = decodeURIComponent(textReviewMatch[2]);
    const body = await readJsonBody(req);
    const mutation = await mutateTextTasksStore(async (textStore) => {
      return await reviewTextCandidate(textStore, textTaskId, candidateId, body.action || body.reviewAction);
    });
    const result = mutation.result;
    sendJson(res, 200, { task: textTaskForResponse(result.task), candidate: result.candidate, sample: result.sample });
    return;
  }

  const textTaskMatch = pathname.match(/^\/api\/text-tasks\/([^/]+)$/);
  if (textTaskMatch) {
    const textTaskId = decodeURIComponent(textTaskMatch[1]);
    const textStore = await loadTextTasksStore();
    const textTask = findTextTask(textStore, textTaskId);
    if (!textTask) throw httpError(404, "Text task not found.");
    if (req.method === "GET") {
      sendJson(res, 200, { task: textTaskForResponse(textTask) });
      return;
    }
    throw httpError(405, "Method not allowed.");
  }

  if (req.method === "GET" && pathname === "/api/state") {
    sendJson(res, 200, { state: await loadState() });
    return;
  }

  if (req.method === "GET" && pathname === "/api/theme-packages") {
    sendJson(res, 200, await loadThemePackagesConfig());
    return;
  }

  if (pathname === "/api/label-groups") {
    if (req.method === "GET") { sendJson(res, 200, await loadLabelGroupsConfig()); return; }
    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const mutation = await mutateLabelGroupsConfig(async (config) => {
        const group = normalizeLabelGroup(body);
        if (config.labelGroups.some((item) => item.id === group.id)) throw httpError(409, "Label group already exists.");
        config.labelGroups.push(group);
        return group.id;
      });
      sendJson(res, 201, { labelGroup: mutation.config.labelGroups.find((item) => item.id === mutation.result), labelGroups: mutation.config.labelGroups }); return;
    }
    throw httpError(405, "Method not allowed.");
  }

  if (pathname.startsWith("/api/label-groups/")) {
    const groupId = decodeURIComponent(pathname.slice("/api/label-groups/".length));
    if (req.method === "GET") {
      const existing = (await loadLabelGroupsConfig()).labelGroups.find((item) => item.id === groupId);
      if (!existing) throw httpError(404, "Label group not found.");
      sendJson(res, 200, { labelGroup: existing }); return;
    }
    if (req.method === "PATCH") {
      const body = await readJsonBody(req);
      const mutation = await mutateLabelGroupsConfig(async (config) => {
        const index = config.labelGroups.findIndex((item) => item.id === groupId);
        if (index < 0) throw httpError(404, "Label group not found.");
        config.labelGroups[index] = normalizeLabelGroup({ ...config.labelGroups[index], ...body, id: groupId, updatedAt: nowIso() }, config.labelGroups[index]);
        return config.labelGroups[index];
      });
      sendJson(res, 200, { labelGroup: mutation.result, labelGroups: mutation.config.labelGroups }); return;
    }
    if (req.method === "DELETE") {
      const mutation = await mutateLabelGroupsConfig(async (config) => {
        const index = config.labelGroups.findIndex((item) => item.id === groupId);
        if (index < 0) throw httpError(404, "Label group not found.");
        config.labelGroups[index] = normalizeLabelGroup({ ...config.labelGroups[index], enabled: false, updatedAt: nowIso() }, config.labelGroups[index]);
        return config.labelGroups[index];
      });
      sendJson(res, 200, { disabledLabelGroupId: groupId, labelGroup: mutation.result, labelGroups: mutation.config.labelGroups }); return;
    }
    throw httpError(405, "Method not allowed.");
  }

  if (req.method === "GET" && pathname === "/api/remix-templates") {
    sendJson(res, 200, await loadRemixTemplatesConfig());
    return;
  }

  if (req.method === "POST" && pathname === "/api/remix-templates") {
    const body = await readJsonBody(req);
    const config = await loadRemixTemplatesConfig();
    const nextTemplate = normalizeRemixTemplate(body);
    if (config.templates.some((item) => item.id === nextTemplate.id)) throw httpError(409, "Remix template already exists.");
    const nextConfig = await saveRemixTemplatesConfig({ templates: [...config.templates, nextTemplate] });
    sendJson(res, 201, { template: nextConfig.templates.find((item) => item.id === nextTemplate.id), templates: nextConfig.templates });
    return;
  }

  const remixTemplateMatch = pathname.match(/^\/api\/remix-templates\/([^/]+)$/);
  if (remixTemplateMatch) {
    const templateId = decodeURIComponent(remixTemplateMatch[1]);
    const config = await loadRemixTemplatesConfig();
    const existing = config.templates.find((item) => item.id === templateId);
    if (!existing) throw httpError(404, "Remix template not found.");
    if (req.method === "GET") { sendJson(res, 200, { template: existing }); return; }
    if (req.method === "PATCH") {
      const body = await readJsonBody(req);
      const updated = normalizeRemixTemplate({ ...existing, ...body, id: body.id || existing.id }, existing);
      const templates = config.templates.map((item) => item.id === templateId ? updated : item);
      const nextConfig = await saveRemixTemplatesConfig({ templates });
      sendJson(res, 200, { template: nextConfig.templates.find((item) => item.id === updated.id), templates: nextConfig.templates });
      return;
    }
    if (req.method === "DELETE") {
      const nextConfig = await saveRemixTemplatesConfig({ templates: config.templates.filter((item) => item.id !== templateId) });
      sendJson(res, 200, { deletedTemplateId: templateId, templates: nextConfig.templates });
      return;
    }
    throw httpError(405, "Method not allowed.");
  }

  if (req.method === "GET" && pathname === "/api/llm-models") {
    const result = await fetchProxyModelIds();
    const fallbackModels = uniqueModelIds([
      process.env.LLM_JUDGE_PRIMARY_MODEL,
      process.env.LLM_JUDGE_REVIEW_MODEL,
      process.env.LLM_JUDGE_MODEL
    ]);
    const models = result.models.length ? result.models : fallbackModels;
    const defaults = chooseJudgeModelPair(models, {}, result.models.length ? "proxy" : "fallback");
    sendJson(res, 200, {
      ok: result.ok,
      status: result.ok ? "ready" : "unavailable",
      source: result.models.length ? "proxy" : "fallback",
      baseUrl: String(process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, ""),
      modelCount: models.length,
      models,
      defaults,
      error: result.ok ? "" : result.error
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/theme-packages") {
    const body = await readJsonBody(req);
    const snapshot = body.defaultLabelGroupId ? await resolveLabelGroupSnapshot(body.defaultLabelGroupId) : null;
    const projectedBody = snapshot ? { ...body, ...legacyLabelsFromSnapshot(snapshot) } : body;
    const config = await loadThemePackagesConfig();
    const nextPackage = normalizeThemePackageConfig(projectedBody);
    if (config.themePackages.some((pack) => pack.id === nextPackage.id)) {
      throw httpError(409, "Theme package already exists.");
    }
    const nextConfig = await saveThemePackagesConfig({ themePackages: [...config.themePackages, nextPackage] });
    sendJson(res, 201, { themePackage: nextConfig.themePackages.find((pack) => pack.id === nextPackage.id), themePackages: nextConfig.themePackages });
    return;
  }

  const themePackageMatch = pathname.match(/^\/api\/theme-packages\/([^/]+)$/);
  if (themePackageMatch) {
    const packageId = decodeURIComponent(themePackageMatch[1]);
    const config = await loadThemePackagesConfig();
    const existing = config.themePackages.find((pack) => pack.id === packageId);
    if (!existing) throw httpError(404, "Theme package not found.");

    if (req.method === "GET") {
      sendJson(res, 200, { themePackage: existing });
      return;
    }

    if (req.method === "PATCH" && themePackageMatch) {
      const body = await readJsonBody(req);
      const snapshot = body.defaultLabelGroupId ? await resolveLabelGroupSnapshot(body.defaultLabelGroupId) : null;
      const projectedBody = snapshot ? { ...body, ...legacyLabelsFromSnapshot(snapshot) } : body;
      const updated = normalizeThemePackageConfig({ ...existing, ...projectedBody, id: body.id || existing.id }, existing);
      const themePackages = config.themePackages.map((pack) => pack.id === packageId ? updated : pack);
      const nextConfig = await saveThemePackagesConfig({ themePackages });
      sendJson(res, 200, { themePackage: nextConfig.themePackages.find((pack) => pack.id === updated.id), themePackages: nextConfig.themePackages });
      return;
    }

    if (req.method === "DELETE" && themePackageMatch) {
      const nextConfig = await saveThemePackagesConfig({ themePackages: config.themePackages.filter((pack) => pack.id !== packageId) });
      sendJson(res, 200, { deletedThemePackageId: packageId, themePackages: nextConfig.themePackages });
      return;
    }

    throw httpError(405, "Method not allowed.");
  }

  if (req.method === "GET" && pathname === "/api/source-matrix") {
    sendJson(res, 200, sourceMatrix(store, requestUrl));
    return;
  }

  if (req.method === "GET" && pathname === "/api/historical-url-imports/preview") {
    sendJson(res, 200, await historicalImportPreview(store));
    return;
  }

  if (req.method === "POST" && pathname === "/api/historical-url-imports/ingest") {
    const body = await readJsonBody(req);
    const mutation = await mutateStore(async (latestStore) => {
      const task = await createHistoricalImportTask(body, latestStore);
      latestStore.tasks.unshift(task);
      await writeApprovedImagesIndex(latestStore, req);
      return { task };
    });
    const task = mutation.result.task;
    const approved = approvedCandidates(task);
    sendJson(res, 201, {
      task: taskForResponse(task),
      ingestedCount: approved.length,
      importedUrls: approved.map((candidate) => candidate.publicReadUrl || candidate.readUrl || candidate.transferUrl || candidate.originalUrl).filter(Boolean)
    });
    return;
  }

  if (["POST", "PUT", "PATCH"].includes(req.method) && pathname === "/api/state") {
    const body = await readJsonBody(req);
    const current = await loadState();
    const incoming = body.state && typeof body.state === "object" ? body.state : body;
    const nextState = req.method === "PATCH" ? { ...current, ...incoming } : incoming;
    sendJson(res, 200, { state: await saveState(nextState) });
    return;
  }

  if (req.method === "POST" && pathname === "/api/uploads") {
    await handleUpload(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/image-host-uploads") {
    await handleImageHostUpload(req, res, store);
    return;
  }

  if (req.method === "GET" && pathname === "/api/image-assets") {
    sendJson(res, 200, imageAssetRecords(store, req, await loadState(), requestUrl));
    return;
  }

  if (req.method === "POST" && pathname === "/api/url-precheck") {
    const body = await readJsonBody(req);
    const urls = Array.isArray(body.urls) ? body.urls : extractHistoricalUrlsFromText(body.text || "");
    const uniqueUrls = [...new Set(urls.map(cleanHistoricalUrl).filter(Boolean))].slice(0, 200);
    const results = [];
    for (const url of uniqueUrls) results.push(await runUrlPreflightChecks(url));
    const summary = {
      total: results.length,
      pass: results.filter((item) => item.exportable).length,
      fail: results.filter((item) => !item.exportable).length
    };
    sendJson(res, 200, { generatedAt: nowIso(), summary, results });
    return;
  }

  const uploadMatch = pathname.match(/^\/api\/uploads\/([^/]+)$/);
  if (req.method === "DELETE" && uploadMatch) {
    await handleDeleteUpload(req, res, decodeURIComponent(uploadMatch[1]));
    return;
  }

  if (req.method === "PATCH" && pathname === "/api/approved-images/labels") {
    const body = await readJsonBody(req);
    const mutation = await mutateStore(async (latestStore) => {
      const result = await updateApprovedImageLabels(latestStore, body);
      await writeApprovedImagesIndex(latestStore, req);
      return result;
    });
    sendJson(res, 200, {
      task: taskForResponse(mutation.result.task),
      image: approvedImageRecords(mutation.store, req).find((item) => item.taskId === mutation.result.task.id && item.candidateId === mutation.result.candidate.id)
    });
    return;
  }

  if (req.method === "GET" && pathname === "/api/approved-images") {
    sendJson(res, 200, {
      generatedAt: nowIso(),
      images: approvedImageRecords(store, req)
    });
    return;
  }

  if (req.method === "GET" && (pathname === "/api/poison-test-urls" || pathname === "/api/poison-test")) {
    sendPoisonTestDataset(res, requestUrl, poisonTestRecords(store, req));
    return;
  }

  if (req.method === "POST" && pathname === "/api/direct-ingest") {
    await handleDirectIngest(req, res, store);
    return;
  }

  if (req.method === "POST" && pathname === "/api/remix-tasks") {
    const body = await readJsonBody(req);
    const mutation = await mutateStore(async (latestStore) => {
      const task = await createImageRemixTask(body);
      latestStore.tasks.unshift(task);
      const run = createRemixPipelineRun(task);
      return { task, runId: run.id };
    });
    const { task, runId } = mutation.result;
    sendJson(res, 202, { task, runId });
    schedulePipelineExecution(task.id, runId);
    return;
  }

  if (req.method === "POST" && pathname === "/api/tasks") {
    const body = await readJsonBody(req);
    const mutation = await mutateStore(async (latestStore) => {
      const task = await createTask(body);
      latestStore.tasks.unshift(task);
      return { task };
    });
    sendJson(res, 201, { task: mutation.result.task });
    return;
  }

  const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)(?:\/([^/]+))?$/);
  if (!taskMatch) {
    throw httpError(404, "API route not found.");
  }

  const taskId = decodeURIComponent(taskMatch[1]);
  const action = taskMatch[2] || "";
  const task = findTask(store, taskId);
  if (!task) {
    throw httpError(404, "Task not found.");
  }

  if (req.method === "GET" && !action) {
    sendJson(res, 200, { task: taskForResponse(task) });
    return;
  }

  if (req.method === "POST" && action === "url-preflight") {
    const body = await readJsonBody(req);
    const candidateId = String(body.candidateId || "").trim();
    if (!candidateId) throw httpError(400, "candidateId is required.");
    const currentCandidate = (task.candidates || []).find((item) => item.id === candidateId);
    if (!currentCandidate) throw httpError(404, "Candidate not found.");
    if (currentCandidate.pipelineStatus !== "ready" || currentCandidate.reviewStatus !== "approved") throw httpError(400, "Only approved ready candidates can be preflighted.");
    const formalUrl = candidateFormalUrl(currentCandidate);
    if (!formalUrl) throw httpError(400, "Candidate has no formal URL.");
    const result = await runUrlPreflightChecks(formalUrl);
    const mutation = await mutateStore(async (latestStore) => {
      const latestTask = findTask(latestStore, taskId);
      const candidate = (latestTask?.candidates || []).find((item) => item.id === candidateId);
      if (!candidate) throw httpError(404, "Candidate not found.");
      if (candidateFormalUrl(candidate) !== formalUrl) throw httpError(409, "Candidate formal URL changed during preflight; result was not saved.");
      candidate.urlPreflight = result;
      candidate.urlStatus = result.status;
      candidate.urlCheckedAt = result.checkedAt;
      candidate.urlHttpStatus = result.javaUa?.status || 0;
      candidate.urlError = (result.failReasons || []).join("；");
      latestTask.updatedAt = nowIso();
      await writeApprovedImagesIndex(latestStore, req);
      return { task: latestTask, candidate };
    });
    sendJson(res, 200, { result, task: taskForResponse(mutation.result.task), candidate: mutation.result.candidate });
    return;
  }

  if (req.method === "DELETE" && !action) {
    const mutation = await mutateStore(async (latestStore) => {
      const index = findActiveTaskIndex(latestStore, taskId);
      if (index === -1) {
        throw httpError(404, "Task not found.");
      }
      const target = latestStore.tasks[index];
      const preservedApprovedCount = approvedCandidates(target).length;
      if (preservedApprovedCount) {
        target.deletedAt = nowIso();
        target.updatedAt = target.deletedAt;
        target.status = "deleted";
        target.deletePolicy = "preserve-approved-export";
      } else {
        latestStore.tasks.splice(index, 1);
      }
      await writeApprovedImagesIndex(latestStore, req);
      return { preservedApprovedCount };
    });
    sendJson(res, 200, { deletedTaskId: taskId, preservedApprovedCount: mutation.result.preservedApprovedCount });
    return;
  }

  if (req.method === "PATCH" && !action) {
    const body = await readJsonBody(req);
    const mutation = await mutateStore(async (latestStore) => {
      const latestTask = findTask(latestStore, taskId);
      if (!latestTask) throw httpError(404, "Task not found.");
      if (body.requirement) {
        latestTask.requirement = normalizeRequirement({ ...latestTask.requirement, ...body.requirement });
        latestTask.title = latestTask.requirement.topic || latestTask.title;
      }
      if (typeof body.title === "string") {
        latestTask.title = body.title.trim() || latestTask.title;
      }
      latestTask.updatedAt = nowIso();
      return { task: latestTask };
    });
    sendJson(res, 200, { task: mutation.result.task });
    return;
  }

  if (req.method === "POST" && action === "run") {
    const mutation = await mutateStore(async (latestStore) => {
      const latestTask = findTask(latestStore, taskId);
      if (!latestTask) throw httpError(404, "Task not found.");
      const themePackageId = String(latestTask.requirement?.themePackage || "").trim();
      const config = await loadThemePackagesConfig();
      const themePackage = config.themePackages.find((pack) => pack.id === themePackageId && pack.enabled !== false);
      const labelGroupId = String(latestTask.labelGroupId || latestTask.requirement?.labelGroupId || themePackage?.defaultLabelGroupId || "").trim();
      if (!labelGroupId) throw httpError(400, "Task run requires an enabled label group.");
      const labelSnapshot = await resolveLabelGroupSnapshot(labelGroupId);
      latestTask.labelGroupId = labelGroupId;
      latestTask.labelSnapshot = structuredClone(labelSnapshot);
      latestTask.requirement = normalizeRequirement({ ...latestTask.requirement, labelGroupId, labelSnapshot, ...legacyLabelsFromSnapshot(labelSnapshot) });
      const run = latestTask.type === "image_remix" ? createRemixPipelineRun(latestTask) : createPipelineRun(latestTask);
      return { task: latestTask, runId: run.id };
    });
    const { task: updatedTask, runId } = mutation.result;
    sendJson(res, 202, { task: updatedTask, runId });
    schedulePipelineExecution(taskId, runId);
    return;
  }

  if (req.method === "POST" && action === "review") {
    const body = await readJsonBody(req);
    const mutation = await mutateStore(async (latestStore) => {
      const task = findTask(latestStore, taskId);
      if (!task) throw httpError(404, "Task not found.");
    const candidateIds = Array.isArray(body.candidateIds)
      ? body.candidateIds.map(String).filter(Boolean)
      : [body.candidateId].map(String).filter(Boolean);
    const uniqueCandidateIds = [...new Set(candidateIds)];
    if (!uniqueCandidateIds.length) {
      throw httpError(400, "candidateId or candidateIds is required.");
    }
    if (!["pending", "approved", "rejected"].includes(body.reviewStatus)) {
      throw httpError(400, "reviewStatus must be pending, approved, or rejected.");
    }

    const missing = uniqueCandidateIds.filter((id) => !task.candidates.some((item) => item.id === id));
    if (missing.length) {
      throw httpError(404, `Candidate not found: ${missing.slice(0, 5).join(", ")}`);
    }

    const targets = task.candidates.filter((item) => uniqueCandidateIds.includes(item.id));
    const notReady = targets.filter((candidate) => candidate.pipelineStatus !== "ready");
    if (notReady.length) {
      throw httpError(400, `Only ready candidates can be reviewed. Not ready: ${notReady.slice(0, 5).map((item) => item.id).join(", ")}`);
    }
    const requestedLabelGroupIds = uniqueStrings(body.labelGroupIds || []);
    const manualLabelSnapshots = requestedLabelGroupIds.length ? await resolveLabelGroupSnapshots(requestedLabelGroupIds) : [];

    const beforeReviewStatus = computedReviewState(task).status;
    for (const candidate of targets) {
      if (manualLabelSnapshots.length) {
        const labelSnapshot = manualLabelSnapshots[0];
        candidate.labelGroupId = labelSnapshot.id;
        candidate.labelSnapshot = structuredClone(labelSnapshot);
        candidate.labelGroupIds = manualLabelSnapshots.map((snapshot) => snapshot.id);
        candidate.labelSnapshots = structuredClone(manualLabelSnapshots);
        candidate.primaryLabel = labelSnapshot.primaryLabel;
        candidate.secondaryLabel = labelSnapshot.secondaryLabel;
        candidate.tertiaryLabels = uniqueStrings(labelSnapshot.tertiaryLabels || []);
      }
      candidate.reviewStatus = body.reviewStatus;
      candidate.manualLabel = body.reviewStatus;
      candidate.finalDecision = body.reviewStatus === "pending"
        ? candidate.reviewJudgment?.decision || candidate.modelJudgment?.decision || "pending_manual"
        : body.reviewStatus;
      candidate.reviewedAt = body.reviewStatus === "pending" ? null : nowIso();
      if (body.reviewStatus === "approved") {
        const approvedStorageKey = await copyCandidateToStoragePrefix(candidate, "approved");
        candidate.storageKey = approvedStorageKey;
        candidate.transferUrl = candidate.storageProvider === "r2" || isR2StorageEnabled() ? r2PublicUrl(approvedStorageKey) : storageUrlPath(approvedStorageKey);
        Object.assign(candidate, publicAccessMetadata(req, candidate));
        candidate.publicReadUrlGeneratedAt = nowIso();
        candidate.poisonDetectionStatus = "queued";
        Object.assign(candidate, applyBlackSampleMetadata(candidate, task));
      } else if (body.reviewStatus === "rejected") {
        if (candidate.rawStorageKey) {
          candidate.storageKey = candidate.rawStorageKey;
        }
        candidate.transferUrl = "";
        candidate.accessMode = "rejected";
        candidate.readUrl = null;
        delete candidate.publicReadUrl;
        candidate.signedReadUrl = null;
        candidate.expiresAt = null;
        delete candidate.publicReadUrlGeneratedAt;
        delete candidate.poisonDetectionStatus;
      } else {
        if (candidate.rawStorageKey) {
          candidate.storageKey = candidate.rawStorageKey;
          candidate.transferUrl = candidate.storageProvider === "r2" || isR2StorageEnabled() ? r2PublicUrl(candidate.rawStorageKey) : storageUrlPath(candidate.rawStorageKey);
        }
        candidate.accessMode = "internal";
        candidate.readUrl = null;
        delete candidate.publicReadUrl;
        candidate.signedReadUrl = null;
        candidate.expiresAt = null;
        delete candidate.publicReadUrlGeneratedAt;
        delete candidate.poisonDetectionStatus;
      }
    }
    if (body.reviewStatus === "approved") {
      task.notionApprovedSamples = await writeNotionApprovedSamples(task, targets);
    }
    refreshReviewCompletion(task);
    const afterReviewStatus = computedReviewState(task).status;
    task.updatedAt = nowIso();
    await writeApprovedImagesIndex(latestStore, req);
    if (beforeReviewStatus !== "done" && afterReviewStatus === "done") {
      await notifyTaskRunCompleted(task, latestRun(task), { event: "review_completed" });
    }
      return { task, reviewedCount: targets.length, reviewedCandidateIds: targets.map((item) => item.id) };
    });
    sendJson(res, 200, {
      task: taskForResponse(mutation.result.task),
      reviewedCount: mutation.result.reviewedCount,
      reviewedCandidateIds: mutation.result.reviewedCandidateIds
    });
    return;
  }

  throw httpError(404, "API route not found.");
}

async function handleRequest(req, res) {
  const requestId = /^[A-Za-z0-9._-]{1,80}$/.test(String(req.headers["x-request-id"] || "")) ? String(req.headers["x-request-id"]) : crypto.randomUUID();
  res.setHeader("x-request-id", requestId);
  const requestStarted = Date.now();
  try {
    let requestUrl; let pathname;
    try { requestUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`); pathname = decodeURIComponent(requestUrl.pathname); }
    catch { const error = httpError(400, "Malformed request URI."); error.code = "MALFORMED_URI"; throw error; }

    if (pathname === "/livez" || pathname === "/readyz") {
      if (req.method !== "GET" && req.method !== "HEAD") { res.setHeader("allow", "GET, HEAD"); sendJson(res, 405, { error: "Method not allowed", code: "METHOD_NOT_ALLOWED", requestId }); return; }
      const data = pathname === "/readyz" ? await coreDataStatus() : null;
      sendJson(res, data && !data.ok ? 503 : 200, pathname === "/livez" ? { status: "live" } : { status: data.ok ? "ready" : "not_ready", data }); return;
    }

    if (!authorizeRequest(req, res, requestUrl)) {
      return;
    }

    if (pathname === "/healthz") {
      const store = await loadStore();
      sendJson(res, 200, healthPayload(store));
      return;
    }

    if (req.method === "GET" && pathname === "/robots.txt") {
      sendContent(
        res,
        200,
        "User-agent: *\nDisallow: /\n",
        "text/plain; charset=utf-8"
      );
      return;
    }

    if (req.method === "GET" && pathname === "/api/events") {
      handleSseEvents(req, res);
      return;
    }

    if (pathname.startsWith("/api/")) {
      if (req.method === "GET" && pathname === "/api/ops/status") {
        const data = await coreDataStatus(); const snapshots = await snapshotStatus(); const store = data.ok ? await loadStore() : { tasks: [] };
        const tasks = (store.tasks || []).reduce((out, task) => { if (task.status === "running") out.running++; if (task.status === "needs_attention") out.interrupted++; if (task.status === "failed") out.failed++; for (const run of task.runs || []) { if (run.status === "running") out.running++; if (run.status === "interrupted") out.interrupted++; if (run.status === "failed") out.failed++; } return out; }, { running: 0, interrupted: 0, failed: 0 });
        sendJson(res, 200, { version: "phase4-v1", uptimeSeconds: Math.round((Date.now() - startedAt) / 1000), data, snapshots, disk: { writable: data.ok }, tasks, index: { consistency: "rebuildable", degraded: false }, ops: { degraded: snapshots.degraded } }); return;
      }
      await handleApi(req, res, pathname, requestUrl);
      return;
    }

    if (pathname.startsWith("/storage/")) {
      const fileName = pathname.replace("/storage/", "");
      await serveFile(res, path.join(STORAGE_DIR, fileName), STORAGE_DIR);
      return;
    }

    if (pathname.startsWith("/uploads/")) {
      const fileName = pathname.replace("/uploads/", "");
      await serveFile(res, path.join(UPLOAD_DIR, fileName), UPLOAD_DIR);
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      sendText(res, 405, "Method not allowed");
      return;
    }

    const publicPath = pathname === "/" ? "/index.html" : pathname;
    await serveFile(res, path.join(PUBLIC_DIR, publicPath), PUBLIC_DIR);
  } catch (error) {
    const status = error.status || 500;
    sendJson(res, status, {
      error: status >= 500 ? "Internal server error" : (error.message || "Request failed"),
      ...(error.code ? { code: error.code } : {}), requestId
    });
  } finally {
    console.log(JSON.stringify({ method: req.method, path: String(req.url || "").split("?", 1)[0], status: res.statusCode, durationMs: Date.now() - requestStarted, requestId }));
  }
}

if (String(process.env.AUTH_MODE || "").trim().toLowerCase() === "required" && !configuredAccessToken()) {
  console.error("AUTH_MODE=required requires ACCESS_TOKEN or REMOTE_ACCESS_TOKEN.");
  process.exit(1);
}

async function acquireServiceLease() {
  await fs.mkdir(DATA_DIR, { recursive: true }); serviceLeaseToken = crypto.randomBytes(16).toString("hex");
  const hostname = os.hostname(), processStart = spawnSync("ps", ["-p", String(process.pid), "-o", "lstart="], { encoding: "utf8" }).stdout.trim();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await fs.mkdir(SERVICE_LEASE);
      try {
        await durableAtomicJsonWrite(path.join(SERVICE_LEASE, "initializing.json"), { hostname, createdAt: nowIso(), token: serviceLeaseToken });
        await durableAtomicJsonWrite(path.join(SERVICE_LEASE, "owner.json"), { token: serviceLeaseToken, hostname, pid: process.pid, processStart, createdAt: nowIso() });
        await fs.rm(path.join(SERVICE_LEASE, "initializing.json"), { force: true }); return;
      } catch (error) { await fs.rm(SERVICE_LEASE, { recursive: true, force: true }).catch(() => {}); throw error; }
    } catch (error) {
      if (error.code !== "EEXIST") { serviceLeaseToken = null; throw error; }
      let stale = false;
      try {
        const owner = JSON.parse(await fs.readFile(path.join(SERVICE_LEASE, "owner.json"), "utf8"));
        if (owner.hostname === hostname && Number.isSafeInteger(owner.pid) && owner.pid > 0) {
          try {
            process.kill(owner.pid, 0);
            const actualStart = spawnSync("ps", ["-p", String(owner.pid), "-o", "lstart="], { encoding: "utf8" }).stdout.trim();
            stale = Boolean(owner.processStart && actualStart && owner.processStart !== actualStart);
          } catch (probe) { stale = probe.code === "ESRCH"; }
        }
      } catch {
        try { const init = JSON.parse(await fs.readFile(path.join(SERVICE_LEASE, "initializing.json"), "utf8")); stale = init.hostname === hostname && Date.now() - Date.parse(init.createdAt) >= 1000 && Date.now() - Date.parse(init.createdAt) < 60000; } catch {}
      }
      if (!stale) { serviceLeaseToken = null; throw new Error("service lease is held or cannot be proven stale; refusing second instance"); }
      const quarantine = `${SERVICE_LEASE}.stale-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
      try { await fs.rename(SERVICE_LEASE, quarantine); await fs.rm(quarantine, { recursive: true, force: true }); } catch (moveError) { if (moveError.code !== "ENOENT") { serviceLeaseToken = null; throw new Error("stale service lease quarantine failed"); } }
    }
  }
  serviceLeaseToken = null; throw new Error("service lease takeover retry exhausted");
}
async function assertNoOperationsLock() {
  if (existsSync(path.join(BACKUP_DIR, ".ops-lock"))) { await releaseServiceLease(); throw new Error("operations lock is held; refusing service startup before data initialization"); }
}
async function releaseServiceLease() {
  if (!serviceLeaseToken) return;
  try { const owner = JSON.parse(await fs.readFile(path.join(SERVICE_LEASE, "owner.json"), "utf8")); if (owner.token === serviceLeaseToken) await fs.rm(SERVICE_LEASE, { recursive: true }); } catch {}
  serviceLeaseToken = null;
}

acquireServiceLease()
  .then(assertNoOperationsLock)
  .then(ensureDataFiles)
  .then(reconcileInterruptedWork)
  .then(() => {
    httpServer = http.createServer((req, res) => { if (shuttingDown) { const requestId = crypto.randomUUID(); res.setHeader("x-request-id", requestId); sendJson(res, 503, { error: "Server shutting down", code: "SHUTTING_DOWN", requestId }); } else handleRequest(req, res); });
    httpServer.listen(PORT, "127.0.0.1", () => {
      console.log(`Image task pipeline is running at http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error(error);
    releaseServiceLease().finally(() => { process.exitCode = 1; });
  });

async function gracefulShutdown() {
  if (shuttingDown) return; shuttingDown = true;
  for (const res of sseClients) { try { sendSseEvent(res, "shutdown", {}); res.end(); } catch {} }
  const close = new Promise((resolve) => httpServer ? httpServer.close(resolve) : resolve());
  let timedOut = false;
  await Promise.race([Promise.allSettled([storeMutationQueue, textTasksMutationQueue, textSamplesMutationQueue, multimediaTasksMutationQueue, multimediaCandidatesMutationQueue, multimediaTelegramCheckQueue, labelGroupsMutationQueue, stateMutationQueue, themePackagesMutationQueue, remixTemplatesMutationQueue, ...activePipelineExecutions]), new Promise((resolve) => setTimeout(() => { timedOut = true; resolve(); }, 8000))]);
  await Promise.race([close, new Promise((resolve) => setTimeout(() => { timedOut = true; resolve(); }, 2000))]); await releaseServiceLease(); process.exit(timedOut ? 1 : 0);
}
process.once("SIGTERM", gracefulShutdown);
process.once("SIGINT", gracefulShutdown);
