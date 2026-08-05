#!/usr/bin/env python3
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, urlparse
from urllib.request import Request, urlopen
import json
import subprocess
import time


PORT = 8793
CACHE_SECONDS = 15
ROOT = Path(__file__).resolve().parent
YAHOO_HOST = "https://query2.finance.yahoo.com"
USER_AGENT = "Mozilla/5.0"

MARKETS = [
    {"region": "美洲", "symbol": "^GSPC", "name": "美国 标普 500", "short": "美国"},
    {"region": "东亚", "symbol": "^KS11", "name": "韩国 KOSPI", "short": "韩国"},
    {"region": "东亚", "symbol": "^N225", "name": "日本 日经 225", "short": "日本"},
    {"region": "东亚", "symbol": "000001.SS", "name": "中国 上证指数", "short": "中国"},
    {"region": "东亚", "symbol": "^HSI", "name": "中国香港 恒生指数", "short": "中国香港"},
    {"region": "东南亚", "symbol": "^VNINDEX.VN", "name": "越南 VN-Index", "short": "越南"},
    {"region": "东亚", "symbol": "^TWII", "name": "台湾 加权指数", "short": "台湾"},
    {"region": "美洲", "symbol": "^BVSP", "name": "巴西 Ibovespa", "short": "巴西"},
]

_cache = {"expires": 0, "payload": None}


def _number(value):
    return value if isinstance(value, (int, float)) and value == value else None


def yahoo_request(url):
    curl = subprocess.run(
        [
            "curl",
            "-sS",
            "--compressed",
            "--max-time",
            "12",
            "-A",
            USER_AGENT,
            "-H",
            "Accept: application/json",
            "-H",
            "Accept-Language: en-US,en;q=0.9",
            url,
        ],
        capture_output=True,
        text=True,
        timeout=15,
        check=False,
    )
    if curl.returncode == 0 and curl.stdout.lstrip().startswith("{"):
        return json.loads(curl.stdout)

    request = Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json",
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    with urlopen(request, timeout=12) as response:
        return json.loads(response.read().decode("utf-8"))


def market_from_response(market, response):
    meta = response.get("meta", {})
    quote_block = (response.get("indicators", {}).get("quote") or [{}])[0]
    timestamps = response.get("timestamp") or []
    closes = quote_block.get("close") or []
    points = []

    for stamp, close in zip(timestamps, closes):
        close = _number(close)
        if close is not None:
            points.append([stamp, round(close, 4)])

    last = points[-1][1] if points else _number(meta.get("regularMarketPrice"))
    previous = (
        _number(meta.get("chartPreviousClose"))
        or _number(meta.get("previousClose"))
        or (points[0][1] if points else None)
    )

    change = None
    change_percent = None
    if last is not None and previous not in (None, 0):
        change = last - previous
        change_percent = (change / previous) * 100

    return {
        **market,
        "currency": meta.get("currency"),
        "exchange": meta.get("fullExchangeName") or meta.get("exchangeName"),
        "timezone": meta.get("exchangeTimezoneName") or meta.get("timezone"),
        "marketTime": meta.get("regularMarketTime"),
        "price": last,
        "previousClose": previous,
        "change": change,
        "changePercent": change_percent,
        "dayHigh": _number(meta.get("regularMarketDayHigh")),
        "dayLow": _number(meta.get("regularMarketDayLow")),
        "points": points,
        "status": "ok",
    }


def fetch_market(market):
    encoded = quote(market["symbol"], safe="")
    url = (
        f"{YAHOO_HOST}/v8/finance/chart/{encoded}"
        "?range=1d&interval=1m&includePrePost=false"
    )
    raw = yahoo_request(url)
    result = raw["chart"]["result"][0]
    return market_from_response(market, result)


def fetch_spark_chunk(markets):
    symbols = ",".join(quote(market["symbol"], safe="") for market in markets)
    url = (
        f"{YAHOO_HOST}/v7/finance/spark"
        f"?symbols={symbols}&range=1d&interval=1m"
    )
    raw = yahoo_request(url)
    responses = {
        item.get("symbol"): (item.get("response") or [None])[0]
        for item in raw.get("spark", {}).get("result", [])
    }

    results = []
    for market in markets:
        response = responses.get(market["symbol"])
        if not response:
            results.append({**market, "status": "error", "error": "No spark data", "points": []})
            continue
        try:
            results.append(market_from_response(market, response))
        except Exception as exc:
            results.append({**market, "status": "error", "error": str(exc), "points": []})
    return results


def fetch_markets_batch():
    results = []
    for index in range(0, len(MARKETS), 3):
        results.extend(fetch_spark_chunk(MARKETS[index : index + 3]))
        if index + 3 < len(MARKETS):
            time.sleep(0.75)
    return results


def market_payload():
    now = time.time()
    if _cache["payload"] and _cache["expires"] > now:
        return _cache["payload"]

    try:
        results = fetch_markets_batch()
    except Exception:
        results = []
        for market in MARKETS[:9]:
            try:
                results.append(fetch_market(market))
                time.sleep(0.35)
            except Exception as exc:
                results.append({**market, "status": "error", "error": str(exc), "points": []})
        for market in MARKETS[9:]:
            results.append({**market, "status": "error", "error": "Batch request failed", "points": []})

    order = {market["symbol"]: index for index, market in enumerate(MARKETS)}
    results.sort(key=lambda item: order[item["symbol"]])
    payload = {
        "source": "Yahoo Finance chart API",
        "generatedAt": int(now),
        "cacheSeconds": CACHE_SECONDS,
        "markets": results,
    }
    _cache["payload"] = payload
    _cache["expires"] = now + CACHE_SECONDS
    return payload


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if urlparse(self.path).path == "/api/markets":
            self.send_json(market_payload())
            return
        for header in ("If-Modified-Since", "If-None-Match"):
            if header in self.headers:
                del self.headers[header]
        super().do_GET()

    def send_json(self, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    print(f"Serving global market dashboard at http://localhost:{PORT}/")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
