# Codex Migration Checklist

Generated on 2026-08-05.

## Snapshot

- Saved Codex projects returned by `list_projects`: none.
- Recent Codex tasks scanned: 15.
- Git repositories found under `/Users/caochenghua/Documents/Codex`: 2.
- Most task directories are projectless Codex outputs, screenshots, reports, or small scripts rather than saved Codex projects.

## Git Repositories

### `/Users/caochenghua/Documents/Codex/2026-05-21/1-2-3-4-url-5`

- Branch: `main`
- Last commit: `4b389f8 Add Cloudflare R2 image storage`
- Size: `1.4G`
- Remote: none configured
- Working tree: 173 changed or untracked entries
- Root files include: `.env`, `.env.example`, `.gitignore`, `README.md`, `package.json`, `package-lock.json`, `server.js`
- Sensitive local file found: `.env`
- Git tracking check: `.env` is not tracked; `.env.example` is tracked
- Migration priority: high
- Recommendation: sanitize secrets, review/commit or bundle the working tree, then hand off with setup and verification notes.

### `/Users/caochenghua/Documents/Codex/2026-06-12/img-bbetbw-com`

- Branch: `main`
- Last commit: `40329ec Initial repository setup`
- Size: `152K`
- Remote: none configured
- Working tree: clean
- Root files include: `.env.example`, `.gitignore`, `README.md`, `SECURITY.md`
- Migration priority: easy
- Recommendation: ready to move first; either create a remote repo or include it in a sanitized local transfer bundle.

## Non-Git Directories Worth Preserving

### `/Users/caochenghua/Documents/Codex/2026-07-15/files-mentioned-by-the-user-codex`

- Size: `2.6G`
- Contents: PowerPoint outputs and inspection files.
- Recommendation: archive or transfer as deliverables, not as an active code project.

### `/Users/caochenghua/Documents/Codex/2026-07-24/notion-ai-1-2-3-id`

- Size: `25M`
- Contents: PDF reports, Excel workbooks, CSV/JSON dry-run outputs, feasibility audit.
- Recommendation: preserve as project documentation and sample deliverables for the next agent.

### `/Users/caochenghua/Documents/Codex/2026-07-08/https-redbull-bbetbw-com-ui`

- Size: `10M`
- Contents: UI screenshots and design review artifacts.
- Recommendation: preserve as reference material.

### `/Users/caochenghua/Documents/Codex/2026-07-07/ps`

- Size: `796K`
- Contents: generated ZIP tools.
- Recommendation: preserve only if these ZIPs are still useful.

### `/Users/caochenghua/Documents/Codex/2026-06-05/new-chat-3`

- Size: `44K`
- Contents: `server.py`, `index.html`.
- Recommendation: small enough to include in a general transfer bundle.

### `/Users/caochenghua/Documents/Codex/2026-04-29/telegram-pixiv-reddit`

- Size: `39M`
- Contents: Python script project with `README.md`, `requirements.txt`, `image_harvester.py`, `.venv`, and config files.
- Sensitive local file found: `config.json`
- Recommendation: migrate code, but exclude `.venv`, caches, and `config.json`; provide `config.example.json` instead.

## Empty Or Low-Value Task Directories

- `/Users/caochenghua/Documents/Codex/2026-08-05/new-chat`
- `/Users/caochenghua/Documents/Codex/2026-07-10/files-mentioned-by-the-user-codex`
- `/Users/caochenghua/Documents/Codex/2026-07-29/new-chat`
- `/Users/caochenghua/Documents/Codex/2026-07-14/files-mentioned-by-the-user-codex`
- `/Users/caochenghua/Documents/Codex/2026-06-29/background-process-proc-fbfab48137c7-finished-with`
- `/Users/caochenghua/Documents/Codex/2026-06-16/new-chat`
- `/Users/caochenghua/Documents/Codex/2026-05-14/hermes`

## Recommended Next Move

1. Pick the destination:
   - Another Codex/local agent: use Codex task handoff one task at a time.
   - Claude Code, Cursor, or another external agent: create a sanitized transfer bundle plus handoff notes.
   - GitHub/GitLab/private Git server: create remotes, commit safe changes, push repos, then share repo URLs with the target agent.

2. Move the clean repo first:
   - `/Users/caochenghua/Documents/Codex/2026-06-12/img-bbetbw-com`

3. Prepare the large active repo carefully:
   - `/Users/caochenghua/Documents/Codex/2026-05-21/1-2-3-4-url-5`
   - Do not include `.env`.
   - Decide whether the 173 changed/untracked entries should become commits, be split into smaller commits, or be transferred as a working-tree bundle.

4. Preserve deliverables separately:
   - Reports, PPTs, screenshots, ZIPs, and sample outputs should go into an archive/reference bundle, separate from active code.

5. For sensitive files, transfer only templates:
   - Use `.env.example` instead of `.env`.
   - Use `config.example.json` instead of `config.json`.

## Suggested Handoff Note Template

For each active project, give the target agent:

- Goal: what the project is supposed to do.
- Current status: what works and what is unfinished.
- Setup: install command, runtime version, environment variables needed.
- Run command: how to start the app or script.
- Test command: how to verify changes.
- Secrets: which variables/config values must be provided separately.
- Known risks: large files, generated outputs, external services, API dependencies.

