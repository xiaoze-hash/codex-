import assert from "node:assert/strict";
import fs from "node:fs";

const server = fs.readFileSync("server.js", "utf8");
const app = fs.readFileSync("public/app.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");

assert.match(server, /async\s+function\s+handleImageHostUpload\s*\([^)]*store/, "image-host upload handler should receive the task store so uploads can be directly ingested");
assert.match(server, /\/api\/image-host-uploads/, "server should expose /api/image-host-uploads");
assert.match(server, /req\.method\s*===\s*"POST"[\s\S]*handleImageHostUpload\(req,\s*res,\s*store\)/, "POST /api/image-host-uploads should call the direct-ingest image-host handler with store");
assert.match(server, /approved\/manual-uploads/, "direct image-host URLs should still use the approved/manual-uploads public prefix");
assert.match(server, /createDirectIngestTask\(req,\s*\{[\s\S]*uploadIds/s, "image-host upload should create a direct-ingest task from all uploaded local images");
assert.match(server, /store\.tasks\.unshift\(task\)/, "direct image-host upload should persist the direct-ingest task in the sample library task store");
assert.match(server, /writeApprovedImagesIndex\(store,\s*req\)/, "direct image-host upload should refresh approved-images/sample-library indexes");
assert.match(server, /notifyTaskRunCompleted\(task,[\s\S]*image_host_direct_ingest_completed/, "direct image-host upload should notify as a completed direct ingest flow");
assert.match(server, /imageHostUploadRecordFromCandidate/, "server should build image-host rows from approved sample candidates, not raw upload-only records");
assert.match(server, /review_result:\s*"不通过"[\s\S]*primary_label:[\s\S]*secondary_label:[\s\S]*tertiary_labels:/, "image-host record field order should match sample-library label-only export: review_result, primary_label, secondary_label, tertiary_labels");
assert.match(server, /reviewResult:\s*"不通过"[\s\S]*primaryLabel:[\s\S]*secondaryLabel:[\s\S]*tertiaryLabels:/, "image-host camelCase fields should be ordered: reviewResult, primaryLabel, secondaryLabel, tertiaryLabels");

assert.match(html, /id="imageHostFileInput"[^>]*type="file"[^>]*accept="image\/\*"[^>]*multiple/, "frontend image-host input should accept multiple local images");
assert.match(html, /本地图片转图床 URL[\s\S]*直接入库/, "frontend copy should state this flow converts local images to image-host URLs and directly ingests them");
assert.match(html, /id="imageHostPrimaryLabel"/, "frontend should include primary label input for image-host direct ingest");
assert.match(html, /id="imageHostSecondaryLabel"/, "frontend should include secondary label input for image-host direct ingest");
assert.match(html, /id="imageHostTertiaryLabels"/, "frontend should include tertiary labels input for image-host direct ingest");
assert.match(html, /审核结果[\s\S]*一级标签[\s\S]*二级标签[\s\S]*三级标签/, "image-host panel should present fields in sample-library order: 审核结果、一级标签、二级标签、三级标签");
assert.match(html, /id="imageHostUploadButton"/, "frontend should include an explicit direct-ingest upload button");
assert.match(html, /id="imageHostCopyAllButton"/, "frontend should include a copy-all button for multi-image URL batches");
assert.match(html, /id="imageHostUrlList"/, "frontend should include a result list for generated URLs");
assert.match(html, /多图|批量|多个图床 URL/, "frontend copy should clearly say multi-image image-host upload is supported");

assert.match(app, /imageHostFileInput:\s*document\.querySelector\("#imageHostFileInput"\)/, "app should bind imageHostFileInput");
assert.match(app, /imageHostPrimaryLabel:\s*document\.querySelector\("#imageHostPrimaryLabel"\)/, "app should bind imageHostPrimaryLabel");
assert.match(app, /imageHostSecondaryLabel:\s*document\.querySelector\("#imageHostSecondaryLabel"\)/, "app should bind imageHostSecondaryLabel");
assert.match(app, /imageHostTertiaryLabels:\s*document\.querySelector\("#imageHostTertiaryLabels"\)/, "app should bind imageHostTertiaryLabels");
assert.match(app, /imageHostCopyAllButton:\s*document\.querySelector\("#imageHostCopyAllButton"\)/, "app should bind the copy-all button");
assert.match(app, /function\s+imageHostLabelsFromInputs\s*\(/, "app should collect image-host label inputs");
assert.match(app, /formData\.append\("primaryLabel",\s*labels\.primaryLabel\)/, "uploadToImageHost should submit primaryLabel");
assert.match(app, /formData\.append\("secondaryLabel",\s*labels\.secondaryLabel\)/, "uploadToImageHost should submit secondaryLabel");
assert.match(app, /formData\.append\("tertiaryLabels",\s*JSON\.stringify\(labels\.tertiaryLabels\)\)/, "uploadToImageHost should submit tertiaryLabels as JSON");
assert.match(app, /async\s+function\s+uploadToImageHost\s*\(/, "app should implement uploadToImageHost");
assert.match(app, /const\s+files\s*=\s*\[\.\.\.\(els\.imageHostFileInput\?\.files/, "uploadToImageHost should read all selected local files, not only the first one");
assert.match(app, /files\.forEach\(\(file\)\s*=>\s*formData\.append\("files",\s*file\)\)/, "uploadToImageHost should append every selected file to multipart form data");
assert.match(app, /fetch\("\/api\/image-host-uploads"[\s\S]*method:\s*"POST"/, "uploadToImageHost should POST multipart files to /api/image-host-uploads");
assert.match(app, /state\.currentTask\s*=\s*payload\.task/, "image-host direct ingest should select/refresh the created sample-library task");
assert.match(app, /loadPoisonDataset\(\)/, "image-host direct ingest should refresh formal dataset exports");
assert.match(app, /function\s+renderImageHostUrls\s*\(/, "app should render generated image-host URLs");
assert.match(app, /审核结果：\$\{escapeHtml\(item\.reviewResult\s*\|\|\s*item\.review_result/, "rendered image-host rows should display review result first");
assert.match(app, /审核结果[\s\S]*一级：[\s\S]*二级：[\s\S]*三级：/, "rendered image-host rows should order fields as sample library: 审核结果、一级、二级、三级");
assert.match(app, /data-copy-image-host-url/, "rendered URLs should have a per-row copy button");
assert.match(app, /function\s+copyAllImageHostUrls\s*\(/, "app should implement copying all generated image-host URLs at once");
assert.match(app, /navigator\.clipboard\.writeText/, "frontend should copy generated URL(s) to clipboard");
assert.match(app, /imageHostUploadButton[\s\S]*addEventListener\("click"[\s\S]*uploadToImageHost/, "convert button should be wired in bindEvents");
assert.match(app, /imageHostCopyAllButton[\s\S]*addEventListener\("click"[\s\S]*copyAllImageHostUrls/, "copy-all button should be wired in bindEvents");

assert.match(server, /const\s+fields\s*=\s*multipartFieldParts\(body,\s*boundary\)/, "server should parse multipart text fields for image-host labels");
assert.match(server, /const\s+files\s*=\s*multipartFileParts\(body,\s*boundary\)\.filter\(isImageUploadPart\)/, "server should parse all multipart image parts");
assert.match(server, /for\s*\(const\s+file\s+of\s+files\)/, "server should handle every uploaded image part");
assert.match(server, /uploads:\s*published/, "API response should return every generated approved URL in uploads");

assert.match(html, /app\.js\?v=\d+/, "HTML should keep app.js cache query at the latest bumped version after image-host/direct-remix/module-tab frontend changes");
assert.match(html, /styles\.css\?v=\d+/, "HTML should keep styles.css cache query at the latest bumped version after layout/module-tab changes");

console.log("image host direct-ingest upload contract OK");
