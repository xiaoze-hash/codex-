#!/usr/bin/env node
import { retention } from "./lib/ops-resilience.mjs";
const argv = process.argv.slice(2); const index = argv.indexOf("--keep"); const keep = index >= 0 ? argv[index + 1] : 7;
if (!process.env.BACKUP_DIR) { console.error("BACKUP_DIR is required"); process.exit(2); }
try { console.log(JSON.stringify(await retention({ backupDir: process.env.BACKUP_DIR, keep, apply: argv.includes("--apply") }))); }
catch (error) { console.error(error.message); process.exit(1); }
