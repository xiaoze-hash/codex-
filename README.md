# Codex GitHub Archive

This repository is a sanitized archive of local Codex task outputs and code artifacts prepared on 2026-08-05.

## What Is Included

- Code and scripts from Codex task directories.
- Markdown, JSON, CSV, HTML, CSS, Python, JavaScript, and shell files.
- Deliverables requested for preservation:
  - PowerPoint files
  - PDF reports
  - Excel workbooks
  - screenshots and images
  - ZIP packages

The original Codex directory structure is preserved under `codex-files/`.

## What Was Excluded

- `.env`
- `config.json`
- `.venv/`
- `node_modules/`
- `__pycache__/`
- `logs/`
- `.git/`
- `*.inspect.ndjson`

These exclusions are intentional to avoid committing secrets, local dependencies, runtime logs, and very large inspection artifacts.

## Important Source Paths

- `codex-files/2026-05-21/1-2-3-4-url-5`
  - Main active project snapshot.
  - Original repository had many uncommitted or untracked files.
  - Original local `.env` was not copied.

- `codex-files/2026-06-12/img-bbetbw-com`
  - Clean small Git project snapshot.

- `codex-files/2026-07-15/files-mentioned-by-the-user-codex`
  - Large collection of PowerPoint, report, media test, and QA outputs.

- `codex-files/2026-07-24/notion-ai-1-2-3-id`
  - Notion automation planning outputs, Excel workbooks, PDFs, CSV/JSON artifacts.

- `codex-files/2026-07-08/https-redbull-bbetbw-com-ui`
  - UI screenshots and design reference images.

- `codex-files/2026-04-29/telegram-pixiv-reddit`
  - Python script project snapshot. Local `config.json` was not copied.

## Suggested GitHub Use

Create a private GitHub repository first. This archive contains internal project work and generated deliverables.

After creating the empty repository, push with:

```bash
git remote add origin <github-repo-url>
git branch -M main
git push -u origin main
```

If GitHub rejects the push due to repository size or future large files, install Git LFS and move binary deliverables to LFS.

