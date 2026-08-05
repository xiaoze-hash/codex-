import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const js = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");

assert.match(html, /href="#module-image-assets"[\s\S]*data-module-target="module-image-assets"[\s\S]*>图床资产</, "左侧应有独立图床资产模块入口");
assert.match(html, /href="#module-url-precheck"[\s\S]*data-module-target="module-url-precheck"[\s\S]*>URL 预检</, "左侧应有独立 URL 预检模块入口");
assert.match(html, /id="module-image-assets"[\s\S]*id="imageAssetStatusFilter"[\s\S]*id="imageAssetList"/, "图床资产应是独立资产页，包含状态筛选和资产列表");
assert.match(html, /raw[\s\S]*pending[\s\S]*approved[\s\S]*revoked/, "图床资产页应体现 raw/pending/approved/revoked 四态");
assert.match(html, /id="module-url-precheck"[\s\S]*id="urlPrecheckInput"/, "URL 预检页应支持粘贴 URL 列表");
assert.match(html, /id="module-url-precheck"[\s\S]*id="runUrlPrecheckButton"/, "URL 预检页应支持运行预检");
assert.match(html, /id="module-url-precheck"[\s\S]*id="urlPrecheckResultList"/, "URL 预检页应展示预检结果列表");

assert.match(server, /function precheckUrlForExport/, "后端应有 URL 导出预检规则函数");
assert.match(server, /async function runUrlPreflightChecks/, "后端应有 Browser UA / Java UA / noindex 预检函数");
assert.match(server, /pathname === "\/api\/image-assets"/, "后端应提供 /api/image-assets");
assert.match(server, /pathname === "\/api\/url-precheck"/, "后端应提供 /api/url-precheck");
assert.match(server, /assetStatus:[\s\S]*raw[\s\S]*pending[\s\S]*approved[\s\S]*revoked/, "资产聚合应包含四种状态");
assert.match(server, /javaUa[\s\S]*noindex/, "URL 预检应包含 Java UA 服务端 GET 和 noindex 观测");
assert.match(server, /imageMagic[\s\S]*mimeMatchesMagic/, "URL 预检应校验图片 MIME、魔数及一致性");
assert.match(server, /record\.exportable === true/, "导出应只允许通过预检的 exportable URL");
assert.match(server, /url_error|failReasons|url_status/, "导出记录应包含失败原因/预检状态字段");

assert.match(js, /imageAssets:\s*\[\]/, "前端 state 应保存图床资产");
assert.match(js, /urlPrecheckResults:\s*\[\]/, "前端 state 应保存 URL 预检结果");
assert.match(js, /function loadImageAssets/, "前端应加载图床资产独立模块");
assert.match(js, /function renderImageAssets/, "前端应渲染图床资产列表");
assert.match(js, /function runUrlPrecheck/, "前端应运行 URL 预检");
assert.match(js, /function renderUrlPrecheckResults/, "前端应渲染 URL 预检结果和失败原因");
assert.match(js, /转 approved|撤销|重新预检|复制 URL/, "图床资产操作应包含复制、转 approved、撤销、重新预检");
assert.match(html, /\/styles\.css\?v=\d+/);
assert.match(html, /\/app\.js\?v=\d+/);

console.log("OK image assets and url precheck contract verified");
