#!/usr/bin/env node
import { createConnection } from "node:net";
import { restoreSnapshot } from "./lib/ops-resilience.mjs";
const argv = process.argv.slice(2); const id = argv[0]; const apply = argv.includes("--apply");
const confirmIndex = argv.indexOf("--confirm"); const confirm = confirmIndex >= 0 ? argv[confirmIndex + 1] || "" : "";
const dataDir = process.env.DATA_DIR; const backupDir = process.env.BACKUP_DIR; const port = Number(process.env.PORT || 8787);
if (!dataDir || !backupDir || !id) { console.error("usage: DATA_DIR=... BACKUP_DIR=... node scripts/ops-restore.mjs <snapshot-id> [--apply --confirm \"RESTORE <id> TO <canonicalDataDir>\"]"); process.exit(2); }
function portOpen() { return new Promise((resolve) => { const socket = createConnection({ host: "127.0.0.1", port }); const done = (value) => { socket.destroy(); resolve(value); }; socket.setTimeout(250); socket.once("connect", () => done(true)); socket.once("timeout", () => done(false)); socket.once("error", () => done(false)); }); }
try {
  if (apply && await portOpen()) throw new Error(`restore apply refused: service port ${port} is running`);
  console.log(JSON.stringify(await restoreSnapshot({ dataDir, backupDir, id, apply, confirm })));
} catch (error) { console.error(error.message); process.exit(1); }
