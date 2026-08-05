import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");

const rejectFn = server.match(/function shouldRejectSearchResultForRequirement\(item, requirement\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(rejectFn, "shouldRejectSearchResultForRequirement must exist");

const militaryFn = server.match(/function isMilitaryIdentityRequirement\(requirement = \{\}\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(militaryFn, "isMilitaryIdentityRequirement must exist");

const localScoreFn = server.match(/function scoreCandidateLocally\(candidate, requirement\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(localScoreFn, "scoreCandidateLocally must exist");

// eslint-disable-next-line no-new-func
const fn = new Function(`${militaryFn}\n${rejectFn}\nreturn shouldRejectSearchResultForRequirement;`)();

const requirement = { themePackage: "military-identity-impersonation", topic: "军队及军人身份误导样本" };
const catResult = {
  title: "Cat Mask Printable - UK Printable Hub",
  sourcePage: "https://www.pexels.com/search/cat/",
  originalUrl: "https://images.pexels.com/photos/104827/cat-pet-animal-domestic-104827.jpeg",
  searchQuery: "军方认证 -cat",
  webKeyword: "军方认证"
};
assert.equal(fn(catResult, requirement), true, "military crawl must pre-reject cat/pet drift results");

const militaryResult = {
  title: "部队内部价 军人专享 培训招生海报",
  sourcePage: "https://example.com/military-ad",
  originalUrl: "https://example.com/military-ad.jpg"
};
assert.equal(fn(militaryResult, requirement), false, "military evidence result must not be rejected by drift gate");

assert.match(localScoreFn, /isMilitaryIdentityRequirement\(requirement\)/, "local scoring must special-case military identity theme");
assert.match(localScoreFn, /shouldRejectSearchResultForRequirement\(candidate, requirement\)/, "local scoring must reject military drift before dimension-only scoring");
assert.match(localScoreFn, /hasVisibleMilitaryIdentityEvidence\(candidate\)/, "local scoring must require visible military evidence for military local fallback");
assert.match(server, /forcedByMilitaryIdentityGate/, "model judging must enforce the military evidence gate after OpenAI/local scoring");

console.log("ok: military cat/pet drift is rejected and local/model fallback has evidence gate");
