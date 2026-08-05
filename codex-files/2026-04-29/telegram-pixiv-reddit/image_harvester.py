#!/usr/bin/env python3
"""Download images from authorized Telegram chats, Reddit listings, and Pixiv URLs.

This tool intentionally uses platform APIs or explicit external tooling instead
of trying to bypass access controls. Configure credentials through environment
variables where possible; see config.example.json.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import hashlib
import html
import json
import mimetypes
import os
import re
import shlex
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any


APP_VERSION = "0.1.0"
DEFAULT_CONFIG = "config.json"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp"}


class ConfigError(RuntimeError):
    """Raised when required configuration is missing or invalid."""


class DownloadError(RuntimeError):
    """Raised when a download fails after the HTTP response is received."""


def load_json(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ConfigError(f"{path} must contain a JSON object")
    return data


def save_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=2, ensure_ascii=False, sort_keys=True)
        handle.write("\n")
    tmp.replace(path)


def get_nested(config: dict[str, Any], *keys: str, default: Any = None) -> Any:
    current: Any = config
    for key in keys:
        if not isinstance(current, dict) or key not in current:
            return default
        current = current[key]
    return current


def config_value(
    section: dict[str, Any],
    key: str,
    *,
    env_key: str | None = None,
    required: bool = False,
    label: str | None = None,
) -> str | None:
    if key in section and section[key] not in (None, ""):
        return str(section[key])
    if env_key is None:
        env_key = f"{key}_env"
    env_name = section.get(env_key)
    if env_name:
        value = os.environ.get(str(env_name))
        if value:
            return value
    if required:
        name = label or key
        raise ConfigError(f"Missing {name}; set '{key}' or environment variable named by '{env_key}'")
    return None


def as_bool(value: Any, default: bool = False) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "on"}
    return bool(value)


def slugify(value: Any, fallback: str = "item") -> str:
    text = str(value or "").strip().lower()
    text = re.sub(r"https?://", "", text)
    text = re.sub(r"[^a-z0-9._-]+", "-", text)
    text = text.strip(".-_")
    return text[:80] or fallback


def ensure_list(value: Any, label: str) -> list[Any]:
    if value is None:
        return []
    if not isinstance(value, list):
        raise ConfigError(f"{label} must be a list")
    return value


def output_root(config: dict[str, Any]) -> Path:
    out = Path(str(config.get("output_dir", "downloads"))).expanduser()
    return out.resolve()


def manifest_path(config: dict[str, Any]) -> Path:
    return output_root(config) / ".image_harvester_manifest.json"


def load_manifest(config: dict[str, Any]) -> dict[str, Any]:
    path = manifest_path(config)
    if not path.exists():
        return {"downloads": {}}
    data = load_json(path)
    downloads = data.setdefault("downloads", {})
    if not isinstance(downloads, dict):
        data["downloads"] = {}
    return data


def remember_download(
    manifest: dict[str, Any],
    key: str,
    path: Path,
    *,
    source: str,
    url: str | None = None,
    meta: dict[str, Any] | None = None,
    make_result: dict[str, Any] | None = None,
) -> None:
    record = {
        "path": str(path),
        "source": source,
        "url": url,
        "downloaded_at": int(time.time()),
        "meta": meta or {},
    }
    if make_result:
        record["make"] = make_result
    manifest.setdefault("downloads", {})[key] = record


def already_downloaded(config: dict[str, Any], manifest: dict[str, Any], key: str) -> bool:
    if not as_bool(config.get("skip_existing"), True):
        return False
    record = manifest.get("downloads", {}).get(key)
    if not isinstance(record, dict):
        return False
    path = record.get("path")
    return bool(path and Path(path).exists())


def allowed_extensions(config: dict[str, Any]) -> set[str]:
    configured = config.get("allowed_extensions", sorted(IMAGE_EXTENSIONS))
    return {str(ext).lower() if str(ext).startswith(".") else f".{str(ext).lower()}" for ext in configured}


def infer_extension(url: str, content_type: str | None, allowed: set[str]) -> str:
    parsed = urllib.parse.urlparse(url)
    suffix = Path(parsed.path).suffix.lower()
    if suffix in allowed:
        return ".jpg" if suffix == ".jpeg" else suffix
    if content_type:
        guessed = mimetypes.guess_extension(content_type.split(";", 1)[0].strip().lower())
        if guessed:
            guessed = ".jpg" if guessed == ".jpeg" else guessed
            if guessed in allowed:
                return guessed
    return ".jpg"


def is_probably_image_url(url: str, allowed: set[str]) -> bool:
    parsed = urllib.parse.urlparse(url)
    suffix = Path(parsed.path).suffix.lower()
    if suffix == ".jpeg":
        suffix = ".jpg"
    host = parsed.netloc.lower()
    return suffix in allowed or host.endswith(("i.redd.it", "preview.redd.it", "i.imgur.com"))


def request_json(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    data: dict[str, str] | None = None,
    timeout: float = 30,
) -> dict[str, Any]:
    body = None
    if data is not None:
        body = urllib.parse.urlencode(data).encode("utf-8")
    request = urllib.request.Request(url=url, data=body, headers=headers or {}, method=method)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        payload = response.read()
    decoded = payload.decode("utf-8")
    result = json.loads(decoded)
    if not isinstance(result, dict):
        raise DownloadError(f"Expected JSON object from {url}")
    return result


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while True:
            chunk = handle.read(1024 * 1024)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def file_mime_type(path: Path) -> str:
    guessed, _ = mimetypes.guess_type(path.name)
    return guessed or "application/octet-stream"


def encode_multipart(
    fields: dict[str, str],
    files: list[tuple[str, Path, str]],
) -> tuple[bytes, str]:
    boundary = f"----image-harvester-{hashlib.sha1(os.urandom(16)).hexdigest()}"
    chunks: list[bytes] = []
    for name, value in fields.items():
        chunks.append(f"--{boundary}\r\n".encode("utf-8"))
        chunks.append(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode("utf-8"))
        chunks.append(value.encode("utf-8"))
        chunks.append(b"\r\n")
    for field_name, path, content_type in files:
        chunks.append(f"--{boundary}\r\n".encode("utf-8"))
        chunks.append(
            (
                f'Content-Disposition: form-data; name="{field_name}"; '
                f'filename="{path.name}"\r\n'
                f"Content-Type: {content_type}\r\n\r\n"
            ).encode("utf-8")
        )
        chunks.append(path.read_bytes())
        chunks.append(b"\r\n")
    chunks.append(f"--{boundary}--\r\n".encode("utf-8"))
    return b"".join(chunks), f"multipart/form-data; boundary={boundary}"


def make_enabled(config: dict[str, Any]) -> bool:
    section = get_nested(config, "make", default={})
    return isinstance(section, dict) and as_bool(section.get("enabled"))


def notify_make(
    config: dict[str, Any],
    path: Path,
    *,
    source: str,
    dedupe_key: str,
    url: str | None = None,
    meta: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    section = get_nested(config, "make", default={})
    if not isinstance(section, dict) or not as_bool(section.get("enabled")):
        return None

    webhook_url = config_value(section, "webhook_url", required=True, label="make.webhook_url")
    assert webhook_url is not None
    send_file = as_bool(section.get("send_file"), True)
    required = as_bool(section.get("required"), True)
    max_file_mb = float(section.get("max_file_mb") or 25)
    size_bytes = path.stat().st_size
    mime_type = file_mime_type(path)
    if send_file and size_bytes > int(max_file_mb * 1024 * 1024):
        message = f"{path} is larger than make.max_file_mb ({max_file_mb:g} MB)"
        if required:
            raise DownloadError(message)
        print(f"[make] skipped {message}", file=sys.stderr)
        return {"status": "skipped", "error": message, "sent_at": int(time.time())}

    payload = {
        "source": source,
        "source_url": url,
        "dedupe_key": dedupe_key,
        "local_path": str(path),
        "filename": path.name,
        "mime_type": mime_type,
        "size_bytes": size_bytes,
        "sha256": file_sha256(path),
        "downloaded_at": int(time.time()),
        "app_version": APP_VERSION,
        "meta": meta or {},
    }
    payload_json = json.dumps(payload, ensure_ascii=False, sort_keys=True)
    payload_field = str(section.get("payload_field") or "payload")
    fields = {
        payload_field: payload_json,
        "source": source,
        "source_url": url or "",
        "dedupe_key": dedupe_key,
        "filename": path.name,
        "mime_type": mime_type,
        "sha256": payload["sha256"],
        "local_path": str(path),
    }
    headers = {"User-Agent": f"image-harvester/{APP_VERSION}"}
    extra_headers = section.get("headers") or {}
    if isinstance(extra_headers, dict):
        headers.update({str(key): str(value) for key, value in extra_headers.items()})

    if send_file:
        file_field = str(section.get("file_field") or "image")
        body, content_type = encode_multipart(fields, [(file_field, path, mime_type)])
        headers["Content-Type"] = content_type
    else:
        body = payload_json.encode("utf-8")
        headers["Content-Type"] = "application/json"

    try:
        request = urllib.request.Request(str(webhook_url), data=body, headers=headers, method="POST")
        with urllib.request.urlopen(request, timeout=float(section.get("timeout_seconds") or 30)) as response:
            response_body = response.read(1000).decode("utf-8", errors="replace")
            result = {
                "status": response.status,
                "sent_at": int(time.time()),
                "response": response_body,
            }
            print(f"[make] sent {path.name} ({response.status})")
            return result
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        message = f"Make webhook failed for {path}: {exc}"
        if required:
            raise DownloadError(message) from exc
        print(f"[make] {message}", file=sys.stderr)
        return {"status": "failed", "error": str(exc), "sent_at": int(time.time())}


def collect_image_files(root: Path, allowed: set[str]) -> set[Path]:
    if not root.exists():
        return set()
    files: set[Path] = set()
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        suffix = path.suffix.lower()
        suffix = ".jpg" if suffix == ".jpeg" else suffix
        if suffix in allowed and not path.name.endswith(".part"):
            files.add(path.resolve())
    return files


def download_image(
    url: str,
    destination: Path,
    *,
    headers: dict[str, str] | None,
    allowed: set[str],
    dry_run: bool,
) -> Path | None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    if dry_run:
        print(f"[dry-run] would download {url} -> {destination}")
        return None

    request = urllib.request.Request(url=url, headers=headers or {})
    with urllib.request.urlopen(request, timeout=60) as response:
        content_type = response.headers.get("content-type", "")
        if content_type and not content_type.lower().startswith("image/"):
            raise DownloadError(f"URL did not return an image content-type: {content_type}")
        extension = infer_extension(url, content_type, allowed)
        final_path = destination.with_suffix(extension)
        tmp_path = final_path.with_suffix(final_path.suffix + ".part")
        digest = hashlib.sha256()
        with tmp_path.open("wb") as handle:
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                digest.update(chunk)
                handle.write(chunk)
        if tmp_path.stat().st_size == 0:
            tmp_path.unlink(missing_ok=True)
            raise DownloadError("Downloaded file is empty")
        tmp_path.replace(final_path)
        return final_path


def retry_sleep(attempt: int) -> None:
    time.sleep(min(2**attempt, 30))


def reddit_access_token(section: dict[str, Any]) -> str:
    client_id = config_value(section, "client_id", required=True, label="reddit client_id")
    client_secret = config_value(section, "client_secret", required=True, label="reddit client_secret")
    user_agent = str(section.get("user_agent") or "").strip()
    if not user_agent:
        raise ConfigError("reddit.user_agent is required")

    auth_bytes = f"{client_id}:{client_secret}".encode("utf-8")
    auth = base64.b64encode(auth_bytes).decode("ascii")
    headers = {
        "Authorization": f"Basic {auth}",
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": user_agent,
    }
    data = {"grant_type": "client_credentials"}
    token = request_json(
        "https://www.reddit.com/api/v1/access_token",
        method="POST",
        headers=headers,
        data=data,
    )
    access_token = token.get("access_token")
    if not access_token:
        raise DownloadError(f"Reddit token response did not include access_token: {token}")
    return str(access_token)


def reddit_listing_url(subreddit: str, sort: str, time_filter: str | None, limit: int, after: str | None) -> str:
    subreddit = urllib.parse.quote(subreddit.strip().lstrip("r/"))
    sort = sort if sort in {"hot", "new", "rising", "top", "controversial"} else "hot"
    path = f"https://oauth.reddit.com/r/{subreddit}/{sort}"
    params: dict[str, str] = {"raw_json": "1", "limit": str(min(limit, 100))}
    if sort in {"top", "controversial"} and time_filter:
        params["t"] = str(time_filter)
    if after:
        params["after"] = after
    return f"{path}?{urllib.parse.urlencode(params)}"


def extract_reddit_images(post: dict[str, Any], allowed: set[str]) -> list[tuple[str, str]]:
    images: list[tuple[str, str]] = []
    seen: set[str] = set()

    def add(url: Any, suffix: str) -> None:
        if not isinstance(url, str) or not url:
            return
        clean = html.unescape(url)
        if clean in seen:
            return
        if is_probably_image_url(clean, allowed):
            seen.add(clean)
            images.append((clean, suffix))

    gallery_data = post.get("gallery_data")
    metadata = post.get("media_metadata")
    if isinstance(gallery_data, dict) and isinstance(metadata, dict):
        for index, item in enumerate(gallery_data.get("items") or [], start=1):
            if not isinstance(item, dict):
                continue
            media_id = item.get("media_id")
            media = metadata.get(media_id)
            if not isinstance(media, dict):
                continue
            source = media.get("s")
            if isinstance(source, dict):
                add(source.get("u") or source.get("gif"), f"gallery-{index:03d}")

    if isinstance(metadata, dict):
        for index, media in enumerate(metadata.values(), start=1):
            if not isinstance(media, dict):
                continue
            source = media.get("s")
            if isinstance(source, dict):
                add(source.get("u") or source.get("gif"), f"metadata-{index:03d}")

    add(post.get("url_overridden_by_dest") or post.get("url"), "image")

    preview = post.get("preview")
    if isinstance(preview, dict):
        for index, image in enumerate(preview.get("images") or [], start=1):
            if not isinstance(image, dict):
                continue
            source = image.get("source")
            if isinstance(source, dict):
                add(source.get("url"), f"preview-{index:03d}")

    return images


def run_reddit(config: dict[str, Any], manifest: dict[str, Any], *, dry_run: bool, force: bool = False) -> int:
    section = get_nested(config, "reddit", default={})
    if not isinstance(section, dict) or (not force and not as_bool(section.get("enabled"))):
        return 0

    subreddits = [str(item).strip().lstrip("r/") for item in ensure_list(section.get("subreddits"), "reddit.subreddits")]
    subreddits = [item for item in subreddits if item]
    if not subreddits:
        raise ConfigError("reddit.subreddits must contain at least one subreddit")

    user_agent = str(section.get("user_agent") or "").strip()
    token = reddit_access_token(section)
    headers = {
        "Authorization": f"bearer {token}",
        "User-Agent": user_agent,
    }
    allowed = allowed_extensions(config)
    total = 0
    sort = str(section.get("sort") or "hot").lower()
    time_filter = str(section.get("time_filter") or "day").lower()
    limit_per_subreddit = int(section.get("limit_per_subreddit") or 25)
    include_over_18 = as_bool(section.get("include_over_18"), False)
    delay = float(config.get("request_delay_seconds") or 1.0)

    for subreddit in subreddits:
        print(f"[reddit] scanning r/{subreddit}")
        remaining = limit_per_subreddit
        after: str | None = None
        count = 0
        while remaining > 0:
            url = reddit_listing_url(subreddit, sort, time_filter, remaining, after)
            listing = request_json(url, headers=headers)
            data = listing.get("data")
            if not isinstance(data, dict):
                break
            children = data.get("children") or []
            if not isinstance(children, list) or not children:
                break
            for child in children:
                if remaining <= 0:
                    break
                if not isinstance(child, dict) or not isinstance(child.get("data"), dict):
                    continue
                post = child["data"]
                remaining -= 1
                count += 1
                if post.get("over_18") and not include_over_18:
                    continue
                post_id = str(post.get("id") or child.get("kind") or count)
                title_slug = slugify(post.get("title"), post_id)
                images = extract_reddit_images(post, allowed)
                for index, (image_url, suffix) in enumerate(images, start=1):
                    key = f"reddit:{subreddit}:{post_id}:{image_url}"
                    if already_downloaded(config, manifest, key):
                        continue
                    filename = f"{post_id}-{index:03d}-{suffix}-{title_slug}"
                    dest = output_root(config) / "reddit" / slugify(subreddit) / filename
                    try:
                        saved = download_image(image_url, dest, headers=headers, allowed=allowed, dry_run=dry_run)
                    except (urllib.error.URLError, TimeoutError, DownloadError) as exc:
                        print(f"[reddit] failed {image_url}: {exc}", file=sys.stderr)
                        continue
                    if saved:
                        meta = {"subreddit": subreddit, "post_id": post_id, "title": post.get("title")}
                        make_result = notify_make(
                            config,
                            saved,
                            source="reddit",
                            dedupe_key=key,
                            url=image_url,
                            meta=meta,
                        )
                        remember_download(
                            manifest,
                            key,
                            saved,
                            source="reddit",
                            url=image_url,
                            meta=meta,
                            make_result=make_result,
                        )
                        total += 1
                        print(f"[reddit] saved {saved}")
                if delay:
                    time.sleep(delay)
            after = data.get("after")
            if not after:
                break
    return total


async def run_telegram(
    config: dict[str, Any],
    manifest: dict[str, Any],
    *,
    dry_run: bool,
    force: bool = False,
) -> int:
    section = get_nested(config, "telegram", default={})
    if not isinstance(section, dict) or (not force and not as_bool(section.get("enabled"))):
        return 0

    try:
        from telethon import TelegramClient
        from telethon.tl.types import MessageMediaPhoto
    except ImportError as exc:
        raise ConfigError("Install Telethon first: python3 -m pip install -r requirements.txt") from exc

    api_id_raw = config_value(section, "api_id", required=True, label="telegram api_id")
    api_hash = config_value(section, "api_hash", required=True, label="telegram api_hash")
    assert api_id_raw is not None and api_hash is not None
    api_id = int(api_id_raw)
    session_name = str(section.get("session_name") or "telegram_image_harvester")
    chats = [str(item).strip() for item in ensure_list(section.get("chats"), "telegram.chats")]
    chats = [item for item in chats if item]
    if not chats:
        raise ConfigError("telegram.chats must contain at least one chat/channel")
    limit_per_chat = int(section.get("limit_per_chat") or 100)
    skip_protected = as_bool(section.get("skip_protected"), True)
    total = 0

    client = TelegramClient(session_name, api_id, api_hash)
    async with client:
        for chat in chats:
            print(f"[telegram] scanning {chat}")
            directory = output_root(config) / "telegram" / slugify(chat)
            if not dry_run:
                directory.mkdir(parents=True, exist_ok=True)
            async for message in client.iter_messages(chat, limit=limit_per_chat):
                if skip_protected and getattr(message, "noforwards", False):
                    continue
                media = getattr(message, "media", None)
                document = getattr(message, "document", None)
                mime_type = getattr(document, "mime_type", "") if document else ""
                is_photo = isinstance(media, MessageMediaPhoto) or bool(getattr(message, "photo", None))
                is_image_document = bool(mime_type and str(mime_type).startswith("image/"))
                if not (is_photo or is_image_document):
                    continue
                key = f"telegram:{chat}:{message.id}"
                if already_downloaded(config, manifest, key):
                    continue
                if dry_run:
                    print(f"[dry-run] would download Telegram message {message.id} from {chat}")
                    continue
                try:
                    saved_raw = await client.download_media(message, file=directory)
                except Exception as exc:  # Telethon raises multiple RPC/download-specific errors.
                    print(f"[telegram] failed message {message.id} in {chat}: {exc}", file=sys.stderr)
                    continue
                if not saved_raw:
                    continue
                saved = Path(saved_raw).resolve()
                meta = {"chat": chat, "message_id": message.id}
                make_result = notify_make(
                    config,
                    saved,
                    source="telegram",
                    dedupe_key=key,
                    meta=meta,
                )
                remember_download(
                    manifest,
                    key,
                    saved,
                    source="telegram",
                    meta=meta,
                    make_result=make_result,
                )
                total += 1
                print(f"[telegram] saved {saved}")
    return total


def run_pixiv(config: dict[str, Any], manifest: dict[str, Any], *, dry_run: bool, force: bool = False) -> int:
    section = get_nested(config, "pixiv", default={})
    if not isinstance(section, dict) or (not force and not as_bool(section.get("enabled"))):
        return 0
    mode = str(section.get("mode") or "gallery-dl")
    if mode != "gallery-dl":
        raise ConfigError("pixiv.mode currently supports only 'gallery-dl'")

    urls = [str(item).strip() for item in ensure_list(section.get("urls"), "pixiv.urls")]
    urls = [url for url in urls if url]
    if not urls:
        raise ConfigError("pixiv.urls must contain at least one Pixiv URL")

    binary = str(section.get("gallery_dl_binary") or "gallery-dl")
    dest = output_root(config) / "pixiv"
    archive = dest / ".gallery-dl-archive.sqlite3"
    resolved = shutil.which(binary) or binary
    cmd = [
        resolved,
        "-d",
        str(dest),
        "--download-archive",
        str(archive),
    ]
    if as_bool(section.get("write_metadata"), True):
        cmd.append("--write-metadata")
    cookies = str(section.get("cookies_file") or "").strip()
    if cookies:
        cmd.extend(["--cookies", cookies])
    sleep_request = section.get("sleep_request_seconds")
    if sleep_request not in (None, ""):
        cmd.extend(["--sleep-request", str(sleep_request)])
    extra_args = ensure_list(section.get("extra_args"), "pixiv.extra_args")
    cmd.extend(str(item) for item in extra_args)
    cmd.extend(urls)

    if dry_run:
        print(f"[dry-run] would run: {shlex.join(cmd)}")
        return 0
    if not shutil.which(binary):
        raise ConfigError("gallery-dl is not installed or not on PATH. Install it with: python3 -m pip install gallery-dl")
    dest.mkdir(parents=True, exist_ok=True)
    allowed = allowed_extensions(config)
    before_files = collect_image_files(dest, allowed)
    print(f"[pixiv] running gallery-dl for {len(urls)} URL(s)")
    result = subprocess.run(cmd, check=False)
    if result.returncode != 0:
        raise DownloadError(f"gallery-dl exited with code {result.returncode}")
    after_files = collect_image_files(dest, allowed)
    total = 0
    for saved in sorted(after_files - before_files):
        try:
            relative = saved.relative_to(dest)
        except ValueError:
            relative = saved.name
        key = f"pixiv:{relative}"
        if already_downloaded(config, manifest, key):
            continue
        meta = {"pixiv_urls": urls}
        make_result = notify_make(
            config,
            saved,
            source="pixiv",
            dedupe_key=key,
            url=" ".join(urls),
            meta=meta,
        )
        remember_download(
            manifest,
            key,
            saved,
            source="pixiv",
            url=" ".join(urls),
            meta=meta,
            make_result=make_result,
        )
        total += 1
        print(f"[pixiv] saved {saved}")
    return total


def enabled_sources(config: dict[str, Any]) -> list[str]:
    sources: list[str] = []
    for name in ("reddit", "telegram", "pixiv"):
        section = get_nested(config, name, default={})
        if isinstance(section, dict) and as_bool(section.get("enabled")):
            sources.append(name)
    return sources


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Download authorized images from Telegram, Reddit, and Pixiv.")
    parser.add_argument("--config", default=DEFAULT_CONFIG, help=f"Path to config JSON. Default: {DEFAULT_CONFIG}")
    parser.add_argument(
        "--source",
        action="append",
        choices=("telegram", "reddit", "pixiv"),
        help="Source to run. Can be repeated. Defaults to enabled sources in config.",
    )
    parser.add_argument("--dry-run", action="store_true", help="Fetch listings where needed but do not save files.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    config_path = Path(args.config).expanduser()
    if not config_path.exists():
        print(f"Config file not found: {config_path}", file=sys.stderr)
        print("Copy config.example.json to config.json and fill in your sources.", file=sys.stderr)
        return 2
    config = load_json(config_path)
    selected = args.source or enabled_sources(config)
    force_selected = bool(args.source)
    if not selected:
        print("No sources selected or enabled.", file=sys.stderr)
        return 2

    manifest = load_manifest(config)
    total = 0
    try:
        if "reddit" in selected:
            total += run_reddit(config, manifest, dry_run=args.dry_run, force=force_selected)
            if not args.dry_run:
                save_json(manifest_path(config), manifest)
        if "telegram" in selected:
            total += asyncio.run(run_telegram(config, manifest, dry_run=args.dry_run, force=force_selected))
            if not args.dry_run:
                save_json(manifest_path(config), manifest)
        if "pixiv" in selected:
            total += run_pixiv(config, manifest, dry_run=args.dry_run, force=force_selected)
            if not args.dry_run:
                save_json(manifest_path(config), manifest)
    except (ConfigError, DownloadError, urllib.error.URLError, TimeoutError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    print(f"Done. Saved {total} file(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
