import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";

const port = 48765;
const baseUrl = `http://127.0.0.1:${port}`;
const env = {
  ...process.env,
  PORT: String(port),
  ACCESS_TOKEN: "",
  PUBLIC_BASE_URL: baseUrl,
  PUBLIC_READ_BASE_URL: baseUrl,
  LLM_JUDGE_PROVIDER: "local-rules",
  STORAGE_PROVIDER: "local"
};

const child = spawn(process.execPath, ["server.js"], {
  cwd: new URL(".", import.meta.url).pathname,
  env,
  stdio: ["ignore", "pipe", "pipe"]
});

let logs = "";
child.stdout.on("data", (chunk) => { logs += chunk.toString(); });
child.stderr.on("data", (chunk) => { logs += chunk.toString(); });

async function waitForHealth() {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`server did not become healthy:\n${logs}`);
}

async function assertStatus(response, expected) {
  const text = await response.text();
  assert.equal(response.status, expected, text);
  return text ? JSON.parse(text) : {};
}

async function main() {
  try {
    await waitForHealth();

    const png1x1 = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
      "base64"
    );
    const form = new FormData();
    form.append("files", new Blob([png1x1], { type: "image/png" }), "direct-local.png");
    const uploadResponse = await fetch(`${baseUrl}/api/uploads`, { method: "POST", body: form });
    const uploadPayload = await assertStatus(uploadResponse, 201);
    const uploadId = uploadPayload.uploads?.[0]?.id;
    assert.ok(uploadId, "expected upload id");

    const ingestResponse = await fetch(`${baseUrl}/api/direct-ingest`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "直接入库测试",
        sampleType: "black",
        themePackage: "military-impersonation",
        primaryLabel: "涉政一级",
        secondaryLabel: "仿冒官方",
        tertiaryLabels: ["军队身份误导", "人工直收入库"],
        uploadIds: [uploadId],
        imageUrls: []
      })
    });

    const ingestPayload = await assertStatus(ingestResponse, 201);
    assert.equal(ingestPayload.ingestedCount, 1);
    assert.equal(ingestPayload.task?.status, "done");
    assert.equal(ingestPayload.task?.candidates?.[0]?.reviewStatus, "approved");
    assert.equal(ingestPayload.task?.candidates?.[0]?.themePackagePrimaryLabel, "涉政一级");
    assert.equal(ingestPayload.task?.candidates?.[0]?.themePackageSecondaryLabel, "仿冒官方");
    assert.ok(ingestPayload.task?.candidates?.[0]?.publicReadUrl, "expected public URL after direct ingest");

    const datasetResponse = await fetch(`${baseUrl}/api/poison-test-urls?format=json`);
    const dataset = await assertStatus(datasetResponse, 200);
    const directRecord = dataset.records?.find((record) => record.task_id === ingestPayload.task.id);
    assert.ok(directRecord, "expected direct-ingest record in poison dataset");
    assert.equal(directRecord.primary_label, "涉政一级");
    assert.equal(directRecord.secondary_label, "仿冒官方");
  } finally {
    child.kill("SIGTERM");
    await Promise.race([once(child, "exit"), new Promise((resolve) => setTimeout(resolve, 1000))]);
  }
}

main().catch((error) => {
  child.kill("SIGTERM");
  console.error(error);
  process.exit(1);
});
