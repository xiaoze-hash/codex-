# Image Harvester

Small Python CLI for downloading images you are allowed to access from:

- Telegram chats/channels available to your own Telegram account
- Reddit subreddit listings through OAuth
- Pixiv URLs through `gallery-dl`

The tool keeps a local manifest so repeated runs skip files it already saved.

## Setup

```bash
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
cp config.example.json config.json
```

Fill `config.json`, then set credentials in your shell:

```bash
export REDDIT_CLIENT_ID="..."
export REDDIT_CLIENT_SECRET="..."
export TG_API_ID="..."
export TG_API_HASH="..."
export MAKE_WEBHOOK_URL="https://hook.make.com/..."
```

For Telegram, create an app at `https://my.telegram.org` to get `api_id` and
`api_hash`. The first run will ask you to log in.

For Reddit, create an app in your Reddit preferences and use a unique,
descriptive `user_agent`.

For Pixiv, this project delegates to `gallery-dl`. Configure `pixiv.urls` and,
when needed, configure `gallery-dl` authentication/cookies according to its own
documentation. Use only content you have permission to download and keep.

## Make Integration

Enable the `make` block in `config.json` to send each newly downloaded image to
a Make Custom Webhook:

```json
{
  "make": {
    "enabled": true,
    "webhook_url_env": "MAKE_WEBHOOK_URL",
    "send_file": true,
    "file_field": "image",
    "payload_field": "payload"
  }
}
```

The webhook receives `multipart/form-data`:

- `image`: the binary image file
- `payload`: JSON string with source metadata
- Flat fields for easy mapping: `source`, `source_url`, `dedupe_key`,
  `filename`, `mime_type`, `sha256`, `local_path`

Recommended Make scenario:

1. Webhooks > Custom webhook
2. OCR / processing module using the incoming `image` file
3. ImgBB upload using the same `image` file
4. Notion > Search Objects / database query using `dedupe_key` or `sha256`
5. Filter where result count is `0`
6. Notion > Create a Database Item with OCR text, ImgBB URL, source, and hash

If your OCR provider only accepts an image URL, move ImgBB before OCR and feed
the ImgBB URL into the OCR step.

## Run

Run every enabled source:

```bash
python3 image_harvester.py --config config.json
```

Run one source:

```bash
python3 image_harvester.py --config config.json --source reddit
```

Preview without writing files:

```bash
python3 image_harvester.py --config config.json --source pixiv --dry-run
```

Downloads are written under `downloads/` by default.

## Notes

- Telegram protected messages are skipped by default.
- Reddit NSFW posts are skipped by default.
- Deleted Reddit user content can carry retention obligations; keep this for
  personal, compliant use and periodically clean local archives.
- Pixiv copyrights remain with creators; do not redistribute downloaded works
  unless you have permission.
