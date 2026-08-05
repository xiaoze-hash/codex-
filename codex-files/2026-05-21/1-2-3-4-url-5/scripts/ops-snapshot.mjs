#!/usr/bin/env node
import { createConnection } from "node:net";
import { createSnapshot } from "./lib/ops-resilience.mjs";
const args = new Set(process.argv.slice(2));
const dataDir = process.env.DATA_DIR;
const backupDir = process.env.BACKUP_DIR;
const port = Number(process.env.PORT || 8787);
if (!dataDir || !backupDir) { console.error("DATA_DIR and BACKUP_DIR are required"); process.exit(2); }
function portOpen() { return new Promise((resolve) => { const socket = createConnection({ host: "127.0.0.1", port }); const done = (value) => { socket.destroy(); resolve(value); }; socket.setTimeout(250); socket.once("connect", () => done(true)); socket.once("timeout", () => done(false)); socket.once("error", () => done(false)); }); }
try {
  if (await portOpen()) throw new Error(`snapshot refused: service port ${port} is running; stop service and use a maintenance window`);
  const result = await createSnapshot({ dataDir, backupDir, full: args.has("--full"), reason: "cli" });
  console.log(JSON.stringify(result));
} catch (error) { console.error(error.message); process.exit(1); }
