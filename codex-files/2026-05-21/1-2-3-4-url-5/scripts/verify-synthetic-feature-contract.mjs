import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync("server.js", "utf8");
const app = readFileSync("public/app.js", "utf8");
const html = readFileSync("public/index.html", "utf8");

assert.match(server, /const\s+SYNTHETIC_FEATURE_TAG\s*=\s*"合成类"/, "server should define a stable synthetic feature tag");
assert.match(server, /const\s+SYNTHETIC_TYPE_OPTIONS[\s\S]*AI生成\/二创[\s\S]*截图\/凭证伪造[\s\S]*后期植入/, "server should keep synthetic type options lightweight");
assert.match(server, /function\s+normalizeSyntheticMetadata\s*\(/, "server should normalize synthetic metadata in one helper");
assert.match(server, /hasExplicitSynthetic[\s\S]*explicitSynthetic === false[\s\S]*syntheticType:\s*""/, "explicit isSynthetic:false should have priority over stale syntheticType/defaults");
assert.match(server, /function\s+applySyntheticMetadata\s*\(/, "server should apply/freeze synthetic metadata onto candidates");
assert.match(server, /feature_tags|is_synthetic|synthetic_type/, "full poison export should include synthetic feature fields");
assert.doesNotMatch(server.match(/const\s+POISON_LABEL_ONLY_FIELDS\s*=\s*\[[\s\S]*?\];/)?.[0] || "", /feature_tags|is_synthetic|synthetic_type/, "label-only supplier export should not include synthetic fields");
assert.match(server, /source:\s*"image_remix"[\s\S]*isSynthetic:\s*true[\s\S]*syntheticType:\s*"AI生成\/二创"/, "image remix candidates should default to synthetic AI/remix metadata");
assert.match(server, /createImageRemixTask[\s\S]*isSynthetic:\s*true[\s\S]*syntheticType:\s*"AI生成\/二创"/, "image remix task requirement should carry synthetic defaults");
assert.match(server, /directIngestLabels[\s\S]*normalizeSyntheticMetadata\(body/, "direct ingest should read manual synthetic metadata");
assert.match(server, /approvedImageRecords[\s\S]*featureTags[\s\S]*isSynthetic[\s\S]*syntheticType/, "approved image library records should expose synthetic metadata");
assert.match(server, /imageSampleMatchesFilters[\s\S]*syntheticType/, "unified sample API should support synthetic filtering");

assert.match(html, /id="imageHostIsSynthetic"/, "image-host/direct-ingest UI should have synthetic checkbox");
assert.match(html, /id="imageHostSyntheticType"[\s\S]*AI生成\/二创[\s\S]*截图\/凭证伪造[\s\S]*后期植入/, "image-host/direct-ingest UI should expose three synthetic types");
assert.match(html, /id="remixSyntheticType"[\s\S]*AI生成\/二创/, "remix UI should show AI/remix synthetic type");
assert.match(html, /id="sampleLibrarySyntheticFilter"/, "unified sample library should have synthetic feature filter");
assert.match(html, /id="sampleLibrarySyntheticTypeFilter"/, "unified sample library should have synthetic type filter");

assert.match(app, /imageHostIsSynthetic:\s*document\.querySelector\("#imageHostIsSynthetic"\)/, "frontend should bind image-host synthetic checkbox");
assert.match(app, /imageHostSyntheticType:\s*document\.querySelector\("#imageHostSyntheticType"\)/, "frontend should bind image-host synthetic type select");
assert.match(app, /remixSyntheticType:\s*document\.querySelector\("#remixSyntheticType"\)/, "frontend should bind remix synthetic type select");
assert.match(app, /sampleLibrarySyntheticFilter:\s*document\.querySelector\("#sampleLibrarySyntheticFilter"\)/, "frontend should bind synthetic sample filter");
assert.match(app, /sampleLibrarySyntheticTypeFilter:\s*document\.querySelector\("#sampleLibrarySyntheticTypeFilter"\)/, "frontend should bind synthetic type filter");
assert.match(app, /isSynthetic:\s*true[\s\S]*syntheticType:\s*String\(els\.remixSyntheticType/, "remix task creation should send synthetic metadata by default");
assert.match(app, /formData\.append\("isSynthetic"[\s\S]*formData\.append\("syntheticType"/, "image-host upload should submit synthetic metadata");
assert.match(app, /syntheticType:\s*isSynthetic \? String[\s\S]*:\s*""/, "sample label editors should submit an empty syntheticType when synthetic is unchecked");
assert.match(app, /nextSampleFeatureTagsForSynthetic/, "sample label editors should preserve non-synthetic feature tags when toggling synthetic state");
assert.match(app, /params\.set\("synthetic"[\s\S]*params\.set\("syntheticType"/, "unified sample query should include synthetic filters");
assert.match(app, /featureTags|isSynthetic|syntheticType|合成类/, "sample cards/search should render or search synthetic metadata");

console.log("OK synthetic feature first-version contract verified");
