# TASK 13: Catalog Video & Channel Metadata Sync (`oEmbed` 1:1 Verification)

## Overview
Eliminated every mismatched video title, misattributed channel name, off-topic/placeholder video ID, and stale tag across all five static DevTube catalogs by resolving authentic YouTube videos per creator and syncing all metadata directly against YouTube's live `oEmbed` API.

## Root Problems Fixed
1. **Misattributed Channel Names**: Videos such as `pTFZFxd4hOI` (*"Docker Tutorial for Beginners"* by Programming with Mosh) were previously labeled under other creators (e.g., Krish Naik or Fireship). Every video's `channel` field now matches YouTube oEmbed's exact `author_name`.
2. **Off-Topic / Recycled Slot IDs**: Replaced unrelated or recycled video IDs across category slots and curated playlists (e.g., removing non-developer uploads such as `1aocCdimOo8` and `d3zTfXvYZ9s`, and replacing misfiled IDs across Docker, SSO, Next.js, Redis, Rust, Dynamic Programming, and System Design slots with verified, topic-accurate tutorials).
3. **Creator Playlist Integrity (`src/components/curatedChannels.ts`)**: Resolved authentic videos from creators' YouTube channels (including Krish Naik, Piyush Garg, Chai aur Code, CodeWithHarry, ByteByteGo, Kunal Kushwaha, NetworkChuck, Stephane Maarek, Andrej Karpathy / Yannic Kilcher / AI Explained / AI Coffee Break / Sam Witteveen / Nicholas Renotte / Coder Coder / DevelopedByEd) and synced playlist `thumbnailUrl` covers to match `videos[0].videoId`.
4. **Tag & URL Consistency**: Updated `url`, `thumbnailUrl`, and `tags` arrays across synced entries, removing stale wrong-creator tags and leaked 11-character video IDs from `tags`.

## Files Updated & Automation Script
- [scripts/sync_catalog_metadata.py](../../scripts/sync_catalog_metadata.py): Reusable CLI tool to audit (`--cache`, `--report`, `--fail-on-mismatch`) and deterministically apply (`--apply --replacements`) verified YouTube oEmbed `title`, `author_name`, `url`, `thumbnailUrl`, and `tags` across all 5 TypeScript catalog files.
- [src/store.ts](../../src/store.ts) (`KNOWN_VIDEO_CATALOG`): `91` entries — `56` video IDs replaced with slot/creator-accurate videos, `88` titles synced, `26` channels aligned, `91` tag lists cleaned (`0` mismatches remaining).
- [src/taxonomyVideos.ts](../../src/taxonomyVideos.ts) (`TAXONOMY_VIDEOS`): `179` entries — `24` video IDs replaced, `146` titles synced, `56` channels aligned, `133` tag lists cleaned (`0` mismatches remaining).
- [src/utils/roadmapStorage.ts](../../src/utils/roadmapStorage.ts) (`DEFAULT_ROADMAPS`): `7` steps — `1` off-topic step video replaced (`erUfLIi9OFM`), `7` titles synced, `1` channel aligned (`0` mismatches remaining).
- [src/components/curatedChannels.ts](../../src/components/curatedChannels.ts) (`DEFAULT_CURATED_PLAYLISTS`): `145` playlist entries — `38` off-channel items replaced with verified creator videos, `41` titles synced, `27` channels aligned, `145` tag lists cleaned, and cover thumbnails synced (`0` mismatches remaining).
- [src/data/indianTechHubs.ts](../../src/data/indianTechHubs.ts): `31` regional entries — `12` titles synced to exact YouTube titles (`0` channel mismatches, `31` tag lists cleaned, `0` mismatches remaining).

## Verification
- `python scripts/sync_catalog_metadata.py --fail-on-mismatch` -> **453/453 catalog entries** match YouTube `oEmbed` (`381/381` unique IDs verified HTTP `200`, `0` broken, `0` mismatches).
- `python scripts/audit_youtube_ids.py --fail-on-error` -> checks all `src/` TypeScript files with `0` broken/embed-restricted video IDs.
