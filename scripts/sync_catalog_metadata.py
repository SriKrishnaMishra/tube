#!/usr/bin/env python3
"""
Audit and sync YouTube oEmbed metadata (title & author_name) across DevTube's static catalogs:
- src/store.ts (KNOWN_VIDEO_CATALOG)
- src/taxonomyVideos.ts (TAXONOMY_VIDEOS)
- src/utils/roadmapStorage.ts (DEFAULT_ROADMAPS)
- src/components/curatedChannels.ts (DEFAULT_CURATED_CHANNELS & DEFAULT_CURATED_PLAYLISTS)
- src/data/indianTechHubs.ts (INDIAN_TECH_HUB_VIDEOS)
"""

import argparse
import concurrent.futures
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parent.parent

FILES = {
    "store": ROOT / "src" / "store.ts",
    "taxonomy": ROOT / "src" / "taxonomyVideos.ts",
    "roadmap": ROOT / "src" / "utils" / "roadmapStorage.ts",
    "curated": ROOT / "src" / "components" / "curatedChannels.ts",
    "indian": ROOT / "src" / "data" / "indianTechHubs.ts",
}

OEMBED_URL = "https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={vid}&format=json"

STRAY_VID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")


def fetch_oembed(vid: str, timeout: float = 10.0) -> Dict[str, Any]:
    url = OEMBED_URL.format(vid=urllib.parse.quote(vid))
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (compatible; DevTube-MetadataSync/1.0)"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = resp.getcode()
            data = json.loads(resp.read().decode("utf-8"))
            return {
                "status": status,
                "title": data.get("title", ""),
                "author_name": data.get("author_name", ""),
                "author_url": data.get("author_url", ""),
            }
    except urllib.error.HTTPError as e:
        return {"status": e.code, "error": str(e)}
    except Exception as e:
        return {"status": 0, "error": str(e)}


def extract_all_video_ids() -> Dict[str, List[Tuple[int, str]]]:
    """Extract (line_number, videoId) occurrences per file using regex."""
    results: Dict[str, List[Tuple[int, str]]] = {}
    for key, path in FILES.items():
        text = path.read_text(encoding="utf-8")
        hits: List[Tuple[int, str]] = []
        for idx, line in enumerate(text.splitlines(), 1):
            m_vid = re.search(r"videoId:\s*['\"]([A-Za-z0-9_-]{11})['\"]", line)
            if m_vid:
                hits.append((idx, m_vid.group(1)))
            elif key == "store":
                m_id = re.search(r"^\s*id:\s*['\"]([A-Za-z0-9_-]{11})['\"]", line)
                if m_id:
                    hits.append((idx, m_id.group(1)))
        results[key] = hits
    return results


def parse_ts_objects(text: str, id_field: str = "videoId") -> List[Dict[str, Any]]:
    """
    Parse object literals containing id_field, title, channel, category, and tags
    strictly scoped inside each object's `{ ... }` boundaries.
    """
    lines = text.splitlines()
    entries = []
    i = 0
    while i < len(lines):
        m = re.match(rf"^\s*{id_field}:\s*['\"]([A-Za-z0-9_-]{{11}})['\"],?\s*$", lines[i])
        if m:
            vid = m.group(1)
            start = i
            while start > 0 and "{" not in lines[start]:
                start -= 1
            depth = 0
            end = i
            for j in range(start, min(len(lines), start + 35)):
                depth += lines[j].count("{") - lines[j].count("}")
                if depth <= 0 and j > start:
                    end = j
                    break

            title = None
            title_line = None
            channel = None
            channel_line = None
            category = None
            url_line = None
            thumb_line = None
            tags = None
            tags_line = None

            for j in range(start, end + 1):
                line = lines[j]
                mt = re.match(r"^\s*title:\s*(['\"])(.*)\1,\s*$", line)
                if mt and title is None:
                    title = mt.group(2)
                    title_line = j + 1
                mc = re.match(r"^\s*channel:\s*(['\"])(.*)\1,\s*$", line)
                if mc and channel is None:
                    channel = mc.group(2)
                    channel_line = j + 1
                mcat = re.match(r"^\s*category:\s*(['\"])(.*)\1,\s*$", line)
                if mcat and category is None:
                    category = mcat.group(2)
                if re.match(r"^\s*url:\s*['\"]https://www\.youtube\.com/watch\?v=", line) and url_line is None:
                    url_line = j + 1
                if re.match(r"^\s*thumbnailUrl:\s*['\"]https://i\.ytimg\.com/vi/", line) and thumb_line is None:
                    thumb_line = j + 1
                mtg = re.match(r"^\s*tags:\s*\[(.*)\],?\s*$", line)
                if mtg and tags is None:
                    tags = mtg.group(1)
                    tags_line = j + 1

            entries.append({
                "vid": vid,
                "vid_line": i + 1,
                "start_line": start + 1,
                "end_line": end + 1,
                "title": title,
                "title_line": title_line,
                "channel": channel,
                "channel_line": channel_line,
                "category": unescape_js_str(category),
                "url_line": url_line,
                "thumb_line": thumb_line,
                "tags": tags,
                "tags_line": tags_line,
            })
            i = end + 1
            continue
        i += 1
    return entries


def unescape_js_str(s: Optional[str]) -> str:
    if s is None:
        return ""
    s = s.replace("\\'", "'").replace('\\"', '"').replace("\\\\", "\\")
    def repl_u(m):
        return chr(int(m.group(1), 16))
    s = re.sub(r"\\u([0-9a-fA-F]{4})", repl_u, s)
    return s


def ts_str(val: str) -> str:
    """Serialize Python string cleanly as a valid double-quoted TypeScript string literal."""
    return json.dumps(val, ensure_ascii=False)


def clean_tags(raw_tags_inner: str, old_channel: str, new_channel: str, cur_vid: str) -> str:
    """Parse JS array inner string, strip stale creator / raw 11-char IDs, keep relevant tags."""
    items = [unescape_js_str(m.group(2)) for m in re.finditer(r"(['\"])(.*?)\1", raw_tags_inner)]
    old_norm = old_channel.strip().lower()
    new_norm = new_channel.strip().lower()
    cleaned: List[str] = []
    seen = set()

    # Keep authentic channel tag first if old channel changed or had channel slug
    if new_norm and new_norm not in seen:
        # Insert real creator tag cleanly when we stripped old creator or want discoverability
        pass

    for t in items:
        tl = t.strip().lower()
        if not tl:
            continue
        # Remove raw YouTube video IDs accidentally leaked into tags
        if STRAY_VID_RE.match(t.strip()) and t.strip() != "programming":
            # Guard: 11-char words like "programming", "development", "engineering", "tailwindcss" exist!
            # Only drop if mixed digits/symbols/uppercase like YouTube IDs (e.g. 7S_tz1z_5bA, kYB8IZa5AuE)
            if any(c.isdigit() or c in "_-" for c in t.strip()) and any(c.isupper() for c in t.strip()):
                continue
        if old_norm and old_norm != new_norm and tl == old_norm:
            continue
        if old_norm and old_norm != new_norm and tl == old_norm.replace(" ", "-"):
            continue
        if tl not in seen:
            seen.add(tl)
            cleaned.append(t.strip())

    if new_norm and new_norm not in seen and new_norm.replace(" ", "-") not in seen:
        cleaned.insert(0, new_norm)

    return ", ".join(ts_str(x) for x in cleaned)


def apply_updates(cache: Dict[str, Dict[str, Any]], replacements: Dict[str, Any]) -> Dict[str, Any]:
    """Apply slot video replacements and sync every file's title, channel, urls, thumbnails, and tags."""
    stats: Dict[str, Any] = {}
    slot_map = replacements.get("slots", {})
    chan_map = replacements.get("channels", {})

    for key, path in FILES.items():
        text = path.read_text(encoding="utf-8")
        lines = text.splitlines()
        id_field = "id" if key == "store" else "videoId"
        entries = parse_ts_objects(text, id_field=id_field)

        vid_replaced = 0
        titles_updated = 0
        channels_updated = 0
        tags_updated = 0

        # Track channel replacement cursors for curated playlists
        chan_queues = {
            cid: list(info.get("added", []))
            for cid, info in chan_map.items()
        }

        for e in entries:
            cur_vid = e["vid"]
            cur_title = unescape_js_str(e["title"])
            cur_chan = unescape_js_str(e["channel"])
            cur_cat = e["category"]

            new_vid = cur_vid
            target_meta: Optional[Dict[str, str]] = None

            if key in ("store", "taxonomy", "roadmap"):
                skey = f"{cur_chan} ||| {cur_title} ||| {cur_cat}"
                rep = slot_map.get(skey)
                if rep and rep.get("videoId"):
                    new_vid = rep["videoId"]
                    target_meta = cache.get(new_vid) or {
                        "status": 200,
                        "title": rep["title"],
                        "author_name": rep["channel"],
                    }
            elif key == "curated":
                # Determine which playlist channelId owns this line
                owner_cid = None
                for ln in range(e["vid_line"] - 1, max(-1, e["vid_line"] - 250), -1):
                    cm = re.match(r"^\s*channelId:\s*'([^']+)',\s*$", lines[ln])
                    if cm:
                        owner_cid = cm.group(1)
                        break
                if owner_cid and owner_cid in chan_queues:
                    kept_ids = {k["videoId"] for k in chan_map[owner_cid].get("kept", [])}
                    if cur_vid not in kept_ids and chan_queues[owner_cid]:
                        pick = chan_queues[owner_cid].pop(0)
                        new_vid = pick["videoId"]
                        target_meta = cache.get(new_vid) or {
                            "status": 200,
                            "title": pick["title"],
                            "author_name": pick["channel"],
                        }

            if not target_meta:
                target_meta = cache.get(new_vid, {})
            if target_meta.get("status") != 200:
                continue

            real_title = target_meta.get("title", cur_title)
            real_chan = target_meta.get("author_name", cur_chan)

            if new_vid != cur_vid:
                vid_replaced += 1
                v_idx = e["vid_line"] - 1
                lines[v_idx] = re.sub(
                    rf"^(\s*{id_field}:\s*)['\"][A-Za-z0-9_-]{{11}}['\"](,?)\s*$",
                    rf"\g<1>'{new_vid}'\g<2>",
                    lines[v_idx],
                )
                if e["url_line"]:
                    u_idx = e["url_line"] - 1
                    indent = re.match(r"^(\s*)", lines[u_idx]).group(1)
                    lines[u_idx] = f"{indent}url: 'https://www.youtube.com/watch?v={new_vid}',"
                if e["thumb_line"]:
                    th_idx = e["thumb_line"] - 1
                    indent = re.match(r"^(\s*)", lines[th_idx]).group(1)
                    lines[th_idx] = f"{indent}thumbnailUrl: 'https://i.ytimg.com/vi/{new_vid}/hqdefault.jpg',"
                # In curatedChannels, id line (`id: 'rec-...'`) stays untouched; only `videoId` updates.

            if cur_title != real_title and e["title_line"]:
                titles_updated += 1
                t_idx = e["title_line"] - 1
                indent = re.match(r"^(\s*)", lines[t_idx]).group(1)
                lines[t_idx] = f"{indent}title: {ts_str(real_title)},"

            if cur_chan != real_chan and e["channel_line"]:
                channels_updated += 1
                c_idx = e["channel_line"] - 1
                indent = re.match(r"^(\s*)", lines[c_idx]).group(1)
                lines[c_idx] = f"{indent}channel: {ts_str(real_chan)},"

            if e["tags_line"] and e["tags"] is not None:
                new_tags_inner = clean_tags(e["tags"], cur_chan, real_chan, new_vid)
                if new_tags_inner != e["tags"]:
                    tags_updated += 1
                    tg_idx = e["tags_line"] - 1
                    indent = re.match(r"^(\s*)", lines[tg_idx]).group(1)
                    trailing_comma = "," if lines[tg_idx].rstrip().endswith(",") else ""
                    lines[tg_idx] = f"{indent}tags: [{new_tags_inner}]{trailing_comma}"

        # Sync playlist cover thumbnailUrl in curatedChannels.ts with its first video
        if key == "curated":
            for ln_idx in range(len(lines)):
                if re.match(r"^\s*thumbnailUrl:\s*'https://i\.ytimg\.com/vi/[A-Za-z0-9_-]{11}/hqdefault\.jpg',\s*$", lines[ln_idx]):
                    # Check if followed shortly by `videoCount:` and `videos: [`
                    if ln_idx + 2 < len(lines) and "videos:" in lines[ln_idx + 2]:
                        # Look ahead for first videoId
                        for look in range(ln_idx + 2, min(len(lines), ln_idx + 10)):
                            vm = re.match(r"^\s*videoId:\s*'([A-Za-z0-9_-]{11})'", lines[look])
                            if vm:
                                first_vid = vm.group(1)
                                indent = re.match(r"^(\s*)", lines[ln_idx]).group(1)
                                lines[ln_idx] = f"{indent}thumbnailUrl: 'https://i.ytimg.com/vi/{first_vid}/hqdefault.jpg',"
                                break

        # Also update cover thumbnail inside DEFAULT_ROADMAPS in roadmapStorage.ts? (Each step has thumbnailUrl, no playlist cover)
        path.write_text("\n".join(lines) + ("\n" if text.endswith("\n") else ""), encoding="utf-8")
        stats[key] = {
            "total": len(entries),
            "vid_replaced": vid_replaced,
            "titles_updated": titles_updated,
            "channels_updated": channels_updated,
            "tags_updated": tags_updated,
        }
        print(
            f"[APPLIED {key}] total={len(entries)} | vid_replaced={vid_replaced} "
            f"| titles={titles_updated} | channels={channels_updated} | tags={tags_updated}"
        )
    return stats


def main():
    parser = argparse.ArgumentParser(description="Audit or sync DevTube video metadata against YouTube oEmbed.")
    parser.add_argument("--cache", type=str, default="", help="Path to JSON cache file for oEmbed responses.")
    parser.add_argument("--workers", type=int, default=12, help="Number of concurrent workers.")
    parser.add_argument("--report", type=str, default="", help="Optional path to write full JSON audit report.")
    parser.add_argument("--apply", action="store_true", help="Apply verified YouTube oEmbed titles & channels to catalog files.")
    parser.add_argument("--replacements", type=str, default="", help="Optional resolved_replacements.json for topic/creator substitutions.")
    parser.add_argument("--fail-on-mismatch", action="store_true", help="Exit 1 if any mismatches or broken IDs remain.")
    args = parser.parse_args()

    cache: Dict[str, Dict[str, Any]] = {}
    cache_path = Path(args.cache) if args.cache else None
    if cache_path and cache_path.exists():
        cache = json.loads(cache_path.read_text(encoding="utf-8"))

    replacements: Dict[str, Any] = {}
    if args.replacements and Path(args.replacements).exists():
        replacements = json.loads(Path(args.replacements).read_text(encoding="utf-8"))

    id_map = extract_all_video_ids()
    all_vids = sorted({vid for hits in id_map.values() for _, vid in hits})

    # Include replacement video IDs so their oEmbed metadata is cached before apply
    for rep in replacements.get("slots", {}).values():
        if rep and rep.get("videoId"):
            if rep["videoId"] not in cache:
                all_vids.append(rep["videoId"])
    for cinfo in replacements.get("channels", {}).values():
        for v in cinfo.get("added", []):
            if v.get("videoId") and v["videoId"] not in cache:
                all_vids.append(v["videoId"])
    all_vids = sorted(set(all_vids))

    print(f"Found {sum(len(v) for v in id_map.values())} video occurrences ({len(all_vids)} unique IDs).")

    to_fetch = [v for v in all_vids if v not in cache or cache[v].get("status") == 0]
    if to_fetch:
        print(f"Fetching oEmbed metadata for {len(to_fetch)} video IDs...")
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
            future_map = {ex.submit(fetch_oembed, vid): vid for vid in to_fetch}
            for fut in concurrent.futures.as_completed(future_map):
                vid = future_map[fut]
                cache[vid] = fut.result()
        if cache_path:
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(json.dumps(cache, indent=2, ensure_ascii=False), encoding="utf-8")

    if args.apply:
        apply_updates(cache, replacements)

    # Re-extract IDs and audit final file state
    id_map_after = extract_all_video_ids()
    vids_after = sorted({vid for hits in id_map_after.values() for _, vid in hits})
    missing_after = [v for v in vids_after if v not in cache]
    if missing_after:
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
            future_map = {ex.submit(fetch_oembed, vid): vid for vid in missing_after}
            for fut in concurrent.futures.as_completed(future_map):
                cache[future_map[fut]] = fut.result()

    broken = [v for v in vids_after if cache.get(v, {}).get("status") != 200]
    print(f"oEmbed 200 OK: {len(vids_after) - len(broken)}/{len(vids_after)} | Broken/Non-200: {len(broken)}")
    for v in broken:
        print(f"  BROKEN {v}: {cache.get(v)}")

    total_mismatches = 0
    full_report = {}
    for key, path in FILES.items():
        text = path.read_text(encoding="utf-8")
        id_field = "id" if key == "store" else "videoId"
        entries = parse_ts_objects(text, id_field=id_field)
        mismatches = []
        for e in entries:
            vid = e["vid"]
            meta = cache.get(vid, {})
            if meta.get("status") != 200:
                mismatches.append({**e, "issue": "BROKEN", "oembed": meta})
                continue
            cur_title = unescape_js_str(e["title"])
            cur_chan = unescape_js_str(e["channel"])
            real_title = meta.get("title", "")
            real_chan = meta.get("author_name", "")
            title_diff = cur_title != real_title
            chan_diff = cur_chan != real_chan
            if title_diff or chan_diff:
                mismatches.append({
                    **e,
                    "cur_title": cur_title,
                    "cur_channel": cur_chan,
                    "real_title": real_title,
                    "real_channel": real_chan,
                    "title_diff": title_diff,
                    "chan_diff": chan_diff,
                })
        total_mismatches += len(mismatches)
        full_report[key] = {
            "total": len(entries),
            "mismatches": len(mismatches),
            "details": mismatches,
        }
        print(f"\n[{key}] Total entries: {len(entries)}, Mismatches/Broken: {len(mismatches)}")
        for m in mismatches[:15]:
            if m.get("issue") == "BROKEN":
                print(f"  L{m['vid_line']} {m['vid']} -> BROKEN ({m['oembed']})")
            else:
                flags = []
                if m["title_diff"]:
                    flags.append("TITLE")
                if m["chan_diff"]:
                    flags.append("CHANNEL")
                print(f"  L{m['vid_line']} {m['vid']} [{'+'.join(flags)}]:")
                if m["chan_diff"]:
                    print(f"    ch: {m['cur_channel']!r} -> {m['real_channel']!r}")
                if m["title_diff"]:
                    print(f"    ti: {m['cur_title']!r} -> {m['real_title']!r}")
        if len(mismatches) > 15:
            print(f"  ... and {len(mismatches) - 15} more (see JSON report)")

    if args.report:
        rep_path = Path(args.report)
        rep_path.parent.mkdir(parents=True, exist_ok=True)
        rep_path.write_text(json.dumps(full_report, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\nFull report written to {rep_path}")

    if args.fail_on_mismatch and (broken or total_mismatches > 0):
        sys.exit(1)


if __name__ == "__main__":
    main()
