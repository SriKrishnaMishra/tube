#!/usr/bin/env python3
"""Automated YouTube Video ID Health & Embeddability Audit for DevTube.

Scans all TypeScript/TSX files under `src/` for YouTube video IDs and verifies
each one via YouTube's oEmbed endpoint (confirming the video is public AND
allows iframe embedding on websites).

Usage:
    python scripts/audit_youtube_ids.py
    python scripts/audit_youtube_ids.py --fail-on-error
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"

VIDEO_ID_PATTERN = re.compile(
    r"""(?:videoId|suggestedVideoId):\s*['"]([a-zA-Z0-9_-]{11})['"]|youtube\.com/watch\?v=([a-zA-Z0-9_-]{11})|ytimg\.com/vi/([a-zA-Z0-9_-]{11})"""
)
KNOWN_CATALOG_ID_PATTERN = re.compile(r"""^\s*id:\s*['"]([a-zA-Z0-9_-]{11})['"]""", re.MULTILINE)
KNOWN_CATALOG_BLOCK_PATTERN = re.compile(
    r"""export\s+const\s+KNOWN_VIDEO_CATALOG\b.*?=\s*\[(.*?)\n\];""",
    re.DOTALL,
)


def collect_video_ids() -> dict[str, set[str]]:
    id_sources: dict[str, set[str]] = {}
    for file_path in SRC_DIR.rglob("*.ts*"):
        rel = str(file_path.relative_to(ROOT)).replace("\\", "/")
        text = file_path.read_text(encoding="utf-8", errors="ignore")
        for match in VIDEO_ID_PATTERN.finditer(text):
            vid = match.group(1) or match.group(2) or match.group(3)
            id_sources.setdefault(vid, set()).add(rel)
        if rel == "src/store.ts":
            block_match = KNOWN_CATALOG_BLOCK_PATTERN.search(text)
            if block_match:
                for id_match in KNOWN_CATALOG_ID_PATTERN.finditer(block_match.group(1)):
                    id_sources.setdefault(id_match.group(1), set()).add(rel)
    return id_sources


def check_oembed(vid: str, retries: int = 2) -> tuple[str, int, str]:
    url = f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={vid}&format=json"
    for attempt in range(retries + 1):
        req = urllib.request.Request(url, headers={"User-Agent": "DevTube-HealthCheck/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=10) as res:
                return (vid, res.status, "ok")
        except urllib.error.HTTPError as err:
            # 400 / 401 (embed disabled) / 403 / 404 (not found) are definitive
            if err.code in (400, 401, 403, 404):
                return (vid, err.code, str(err.reason))
            if attempt == retries:
                return (vid, err.code, str(err.reason))
        except Exception as exc:
            if attempt == retries:
                return (vid, 0, str(exc))
        time.sleep(0.4 * (attempt + 1))
    return (vid, 0, "unknown")


def main() -> int:
    parser = argparse.ArgumentParser(description="Audit all YouTube video IDs in src/ via oEmbed")
    parser.add_argument("--fail-on-error", action="store_true", help="Exit 1 if any broken or embed-blocked IDs are found")
    parser.add_argument("--json", action="store_true", help="Print JSON output")
    parser.add_argument("--workers", type=int, default=8, help="Concurrent HTTP workers (default: 8)")
    args = parser.parse_args()

    id_sources = collect_video_ids()
    broken: list[dict[str, object]] = []
    healthy = 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for vid, status, reason in pool.map(check_oembed, sorted(id_sources.keys())):
            if status == 200:
                healthy += 1
            else:
                broken.append({
                    "videoId": vid,
                    "status": status,
                    "reason": reason,
                    "files": sorted(id_sources[vid]),
                })

    report = {
        "total": len(id_sources),
        "healthy": healthy,
        "brokenCount": len(broken),
        "broken": broken,
    }

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(f"Total unique YouTube video IDs audited: {report['total']}")
        print(f"Playable & embeddable (HTTP 200):     {report['healthy']}")
        print(f"Broken or embed-restricted:           {report['brokenCount']}")
        for item in broken:
            print(f"  - {item['videoId']} -> HTTP {item['status']} ({item['reason']}) in {item['files']}")

    if args.fail_on_error and broken:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
