#!/usr/bin/env python3
"""DevTube Real-Time Video Platform & AI Recommendation Server.

Provides live REST & Server-Sent Events (SSE) endpoints for:
- Real-time Groq AI developer curriculum curation (`/api/recommendations/groq-curate`)
- Live 57-category taxonomy & affinity graph (`/api/taxonomy`)
- Instant video catalog search (`/api/search`)
- Local network & Cloudflare tunnel discovery (`/api/network-info`)
- Live SSE notification stream & broadcast (`/api/notifications/*`)
- Apify scraped YouTube dataset integration (`/api/apify/*`)

Run server:
    python scripts/realtime_server.py
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import socket
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse, StreamingResponse
from pydantic import BaseModel

# Prefer IPv4 for external HTTPS lookups on Windows networks where IPv6 stalls before fallback
_ORIG_GETADDRINFO = socket.getaddrinfo


def _ipv4_first_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    if family == socket.AF_UNSPEC and host not in ("localhost", "127.0.0.1", "::1", None):
        try:
            res = _ORIG_GETADDRINFO(host, port, socket.AF_INET, type, proto, flags)
            if res:
                return res
        except OSError:
            pass
    return _ORIG_GETADDRINFO(host, port, family, type, proto, flags)


socket.getaddrinfo = _ipv4_first_getaddrinfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
from taxonomy import get_taxonomy  # noqa: E402

# Load .env variables into os.environ if present
_env_path = Path(__file__).resolve().parent.parent / ".env"
if _env_path.exists():
    for _line in _env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        _line = _line.strip()
        if _line and not _line.startswith("#") and "=" in _line:
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))

# Unified real-time API event & watcher queues
api_event_subscribers: list[asyncio.Queue] = []
recent_api_events: list[dict] = []
_QUIET_POLL_PATHS = {
    "/api/version",
    "/api/health",
    "/api/events/recent",
    "/api/cloudflare/status",
    "/api/network-info",
    "/api/feeds/live-uploads",
}
_SSE_STREAM_PATHS = {
    "/api/events/stream",
    "/api/live-sync/stream",
    "/api/notifications/stream",
}


async def _emit_api_event(
    method: str,
    path: str,
    status: int,
    duration_ms: float,
    summary: str,
    notify_title: Optional[str] = None,
    notify_message: Optional[str] = None,
    notify_type: str = "info",
) -> dict:
    evt = {
        "id": f"evt_{int(time.time() * 1000)}_{len(recent_api_events)}",
        "method": method,
        "path": path,
        "status": status,
        "durationMs": round(duration_ms, 1),
        "summary": summary,
        "timestamp": int(time.time() * 1000),
        "isMutation": method in {"POST", "PUT", "PATCH", "DELETE", "WATCH"},
    }
    recent_api_events.insert(0, evt)
    if len(recent_api_events) > 60:
        del recent_api_events[60:]

    dead_api = []
    for q in api_event_subscribers:
        try:
            await q.put(evt)
        except Exception:
            dead_api.append(q)
    for q in dead_api:
        if q in api_event_subscribers:
            api_event_subscribers.remove(q)

    # Also mirror api_event onto sync_subscribers if defined
    try:
        await _push_sync_event("api_event", evt)
    except Exception:
        pass

    # Broadcast notification toast for real-time mutations / AI updates / file changes
    if notify_title:
        try:
            notif = {
                "id": f"notif_{int(time.time() * 1000)}",
                "title": notify_title,
                "message": notify_message or summary,
                "type": notify_type,
                "url": None,
                "metadata": {"apiPath": path, "method": method},
                "timestamp": int(time.time() * 1000),
            }
            dead_n = []
            for q in notification_subscribers:
                try:
                    await q.put(notif)
                except Exception:
                    dead_n.append(q)
            for q in dead_n:
                if q in notification_subscribers:
                    notification_subscribers.remove(q)
        except Exception:
            pass

    return evt


async def _watch_workspace_changes() -> None:
    """Watches workspace files and emits instant API change + reload events across Web, Cloudflare & APK."""
    last_sig = None
    while True:
        try:
            ver = _compute_live_version()
            sig = ver.get("liveSig")
            if last_sig is None:
                last_sig = sig
            elif sig and sig != last_sig:
                last_sig = sig
                await _emit_api_event(
                    method="WATCH",
                    path="/workspace/files",
                    status=200,
                    duration_ms=0.0,
                    summary=f"Workspace files changed (build {sig})",
                    notify_title=None,
                    notify_message=None,
                    notify_type="info",
                )
                await _push_sync_event(
                    "reload",
                    {
                        "reason": f"Live workspace update detected ({sig})",
                        "hardReload": True,
                        "version": ver,
                        "timestamp": int(time.time() * 1000),
                    },
                )
        except asyncio.CancelledError:
            break
        except Exception:
            pass
        await asyncio.sleep(2.5)


_NOTIFIED_UPLOAD_IDS: set[str] = set()
_UPLOAD_WATCHER_INITIALIZED = False


async def _watch_live_channel_uploads() -> None:
    """Polls tracked YouTube channels periodically and pushes real-time SSE notifications on new uploads."""
    global _UPLOAD_WATCHER_INITIALIZED
    # Seed seen IDs from disk cache first so server startup never spams old videos
    for ch_entry in list(_PER_CHANNEL_UPLOADS_CACHE.values()):
        for it in ch_entry.get("items") or []:
            vid = str(it.get("videoId") or "").strip()
            if vid:
                _NOTIFIED_UPLOAD_IDS.add(vid)
    _UPLOAD_WATCHER_INITIALIZED = True

    await asyncio.sleep(15.0)
    while True:
        try:
            handles = list(_DEFAULT_LIVE_CHANNEL_HANDLES)
            payload = await asyncio.to_thread(_collect_live_feed_sync, handles, 180, "live_watcher", False)
            uploads = list(payload.get("uploads") or [])
            new_items = []
            for it in uploads:
                vid = str(it.get("videoId") or "").strip()
                if vid and vid not in _NOTIFIED_UPLOAD_IDS:
                    _NOTIFIED_UPLOAD_IDS.add(vid)
                    new_items.append(it)
            if len(_NOTIFIED_UPLOAD_IDS) > 2000:
                # Keep bounded memory
                trimmed = set(list(_NOTIFIED_UPLOAD_IDS)[-1500:])
                _NOTIFIED_UPLOAD_IDS.clear()
                _NOTIFIED_UPLOAD_IDS.update(trimmed)

            for item in new_items[:5]:
                vid = str(item.get("videoId") or "")
                ch = str(item.get("channel") or "DevTube Creator")
                title = str(item.get("title") or "New Developer Video")
                cat = str(item.get("category") or item.get("domain") or "Software Engineering")
                notif_title = f"New Video from {ch}"
                notif_msg = f"{title} • {cat}"
                await _emit_api_event(
                    method="WATCH",
                    path="/api/feeds/live-uploads",
                    status=200,
                    duration_ms=0.0,
                    summary=f"{ch}: {title}",
                    notify_title=notif_title,
                    notify_message=notif_msg,
                    notify_type="video",
                )
                await _push_sync_event(
                    "notification",
                    {
                        "id": f"upload_{vid}",
                        "title": notif_title,
                        "message": notif_msg,
                        "type": "video",
                        "url": f"/?v={vid}",
                        "videoId": vid,
                        "timestamp": int(time.time() * 1000),
                    },
                )
            if new_items:
                await _push_sync_event(
                    "CATALOG_DELTA",
                    {
                        "count": len(new_items),
                        "videoIds": [str(x.get("videoId") or "") for x in new_items[:12]],
                        "timestamp": int(time.time() * 1000),
                    },
                )
        except asyncio.CancelledError:
            break
        except Exception as exc:
            print(f"[UploadWatcher] {exc}")
        await asyncio.sleep(180.0)


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    watcher_task = asyncio.create_task(_watch_workspace_changes())
    upload_watcher_task = asyncio.create_task(_watch_live_channel_uploads())
    import threading
    threading.Thread(
        target=_collect_live_feed_sync,
        args=(list(_DEFAULT_LIVE_CHANNEL_HANDLES), 180, "startup"),
        daemon=True,
    ).start()
    try:
        yield
    finally:
        watcher_task.cancel()
        upload_watcher_task.cancel()


app = FastAPI(
    title="DevTube Real-Time AI & Streaming API",
    version="1.1.0",
    description="Real-time AI recommendation engine, 57-category taxonomy, live API event bus, and SSE notifications for DevTube",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def real_time_api_event_middleware(request: Request, call_next):
    path = request.url.path
    if path in _SSE_STREAM_PATHS or not path.startswith("/api"):
        return await call_next(request)

    started = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - started) * 1000.0

    # Record meaningful API calls and emit notifications for mutations & AI actions (skip broadcast endpoint echo)
    is_mutation = request.method in {"POST", "PUT", "PATCH", "DELETE"}
    if path != "/api/notifications/broadcast" and (path not in _QUIET_POLL_PATHS or is_mutation):
        notify_title = None
        notify_msg = None
        notify_type = "info"
        summary = f"{request.method} {path} ({response.status_code})"

        if response.status_code < 400:
            if path == "/api/custom-videos" and request.method == "POST":
                notify_title = "🎬 Video Link Added & Synced"
                notify_msg = "New YouTube / Premium video added and synced across devices & APK."
                notify_type = "video"
            elif path.startswith("/api/custom-videos/") and request.method == "DELETE":
                notify_title = "🗑️ Custom Video Removed"
                notify_msg = "Removed video from synced library."
                notify_type = "info"
            elif path == "/api/recommendations/groq-curate" and request.method == "POST":
                notify_title = "🧠 AI Curriculum Generated"
                notify_msg = "Groq AI updated your personalized learning recommendations."
                notify_type = "success"
            elif path == "/api/video/summarize" and request.method == "POST":
                notify_title = "✨ AI Study Notes Ready"
                notify_msg = "Generated key takeaways and code snippets for the video."
                notify_type = "success"
            elif path == "/api/cloudflare/config" and request.method == "POST":
                notify_title = "☁️ Cloudflare Live URL Updated"
                notify_msg = "Saved live website URL for real-time APK & QR syncing."
                notify_type = "success"
            elif path.startswith("/api/apify/") and is_mutation:
                notify_title = "🔄 Apify Scraper Job Updated"
                notify_msg = f"Executed {path}"
                notify_type = "info"

        await _emit_api_event(
            method=request.method,
            path=path,
            status=response.status_code,
            duration_ms=elapsed_ms,
            summary=summary,
            notify_title=notify_title,
            notify_message=notify_msg,
            notify_type=notify_type,
        )

    return response


@app.get("/")
@app.get("/api/health")
def get_root():
    return {
        "service": "DevTube Real-Time AI & Streaming API",
        "status": "online",
        "endpoints": [
            "/api/taxonomy",
            "/api/search",
            "/api/network-info",
            "/api/notifications/stream",
            "/api/notifications/broadcast",
            "/api/recommendations/groq-curate",
            "/api/apify/items",
        ],
    }


@app.get("/api/apify/items")
def api_get_apify_items(dataset_id: Optional[str] = None, limit: int = 50):
    """Fetch real scraped YouTube video items from Apify dataset."""
    from apify_service import get_dataset_items
    items = get_dataset_items(dataset_id=dataset_id, limit=limit)
    return {"total": len(items), "items": items}


@app.get("/api/apify/run")
def api_get_apify_run(run_id: Optional[str] = None):
    """Get Apify actor run status and details."""
    from apify_service import get_run
    return get_run(run_id)


@app.get("/api/apify/log")
def api_get_apify_log(run_id: Optional[str] = None):
    """Get Apify actor run text logs."""
    from apify_service import get_log
    return {"log": get_log(run_id)}


@app.post("/api/apify/abort")
def api_abort_apify_run(run_id: Optional[str] = None):
    """Abort current Apify actor run."""
    from apify_service import abort_run
    return abort_run(run_id)


@app.post("/api/apify/resurrect")
def api_resurrect_apify_run(run_id: Optional[str] = None):
    """Resurrect Apify actor run."""
    from apify_service import resurrect_run
    return resurrect_run(run_id)


@app.get("/api/taxonomy")
def fetch_taxonomy():
    """Returns the 8 software development domains and 57 categories with affinity graph."""
    return get_taxonomy()


KNOWN_SERVER_CATALOG = [
    {
        "id": "known-fNk_zzaMoSs",
        "videoId": "fNk_zzaMoSs",
        "url": "https://www.youtube.com/watch?v=fNk_zzaMoSs",
        "thumbnailUrl": "https://i.ytimg.com/vi/fNk_zzaMoSs/hqdefault.jpg",
        "title": "Linear algebra for ML - Complete Masterclass",
        "channel": "3Blue1Brown",
        "domain": "AI & Machine Learning",
        "category": "Machine Learning fundamentals",
        "subcategoryId": 1,
        "duration": 940,
        "tags": ["linear algebra", "matrices", "vectors", "ml", "3blue1brown", "math"],
    },
    {
        "id": "known-WUvTyaaNkzM",
        "videoId": "WUvTyaaNkzM",
        "url": "https://www.youtube.com/watch?v=WUvTyaaNkzM",
        "thumbnailUrl": "https://i.ytimg.com/vi/WUvTyaaNkzM/hqdefault.jpg",
        "title": "The essence of calculus",
        "channel": "3Blue1Brown",
        "domain": "AI & Machine Learning",
        "category": "Machine Learning fundamentals",
        "subcategoryId": 1,
        "duration": 1025,
        "tags": ["math", "calculus", "derivatives", "3blue1brown", "visualization"],
    },
    {
        "id": "known-aircAruvnKk",
        "videoId": "aircAruvnKk",
        "url": "https://www.youtube.com/watch?v=aircAruvnKk",
        "thumbnailUrl": "https://i.ytimg.com/vi/aircAruvnKk/hqdefault.jpg",
        "title": "Neural networks visualized - Deep Learning from Scratch",
        "channel": "3Blue1Brown",
        "domain": "AI & Machine Learning",
        "category": "Deep Learning (CNN, RNN, Transformers)",
        "subcategoryId": 2,
        "duration": 1140,
        "tags": ["neural networks", "deep learning", "backpropagation", "ai", "3blue1brown"],
    },
    {
        "id": "known-JxgmHe2NyeY",
        "videoId": "JxgmHe2NyeY",
        "url": "https://www.youtube.com/watch?v=JxgmHe2NyeY",
        "thumbnailUrl": "https://i.ytimg.com/vi/JxgmHe2NyeY/hqdefault.jpg",
        "title": "Complete Machine Learning Course in 6 Hours [Full Course]",
        "channel": "Krish Naik",
        "domain": "AI & Machine Learning",
        "category": "Machine Learning fundamentals",
        "subcategoryId": 1,
        "duration": 21600,
        "tags": ["krish naik", "machine learning", "ml", "python", "data science", "ai"],
    },
    {
        "id": "known-rV3HJ4LEZ7k",
        "videoId": "rV3HJ4LEZ7k",
        "url": "https://www.youtube.com/watch?v=rV3HJ4LEZ7k",
        "thumbnailUrl": "https://i.ytimg.com/vi/rV3HJ4LEZ7k/hqdefault.jpg",
        "title": "Complete Agentic AI Course In 10 Hours - LangChain, LangGraph, RAG",
        "channel": "Krish Naik",
        "domain": "AI & Machine Learning",
        "category": "Generative AI & LLMs",
        "subcategoryId": 5,
        "duration": 36000,
        "tags": ["krish naik", "generative ai", "langchain", "llm", "openai", "python", "rag", "langgraph"],
    },
    {
        "id": "known-VMj-3S1tku0",
        "videoId": "VMj-3S1tku0",
        "url": "https://www.youtube.com/watch?v=VMj-3S1tku0",
        "thumbnailUrl": "https://i.ytimg.com/vi/VMj-3S1tku0/hqdefault.jpg",
        "title": "The Spelled-Out Intro to Neural Networks & Backprop: Building micrograd",
        "channel": "Andrej Karpathy",
        "domain": "AI & Machine Learning",
        "category": "Deep Learning (CNN, RNN, Transformers)",
        "subcategoryId": 2,
        "duration": 8100,
        "tags": ["andrej karpathy", "micrograd", "neural networks", "backprop", "zero to hero"],
    },
    {
        "id": "known-kCc8FmEb1nY",
        "videoId": "kCc8FmEb1nY",
        "url": "https://www.youtube.com/watch?v=kCc8FmEb1nY",
        "thumbnailUrl": "https://i.ytimg.com/vi/kCc8FmEb1nY/hqdefault.jpg",
        "title": "Let's build GPT: from scratch, in code, spelled out",
        "channel": "Andrej Karpathy",
        "domain": "AI & Machine Learning",
        "category": "Generative AI & LLMs",
        "subcategoryId": 5,
        "duration": 7500,
        "tags": ["andrej karpathy", "gpt", "llm", "transformers", "from scratch"],
    },
    {
        "id": "known-y4z8n_aKq3w",
        "videoId": "y4z8n_aKq3w",
        "url": "https://www.youtube.com/watch?v=y4z8n_aKq3w",
        "thumbnailUrl": "https://i.ytimg.com/vi/y4z8n_aKq3w/hqdefault.jpg",
        "title": "[1hr Talk] Intro to Large Language Models (Busy Person's Intro to AI)",
        "channel": "Andrej Karpathy",
        "domain": "AI & Machine Learning",
        "category": "Generative AI & LLMs",
        "subcategoryId": 5,
        "duration": 3600,
        "tags": ["andrej karpathy", "llm", "chatgpt", "ai", "intro to large language models"],
    },
    {
        "id": "known-Gjnup-PuquQ",
        "videoId": "Gjnup-PuquQ",
        "url": "https://www.youtube.com/watch?v=Gjnup-PuquQ",
        "thumbnailUrl": "https://i.ytimg.com/vi/Gjnup-PuquQ/hqdefault.jpg",
        "title": "Docker in 100s",
        "channel": "Fireship",
        "domain": "Cloud & DevOps",
        "category": "Kubernetes & containerization",
        "subcategoryId": 30,
        "duration": 135,
        "tags": ["docker", "containers", "devops", "kubernetes", "cloud", "100s", "docker in 100s"],
    },
    {
        "id": "known-1aocCdimOo8",
        "videoId": "1aocCdimOo8",
        "url": "https://www.youtube.com/watch?v=1aocCdimOo8",
        "thumbnailUrl": "https://i.ytimg.com/vi/1aocCdimOo8/hqdefault.jpg",
        "title": "Build Your Own SSO | What is SSO | SSO Explained",
        "channel": "Piyush Garg",
        "domain": "Security & Data",
        "category": "Cybersecurity fundamentals",
        "subcategoryId": 39,
        "duration": 1140,
        "tags": ["sso", "single sign on", "authentication", "security", "piyush garg", "backend", "system design"],
    },
    {
        "id": "known-JuyaVIK-kGQ",
        "videoId": "JuyaVIK-kGQ",
        "url": "https://www.youtube.com/watch?v=JuyaVIK-kGQ",
        "thumbnailUrl": "https://i.ytimg.com/vi/JuyaVIK-kGQ/hqdefault.jpg",
        "title": "Full Stack Development & System Design Deep Dive",
        "channel": "ByteByteGo",
        "domain": "Web Development",
        "category": "Backend frameworks (Node.js, Django, Spring)",
        "subcategoryId": 18,
        "duration": 840,
        "tags": ["fullstack", "system design", "backend", "web", "bytebytego"],
    },
]


_VALID_VID_RE = re.compile(r"^[a-zA-Z0-9_-]{11}$")

_SEARCH_ALIASES = {
    "100s": ["100", "seconds", "100s", "100 seconds"],
    "100seconds": ["100", "seconds", "100s", "100 seconds"],
    "k8s": ["kubernetes", "k8s", "containers"],
    "k8": ["kubernetes", "k8s"],
    "py": ["python", "py"],
    "js": ["javascript", "js"],
    "ts": ["typescript", "ts"],
    "cpp": ["c++", "cpp"],
    "c++": ["c++", "cpp"],
    "ml": ["machine learning", "ml", "deep learning"],
    "ai": ["artificial intelligence", "generative ai", "llm", "ai", "karpathy"],
    "dsa": ["dsa", "algorithms", "data structures", "leetcode", "blind 75"],
    "db": ["database", "sql", "postgres", "mongodb"],
}


def _parse_views_text(view_str: str) -> int:
    if not view_str:
        return 120000
    cleaned = str(view_str).replace(",", "").strip()
    m = re.search(r"(\d+(?:\.\d+)?)\s*([KMB])?", cleaned, re.I)
    if not m:
        return 120000
    num = float(m.group(1))
    unit = (m.group(2) or "").upper()
    if unit == "B":
        return int(round(num * 1_000_000_000))
    if unit == "M":
        return int(round(num * 1_000_000))
    if unit == "K":
        return int(round(num * 1_000))
    return int(round(num)) or 120000


_CHANNEL_DOMAIN_PRIORS = [
    (re.compile(r"krish\s*naik|karpathy|sam\s*witteveen|cole\s*medin|dave\s*ebbelaar|deeplearning|statquest|3blue1brown|two\s*minute|yannic|ai\s*explained|sentdex|nicholas\s*renotte|codebasics|prompt\s*engineering|umar\s*jamil|welch\s*labs|machine\s*learning\s*street|dwarkesh|lex\s*fridman|stanford|mit\s*opencourseware|alexander\s*amini|serrano|arxiv\s*insights|codeemporium|henry\s*ai|discover\s*ai|bycloud|ai\s*coffee|canziani|deep\s*mind|langchain|ai\s*engineer|assemblyai|ai\s*jason|kamradt|llamaindex|hugging\s*face|weights\s*&\s*biases|anthropic|open\s*ai|shaw\s*talebi|mervin\s*praison|campusx|aladdin\s*persson|daniel\s*bourke|mlops|data\s*science|statistics|pydata|kaggle|pytorch|tensorflow", re.I), "AI & Machine Learning"),
    (re.compile(r"piyush\s*garg|bytebytego|hussein\s*nasser|hnasr|techworld|nana|networkchuck|jeff\s*geerling|stephane\s*maarek|continuous\s*delivery|dave\s*farley|gkcs|ibm\s*technology|jordan\s*has\s*no\s*life|arpit\s*bhayani|kleppmann|tech\s*dummies|codekarle|infoq|goto|christian\s*lempa|coding\s*tech|cloudflare|google\s*cloud|system\s*design\s*fight", re.I), "Cloud & DevOps"),
    (re.compile(r"primeagen|primetime|theprimetimeagen|ddd\s*europe|neetcode|take\s*u\s*forward|striver|kunal\s*kushwaha|abdul\s*bari|errichto|williamfiset|ndc\s*conferences|cs50", re.I), "Software Engineering Practice"),
    (re.compile(r"kevin\s*powell|web\s*dev\s*simplified|t3\.gg|theo|traversy|net\s*ninja|javascript\s*mastery|designcourse|codevolution|lama\s*dev|developedbyed|ania\s*kubow|florin\s*pop|academind|fireship|hitesh\s*choudhary", re.I), "Web Development"),
    (re.compile(r"chai\s*aur\s*code|codewithharry|freecodecamp|programming\s*with\s*mosh|bro\s*code|apna\s*college|telusko|coding\s*train|low\s*level|tsoding|casey\s*muratori|molly\s*rocket|jonathan\s*blow|the\s*cherno|cppcon|no\s*boilerplate|jon\s*gjengset|lets\s*get\s*rusty|mcoding|arjancodes|corey\s*schafer|dreams\s*of\s*code|anthonygg|ben\s*eater|julia|ruby|audio\s*program|\bdsp\b|\bjuce\b", re.I), "Programming Languages"),
    (re.compile(r"flutter|react\s*native|swiftui|hacking\s*with\s*swift|sean\s*allen|philipp\s*lackner|resocoder", re.I), "Mobile Development"),
    (re.compile(r"computerphile|simplilearn|alex\s*the\s*analyst|luke\s*barousse|guy\s*in\s*a\s*cube|cmu\s*database|seattle\s*data|confluent|planetscale|liveoverflow|rstats|tidyverse|databricks", re.I), "Security & Data"),
]

_DEV_ALLOW_RE = re.compile(
    r"\b(ai|ml|llm|gpt|claude|gemini|open\s*ai|deep\s*mind|anthropic|langchain|langgraph|rag|agent|agentic|neural|transformer|deep\s*learning|machine\s*learning|data\s*science|statistics|pydata|rstats|tidyverse|kaggle|databricks|hugging\s*face|pytorch|tensorflow|computer\s*science|programming|audio\s*programming|dsp|juce|software|developer|coding|code|algorithm|data\s*structure|leetcode|dsa|python|javascript|typescript|rust|golang|java|c\+\+|kotlin|swift|julia|ruby|react|next\.?js|vue|svelte|node\.?js|fastapi|django|spring|html|css|tailwind|api|graphql|grpc|docker|kubernetes|k8s|terraform|devops|sre|ci/cd|github|git|linux|cloud|aws|azure|gcp|database|sql|postgres|mysql|mongodb|redis|kafka|spark|cybersecurity|cryptography|oauth|jwt|sso|system\s*design|distributed|microservice|backend|frontend|fullstack|full-stack|mobile|flutter|react\s*native|ios|android|webassembly|wasm|figma|ui/ux|open\s*source|terminal|cli|bash|vim|neovim|harness|testing|qa|compiler|operating\s*system)\b",
    re.I,
)

_NON_DEV_BLOCK_RE = re.compile(
    r"\b(us\s+government|world\s+history|american\s+history|european\s+history|civics|constitution|supreme\s+court|congress|presidential\s+election|senate|federalism|biology|anatomy|physiology|organic\s+chemistry|astronomy|mythology|theology|philosophy\s+#\d+|psychology\s+#\d+|literature|lets\s+catch\s+up|let'?s\s+catch\s+up|live\s+streaming|i\s+am\s+game\s+dev|we\s+make\s+unreal\s+game|chill\s+stream|gaming\s+stream)\b",
    re.I,
)

_CASUAL_STREAM_RE = re.compile(
    r"\b(lets\s+catch\s+up|let'?s\s+catch\s+up|live\s+streaming|i\s+am\s+game\s+dev|we\s+make\s+unreal\s+game|chill\s+stream|gaming\s+stream|q\s*&\s*a\s+stream)\b",
    re.I,
)


def _resolve_channel_domain_prior(channel: str = "") -> Optional[str]:
    if not channel:
        return None
    for pattern, dom in _CHANNEL_DOMAIN_PRIORS:
        if pattern.search(channel):
            return dom
    return None


def _is_developer_content(title: str, channel: str = "", description: str = "") -> bool:
    t = (title or "").strip()
    if not t:
        return False
    ch_lower = (channel or "").lower()
    if "crashcourse" in ch_lower or "crash course" in ch_lower:
        return bool(
            re.search(
                r"\b(computer\s*science|artificial\s*intelligence|\bai\b|programming|machine\s*learning|neural|algorithm|software|operating\s*system|natural\s*language|computer\s*vision|cybersecurity|data\s*structures)\b",
                t,
                re.I,
            )
        )
    if _CASUAL_STREAM_RE.search(t):
        return False
    combined = f"{t} {description or ''}"
    if _NON_DEV_BLOCK_RE.search(combined) and not _DEV_ALLOW_RE.search(t):
        return False
    if _resolve_channel_domain_prior(channel):
        return True
    return bool(_DEV_ALLOW_RE.search(combined))


def _infer_search_domain(title: str, channel: str = "", description: str = "") -> str:
    lower = f"{title or ''} {(description or '')[:300]}".lower()
    scores: dict[str, float] = {
        "AI & Machine Learning": 0.0,
        "Mobile Development": 0.0,
        "Cloud & DevOps": 0.0,
        "Security & Data": 0.0,
        "Web Development": 0.0,
        "Programming Languages": 0.0,
        "Emerging Tech": 0.0,
        "Software Engineering Practice": 0.0,
    }
    if re.search(r"\b(ai|gpt|llm|rag|langchain|langgraph|open\s*ai|anthropic|claude|gemini|ollama|pytorch|tensorflow|neural|deep\s*learning|machine\s*learning|transformer|nlp|computer\s*vision|mlops|agentic|ai\s*agent)\b", lower):
        scores["AI & Machine Learning"] += 12.0
    if re.search(r"\b(react\s*native|flutter|ios|swiftui|android|jetpack\s*compose|mobile\s*app|expo)\b", lower):
        scores["Mobile Development"] += 12.0
    if re.search(r"\b(docker|kubernetes|k8s|devops|sre|aws|azure|gcp|terraform|ci/cd|github\s*actions|harness|linux|nginx|cloudflare|helm|system\s*design|distributed|microservice)\b", lower):
        scores["Cloud & DevOps"] += 12.0
    if re.search(r"\b(security|cybersecurity|oauth|jwt|sso|cryptography|sql|postgres|postgresql|mysql|nosql|mongodb|redis|vector\s*db|pinecone|data\s*engineering|kafka|spark|airflow|dbt|etl|power\s*bi|tableau|business\s*analytics|business\s*intelligence|data\s*analytics|mis\s*analyst|excel|spreadsheet|power\s*query)\b", lower):
        scores["Security & Data"] += 12.0
    if re.search(r"\b(react|next\.?js|vue|angular|svelte|html|css|tailwind|frontend|backend|node\.?js|fastapi|django|graphql|rest\s*api|wasm|webassembly|web\s*dev)\b", lower):
        scores["Web Development"] += 12.0
    if re.search(r"\b(python|javascript|typescript|rust|golang|go\s+programming|java|c\+\+|cpp|c#|kotlin|swift)\b", lower):
        scores["Programming Languages"] += 10.0
    if re.search(r"\b(web3|blockchain|solidity|quantum|iot|ar/vr|edge\s*computing)\b", lower):
        scores["Emerging Tech"] += 11.0
    if re.search(r"\b(dsa|leetcode|algorithm|data\s*structure|clean\s*code|testing|git|github|open\s*source|agile|figma)\b", lower):
        scores["Software Engineering Practice"] += 10.0

    prior = _resolve_channel_domain_prior(channel)
    if prior:
        scores[prior] = scores.get(prior, 0.0) + 6.0

    best_dom = max(scores.items(), key=lambda kv: kv[1])[0]
    best_score = scores[best_dom]
    if best_score < 8.0 and prior:
        return prior
    return best_dom if best_score > 0 else (prior or "Software Engineering Practice")


def _extract_yt_search_matches_from_html(
    html: str,
    limit: int,
    existing_vids: set[str],
    id_prefix: str = "yt-live",
    default_category: str = "Live YouTube Search",
    prefer_secondary: bool = False,
) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    start = html.find("ytInitialData = ")
    if start == -1:
        return results
    start += len("ytInitialData = ")
    end = html.find(";</script>", start)
    if end == -1:
        return results

    try:
        data = json.loads(html[start:end])
    except Exception:
        return results

    seen = set(existing_vids)

    def push_video(vid: str, title: str, channel: str, dur_str: str, view_str: str) -> None:
        if len(results) >= limit or not vid or not _VALID_VID_RE.match(vid) or vid in seen:
            return
        clean_title = (title or "").strip()
        if not clean_title:
            return
        seen.add(vid)
        clean_channel = (channel or "").strip() or "YouTube Creator"
        results.append({
            "id": f"{id_prefix}-{vid}",
            "videoId": vid,
            "title": clean_title,
            "channel": clean_channel,
            "domain": _infer_search_domain(clean_title),
            "duration": _parse_duration_text(dur_str),
            "url": f"https://www.youtube.com/watch?v={vid}",
            "thumbnailUrl": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
            "viewCount": _parse_views_text(view_str),
            "category": default_category,
            "source": "search",
            "score": 85,
        })

    def walk_yt(obj: Any) -> None:
        if len(results) >= limit:
            return
        if isinstance(obj, dict):
            if "lockupViewModel" in obj and len(results) < limit:
                lv = obj["lockupViewModel"]
                vid = lv.get("contentId") or ""
                content_type = lv.get("contentType")
                is_video = (not content_type) or content_type == "LOCKUP_CONTENT_TYPE_VIDEO"
                if is_video and _VALID_VID_RE.match(vid) and vid not in seen:
                    meta_vm = lv.get("metadata", {}).get("lockupMetadataViewModel", {})
                    t_str = meta_vm.get("title", {}).get("content", "")
                    rows = meta_vm.get("metadata", {}).get("contentMetadataViewModel", {}).get("metadataRows", [])
                    ch_str = ""
                    view_str = ""
                    for row in rows:
                        if not isinstance(row, dict):
                            continue
                        for part in row.get("metadataParts", []) or []:
                            if not isinstance(part, dict):
                                continue
                            txt = str(part.get("text", {}).get("content", "")).strip()
                            if not txt:
                                continue
                            if re.search(r"views?\b", txt, re.I) or re.match(r"^\d+(?:\.\d+)?\s*[KMB]$", txt, re.I):
                                if not view_str:
                                    view_str = txt
                            elif not ch_str and not re.search(r"\b(ago|watching|scheduled)\b", txt, re.I):
                                ch_str = txt
                    overlays = lv.get("contentImage", {}).get("thumbnailViewModel", {}).get("overlays", []) or []
                    dur_str = ""
                    for ov in overlays:
                        if not isinstance(ov, dict):
                            continue
                        candidate = ""
                        badge_vm = ov.get("thumbnailOverlayBadgeViewModel", {})
                        if isinstance(badge_vm, dict):
                            t_badges = badge_vm.get("thumbnailBadges", []) or []
                            if t_badges and isinstance(t_badges[0], dict):
                                candidate = t_badges[0].get("thumbnailBadgeViewModel", {}).get("text", "")
                        if not candidate:
                            bottom_vm = ov.get("thumbnailBottomOverlayViewModel", {})
                            if isinstance(bottom_vm, dict):
                                badges = bottom_vm.get("badges", []) or []
                                if badges and isinstance(badges[0], dict):
                                    candidate = badges[0].get("thumbnailBadgeViewModel", {}).get("text", "")
                        if not candidate:
                            candidate = ov.get("thumbnailBadgeViewModel", {}).get("text", "")
                        if candidate and re.search(r"\d", str(candidate)):
                            dur_str = str(candidate)
                            break
                    push_video(vid, t_str, ch_str, dur_str, view_str)

            for rkey in ("videoRenderer", "compactVideoRenderer"):
                if rkey in obj and len(results) < limit:
                    vr = obj[rkey]
                    vid = vr.get("videoId") or ""
                    t_obj = vr.get("title", {})
                    t_str = t_obj.get("simpleText") or "".join(x.get("text", "") for x in t_obj.get("runs", []))
                    ch_str = (
                        "".join(x.get("text", "") for x in vr.get("ownerText", {}).get("runs", []))
                        or "".join(x.get("text", "") for x in vr.get("longBylineText", {}).get("runs", []))
                        or "".join(x.get("text", "") for x in vr.get("shortBylineText", {}).get("runs", []))
                        or "YouTube Creator"
                    )
                    overlay_dur = ""
                    for ov in vr.get("thumbnailOverlays", []) or []:
                        if isinstance(ov, dict):
                            txt = ov.get("thumbnailOverlayTimeStatusRenderer", {}).get("text", {}).get("simpleText", "")
                            if txt and re.search(r"\d", str(txt)):
                                overlay_dur = str(txt)
                                break
                    dur_obj = vr.get("lengthText", {})
                    dur_str = dur_obj.get("simpleText") or "".join(x.get("text", "") for x in dur_obj.get("runs", [])) or overlay_dur
                    view_obj = vr.get("viewCountText", {})
                    view_str = view_obj.get("simpleText") or "".join(x.get("text", "") for x in view_obj.get("runs", []))
                    push_video(vid, t_str, ch_str, dur_str, view_str)

            for val in obj.values():
                walk_yt(val)
        elif isinstance(obj, list):
            for it in obj:
                walk_yt(it)

    root: Any = data
    if prefer_secondary:
        sec = (
            data.get("contents", {})
            .get("twoColumnWatchNextResults", {})
            .get("secondaryResults")
        )
        if sec:
            root = sec

    walk_yt(root)
    return results


_LIVE_SEARCH_CACHE: dict[str, tuple[float, list[dict[str, Any]]]] = {}


@app.get("/api/search")
def api_search_videos(q: str = "", limit: int = 12):
    """Real-time fuzzy video search with ranked token scoring + live YouTube search parity."""
    from apify_service import get_dataset_items
    apify_items = get_dataset_items() or []
    safe_limit = max(1, min(30, int(limit or 12)))

    # Combine known catalog items with apify dataset, deduplicated by videoId
    seen_ids: set[str] = set()
    all_items: list[dict[str, Any]] = []
    for item in KNOWN_SERVER_CATALOG + apify_items:
        vid = item.get("videoId") or item.get("id")
        if vid and vid not in seen_ids:
            seen_ids.add(vid)
            all_items.append(item)

    clean_q = q.strip().lower()
    terms = clean_q.split() if clean_q else []
    matches: list[dict[str, Any]] = []

    for it in all_items:
        score = 0
        raw_title = it.get("title") or ""
        title = raw_title.lower()
        cat = (it.get("category") or "").lower()
        channel = (it.get("channel") or "").lower()
        domain = (it.get("domain") or "").lower()
        tags = " ".join(it.get("tags") or []).lower()
        chan_title_text = f"{title} {channel}"
        text = f"{title} {channel} {cat} {domain} {tags}"

        if clean_q:
            if clean_q in title:
                score += 200 if title.startswith(clean_q) else 150
            if clean_q in channel:
                score += 180 if channel.startswith(clean_q) else 120
            if clean_q in cat or clean_q in domain or clean_q in tags:
                score += 90

            matched_terms = 0
            matched_chan_title = 0
            for t in terms:
                aliases = _SEARCH_ALIASES.get(t, [t])
                if any(a in text for a in aliases):
                    matched_terms += 1
                if any(a in chan_title_text for a in aliases):
                    matched_chan_title += 1

            if terms and matched_terms == len(terms):
                score += 140
                if matched_chan_title == len(terms):
                    score += 80
            elif matched_terms > 0:
                score += matched_terms * 25
        else:
            score = 10

        if score > 0:
            vid = it.get("videoId") or it.get("id")
            matches.append({
                "score": score,
                **it,
                "videoId": vid,
                "domain": it.get("domain") or _infer_search_domain(raw_title),
                "thumbnailUrl": it.get("thumbnailUrl") or f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
                "url": it.get("url") or f"https://www.youtube.com/watch?v={vid}",
            })

    matches.sort(key=lambda x: x["score"], reverse=True)
    top = matches[:safe_limit]

    # Augment with real live YouTube search results when catalog has fewer than `safe_limit` items
    if clean_q and len(top) < safe_limit:
        import urllib.parse
        import urllib.request

        existing_vids = {str(m.get("videoId") or m.get("id")) for m in top}
        cached_live = _LIVE_SEARCH_CACHE.get(clean_q)
        if cached_live and (time.time() - cached_live[0]) < 300:
            for item in cached_live[1]:
                if len(top) >= safe_limit:
                    break
                vid = str(item.get("videoId") or "")
                if vid and vid not in existing_vids:
                    existing_vids.add(vid)
                    top.append(item)
        else:
            try:
                search_url = f"https://www.youtube.com/results?search_query={urllib.parse.quote(q)}&sp=EgIQAQ%253D%253D"
                req = urllib.request.Request(
                    search_url,
                    headers={
                        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
                        "Accept-Language": "en-US,en;q=0.9",
                        "Cookie": "SOCS=CAI",
                    },
                )
                with urllib.request.urlopen(req, timeout=12) as r:
                    html = r.read().decode("utf-8", errors="ignore")
                live_matches = _extract_yt_search_matches_from_html(html, safe_limit - len(top), existing_vids)
                if live_matches:
                    _LIVE_SEARCH_CACHE[clean_q] = (time.time(), live_matches)
                top.extend(live_matches)
            except Exception as exc:
                print(f"[LiveYouTubeSearch] {exc}")

    return {"query": q, "total": len(top), "matches": top}


def _build_agent_video_item(
    video: dict[str, Any],
    origin: str = "https://tubec.netlify.app",
    start_seconds: int = 0,
) -> dict[str, Any]:
    """Convert a catalog or search video item into a structured VideoObject payload for AI agents."""
    import urllib.parse

    clean_origin = str(origin or "https://tubec.netlify.app").rstrip("/")
    vid = str(video.get("videoId") or video.get("id") or "").strip()
    start = max(0, int(start_seconds or 0))
    watch_url = f"{clean_origin}/?v={urllib.parse.quote(vid)}" + (f"&t={start}" if start > 0 else "")
    title = str(video.get("title") or f"Developer Video ({vid})").strip()
    channel = str(video.get("channel") or "YouTube Creator").strip()
    domain = str(video.get("domain") or _infer_search_domain(title)).strip()
    category = str(video.get("category") or domain or "Developer Masterclass").strip()
    thumb_url = video.get("thumbnailUrl") or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"
    return {
        "videoId": vid,
        "title": title,
        "channel": channel,
        "domain": domain,
        "category": category,
        "level": str(video.get("level") or "all-levels"),
        "language": str(video.get("language") or "English"),
        "durationSeconds": int(video.get("duration") or 600),
        "watchUrl": watch_url,
        "adFreePortalUrl": watch_url,
        "embedUrl": f"https://www.youtube-nocookie.com/embed/{vid}?autoplay=1&rel=0",
        "thumbnailUrl": thumb_url,
        "jsonLd": {
            "@context": "https://schema.org",
            "@type": "VideoObject",
            "name": title,
            "description": (
                f'Watch "{title}" by {channel} completely ad-free with speech transcripts, '
                "chapters, and study notes on DevTube."
            ),
            "thumbnailUrl": [thumb_url],
            "embedUrl": f"https://www.youtube-nocookie.com/embed/{vid}",
            "url": watch_url,
            "publisher": {
                "@type": "Organization",
                "name": "DevTube",
                "url": clean_origin,
            },
        },
    }


def _filter_agent_catalog(
    q: str = "",
    domain: str = "",
    level: str = "",
    lang: str = "",
    limit: int = 10,
) -> list[dict[str, Any]]:
    """Filter and score KNOWN_SERVER_CATALOG items by query, domain, level, and language."""
    terms = [t for t in str(q or "").lower().split() if t]
    dom_lower = str(domain or "").strip().lower()
    lvl_lower = str(level or "").strip().lower()
    lang_lower = str(lang or "").strip().lower()

    scored: list[tuple[int, dict[str, Any]]] = []
    for item in KNOWN_SERVER_CATALOG:
        haystack = " ".join([
            str(item.get("title") or ""),
            str(item.get("channel") or ""),
            str(item.get("domain") or ""),
            str(item.get("category") or ""),
            " ".join(item.get("tags") or []),
        ]).lower()
        score = 10 if not terms else 0
        for term in terms:
            aliases = _SEARCH_ALIASES.get(term, [term])
            if any(a in haystack for a in aliases):
                score += 30
        if dom_lower and dom_lower not in str(item.get("domain") or "").lower():
            score -= 25
        item_level = str(item.get("level") or "").lower()
        if lvl_lower and lvl_lower != "all" and item_level and item_level != lvl_lower:
            score -= 10
        item_lang = str(item.get("language") or "english").lower()
        if lang_lower and lang_lower != "all" and item_lang != lang_lower:
            score -= 10
        if score > 0:
            scored.append((score, item))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    safe_limit = max(1, min(25, int(limit or 10)))
    return [entry[1] for entry in scored[:safe_limit]]


@app.get("/api/agent/discover")
def api_agent_discover(
    request: Request,
    q: str = "",
    domain: str = "",
    level: str = "",
    lang: str = "",
    limit: int = 8,
    t: int = 0,
    includeTranscript: int = 0,
):
    """AI-Agent Discovery Gateway returning ad-free deep links and schema.org VideoObject metadata."""
    import urllib.parse
    import urllib.request

    safe_limit = max(1, min(25, int(limit or 8)))
    start_sec = max(0, int(t or 0))
    origin = str(request.base_url).rstrip("/")
    clean_q = q.strip()

    combined = list(_filter_agent_catalog(q=clean_q, domain=domain, level=level, lang=lang, limit=safe_limit))
    if clean_q and len(combined) < safe_limit:
        existing_vids = {str(v.get("videoId") or v.get("id")) for v in combined}
        try:
            search_url = f"https://www.youtube.com/results?search_query={urllib.parse.quote(clean_q)}&sp=EgIQAQ%253D%253D"
            req = urllib.request.Request(
                search_url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
                    "Accept-Language": "en-US,en;q=0.9",
                    "Cookie": "SOCS=CAI",
                },
            )
            with urllib.request.urlopen(req, timeout=2.5) as r:
                html = r.read().decode("utf-8", errors="ignore")
            live_matches = _extract_yt_search_matches_from_html(
                html,
                safe_limit - len(combined),
                existing_vids,
                id_prefix="yt-agent",
            )
            combined.extend(live_matches)
        except Exception:
            pass

    results = []
    for item in combined[:safe_limit]:
        mapped = _build_agent_video_item(item, origin, start_sec)
        if includeTranscript:
            mapped["transcriptUrl"] = f"{origin}/api/youtube/transcript?v={urllib.parse.quote(mapped['videoId'])}"
        results.append(mapped)

    return {
        "success": True,
        "engine": "devtube-agent-discover",
        "query": clean_q,
        "domain": domain.strip(),
        "level": level.strip(),
        "lang": lang.strip(),
        "startSeconds": start_sec,
        "total": len(results),
        "results": results,
    }


@app.get("/api/agent/recommend")
def api_agent_recommend(
    request: Request,
    role: str = "",
    goal: str = "",
    level: str = "",
    limit: int = 6,
):
    """AI-Agent Curriculum Recommender returning structured watch paths for a developer role & goal."""
    safe_limit = max(1, min(12, int(limit or 6)))
    origin = str(request.base_url).rstrip("/")
    combined_query = " ".join(p for p in [role.strip(), goal.strip()] if p)
    matched = _filter_agent_catalog(q=combined_query, level=level, limit=safe_limit)
    if not matched and combined_query:
        matched = _filter_agent_catalog(level=level, limit=safe_limit)
    recommendations = [_build_agent_video_item(item, origin, 0) for item in matched]
    return {
        "success": True,
        "engine": "devtube-agent-recommender",
        "role": role.strip(),
        "goal": goal.strip(),
        "level": level.strip(),
        "total": len(recommendations),
        "recommendations": recommendations,
    }


@app.get("/api/channel/resolve")
def api_resolve_youtube_channel(q: str = "", handle: str = ""):
    """Fetches real creator metadata, authentic avatar, and up to 24 newest uploads for any YouTube @handle or channel name."""
    import re
    import urllib.parse
    import urllib.request

    raw_q = (q or handle).strip()
    if not raw_q:
        return {"success": False, "error": "Missing q or handle param", "videos": []}

    yt_headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
        "Cookie": "SOCS=CAI",
    }

    channel_path = ""
    um = re.search(
        r"(?:youtube\.com/|^/?)((?:@[^/?#]+)|(?:channel/[^/?#]+)|(?:c/[^/?#]+)|(?:user/[^/?#]+))",
        raw_q,
        re.I,
    )
    if um:
        seg = re.sub(r"^(channel|c|user)/", lambda m: f"{m.group(1).lower()}/", um.group(1), flags=re.I)
        channel_path = f"/{seg}"
    elif re.match(r"^UC[a-zA-Z0-9_-]{20,}$", raw_q):
        channel_path = f"/channel/{raw_q}"
    else:
        try:
            s_url = f"https://www.youtube.com/results?search_query={urllib.parse.quote(raw_q)}&sp=EgIQAg%253D%253D"
            with urllib.request.urlopen(urllib.request.Request(s_url, headers=yt_headers), timeout=8) as r:
                s_html = r.read().decode("utf-8", errors="ignore")
            bm = re.search(r'"canonicalBaseUrl":"(/@[^"\\]+|/channel/UC[^"\\]+|/c/[^"\\]+|/user/[^"\\]+)"', s_html)
            if bm:
                channel_path = bm.group(1)
        except Exception:
            pass
        if not channel_path:
            channel_path = f"/@{re.sub(r'[^a-zA-Z0-9_-]', '', raw_q)}"

    channel_name = raw_q.lstrip("@")
    resolved_handle = channel_path[1:] if channel_path.startswith("/@") else raw_q
    avatar_url = ""
    videos: list[dict] = []
    seen: set[str] = set()

    try:
        ch_url = f"https://www.youtube.com{channel_path}/videos"
        with urllib.request.urlopen(urllib.request.Request(ch_url, headers=yt_headers), timeout=10) as r:
            html = r.read().decode("utf-8", errors="ignore")
        start = html.find("ytInitialData = ")
        if start != -1:
            start += len("ytInitialData = ")
            end = html.find(";</script>", start)
            if end != -1:
                data = json.loads(html[start:end])
                meta = data.get("metadata", {}).get("channelMetadataRenderer", {})
                if meta.get("title"):
                    channel_name = meta["title"].strip()
                thumbs = meta.get("avatar", {}).get("thumbnails", [])
                if thumbs:
                    avatar_url = thumbs[-1].get("url", "")

                def walk_ch(obj: Any) -> None:
                    if len(videos) >= 24:
                        return
                    if isinstance(obj, dict):
                        if "lockupViewModel" in obj:
                            lv = obj["lockupViewModel"]
                            vid = lv.get("contentId")
                            t_str = lv.get("metadata", {}).get("lockupMetadataViewModel", {}).get("title", {}).get("content", "")
                            overlays = lv.get("contentImage", {}).get("thumbnailViewModel", {}).get("overlays", [])
                            dur_str = ""
                            if overlays and isinstance(overlays[0], dict):
                                badges = overlays[0].get("thumbnailBottomOverlayViewModel", {}).get("badges", [])
                                if badges and isinstance(badges[0], dict):
                                    dur_str = badges[0].get("thumbnailBadgeViewModel", {}).get("text", "")
                            if vid and len(vid) == 11 and vid not in seen and t_str:
                                seen.add(vid)
                                videos.append({
                                    "id": f"chan-{vid}",
                                    "videoId": vid,
                                    "title": str(t_str).strip(),
                                    "channel": channel_name,
                                    "duration": _parse_duration_text(dur_str),
                                    "url": f"https://www.youtube.com/watch?v={vid}",
                                    "thumbnailUrl": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
                                    "viewCount": 100000,
                                    "source": "search",
                                    "category": "Channel Uploads",
                                })
                        if "videoRenderer" in obj:
                            vr = obj["videoRenderer"]
                            vid = vr.get("videoId")
                            if vid and len(vid) == 11 and vid not in seen:
                                seen.add(vid)
                                t_obj = vr.get("title", {})
                                t_str = t_obj.get("simpleText") or "".join(x.get("text", "") for x in t_obj.get("runs", []))
                                dur_str = vr.get("lengthText", {}).get("simpleText", "")
                                if t_str.strip():
                                    videos.append({
                                        "id": f"chan-{vid}",
                                        "videoId": vid,
                                        "title": t_str.strip(),
                                        "channel": channel_name,
                                        "duration": _parse_duration_text(dur_str),
                                        "url": f"https://www.youtube.com/watch?v={vid}",
                                        "thumbnailUrl": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
                                        "viewCount": 100000,
                                        "source": "search",
                                        "category": "Channel Uploads",
                                    })
                        for val in obj.values():
                            walk_ch(val)
                    elif isinstance(obj, list):
                        for it in obj:
                            walk_ch(it)

                walk_ch(data)
    except Exception as exc:
        print(f"[ChannelResolve] {exc}")

    return {
        "success": len(videos) > 0,
        "channelName": channel_name,
        "handle": resolved_handle,
        "avatarUrl": avatar_url,
        "channelUrl": f"https://www.youtube.com{channel_path}",
        "total": len(videos),
        "videos": videos,
    }


@app.get("/api/youtube/transcript")
def api_youtube_transcript(v: str = ""):
    """Fetches timed speech captions & timestamped chapters from YouTube Android InnerTube API."""
    import html as html_lib
    import re
    import urllib.request

    vid = v.strip()
    if len(vid) != 11:
        return {"success": False, "error": "Invalid videoId", "segments": [], "chapters": []}

    language = "en"
    segments: list[dict] = []
    chapters: list[dict] = []

    try:
        payload = json.dumps({"context": {"client": {"clientName": "ANDROID", "clientVersion": "20.10.38"}}, "videoId": vid}).encode()
        req = urllib.request.Request(
            "https://www.youtube.com/youtubei/v1/player",
            data=payload,
            headers={"Content-Type": "application/json", "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14)"},
        )
        with urllib.request.urlopen(req, timeout=10) as r:
            p_data = json.loads(r.read().decode("utf-8", errors="ignore"))

        desc = p_data.get("videoDetails", {}).get("shortDescription", "")
        for line in desc.splitlines():
            cm = re.match(r"^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s+[-–—]?\s*(.+)$", line.strip())
            if cm:
                hrs = int(cm.group(1)) if cm.group(1) else 0
                mins = int(cm.group(2))
                secs = int(cm.group(3))
                label = cm.group(4).strip()
                if label and len(label) <= 100:
                    chapters.append({"time": hrs * 3600 + mins * 60 + secs, "label": label})

        tracks = p_data.get("captions", {}).get("playerCaptionsTracklistRenderer", {}).get("captionTracks", [])
        preferred = (
            next((t for t in tracks if t.get("languageCode") == "en" and not t.get("kind")), None)
            or next((t for t in tracks if str(t.get("languageCode", "")).startswith("en")), None)
            or (tracks[0] if tracks else None)
        )
        if preferred and preferred.get("baseUrl"):
            language = preferred.get("languageCode", "en")
            with urllib.request.urlopen(urllib.request.Request(preferred["baseUrl"], headers={"User-Agent": "Mozilla/5.0"}), timeout=10) as cr:
                xml_txt = cr.read().decode("utf-8", errors="ignore")
            for m in re.finditer(r'<p\b[^>]*t="(\d+)"(?:[^>]*d="(\d+)")?[^>]*>([\s\S]*?)</p>', xml_txt):
                start_sec = int(m.group(1)) // 1000
                dur_sec = max(1, round(int(m.group(2)) / 1000)) if m.group(2) else 4
                text = html_lib.unescape(re.sub(r"<[^>]+>", "", m.group(3))).replace("\n", " ").strip()
                if text:
                    segments.append({"start": start_sec, "duration": dur_sec, "text": text})
            if not segments:
                for m in re.finditer(r'<text\b[^>]*start="([\d.]+)"(?:[^>]*dur="([\d.]+)")?[^>]*>([\s\S]*?)</text>', xml_txt):
                    start_sec = int(float(m.group(1)))
                    dur_sec = max(1, round(float(m.group(2)))) if m.group(2) else 4
                    text = html_lib.unescape(re.sub(r"<[^>]+>", "", m.group(3))).replace("\n", " ").strip()
                    if text:
                        segments.append({"start": start_sec, "duration": dur_sec, "text": text})
    except Exception as exc:
        print(f"[Transcript] {exc}")

    return {
        "success": bool(segments or chapters),
        "videoId": vid,
        "language": language,
        "totalSegments": len(segments),
        "segments": segments,
        "chapters": chapters,
    }


@app.get("/api/network-info")
def api_network_info():
    """Returns local network IPv4 addresses, active Cloudflare tunnel, and production URL."""
    import socket
    hostname = socket.gethostname()
    candidate_ips = []
    try:
        _, _, ips = socket.gethostbyname_ex(hostname)
        for ip in ips:
            if not ip.startswith("127.") and not ip.startswith("169.254."):
                candidate_ips.append(ip)
    except Exception:
        pass

    if not candidate_ips:
        candidate_ips = ["127.0.0.1"]

    primary_ip = candidate_ips[0]
    cloudflare_url = _detect_cloudflare_tunnel_url()
    cf_config = _load_cloudflare_config()
    production_url = cf_config.get("productionUrl") or None

    return {
        "hostname": hostname,
        "primaryIp": primary_ip,
        "allIps": candidate_ips,
        "port": 3000,
        "mobileUrl": production_url or cloudflare_url or f"http://{primary_ip}:3000",
        "localWifiUrl": f"http://{primary_ip}:3000",
        "cloudflareUrl": cloudflare_url,
        "productionUrl": production_url,
    }


# ==============================================================================
# Real-Time Live Sync, Custom Videos & Cloudflare Reload Management
# ==============================================================================
_ROOT_DIR = Path(__file__).resolve().parent.parent
_DATA_DIR = _ROOT_DIR / "data"
_CUSTOM_VIDEOS_FILE = _DATA_DIR / "custom_videos.json"
_CF_URL_FILE = _ROOT_DIR / ".cloudflare_url"
_CF_CONFIG_FILE = _ROOT_DIR / ".cloudflare_config.json"
_PUBLIC_LIVE_CONFIG_FILE = _ROOT_DIR / "public" / "live-config.json"

sync_subscribers: list[asyncio.Queue] = []
_managed_tunnel_proc = None


def _load_cloudflare_config() -> dict:
    if _CF_CONFIG_FILE.exists():
        try:
            return json.loads(_CF_CONFIG_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    if _PUBLIC_LIVE_CONFIG_FILE.exists():
        try:
            return json.loads(_PUBLIC_LIVE_CONFIG_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def _write_live_config(production_url: Optional[str], tunnel_url: Optional[str]) -> None:
    try:
        data = {
            "productionUrl": (production_url or "").strip(),
            "tunnelUrl": (tunnel_url or "").strip(),
            "updatedAt": int(__import__("time").time() * 1000),
        }
        _CF_CONFIG_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")
        _PUBLIC_LIVE_CONFIG_FILE.parent.mkdir(parents=True, exist_ok=True)
        _PUBLIC_LIVE_CONFIG_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")
    except Exception as exc:
        print(f"[LiveConfig] Could not persist live-config: {exc}")


def _detect_cloudflare_tunnel_url() -> Optional[str]:
    import glob
    import re

    if _CF_URL_FILE.exists():
        try:
            val = _CF_URL_FILE.read_text(encoding="utf-8").strip()
            if val.startswith("https://") and "trycloudflare.com" in val:
                return val
        except Exception:
            pass

    try:
        task_logs = glob.glob(str(Path.home() / ".gemini" / "antigravity" / "brain" / "*" / ".system_generated" / "tasks" / "*.log"))
        for f in sorted(task_logs, key=os.path.getmtime, reverse=True):
            try:
                content = Path(f).read_text(encoding="utf-8", errors="ignore")
                matches = re.findall(r"https://[a-zA-Z0-9\-]+\.trycloudflare\.com", content)
                if matches:
                    return matches[-1]
            except Exception:
                continue
    except Exception:
        pass
    return None


def _compute_live_version() -> dict:
    import hashlib
    dist_ver_path = _ROOT_DIR / "dist" / "version.json"
    dist_info = {}
    if dist_ver_path.exists():
        try:
            dist_info = json.loads(dist_ver_path.read_text(encoding="utf-8"))
        except Exception:
            pass

    latest_mtime = 0.0
    src_dir = _ROOT_DIR / "src"
    for folder in (src_dir, _ROOT_DIR / "public"):
        if folder.exists():
            for p in folder.rglob("*"):
                if p.is_file():
                    try:
                        m = p.stat().st_mtime
                        if m > latest_mtime:
                            latest_mtime = m
                    except Exception:
                        pass

    idx = _ROOT_DIR / "index.html"
    if idx.exists():
        latest_mtime = max(latest_mtime, idx.stat().st_mtime)

    raw_sig = f"{dist_info.get('buildId', 'dev')}-{int(latest_mtime * 1000)}"
    sig = hashlib.sha1(raw_sig.encode("utf-8")).hexdigest()[:12]
    return {
        "buildId": dist_info.get("buildId", sig),
        "liveSig": sig,
        "buildTime": dist_info.get("buildTime", int(latest_mtime * 1000)),
        "sourceModifiedAt": int(latest_mtime * 1000),
    }


async def _push_sync_event(event_type: str, payload: dict) -> int:
    dead = []
    msg = {"event": event_type, "data": payload}
    for q in sync_subscribers:
        try:
            await q.put(msg)
        except Exception:
            dead.append(q)
    for q in dead:
        if q in sync_subscribers:
            sync_subscribers.remove(q)
    return len(sync_subscribers)


@app.get("/api/version")
def api_get_version():
    """Returns real-time workspace & build signature so Cloudflare/APK reload immediately on changes."""
    return _compute_live_version()


@app.get("/api/live-sync/stream")
async def api_live_sync_stream(request: Request, lastEventId: str = ""):
    """SSE stream delivering instant reload, Cloudflare URL updates, and pasted video links to Web & APK."""
    import time
    q: asyncio.Queue = asyncio.Queue()
    sync_subscribers.append(q)
    resume_id = (lastEventId or request.headers.get("last-event-id") or "").strip()

    async def event_generator():
        ver = _compute_live_version()
        cf_url = _detect_cloudflare_tunnel_url()
        cfg = _load_cloudflare_config()
        yield f"event: connected\ndata: {json.dumps({'version': ver, 'cloudflareUrl': cf_url, 'productionUrl': cfg.get('productionUrl')})}\n\n"
        if resume_id:
            idx = next((i for i, e in enumerate(recent_api_events) if e.get("id") == resume_id), None)
            missed = list(reversed(recent_api_events[:idx])) if idx is not None else []
            for m in missed[:20]:
                yield f"id: {m['id']}\nevent: api_event\ndata: {json.dumps(m)}\n\n"
        try:
            while True:
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield f"event: {msg['event']}\ndata: {json.dumps(msg['data'])}\n\n"
                except asyncio.TimeoutError:
                    yield f"event: ping\ndata: {json.dumps({'ts': int(time.time()), 'version': _compute_live_version()})}\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            if q in sync_subscribers:
                sync_subscribers.remove(q)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*",
        },
    )


class LiveReloadRequest(BaseModel):
    reason: str = "Manual website & APK refresh"
    hardReload: bool = True


@app.post("/api/live-sync/reload")
async def api_trigger_live_reload(req: LiveReloadRequest = LiveReloadRequest()):
    """Forces all connected Web browsers, Cloudflare tabs, and Android APKs to reload immediately."""
    import time
    ver = _compute_live_version()
    payload = {
        "reason": req.reason,
        "hardReload": req.hardReload,
        "version": ver,
        "timestamp": int(time.time() * 1000),
    }
    count = await _push_sync_event("reload", payload)
    # Also notify toast subscribers
    await api_broadcast_notification(
        BroadcastNotificationRequest(
            title="⚡ Live Reload Synced",
            message=req.reason,
            type="success",
        )
    )
    return {"success": True, "clients": count, **payload}


class CloudflareConfigRequest(BaseModel):
    productionUrl: str = ""


@app.get("/api/cloudflare/status")
def api_cloudflare_status():
    cfg = _load_cloudflare_config()
    tunnel_url = _detect_cloudflare_tunnel_url()
    return {
        "tunnelUrl": tunnel_url,
        "productionUrl": cfg.get("productionUrl") or "",
        "active": bool(tunnel_url or cfg.get("productionUrl")),
        "tunnelExeExists": (_ROOT_DIR / "cloudflared.exe").exists(),
        "version": _compute_live_version(),
    }


@app.post("/api/cloudflare/config")
async def api_cloudflare_save_config(req: CloudflareConfigRequest):
    tunnel_url = _detect_cloudflare_tunnel_url()
    clean_prod = req.productionUrl.strip().rstrip("/")
    _write_live_config(clean_prod, tunnel_url)
    await _push_sync_event("cloudflare", {"productionUrl": clean_prod, "tunnelUrl": tunnel_url})
    return {"success": True, "productionUrl": clean_prod, "tunnelUrl": tunnel_url}


@app.post("/api/cloudflare/reload")
async def api_cloudflare_reload_tunnel():
    """Restarts Cloudflare Quick Tunnel (when cloudflared.exe is present) and broadcasts new URL + reload."""
    global _managed_tunnel_proc
    import re
    import subprocess
    import time

    exe_path = _ROOT_DIR / "cloudflared.exe"
    cfg = _load_cloudflare_config()
    prod_url = cfg.get("productionUrl") or ""

    if not exe_path.exists():
        # Static/Cloud-only or missing exe: still broadcast reload to all Cloudflare/APK clients!
        ver = _compute_live_version()
        await _push_sync_event("reload", {"reason": "Cloudflare & APK cache reload", "version": ver, "timestamp": int(time.time() * 1000)})
        return {
            "success": True,
            "restartedTunnel": False,
            "cloudflareUrl": _detect_cloudflare_tunnel_url(),
            "productionUrl": prod_url,
            "message": "Broadcasted live reload to all Cloudflare & APK clients.",
        }

    # Stop existing cloudflared processes cleanly so port/tunnel refreshes cleanly
    try:
        if _managed_tunnel_proc and _managed_tunnel_proc.poll() is None:
            _managed_tunnel_proc.terminate()
        if os.name == "nt":
            subprocess.run(["taskkill", "/F", "/IM", "cloudflared.exe"], capture_output=True, timeout=4)
    except Exception:
        pass

    log_path = _ROOT_DIR / ".cloudflared_live.log"
    try:
        log_fp = open(log_path, "w", encoding="utf-8", errors="ignore")
        _managed_tunnel_proc = subprocess.Popen(
            [str(exe_path), "tunnel", "--url", "http://127.0.0.1:3000", "--http-host-header", "localhost:3000"],
            cwd=str(_ROOT_DIR),
            stdout=log_fp,
            stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
    except Exception as exc:
        return {"success": False, "error": f"Failed to launch cloudflared: {exc}"}

    new_url = None
    deadline = time.time() + 12.0
    while time.time() < deadline:
        await asyncio.sleep(0.5)
        try:
            text = log_path.read_text(encoding="utf-8", errors="ignore")
            matches = re.findall(r"https://[a-zA-Z0-9\-]+\.trycloudflare\.com", text)
            if matches:
                new_url = matches[-1]
                break
        except Exception:
            pass

    if new_url:
        _CF_URL_FILE.write_text(new_url, encoding="utf-8")
        _write_live_config(prod_url, new_url)
        await _push_sync_event("cloudflare", {"tunnelUrl": new_url, "productionUrl": prod_url})
        await _push_sync_event("reload", {"reason": f"Cloudflare Tunnel reloaded: {new_url}", "version": _compute_live_version(), "timestamp": int(time.time() * 1000)})
        return {
            "success": True,
            "restartedTunnel": True,
            "cloudflareUrl": new_url,
            "productionUrl": prod_url,
            "message": f"Cloudflare Tunnel reloaded cleanly: {new_url}",
        }

    return {
        "success": False,
        "restartedTunnel": True,
        "cloudflareUrl": _detect_cloudflare_tunnel_url(),
        "productionUrl": prod_url,
        "message": "cloudflared started; check network connectivity if URL takes longer.",
    }


def _load_custom_videos() -> list[dict]:
    if not _CUSTOM_VIDEOS_FILE.exists():
        return []
    try:
        data = json.loads(_CUSTOM_VIDEOS_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _save_custom_videos(items: list[dict]) -> None:
    _DATA_DIR.mkdir(parents=True, exist_ok=True)
    _CUSTOM_VIDEOS_FILE.write_text(json.dumps(items, indent=2), encoding="utf-8")


@app.get("/api/custom-videos")
def api_get_custom_videos():
    items = _load_custom_videos()
    return {"total": len(items), "items": items}


@app.post("/api/custom-videos")
async def api_add_custom_video(video: dict):
    vid = (video.get("videoId") or "").strip()
    if not vid:
        return {"success": False, "error": "Missing videoId"}
    items = [it for it in _load_custom_videos() if it.get("videoId") != vid]
    items.insert(0, video)
    _save_custom_videos(items[:200])
    await _push_sync_event("video_added", video)
    return {"success": True, "item": video, "total": len(items)}


@app.delete("/api/custom-videos/{video_id}")
async def api_delete_custom_video(video_id: str):
    items = [it for it in _load_custom_videos() if it.get("videoId") != video_id and it.get("id") != video_id]
    _save_custom_videos(items)
    await _push_sync_event("video_removed", {"videoId": video_id})
    return {"success": True, "total": len(items)}


@app.get("/api/youtube/related")
def api_youtube_related_videos(v: str = "", limit: int = 16):
    """Fetch live YouTube Up-Next / Recommended videos for any video ID so they stream & sync in-portal."""
    import urllib.request

    vid = v.strip()
    if not _VALID_VID_RE.match(vid):
        return {"success": False, "videoId": vid, "total": 0, "videos": []}

    safe_limit = max(1, min(24, int(limit or 16)))
    videos: list[dict[str, Any]] = []
    try:
        req = urllib.request.Request(
            f"https://www.youtube.com/watch?v={vid}",
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
                "Accept-Language": "en-US,en;q=0.9",
                "Cookie": "SOCS=CAI",
            },
        )
        with urllib.request.urlopen(req, timeout=8) as r:
            html_txt = r.read().decode("utf-8", errors="ignore")
        videos = _extract_yt_search_matches_from_html(
            html_txt,
            limit=safe_limit,
            existing_vids={vid},
            id_prefix="yt-related",
            default_category="Live YouTube Recommended",
            prefer_secondary=True,
        )
    except Exception:
        videos = []

    return {
        "success": len(videos) > 0,
        "videoId": vid,
        "total": len(videos),
        "videos": videos,
    }


@app.get("/api/youtube/resolve")
def api_resolve_youtube_metadata(v: str):
    """Server-side YouTube & YouTube Premium/Music oEmbed metadata resolver (bypasses browser/WebView CORS)."""
    import urllib.parse
    import urllib.request

    vid = v.strip()
    watch_url = f"https://www.youtube.com/watch?v={vid}"
    endpoints = [
        f"https://www.youtube.com/oembed?url={urllib.parse.quote(watch_url, safe='')}&format=json",
        f"https://noembed.com/embed?url={urllib.parse.quote(watch_url, safe='')}",
    ]
    for url in endpoints:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=4) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="ignore"))
                if data.get("title"):
                    return {
                        "videoId": vid,
                        "title": data.get("title"),
                        "author": data.get("author_name") or "YouTube Creator",
                        "thumbnailUrl": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
                    }
        except Exception:
            continue
    return {"videoId": vid, "title": None, "author": None, "thumbnailUrl": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg"}


def _parse_iso8601_duration(iso_str: str) -> int:
    if not iso_str:
        return 0
    m = re.match(r"^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$", str(iso_str).strip(), re.I)
    if not m:
        return 0
    days = int(m.group(1) or 0)
    hrs = int(m.group(2) or 0)
    mins = int(m.group(3) or 0)
    secs = int(m.group(4) or 0)
    return days * 86400 + hrs * 3600 + mins * 60 + secs


def _parse_duration_text(dur_str: str) -> int:
    if not dur_str:
        return 0
    cleaned = str(dur_str).strip()
    if cleaned.upper().startswith("P"):
        return _parse_iso8601_duration(cleaned)
    parts = [p.strip() for p in cleaned.split(":") if p.strip().isdigit()]
    if len(parts) == 3:
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
    if len(parts) == 2:
        return int(parts[0]) * 60 + int(parts[1])
    if len(parts) == 1:
        return int(parts[0])
    return 0


_VIDEO_DURATION_CACHE_FILE = Path(__file__).resolve().parent.parent / "data" / "video_durations_cache.json"


def _load_duration_cache() -> dict[str, int]:
    try:
        if _VIDEO_DURATION_CACHE_FILE.exists():
            raw = json.loads(_VIDEO_DURATION_CACHE_FILE.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                return {str(k): int(v) for k, v in raw.items() if isinstance(v, (int, float)) and int(v) > 0}
    except Exception:
        pass
    return {}


def _save_duration_cache(cache: dict[str, int]) -> None:
    try:
        _VIDEO_DURATION_CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        _VIDEO_DURATION_CACHE_FILE.write_text(json.dumps(cache), encoding="utf-8")
    except Exception:
        pass


_VIDEO_DURATION_CACHE: dict[str, int] = _load_duration_cache()


def _resolve_video_durations_batch(video_ids: list[str]) -> dict[str, int]:
    """Resolves exact durations in seconds via YouTube Data API v3 contentDetails.duration (PT#H#M#S) or InnerTube."""
    import urllib.parse
    import urllib.request

    clean_ids = [vid.strip() for vid in dict.fromkeys(video_ids) if _VALID_VID_RE.match((vid or "").strip())]
    out: dict[str, int] = {}
    missing: list[str] = []
    for vid in clean_ids:
        cached = _VIDEO_DURATION_CACHE.get(vid)
        if cached and cached > 0:
            out[vid] = cached
        else:
            missing.append(vid)

    if not missing:
        return out

    yt_api_key = (os.environ.get("YOUTUBE_API_KEY") or "").strip()
    if yt_api_key:
        for i in range(0, len(missing), 50):
            chunk = missing[i : i + 50]
            try:
                api_url = (
                    "https://www.googleapis.com/youtube/v3/videos"
                    f"?part=contentDetails&id={urllib.parse.quote(','.join(chunk))}&key={urllib.parse.quote(yt_api_key)}"
                )
                with urllib.request.urlopen(urllib.request.Request(api_url, headers={"User-Agent": "DevTube/1.0"}), timeout=6) as r:
                    data = json.loads(r.read().decode("utf-8", errors="ignore"))
                for item in data.get("items", []):
                    vid = item.get("id")
                    iso = item.get("contentDetails", {}).get("duration", "")
                    sec = _parse_iso8601_duration(iso)
                    if vid and sec > 0:
                        out[vid] = sec
                        _VIDEO_DURATION_CACHE[vid] = sec
            except Exception as exc:
                print(f"[DurationAPI] {exc}")

    still_missing = [vid for vid in missing if vid not in out][:120]
    if still_missing:
        def _fetch_one_innertube(vid: str) -> tuple[str, int]:
            try:
                payload = json.dumps({
                    "context": {"client": {"clientName": "ANDROID", "clientVersion": "20.10.38"}},
                    "videoId": vid,
                }).encode()
                req = urllib.request.Request(
                    "https://www.youtube.com/youtubei/v1/player",
                    data=payload,
                    headers={
                        "Content-Type": "application/json",
                        "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14)",
                    },
                )
                with urllib.request.urlopen(req, timeout=4.5) as r:
                    p_data = json.loads(r.read().decode("utf-8", errors="ignore"))
                sec = int(p_data.get("videoDetails", {}).get("lengthSeconds") or 0)
                if sec > 0:
                    return (vid, sec)
            except Exception:
                pass
            # Fallback: watch HTML lengthSeconds / itemprop duration
            try:
                watch_req = urllib.request.Request(
                    f"https://www.youtube.com/watch?v={vid}",
                    headers={
                        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
                        "Cookie": "SOCS=CAI",
                    },
                )
                with urllib.request.urlopen(watch_req, timeout=4.5) as wr:
                    html = wr.read().decode("utf-8", errors="ignore")
                lm = re.search(r'"lengthSeconds":"(\d+)"', html) or re.search(r'itemprop="duration"[^>]*content="(PT[^"]+)"', html, re.I)
                if lm:
                    val = lm.group(1)
                    sec = _parse_iso8601_duration(val) if val.upper().startswith("P") else int(val)
                    return (vid, sec)
            except Exception:
                pass
            return (vid, 0)

        with ThreadPoolExecutor(max_workers=8) as pool:
            for vid, sec in pool.map(_fetch_one_innertube, still_missing):
                if sec > 0:
                    out[vid] = sec
                    _VIDEO_DURATION_CACHE[vid] = sec

    if out:
        _save_duration_cache(_VIDEO_DURATION_CACHE)
    return out


@app.get("/api/videos/durations")
def api_resolve_video_durations(ids: str = ""):
    """Batch-resolves real YouTube video durations for backfilling local-first records."""
    raw_ids = [s.strip() for s in ids.split(",") if s.strip()][:60]
    durations = _resolve_video_durations_batch(raw_ids)
    return {"success": True, "total": len(durations), "durations": durations}


@app.get("/api/playlist/resolve")
def api_resolve_youtube_playlist(list: str = "", v: str = ""):
    """Fetches all videos from ANY YouTube playlist URL or ID so users can import & play an entire series in DevTube."""
    import re
    import urllib.request
    import xml.etree.ElementTree as ET

    raw_list = list.strip()
    m = re.search(r"[?&]list=([a-zA-Z0-9_-]+)", raw_list)
    playlist_id = m.group(1) if m else raw_list
    if not playlist_id or len(playlist_id) < 6:
        return {"success": False, "error": "Invalid playlist ID", "videos": []}

    first_vid = v.strip()
    if not first_vid:
        vm = re.search(r"[?&]v=([a-zA-Z0-9_-]{11})", raw_list)
        if vm:
            first_vid = vm.group(1)

    playlist_title = f"YouTube Playlist ({playlist_id})"
    playlist_author = "YouTube Creator"
    rss_videos: list[dict] = []

    # Step 1: Fetch RSS feed for instant title, author & fallback first 15 videos
    try:
        rss_url = f"https://www.youtube.com/feeds/videos.xml?playlist_id={playlist_id}"
        req = urllib.request.Request(rss_url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=8) as r:
            xml_txt = r.read().decode("utf-8", errors="ignore")
        root = ET.fromstring(xml_txt)
        ns = {"atom": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}
        feed_title = root.findtext("atom:title", "", ns)
        if feed_title:
            playlist_title = feed_title.strip()
        feed_author = root.findtext("atom:author/atom:name", "", ns)
        if feed_author:
            playlist_author = feed_author.strip()
        for entry in root.findall("atom:entry", ns):
            vid_el = entry.find("yt:videoId", ns)
            tit_el = entry.find("atom:title", ns)
            auth_el = entry.find("atom:author/atom:name", ns)
            if vid_el is not None and vid_el.text:
                vid_id = vid_el.text.strip()
                if not first_vid:
                    first_vid = vid_id
                rss_videos.append({
                    "videoId": vid_id,
                    "title": (tit_el.text or f"Episode {len(rss_videos) + 1}").strip() if tit_el is not None else f"Video ({vid_id})",
                    "channel": (auth_el.text or playlist_author).strip() if auth_el is not None else playlist_author,
                    "duration": 0,
                    "url": f"https://www.youtube.com/watch?v={vid_id}",
                    "thumbnailUrl": f"https://i.ytimg.com/vi/{vid_id}/mqdefault.jpg",
                })
    except Exception as exc:
        print(f"[PlaylistResolve RSS] {exc}")

    # Step 2: Fetch watch?v={first_vid}&list={playlist_id} to extract full playlist (40-200 videos)
    full_videos: list[dict] = []
    seen_ids: set[str] = set()
    if first_vid:
        try:
            watch_url = f"https://www.youtube.com/watch?v={first_vid}&list={playlist_id}"
            req = urllib.request.Request(
                watch_url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
                    "Accept-Language": "en-US,en;q=0.9",
                    "Cookie": "SOCS=CAI",
                },
            )
            with urllib.request.urlopen(req, timeout=10) as r:
                html = r.read().decode("utf-8", errors="ignore")
            start = html.find("ytInitialData = ")
            if start != -1:
                start += len("ytInitialData = ")
                end = html.find(";</script>", start)
                if end != -1:
                    data = json.loads(html[start:end])

                    def walk(obj: Any) -> None:
                        if isinstance(obj, dict):
                            if "playlistPanelRenderer" in obj:
                                pl_title = obj["playlistPanelRenderer"].get("title")
                                if isinstance(pl_title, str) and pl_title.strip():
                                    nonlocal playlist_title
                                    playlist_title = pl_title.strip()
                            if "playlistPanelVideoRenderer" in obj:
                                vr = obj["playlistPanelVideoRenderer"]
                                vid = vr.get("videoId")
                                if vid and len(vid) == 11 and vid not in seen_ids:
                                    seen_ids.add(vid)
                                    t_obj = vr.get("title", {})
                                    t_str = t_obj.get("simpleText") or "".join(x.get("text", "") for x in t_obj.get("runs", []))
                                    ch_str = "".join(x.get("text", "") for x in vr.get("shortBylineText", {}).get("runs", [])) or playlist_author
                                    dur_txt = vr.get("lengthText", {}).get("simpleText", "")
                                    full_videos.append({
                                        "videoId": vid,
                                        "title": t_str.strip() or f"Video ({vid})",
                                        "channel": ch_str.strip() or playlist_author,
                                        "duration": _parse_duration_text(dur_txt),
                                        "url": f"https://www.youtube.com/watch?v={vid}",
                                        "thumbnailUrl": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
                                    })
                            for val in obj.values():
                                walk(val)
                        elif isinstance(obj, __import__("builtins").list):
                            for it in obj:
                                walk(it)

                    walk(data)
        except Exception as exc:
            print(f"[PlaylistResolve HTML] {exc}")

    videos = full_videos if len(full_videos) >= len(rss_videos) and full_videos else rss_videos
    return {
        "success": len(videos) > 0,
        "playlistId": playlist_id,
        "title": playlist_title,
        "author": playlist_author,
        "total": len(videos),
        "videos": videos,
    }


# In-memory real-time SSE notification subscriber queues
notification_subscribers: list[asyncio.Queue] = []


class BroadcastNotificationRequest(BaseModel):
    title: str
    message: str
    type: str = "info"
    url: Optional[str] = None
    metadata: Optional[dict] = None


@app.post("/api/notifications/broadcast")
async def api_broadcast_notification(req: BroadcastNotificationRequest):
    """Broadcast real-time notification to all connected web and mobile clients."""
    import time
    notif = {
        "id": f"notif_{int(time.time() * 1000)}",
        "title": req.title,
        "message": req.message,
        "type": req.type,
        "url": req.url,
        "metadata": req.metadata or {},
        "timestamp": int(time.time() * 1000),
    }
    dead = []
    for q in notification_subscribers:
        try:
            await q.put(notif)
        except Exception:
            dead.append(q)
    for q in dead:
        if q in notification_subscribers:
            notification_subscribers.remove(q)
    return {"success": True, "delivered": len(notification_subscribers), "notification": notif}


_ROOM_SYNC_STATES: dict[str, dict[str, Any]] = {}
_FCM_TOKENS_FILE = Path(__file__).resolve().parent.parent / "data" / "fcm_tokens.json"


class RoomSyncPayload(BaseModel):
    roomId: str
    videoId: str
    hostId: str = "host"
    playbackState: str = "PLAYING"
    anchorPositionSec: float = 0.0
    playbackRate: float = 1.0
    activeParticipants: int = 1
    sequence: int = 0


@app.get("/api/rooms/sync")
def api_get_room_sync(roomId: str = ""):
    """Returns authoritative Co-Watch room playback state with server clock timestamp for drift-free sync."""
    clean = roomId.strip()
    now_ms = int(time.time() * 1000)
    state = _ROOM_SYNC_STATES.get(clean)
    return {
        "success": bool(state),
        "serverTime": now_ms,
        "room": state,
    }


@app.post("/api/rooms/sync")
async def api_post_room_sync(payload: RoomSyncPayload):
    """Updates Co-Watch room anchor state monotonically by sequence & broadcasts to connected SSE clients."""
    clean = payload.roomId.strip()
    if not clean:
        return {"success": False, "error": "Missing roomId"}
    now_ms = int(time.time() * 1000)
    cur = _ROOM_SYNC_STATES.get(clean)
    if cur and payload.sequence > 0 and payload.sequence < int(cur.get("sequence") or 0):
        return {"success": True, "ignoredStale": True, "serverTime": now_ms, "room": cur}

    next_seq = max(payload.sequence, (int(cur.get("sequence") or 0) + 1) if cur else 1)
    state = {
        "roomId": clean,
        "videoId": payload.videoId.strip(),
        "hostId": payload.hostId.strip() or "host",
        "playbackState": "PAUSED" if payload.playbackState.upper() == "PAUSED" else "PLAYING",
        "anchorPositionSec": max(0.0, float(payload.anchorPositionSec)),
        "anchorServerTimestampMs": now_ms,
        "playbackRate": max(0.5, min(2.5, float(payload.playbackRate or 1.0))),
        "activeParticipants": max(1, int(payload.activeParticipants)),
        "sequence": next_seq,
    }
    _ROOM_SYNC_STATES[clean] = state
    await _push_sync_event("room_sync", state)
    return {"success": True, "serverTime": now_ms, "room": state}


class FcmRegisterRequest(BaseModel):
    token: str
    deviceId: str = ""
    platform: str = "android"
    topics: list[str] = ["catalog_delta", "cowatch_invite"]


@app.post("/api/push/register-token")
def api_register_fcm_token(req: FcmRegisterRequest):
    """Registers an Android FCM device token for background wake-ups (COWATCH_INVITE / CATALOG_DELTA)."""
    tok = req.token.strip()
    if not tok:
        return {"success": False, "error": "Missing FCM token"}
    try:
        existing = json.loads(_FCM_TOKENS_FILE.read_text(encoding="utf-8")) if _FCM_TOKENS_FILE.exists() else {}
    except Exception:
        existing = {}
    existing[tok] = {
        "deviceId": req.deviceId,
        "platform": req.platform,
        "topics": req.topics,
        "updatedAt": int(time.time() * 1000),
    }
    _FCM_TOKENS_FILE.parent.mkdir(parents=True, exist_ok=True)
    _FCM_TOKENS_FILE.write_text(json.dumps(existing, indent=2), encoding="utf-8")
    return {"success": True, "totalDevices": len(existing)}


@app.get("/api/events/recent")
def api_get_recent_events(limit: int = 30, since: int = 0):
    """Returns the latest live API calls, workspace changes, and notifications (supports delta ?since=ms)."""
    filtered = [e for e in recent_api_events if int(e.get("timestamp") or 0) > since] if since > 0 else recent_api_events
    return {"total": len(filtered), "events": filtered[: max(1, min(limit, 60))], "serverTime": int(time.time() * 1000)}


@app.get("/api/events/stream")
async def api_events_stream():
    """Unified SSE stream delivering real-time updates from ALL DevTube APIs & workspace changes."""
    q: asyncio.Queue = asyncio.Queue()
    api_event_subscribers.append(q)

    async def event_generator():
        yield f"event: connected\ndata: {json.dumps({'message': 'Subscribed to all DevTube API real-time events', 'recentCount': len(recent_api_events)})}\n\n"
        try:
            while True:
                try:
                    evt = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield f"event: api_event\ndata: {json.dumps(evt)}\n\n"
                except asyncio.TimeoutError:
                    yield f"event: ping\ndata: {int(time.time())}\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            if q in api_event_subscribers:
                api_event_subscribers.remove(q)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*",
        },
    )


@app.get("/api/notifications/stream")
async def api_notifications_stream():
    """SSE stream delivering instant notifications to browser and mobile apps."""
    import time
    q: asyncio.Queue = asyncio.Queue()
    notification_subscribers.append(q)

    async def event_generator():
        yield f"event: connected\ndata: {json.dumps({'message': 'Connected to Real-Time Notification Stream'})}\n\n"
        try:
            while True:
                try:
                    notif = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield f"event: notification\ndata: {json.dumps(notif)}\n\n"
                except asyncio.TimeoutError:
                    yield f"event: ping\ndata: {int(time.time())}\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            if q in notification_subscribers:
                notification_subscribers.remove(q)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*",
        },
    )


class GroqCurateRequest(BaseModel):
    role: str = "AI/ML Engineer & Software Developer"
    level: str = "Intermediate"
    goal: str = "Master LLMs, Agentic AI, and Full-Stack Engineering"
    videos: list[dict[str, Any]] = []
    likedVideoIds: list[str] = []
    limit: int = 6


@app.post("/api/recommendations/groq-curate")
async def api_groq_curate_recommendations(req: GroqCurateRequest):
    """Use Groq LLM (qwen/qwen3.8-27b) to generate real-time personalized recommendations

    for software developers and AI/ML roles with curriculum reasoning.
    """
    groq_key = os.environ.get("GROQ_API_KEY")
    candidates = req.videos[:30] if req.videos else []

    if groq_key and candidates:
        try:
            from groq import Groq
            client = Groq(api_key=groq_key, timeout=25.0)

            video_summaries = [
                {
                    "videoId": v.get("videoId") or v.get("id"),
                    "title": v.get("title"),
                    "channel": v.get("channel"),
                    "category": v.get("category"),
                    "domain": v.get("domain", ""),
                    "duration": v.get("duration", 600),
                    "tags": (v.get("tags") or [])[:6],
                }
                for v in candidates
            ]

            prompt = f"""You are the Chief Developer Recommendation Engine for a platform specialized in Software Engineering and AI/ML.
User Persona:
- Professional Role: {req.role}
- Experience Level: {req.level}
- Target Learning Goal: {req.goal}
- User Liked IDs: {req.likedVideoIds}

Candidate Video Catalog:
{json.dumps(video_summaries, indent=1)}

Select the best {req.limit} videos that build a coherent learning journey for this role.
Rank them from 1 to {req.limit}.
Return ONLY valid JSON matching this schema:
{{
  "personaSummary": "1-2 sentences explaining why this path achieves their goal",
  "topRoleSkills": ["Skill 1", "Skill 2", "Skill 3", "Skill 4"],
  "recommendations": [
    {{
      "videoId": "...",
      "rank": 1,
      "relevanceScore": 95,
      "badge": "Must-Watch / Foundational / Advanced",
      "reason": "Clear explanation of how this video advances their specific role and goal",
      "curriculumStep": "Step 1: Core Foundation"
    }}
  ]
}}"""

            loop = asyncio.get_event_loop()
            res = await loop.run_in_executor(
                None,
                lambda: client.chat.completions.create(
                    model="qwen/qwen3.8-27b",
                    messages=[
                        {
                            "role": "system",
                            "content": "You are a precise JSON-only recommendation engine API. Always output pure valid JSON without markdown fences."
                        },
                        {"role": "user", "content": prompt}
                    ],
                    temperature=0.2,
                    max_tokens=900
                )
            )

            raw_text = re.sub(r"<think>[\s\S]*?</think>", "", res.choices[0].message.content or "", flags=re.I).strip()
            if raw_text.startswith("```"):
                lines = raw_text.splitlines()
                if lines[0].startswith("```"):
                    lines = lines[1:]
                if lines and lines[-1].startswith("```"):
                    lines = lines[:-1]
                raw_text = "\n".join(lines).strip()

            parsed = json.loads(raw_text)
            valid_candidate_ids = {str(v.get("videoId") or v.get("id")) for v in candidates if v.get("videoId") or v.get("id")}
            clean_recs = [
                rec for rec in (parsed.get("recommendations") or [])
                if str(rec.get("videoId") or "") in valid_candidate_ids
            ]
            if clean_recs:
                return {
                    "success": True,
                    "engine": "groq-qwen3.8-27b",
                    "personaSummary": parsed.get("personaSummary", ""),
                    "topRoleSkills": parsed.get("topRoleSkills", []),
                    "recommendations": clean_recs[: max(1, req.limit)],
                    "cached": False
                }
        except Exception as e:
            print(f"[Groq Recommendation Error]: {e}, falling back to intelligent heuristic ranking...")

    # Fallback to intelligent deterministic topic ranking if Groq is unavailable or timed out
    _curate_stop = {"the", "and", "for", "with", "want", "master", "learn", "from", "this", "that", "your", "into"}
    keywords = [k.lower() for k in re.findall(r"[a-z0-9+#-]+", req.role + " " + req.goal) if len(k) > 1 and k.lower() not in _curate_stop]
    liked_set = set(req.likedVideoIds or [])
    liked_cats = {(v.get("category") or "").lower() for v in candidates if (v.get("videoId") or v.get("id")) in liked_set and v.get("category")}
    scored = []
    for v in candidates:
        vid_id = v.get("videoId") or v.get("id")
        title = (v.get("title") or "").lower()
        cat = (v.get("category") or "").lower()
        dom = (v.get("domain") or "").lower()
        tags = " ".join(v.get("tags") or []).lower()
        score = 45
        for kw in keywords:
            if kw in title:
                score += 14
            if kw in cat or kw in tags:
                score += 10
            if kw in dom:
                score += 6
        if cat and cat in liked_cats:
            score += 14
        if vid_id in liked_set:
            score += 6
        scored.append((score, v))

    scored.sort(key=lambda x: x[0], reverse=True)
    selected = scored[:req.limit]
    fallback_recs = []
    derived_skills = []
    for idx, (sc, v) in enumerate(selected):
        vid_id = v.get("videoId") or v.get("id")
        cat_label = v.get("category") or "Technical Mastery"
        if cat_label not in derived_skills:
            derived_skills.append(cat_label)
        fallback_recs.append({
            "videoId": vid_id,
            "rank": idx + 1,
            "relevanceScore": min(98, sc),
            "badge": "Top Recommended" if idx == 0 else "Topic Match",
            "reason": f"Matches {req.role} focus on {cat_label}.",
            "curriculumStep": f"Step {idx + 1}: {cat_label}"
        })

    return {
        "success": True,
        "engine": "local-fallback-engine",
        "personaSummary": f"Curated high-impact courses for {req.role} focusing on {req.goal}.",
        "topRoleSkills": derived_skills[:4] or ["Topic Mastery", "System Design", "Applied AI", "Production Engineering"],
        "recommendations": fallback_recs,
        "cached": False
    }


class VideoSummarizeRequest(BaseModel):
    videoId: str
    title: str
    channel: str = ""
    category: str = ""
    domain: str = ""
    transcript: str = ""
    chapters: list[dict[str, Any]] = []


def _format_chapter_lines(chapters: list[dict[str, Any]]) -> list[tuple[int, str]]:
    parsed: list[tuple[int, str]] = []
    for ch in (chapters or [])[:25]:
        if not isinstance(ch, dict):
            continue
        label = str(ch.get("label") or ch.get("title") or "").strip()
        if not label:
            continue
        raw_time = ch.get("time") if ch.get("time") is not None else ch.get("start", 0)
        try:
            t_sec = max(0, int(float(raw_time or 0)))
        except (TypeError, ValueError):
            t_sec = 0
        parsed.append((t_sec, label))
    return parsed


def _normalize_summarize_flashcards(
    raw_cards: Any, fallback_cards: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    if isinstance(raw_cards, list):
        for item in raw_cards[:8]:
            if not isinstance(item, dict):
                continue
            front = str(item.get("front") or "").strip()
            back = str(item.get("back") or "").strip()
            if not front or not back:
                continue
            try:
                ts = max(0, int(float(item.get("timestamp") or 0)))
            except (TypeError, ValueError):
                ts = 0
            normalized.append({"front": front, "back": back, "timestamp": ts})
    return normalized if normalized else fallback_cards


def _extract_transcript_sentences(transcript_excerpt: str) -> list[str]:
    cleaned = re.sub(r"\s+", " ", transcript_excerpt).strip()
    if not cleaned:
        return []
    parts = [s.strip() for s in re.split(r"(?<=[.!?])\s+", cleaned) if len(s.strip()) >= 32]
    if len(parts) >= 3:
        return parts[:8]
    # Auto-generated captions often lack punctuation; chunk by ~18 words
    words = cleaned.split()
    chunks: list[str] = []
    for i in range(0, min(len(words), 144), 18):
        chunk = " ".join(words[i : i + 18]).strip()
        if len(chunk) >= 32:
            chunks.append(chunk + ".")
    return chunks[:6]


def _build_transcript_fallback_summary(
    req: VideoSummarizeRequest,
    transcript_excerpt: str,
    chapter_pairs: list[tuple[int, str]],
) -> dict[str, Any]:
    domain_label = req.domain or "Software Engineering"
    cat_label = req.category or "Full Stack"
    sentences = _extract_transcript_sentences(transcript_excerpt)

    if len(sentences) >= 2:
        overview = f"{sentences[0]} {sentences[1]}"[:420]
    elif len(sentences) == 1:
        overview = f"{sentences[0]} Presented by {req.channel or 'DevTube creators'} in {cat_label}."[:420]
    else:
        overview = (
            f"A comprehensive {domain_label} masterclass focusing on '{req.title}', "
            f"presented by {req.channel or 'top engineering instructors'}. "
            "Covers core architecture, patterns, and hands-on developer workflows."
        )

    takeaways: list[str] = []
    for sent in sentences[:4]:
        if sent not in takeaways:
            takeaways.append(sent)
    for _, ch_label in chapter_pairs:
        if len(takeaways) >= 4:
            break
        takeaways.append(f"Walkthrough section: {ch_label}.")
    if not takeaways:
        takeaways = [
            f"Core design patterns and modular structure in {cat_label}.",
            f"Step-by-step implementation following {req.channel or 'industry'} production standards.",
            "Debugging, common pitfalls, and edge-case handling in real-world systems.",
        ]

    flashcards: list[dict[str, Any]] = []
    for idx, (ts, ch_label) in enumerate(chapter_pairs[:3]):
        answer = sentences[idx] if idx < len(sentences) else f"Covered in the '{ch_label}' segment of {req.title}."
        flashcards.append({
            "front": f"In \"{req.title}\", what is taught in the '{ch_label}' section?",
            "back": answer,
            "timestamp": ts,
        })
    if not flashcards and sentences:
        for idx, sent in enumerate(sentences[:3]):
            flashcards.append({
                "front": f"Key concept #{idx + 1} from \"{req.title}\" ({cat_label})",
                "back": sent,
                "timestamp": 0,
            })
    if not flashcards:
        flashcards = [
            {
                "front": f"What core engineering problem does \"{req.title}\" address?",
                "back": overview,
                "timestamp": 0,
            },
            {
                "front": f"What are the primary implementation takeaways in {cat_label}?",
                "back": " ".join(takeaways[:2]),
                "timestamp": 0,
            },
        ]

    return {
        "success": True,
        "engine": "local-fallback-engine",
        "videoId": req.videoId,
        "overview": overview,
        "prerequisites": [
            f"Working knowledge of {cat_label}",
            "Terminal & modern development environment setup",
            "Git version control basics",
        ],
        "keyTakeaways": takeaways,
        "codeSnippets": [
            f"# Quickstart environment for {cat_label}\ngit clone <repo-url> && npm install\n# or pip install -r requirements.txt"
        ],
        "flashcards": flashcards,
        "difficulty": "Intermediate",
    }


@app.post("/api/video/summarize")
async def api_video_summarize(req: VideoSummarizeRequest):
    """Generate high-density developer key takeaways, flashcards, prerequisites, and code commands using Groq LLM."""
    groq_key = os.environ.get("GROQ_API_KEY")
    transcript_excerpt = (req.transcript or "").strip()[:4000]
    chapter_pairs = _format_chapter_lines(req.chapters)
    fallback_payload = _build_transcript_fallback_summary(req, transcript_excerpt, chapter_pairs)

    if groq_key:
        try:
            from groq import Groq
            client = Groq(api_key=groq_key, timeout=25.0)

            chapters_text = "\n".join(f"- {ts}s: {lbl}" for ts, lbl in chapter_pairs) or "None provided"
            transcript_section = transcript_excerpt or "Not available; infer carefully from title, channel, and category."

            prompt = f"""You are an expert developer educator. Analyze this developer tutorial and create concise, high-density study notes grounded in the transcript and chapters below:
Title: {req.title}
Creator/Channel: {req.channel}
Category: {req.category}
Domain: {req.domain}
Video ID: {req.videoId}

Chapters:
{chapters_text}

Transcript Excerpt (up to 4000 chars):
{transcript_section}

Output ONLY valid JSON matching this exact structure:
{{
  "overview": "2-sentence technical summary of what this masterclass teaches and the real-world engineering problem it solves.",
  "prerequisites": ["Prerequisite 1", "Prerequisite 2"],
  "keyTakeaways": [
    "Key Takeaway 1 (Core architectural or conceptual pattern)",
    "Key Takeaway 2 (Implementation detail or pitfall to avoid)",
    "Key Takeaway 3 (Production or scaling consideration)"
  ],
  "codeSnippets": [
    "Terminal command, installation step, or code idiom taught in this tutorial"
  ],
  "flashcards": [
    {{"front": "Concise active-recall question", "back": "Crisp technical answer", "timestamp": 0}}
  ],
  "difficulty": "Beginner / Intermediate / Advanced"
}}"""

            loop = asyncio.get_event_loop()
            res = await loop.run_in_executor(
                None,
                lambda: client.chat.completions.create(
                    model="qwen/qwen3.8-27b",
                    messages=[
                        {
                            "role": "system",
                            "content": "You are a specialized developer education assistant. Always respond with raw valid JSON, no markdown codeblocks."
                        },
                        {"role": "user", "content": prompt}
                    ],
                    temperature=0.2,
                    max_tokens=900
                )
            )

            raw_text = res.choices[0].message.content.strip()
            if raw_text.startswith("```"):
                lines = raw_text.splitlines()
                if lines[0].startswith("```"):
                    lines = lines[1:]
                if lines and lines[-1].startswith("```"):
                    lines = lines[:-1]
                raw_text = "\n".join(lines).strip()

            parsed = json.loads(raw_text)
            return {
                "success": True,
                "engine": "groq-qwen3.8-27b",
                "videoId": req.videoId,
                "overview": parsed.get("overview", fallback_payload["overview"]),
                "prerequisites": parsed.get("prerequisites", fallback_payload["prerequisites"]),
                "keyTakeaways": parsed.get("keyTakeaways", fallback_payload["keyTakeaways"]),
                "codeSnippets": parsed.get("codeSnippets", fallback_payload["codeSnippets"]),
                "flashcards": _normalize_summarize_flashcards(parsed.get("flashcards"), fallback_payload["flashcards"]),
                "difficulty": parsed.get("difficulty", "Intermediate"),
            }
        except Exception as e:
            print(f"[Groq Summarize Error]: {e}, falling back to intelligent heuristic synthesis...")

    return fallback_payload


SYNC_PROFILES_FILE = Path(__file__).resolve().parent.parent / "data" / "sync_profiles.json"


def _load_sync_profiles() -> dict[str, Any]:
    try:
        if SYNC_PROFILES_FILE.exists():
            return json.loads(SYNC_PROFILES_FILE.read_text(encoding="utf-8"))
    except Exception:
        pass
    return {}


@app.post("/api/sync/push")
def api_sync_push(payload: dict[str, Any]):
    """Persists cross-device DevTube learning profile snapshot under a short sync code."""
    code = str(payload.get("code") or "").strip().upper()
    snapshot = payload.get("snapshot")
    if not code or not isinstance(snapshot, dict):
        return {"success": False, "error": "Missing sync code or snapshot"}
    profiles = _load_sync_profiles()
    profiles[code] = snapshot
    SYNC_PROFILES_FILE.parent.mkdir(parents=True, exist_ok=True)
    SYNC_PROFILES_FILE.write_text(json.dumps(profiles, indent=2), encoding="utf-8")
    return {"success": True, "code": code}


@app.get("/api/sync/pull")
def api_sync_pull(code: str = ""):
    """Retrieves stored DevTube learning profile snapshot by short sync code."""
    clean = code.strip().upper()
    profiles = _load_sync_profiles()
    if clean and clean in profiles:
        return {"success": True, "code": clean, "snapshot": profiles[clean]}
    return {"success": False, "error": "Sync code not found"}


SOCIAL_COMMENTS_FILE = Path(__file__).resolve().parent.parent / "data" / "social_comments.json"


def _load_social_comments() -> dict[str, list[dict[str, Any]]]:
    try:
        if SOCIAL_COMMENTS_FILE.exists():
            return json.loads(SOCIAL_COMMENTS_FILE.read_text(encoding="utf-8"))
    except Exception:
        pass
    return {}


@app.get("/api/social/comments")
def api_get_social_comments(v: str = ""):
    """Returns community Q&A notes and timestamp discussions for a video."""
    vid = v.strip()
    all_comments = _load_social_comments()
    return {"success": True, "videoId": vid, "comments": all_comments.get(vid, [])}


@app.post("/api/social/comments")
def api_post_social_comments(payload: dict[str, Any]):
    """Saves a developer community Q&A comment and broadcasts an update notification."""
    vid = str(payload.get("videoId") or "").strip()
    if not vid or not payload.get("text"):
        return {"success": False, "error": "Missing videoId or text"}
    all_comments = _load_social_comments()
    cur = all_comments.get(vid, [])
    updated = [payload, *[c for c in cur if c.get("id") != payload.get("id")]][:80]
    all_comments[vid] = updated
    SOCIAL_COMMENTS_FILE.parent.mkdir(parents=True, exist_ok=True)
    SOCIAL_COMMENTS_FILE.write_text(json.dumps(all_comments, indent=2), encoding="utf-8")
    return {"success": True, "videoId": vid, "comments": updated}


_DEFAULT_LIVE_CHANNEL_HANDLES: list[str] = [
    # AI Research, LLMs & Deep Learning Papers
    "@AndrejKarpathy",
    "@YannicKilcher",
    "@umarjamilai",
    "@3blue1brown",
    "@statquest",
    "@TwoMinutePapers",
    "UConVfxXodg78Tzh5nNu85Ew",  # Welch Labs
    "@MachineLearningStreetTalk",
    "@DwarkeshPatel",
    "@lexfridman",
    "@stanfordonline",
    "@mitocw",
    "@AAmini",
    "@DeepLearningAI",
    "@SerranoAcademy",
    "@ArxivInsights",
    "@aiexplained-official",
    "@CodeEmporium",
    "@HenryAILabs",
    "UC7BMgW-QspNzAnOLKO9TEYw",  # Discover AI
    "@bycloudAI",
    "@AICoffeeBreak",
    "@AlfredoCanziani",
    "@GoogleDeepMind",
    "UC8hYZGEkI2dDO8scT8C5UQA",  # CMU Deep Learning
    # AI Agent Developers, RAG & Applied AI Engineering
    "@LangChain",
    "@aiDotEngineer",
    "@ColeMedin",
    "@samwitteveenai",
    "@AssemblyAI",
    "@AIJasonZ",
    "@DataIndependent",
    "@LlamaIndex",
    "@HuggingFace",
    "@WeightsBiases",
    "@anthropic-ai",
    "@OpenAI",
    "@ShawhinTalebi",
    "@MervinPraison",
    "@krishnaik06",
    "@campusx-official",
    "@NicholasRenotte",
    "@AladdinPersson",
    "@mrdbourke",
    "@sentdex",
    "@IBMTechnology",
    "@googlecloudtech",
    "@daveebbelaar",
    "@engineerprompt",
    "@PromptEngineering",
    "@MLOpsCommunity",
    "@TheAIEpiphany",
    "@codebasics",
    # System Design, Backend Internals & Distributed Systems
    "@hnasr",
    "@gkcs",
    "@ByteByteGo",
    "@jordanhasnolife5163",
    "@AsliEngineering",
    "@kleppmann",
    "@CMUDatabaseGroup",
    "@SeattleDataGuy",
    "@TechDummiesNarendraL",
    "@CodeKarle",
    "@infoq",
    "@GOTO-",
    "@NDC",
    "@piyushgargdev",
    "@HiteshCodeLab",
    "@TechWorldwithNana",
    "@NetworkChuck",
    "@christianlempa",
    "@dreamsofcode",
    "@anthonygg_",
    "@CodingTech",
    "@Confluent",
    "@cloudflare",
    "@PlanetScale",
    "@SDFC",
    "@ContinuousDelivery",
    "@DddEurope",
    # Core Coding, Low-Level Systems & Algorithms
    "@ThePrimeagen",
    "@ThePrimeTimeagen",
    "@LowLevelTV",
    "@TsodingDaily",
    "@MollyRocket",
    "@jblow888",
    "@TheCherno",
    "@CppCon",
    "@NoBoilerplate",
    "@jonhoo",
    "@letsgetrusty",
    "@mCoding",
    "@ArjanCodes",
    "@coreyms",
    "@NeetCode",
    "@abdul_bari",
    "@takeUforward",
    "@Errichto",
    "@WilliamFiset-videos",
    "@BenEater",
    "@LiveOverflow",
    "@Fireship",
    "@freecodecamp",
    "@cs50",
    "@Computerphile",
    # Frontend, Full-Stack & Cloud Essentials
    "@chaiaurcode",
    "@CodeWithHarry",
    "@t3dotgg",
    "@WebDevSimplified",
    "@KevinPowell",
    "@javascriptmastery",
    "@DesignCourse",
    "@Codevolution",
    "@LamaDev",
    "@TheCoderCoder",
    "@DevelopedByEd",
    "@AniaKubow",
    "@FlorinPop",
    "@NetNinja",
    "@TraversyMedia",
    "@academind",
    "@programmingwithmosh",
    "@BroCodez",
    "@ProgrammingKnowledge",
    "@KunalKushwaha",
    "@JeffGeerling",
    "@StephaneMaarek",
    "@edurekaIN",
    "@SimplilearnOfficial",
]
_CHANNEL_ID_CACHE_FILE = _DATA_DIR / "channel_id_cache.json"
_LIVE_UPLOADS_DISK_CACHE_FILE = _DATA_DIR / "live_uploads_cache.json"


def _load_channel_id_cache() -> dict[str, str]:
    try:
        if _CHANNEL_ID_CACHE_FILE.exists():
            data = json.loads(_CHANNEL_ID_CACHE_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return {str(k).lower(): str(v) for k, v in data.items() if isinstance(v, str)}
    except Exception:
        pass
    return {}


def _save_channel_id_cache(cache: dict[str, str]) -> None:
    try:
        _DATA_DIR.mkdir(parents=True, exist_ok=True)
        _CHANNEL_ID_CACHE_FILE.write_text(json.dumps(cache, indent=2), encoding="utf-8")
    except Exception:
        pass


def _load_per_channel_disk_cache() -> dict[str, dict[str, Any]]:
    try:
        if _LIVE_UPLOADS_DISK_CACHE_FILE.exists():
            data = json.loads(_LIVE_UPLOADS_DISK_CACHE_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                cleaned: dict[str, dict[str, Any]] = {}
                for ch_key, entry in data.items():
                    if not isinstance(entry, dict):
                        continue
                    raw_items = entry.get("items") or []
                    filtered_items = []
                    has_unhydrated = False
                    for it in raw_items:
                        if not isinstance(it, dict):
                            continue
                        if not _is_developer_content(str(it.get("title") or ""), str(it.get("channel") or ""), str(it.get("description") or "")):
                            continue
                        dur = int(it.get("duration") or 0)
                        if dur in (600, 720):
                            dur = 0
                            has_unhydrated = True
                        if dur <= 0:
                            has_unhydrated = True
                        dom = _infer_search_domain(str(it.get("title") or ""), str(it.get("channel") or ""), str(it.get("description") or ""))
                        filtered_items.append({
                            **it,
                            "duration": dur,
                            "domain": dom,
                            "category": dom,
                        })
                    if filtered_items:
                        cleaned[ch_key] = {
                            "ts": 0 if has_unhydrated else float(entry.get("ts") or 0),
                            "items": filtered_items,
                        }
                return cleaned
    except Exception:
        pass
    return {}


def _save_per_channel_disk_cache(cache: dict[str, dict[str, Any]]) -> None:
    try:
        _DATA_DIR.mkdir(parents=True, exist_ok=True)
        _LIVE_UPLOADS_DISK_CACHE_FILE.write_text(json.dumps(cache), encoding="utf-8")
    except Exception:
        pass


_CHANNEL_ID_CACHE: dict[str, str] = _load_channel_id_cache()
_LIVE_FEED_CACHE: dict[str, dict[str, Any]] = {}
_PER_CHANNEL_UPLOADS_CACHE: dict[str, dict[str, Any]] = _load_per_channel_disk_cache()
_CHANNEL_404_UNTIL: dict[str, float] = {}


def _parse_iso_to_ms(iso_str: str) -> Optional[int]:
    if not iso_str:
        return None
    try:
        cleaned = iso_str.strip().replace("Z", "+00:00")
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp() * 1000)
    except Exception:
        return None


def _parse_relative_time_ms(text: str, now_ms: Optional[int] = None) -> Optional[int]:
    if not text:
        return None
    base_ms = now_ms or int(time.time() * 1000)
    m = re.search(r"(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago", str(text), re.I)
    if not m:
        return None
    val = int(m.group(1))
    unit = m.group(2).lower()
    sec_map = {
        "second": 1,
        "minute": 60,
        "hour": 3600,
        "day": 86400,
        "week": 604800,
        "month": 2592000,
        "year": 31536000,
    }
    return base_ms - val * sec_map.get(unit, 86400) * 1000


def _parse_youtube_atom_xml(
    xml_txt: str,
    fallback_handle: str = "",
    fallback_channel: str = "YouTube Creator",
    limit: int = 8,
) -> list[dict[str, Any]]:
    """Parses YouTube Atom RSS or WebSub XML into normalized DevTube upload records."""
    import xml.etree.ElementTree as ET

    if not xml_txt or "<entry" not in xml_txt:
        return []
    ns = {
        "atom": "http://www.w3.org/2005/Atom",
        "yt": "http://www.youtube.com/xml/schemas/2015",
        "media": "http://search.yahoo.com/mrss/",
    }
    try:
        root = ET.fromstring(xml_txt)
    except Exception:
        return []

    feed_author = (root.findtext("atom:author/atom:name", "", ns) or "").strip() or fallback_channel
    feed_chan_id = (root.findtext("yt:channelId", "", ns) or "").strip()
    if fallback_handle.startswith("@") and re.match(r"^UC[a-zA-Z0-9_-]{20,}$", feed_chan_id):
        _CHANNEL_ID_CACHE[fallback_handle.lower()] = feed_chan_id

    out: list[dict[str, Any]] = []
    now_ms = int(time.time() * 1000)
    for idx, entry in enumerate(root.findall("atom:entry", ns)):
        if len(out) >= limit:
            break
        vid = (entry.findtext("yt:videoId", "", ns) or "").strip()
        if not vid or not _VALID_VID_RE.match(vid):
            continue
        title = (entry.findtext("atom:title", "", ns) or f"Upload ({vid})").strip()
        author = (entry.findtext("atom:author/atom:name", "", ns) or feed_author).strip()
        desc_el = entry.find(".//media:description", ns)
        description = (desc_el.text or "").strip()[:600] if desc_el is not None and desc_el.text else ""
        if not _is_developer_content(title, author, description):
            continue
        entry_chan_id = (entry.findtext("yt:channelId", "", ns) or feed_chan_id).strip()
        published_iso = (entry.findtext("atom:published", "", ns) or entry.findtext("atom:updated", "", ns) or "").strip()
        ts_ms = _parse_iso_to_ms(published_iso) or (now_ms - idx * 60_000)
        stats_el = entry.find(".//media:statistics", ns)
        view_count = 120000
        if stats_el is not None and stats_el.attrib.get("views"):
            try:
                view_count = max(1, int(stats_el.attrib["views"]))
            except Exception:
                pass
        inferred_dom = _infer_search_domain(title, author, description)
        cached_dur = _VIDEO_DURATION_CACHE.get(vid, 0)
        out.append({
            "id": f"live-{vid}",
            "videoId": vid,
            "title": title,
            "channel": author,
            "channelId": entry_chan_id,
            "handle": fallback_handle,
            "publishedAt": published_iso or datetime.fromtimestamp(ts_ms / 1000, tz=timezone.utc).isoformat(),
            "timestamp": ts_ms,
            "duration": cached_dur,
            "description": description,
            "url": f"https://www.youtube.com/watch?v={vid}",
            "thumbnailUrl": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
            "viewCount": view_count,
            "domain": inferred_dom,
            "category": inferred_dom,
            "source": "search",
            "tags": ["live-upload", "youtube-realtime"],
        })
    return out


def _extract_lockup_duration_sec(lv: dict[str, Any]) -> int:
    overlays = lv.get("contentImage", {}).get("thumbnailViewModel", {}).get("overlays", []) or []
    for ov in overlays:
        if not isinstance(ov, dict):
            continue
        candidate = ""
        badge_vm = ov.get("thumbnailOverlayBadgeViewModel", {})
        if isinstance(badge_vm, dict):
            t_badges = badge_vm.get("thumbnailBadges", []) or []
            if t_badges and isinstance(t_badges[0], dict):
                candidate = t_badges[0].get("thumbnailBadgeViewModel", {}).get("text", "")
        if not candidate:
            bottom_vm = ov.get("thumbnailBottomOverlayViewModel", {})
            if isinstance(bottom_vm, dict):
                badges = bottom_vm.get("badges", []) or []
                if badges and isinstance(badges[0], dict):
                    candidate = badges[0].get("thumbnailBadgeViewModel", {}).get("text", "")
        if not candidate:
            candidate = ov.get("thumbnailBadgeViewModel", {}).get("text", "")
        if candidate and re.search(r"\d", str(candidate)):
            return _parse_duration_text(str(candidate))
    return 0


def _fetch_channel_live_uploads(handle_or_id: str, per_channel_limit: int = 4, force: bool = False) -> list[dict[str, Any]]:
    import urllib.request

    raw = (handle_or_id or "").strip()
    if not raw:
        return []
    key = raw.lower()
    now_s = time.time()

    if not force:
        neg_until = _CHANNEL_404_UNTIL.get(key, 0.0)
        if now_s < neg_until:
            return []
        per_chan = _PER_CHANNEL_UPLOADS_CACHE.get(key)
        if per_chan and (now_s - float(per_chan.get("ts") or 0)) < 120:
            cached_items = list(per_chan.get("items") or [])[:per_channel_limit]
            # Re-fetch whenever any cached item still lacks a real resolved duration
            if cached_items and not any(int(it.get("duration") or 0) in (0, 600, 720) for it in cached_items):
                return cached_items

    yt_headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
        "Cookie": "SOCS=CAI",
    }

    if re.search(r"(?:^|youtube\.com/)playlist(?:[/?#]|$)", raw, re.I) or re.search(r"[?&]list=", raw):
        return []

    um = re.search(
        r"(?:youtube\.com/|^/?)((?:@[^/?#]+)|(?:channel/[^/?#]+)|(?:c/[^/?#]+)|(?:user/[^/?#]+))",
        raw,
        re.I,
    )
    parsed_seg = re.sub(r"^(channel|c|user)/", lambda m: f"{m.group(1).lower()}/", um.group(1), flags=re.I) if um else ""
    cid_match = re.match(r"^channel/(UC[a-zA-Z0-9_-]{20,})$", parsed_seg) if parsed_seg else None

    chan_id = (
        raw
        if re.match(r"^UC[a-zA-Z0-9_-]{20,}$", raw)
        else (cid_match.group(1) if cid_match else _CHANNEL_ID_CACHE.get(key, ""))
    )
    handle_label = parsed_seg if parsed_seg.startswith("@") else (raw if raw.startswith("@") else "")

    if chan_id:
        try:
            rss_url = f"https://www.youtube.com/feeds/videos.xml?channel_id={chan_id}"
            with urllib.request.urlopen(urllib.request.Request(rss_url, headers={"User-Agent": yt_headers["User-Agent"]}), timeout=6) as r:
                xml_txt = r.read().decode("utf-8", errors="ignore")
            items = _parse_youtube_atom_xml(xml_txt, fallback_handle=handle_label, limit=per_channel_limit)
            if items:
                _PER_CHANNEL_UPLOADS_CACHE[key] = {"ts": now_s, "items": items}
                return items
        except Exception:
            stale = _PER_CHANNEL_UPLOADS_CACHE.get(key)
            if stale and stale.get("items"):
                return list(stale["items"])[:per_channel_limit]
            return []

    # Discover channelId + latest uploads directly from the channel's /videos HTML page
    channel_path = (
        f"/channel/{chan_id}"
        if chan_id
        else (f"/{parsed_seg}" if parsed_seg else f"/@{re.sub(r'[^a-zA-Z0-9_.-]', '', raw)}")
    )
    items: list[dict[str, Any]] = []
    seen: set[str] = set()
    now_ms = int(time.time() * 1000)
    html_durations: dict[str, int] = {}
    try:
        ch_url = f"https://www.youtube.com{channel_path}/videos"
        with urllib.request.urlopen(urllib.request.Request(ch_url, headers=yt_headers), timeout=4) as r:
            html = r.read().decode("utf-8", errors="ignore")
        cm = re.search(r'"(?:externalId|channelId)":"(UC[a-zA-Z0-9_-]{20,})"', html)
        discovered_cid = cm.group(1) if cm else chan_id

        start = html.find("ytInitialData = ")
        if start != -1:
            start += len("ytInitialData = ")
            end = html.find(";</script>", start)
            if end != -1:
                data = json.loads(html[start:end])
                meta = data.get("metadata", {}).get("channelMetadataRenderer", {})
                channel_name = (meta.get("title") or handle_label.lstrip("@") or "YouTube Creator").strip()

                def walk_latest(obj: Any) -> None:
                    if isinstance(obj, dict):
                        if "videoRenderer" in obj:
                            vr = obj["videoRenderer"]
                            vid = vr.get("videoId")
                            dur_txt = vr.get("lengthText", {}).get("simpleText", "")
                            dur_sec = _parse_duration_text(dur_txt)
                            if vid and dur_sec > 0:
                                html_durations[vid] = dur_sec
                                _VIDEO_DURATION_CACHE[vid] = dur_sec
                            if len(items) < per_channel_limit and vid and _VALID_VID_RE.match(vid) and vid not in seen:
                                seen.add(vid)
                                t_obj = vr.get("title", {})
                                title = (t_obj.get("simpleText") or "".join(x.get("text", "") for x in t_obj.get("runs", []))).strip()
                                pub_txt = vr.get("publishedTimeText", {}).get("simpleText", "")
                                ts_ms = _parse_relative_time_ms(pub_txt, now_ms) or (now_ms - len(items) * 300_000)
                                view_txt = vr.get("viewCountText", {}).get("simpleText", "")
                                if title and _is_developer_content(title, channel_name):
                                    dom = _infer_search_domain(title, channel_name)
                                    items.append({
                                        "id": f"live-{vid}",
                                        "videoId": vid,
                                        "title": title,
                                        "channel": channel_name,
                                        "channelId": discovered_cid,
                                        "handle": handle_label,
                                        "publishedAt": datetime.fromtimestamp(ts_ms / 1000, tz=timezone.utc).isoformat(),
                                        "publishedText": pub_txt,
                                        "timestamp": ts_ms,
                                        "duration": dur_sec,
                                        "url": f"https://www.youtube.com/watch?v={vid}",
                                        "thumbnailUrl": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
                                        "viewCount": _parse_views_text(view_txt),
                                        "domain": dom,
                                        "category": dom,
                                        "source": "search",
                                        "tags": ["live-upload", "youtube-realtime"],
                                    })
                        elif "lockupViewModel" in obj:
                            lv = obj["lockupViewModel"]
                            vid = lv.get("contentId")
                            dur_sec = _extract_lockup_duration_sec(lv)
                            if vid and dur_sec > 0:
                                html_durations[vid] = dur_sec
                                _VIDEO_DURATION_CACHE[vid] = dur_sec
                            title = (lv.get("metadata", {}).get("lockupMetadataViewModel", {}).get("title", {}).get("content") or "").strip()
                            if len(items) < per_channel_limit and vid and _VALID_VID_RE.match(vid) and vid not in seen and title and _is_developer_content(title, channel_name):
                                seen.add(vid)
                                ts_ms = now_ms - len(items) * 300_000
                                dom = _infer_search_domain(title, channel_name)
                                items.append({
                                    "id": f"live-{vid}",
                                    "videoId": vid,
                                    "title": title,
                                    "channel": channel_name,
                                    "channelId": discovered_cid,
                                    "handle": handle_label,
                                    "publishedAt": datetime.fromtimestamp(ts_ms / 1000, tz=timezone.utc).isoformat(),
                                    "timestamp": ts_ms,
                                    "duration": dur_sec,
                                    "url": f"https://www.youtube.com/watch?v={vid}",
                                    "thumbnailUrl": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg",
                                    "viewCount": 120000,
                                    "domain": dom,
                                    "category": dom,
                                    "source": "search",
                                    "tags": ["live-upload", "youtube-realtime"],
                                })
                        for val in obj.values():
                            walk_latest(val)
                    elif isinstance(obj, list):
                        for it in obj:
                            walk_latest(it)

                walk_latest(data)

        if discovered_cid:
            _CHANNEL_ID_CACHE[key] = discovered_cid
            try:
                rss_url = f"https://www.youtube.com/feeds/videos.xml?channel_id={discovered_cid}"
                with urllib.request.urlopen(urllib.request.Request(rss_url, headers={"User-Agent": yt_headers["User-Agent"]}), timeout=4) as rr:
                    rss_items = _parse_youtube_atom_xml(rr.read().decode("utf-8", errors="ignore"), fallback_handle=handle_label, limit=per_channel_limit)
                if rss_items:
                    for it in rss_items:
                        if (not it.get("duration") or it["duration"] <= 0) and html_durations.get(it["videoId"]):
                            it["duration"] = html_durations[it["videoId"]]
                    _PER_CHANNEL_UPLOADS_CACHE[key] = {"ts": now_s, "items": rss_items}
                    return rss_items
            except Exception:
                pass
    except Exception as exc:
        if "404" in str(exc):
            _CHANNEL_404_UNTIL[key] = time.time() + 3600
        print(f"[LiveChannelRSS] {handle_or_id}: {exc}")
    if items:
        _PER_CHANNEL_UPLOADS_CACHE[key] = {"ts": time.time(), "items": items}
    return items


_LIVE_FEED_REFRESHING: set[str] = set()


def _collect_live_feed_sync(dedup_handles: list[str], safe_limit: int, cache_key: str, force: bool = False) -> dict[str, Any]:
    now_s = time.time()
    cache_size_before = len(_CHANNEL_ID_CACHE)
    all_uploads: list[dict[str, Any]] = []
    seen_vids: set[str] = set()
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda h: _fetch_channel_live_uploads(h, 3, force), dedup_handles))
    if len(_CHANNEL_ID_CACHE) > cache_size_before:
        _save_channel_id_cache(_CHANNEL_ID_CACHE)
    for batch in results:
        for item in batch:
            vid = item.get("videoId")
            if vid and vid not in seen_vids:
                seen_vids.add(vid)
                all_uploads.append(item)

    all_uploads.sort(key=lambda x: int(x.get("timestamp") or 0), reverse=True)
    trimmed = all_uploads[:safe_limit]

    # Resolve real durations across all uploads missing duration or holding 720s/600s placeholders
    missing_ids = [
        it["videoId"]
        for it in all_uploads
        if not it.get("duration") or int(it.get("duration") or 0) <= 0 or int(it.get("duration") or 0) in (600, 720)
    ]
    if missing_ids:
        resolved_durs = _resolve_video_durations_batch(missing_ids)
        for it in all_uploads:
            vid = it.get("videoId")
            if vid in resolved_durs and resolved_durs[vid] > 0:
                it["duration"] = resolved_durs[vid]
        # Persist resolved durations back into per-channel cache so future loads stay exact
        for p_entry in _PER_CHANNEL_UPLOADS_CACHE.values():
            for p_item in p_entry.get("items") or []:
                pvid = p_item.get("videoId")
                if pvid in resolved_durs and resolved_durs[pvid] > 0:
                    p_item["duration"] = resolved_durs[pvid]

    if _PER_CHANNEL_UPLOADS_CACHE:
        _save_per_channel_disk_cache(_PER_CHANNEL_UPLOADS_CACHE)

    payload = {
        "success": len(trimmed) > 0,
        "cached": False,
        "fetchedAt": int(now_s * 1000),
        "channelsChecked": len(dedup_handles),
        "total": len(trimmed),
        "uploads": trimmed,
    }
    _LIVE_FEED_CACHE[cache_key] = {"ts": now_s, "payload": payload}
    return payload


def _refresh_live_feed_background(dedup_handles: list[str], safe_limit: int, cache_key: str) -> None:
    try:
        _collect_live_feed_sync(dedup_handles, safe_limit, cache_key, False)
    finally:
        _LIVE_FEED_REFRESHING.discard(cache_key)


def _assemble_warm_uploads_payload(dedup_handles: list[str], safe_limit: int) -> Optional[dict[str, Any]]:
    """Assembles an immediate non-blocking feed from disk/memory caches while live refresh runs in background."""
    all_uploads: list[dict[str, Any]] = []
    seen_vids: set[str] = set()
    wanted = {h.lower() for h in dedup_handles}
    for ch_key, entry in list(_PER_CHANNEL_UPLOADS_CACHE.items()):
        if wanted and ch_key not in wanted:
            continue
        for item in entry.get("items") or []:
            vid = item.get("videoId")
            if vid and vid not in seen_vids:
                seen_vids.add(vid)
                all_uploads.append(dict(item))
    if not all_uploads:
        return None
    all_uploads.sort(key=lambda x: int(x.get("timestamp") or 0), reverse=True)
    trimmed = all_uploads[:safe_limit]
    return {
        "success": True,
        "cached": True,
        "refreshing": True,
        "fetchedAt": int(time.time() * 1000),
        "channelsChecked": len(dedup_handles),
        "total": len(trimmed),
        "uploads": trimmed,
    }


def _trigger_background_live_refresh(dedup_handles: list[str], safe_limit: int, cache_key: str) -> None:
    if cache_key in _LIVE_FEED_REFRESHING:
        return
    import threading
    _LIVE_FEED_REFRESHING.add(cache_key)
    threading.Thread(
        target=_refresh_live_feed_background,
        args=(dedup_handles, safe_limit, cache_key),
        daemon=True,
    ).start()


@app.get("/api/feeds/live-uploads")
def api_live_channel_uploads(handles: str = "", limit: int = 80, force: bool = False):
    """Fetches newest real-time uploads across all tracked YouTube channels with exact publish timestamps."""
    raw_list = [h.strip() for h in handles.split(",") if h.strip()] if handles.strip() else list(_DEFAULT_LIVE_CHANNEL_HANDLES)
    dedup_handles = list(dict.fromkeys(raw_list))[:150]
    safe_limit = max(1, min(limit, 220))
    cache_key = f"{','.join(dedup_handles)}|{safe_limit}"
    now_s = time.time()

    if not force:
        cached = _LIVE_FEED_CACHE.get(cache_key)
        if cached:
            age = now_s - cached["ts"]
            if age < 90:
                return {**cached["payload"], "cached": True}
            _trigger_background_live_refresh(dedup_handles, safe_limit, cache_key)
            return {**cached["payload"], "cached": True, "refreshing": True}

        warm = _assemble_warm_uploads_payload(dedup_handles, safe_limit)
        if warm:
            _LIVE_FEED_CACHE[cache_key] = {"ts": now_s - 75, "payload": warm}
            _trigger_background_live_refresh(dedup_handles, safe_limit, cache_key)
            return warm

    # Fast cold fallback: fetch first 8 channels immediately instead of blocking on all 65
    if not force and len(dedup_handles) > 8:
        _trigger_background_live_refresh(dedup_handles, safe_limit, cache_key)
        return _collect_live_feed_sync(dedup_handles[:8], safe_limit, f"fast|{safe_limit}", False)

    return _collect_live_feed_sync(dedup_handles, safe_limit, cache_key, force)


def _compute_rec_batch_hash(items: list[dict[str, Any]]) -> str:
    canonical_parts = sorted(
        f"{it.get('videoId')}:{int(it.get('duration') or 0)}:{int(it.get('timestamp') or 0)}"
        for it in items
        if it.get("videoId")
    )
    canonical = "|".join(canonical_parts)
    h = 0x811C9DC5
    for ch in canonical:
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


@app.get("/api/recommendations/ranked")
def api_recommendations_ranked(request: Request, domain: str = "", limit: int = 24, strictTechOnly: bool = True):
    """Returns ETag-cached ranked recommendations with deterministic rec:${batchHash} eventId."""
    safe_limit = max(1, min(limit, 60))
    dedup_handles = list(_DEFAULT_LIVE_CHANNEL_HANDLES)[:24]
    cache_key = f"{','.join(dedup_handles)}|{safe_limit}"
    cached = _LIVE_FEED_CACHE.get(cache_key)
    uploads = list((cached or {}).get("payload", {}).get("uploads") or [])
    if not uploads:
        warm = _assemble_warm_uploads_payload(dedup_handles, safe_limit)
        if warm:
            uploads = list(warm.get("uploads") or [])
            _trigger_background_live_refresh(dedup_handles, safe_limit, cache_key)
        else:
            uploads = list(_collect_live_feed_sync(dedup_handles[:8], safe_limit, f"fast_ranked|{safe_limit}", False).get("uploads") or [])

    custom_items = _load_custom_videos()
    pool = custom_items + uploads
    seen: set[str] = set()
    filtered: list[dict[str, Any]] = []
    clean_domain = domain.strip().lower()
    for it in pool:
        vid = str(it.get("videoId") or "").strip()
        if not vid or vid in seen:
            continue
        seen.add(vid)
        if strictTechOnly and not _is_developer_content(str(it.get("title") or ""), str(it.get("channel") or ""), str(it.get("description") or "")):
            continue
        if clean_domain and str(it.get("domain") or "").lower() != clean_domain:
            continue
        filtered.append(it)

    filtered.sort(key=lambda x: int(x.get("timestamp") or 0), reverse=True)
    ranked = filtered[:safe_limit]
    batch_hash = _compute_rec_batch_hash(ranked)
    etag = f'"{batch_hash}"'
    if_none_match = (request.headers.get("if-none-match") or "").strip()
    if if_none_match and if_none_match == etag:
        from fastapi import Response
        return Response(status_code=304, headers={"ETag": etag})

    payload = {
        "success": True,
        "eventId": f"rec:{batch_hash}",
        "batchHash": batch_hash,
        "etag": etag,
        "publishedAt": int(time.time() * 1000),
        "total": len(ranked),
        "items": ranked,
    }
    return JSONResponse(content=payload, headers={"ETag": etag})


@app.get("/api/webhooks/youtube")
def api_youtube_websub_verify(request: Request):
    """PubSubHubbub / WebSub verification handshake for real-time YouTube channel push updates."""
    challenge = request.query_params.get("hub.challenge", "")
    if challenge:
        return PlainTextResponse(challenge)
    return {"success": True, "status": "DevTube WebSub webhook ready"}


@app.post("/api/webhooks/youtube")
async def api_youtube_websub_push(request: Request):
    """Receives YouTube Atom XML push notifications, ingests videos, and notifies Web & APK clients."""
    body_bytes = await request.body()
    xml_txt = body_bytes.decode("utf-8", errors="ignore")
    entries = _parse_youtube_atom_xml(xml_txt, limit=10)
    if not entries:
        return {"success": False, "ingested": 0, "error": "No valid YouTube Atom entries found"}

    _LIVE_FEED_CACHE.clear()
    existing = _load_custom_videos()
    existing_ids = {str(it.get("videoId")) for it in existing}
    ingested: list[dict[str, Any]] = []
    for entry in entries:
        if not _is_developer_content(str(entry.get("title") or ""), str(entry.get("channel") or ""), str(entry.get("description") or "")):
            continue
        if entry["videoId"] not in existing_ids:
            existing_ids.add(entry["videoId"])
            existing.insert(0, entry)
            ingested.append(entry)
            await _push_sync_event("video_added", entry)
            await _emit_api_event(
                "POST",
                "/api/webhooks/youtube",
                200,
                1.0,
                f"New upload pushed: {entry['channel']}",
                notify_title=f"New Video from {entry['channel']}",
                notify_message=f"{entry['title']} • {entry['domain']}",
                notify_type="video",
            )
    if ingested:
        _save_custom_videos(existing[:200])
        batch_hash = _compute_rec_batch_hash(ingested)
        await _push_sync_event(
            "recommendations_updated",
            {
                "eventId": f"rec:{batch_hash}",
                "batchHash": batch_hash,
                "etag": f'"{batch_hash}"',
                "publishedAt": int(time.time() * 1000),
                "items": ingested,
            },
        )
    return {"success": True, "ingested": len(ingested), "entries": entries}


class VideoQuizRequest(BaseModel):
    videoId: str
    title: str
    channel: str = ""
    category: str = ""
    domain: str = ""
    transcript: str = ""
    chapters: list[dict[str, Any]] = []


@app.post("/api/video/quiz")
async def api_video_quiz(req: VideoQuizRequest):
    """Generates a 3-question multiple-choice knowledge check for validating video comprehension."""
    groq_key = os.environ.get("GROQ_API_KEY")
    transcript_excerpt = (req.transcript or "").strip()[:3500]
    chapter_pairs = _format_chapter_lines(req.chapters)
    sentences = _extract_transcript_sentences(transcript_excerpt)
    cat_label = req.category or req.domain or "Software Engineering"

    fallback_questions = [
        {
            "question": f"What is the primary engineering focus of '{req.title}'?",
            "options": [
                f"Applying {cat_label} principles and architectural workflows",
                "Replacing all databases with static HTML files",
                "Disabling version control in production teams",
                "Avoiding automated testing and monitoring",
            ],
            "correctIndex": 0,
            "explanation": sentences[0] if sentences else f"This session focuses on practical {cat_label} engineering patterns.",
        },
        {
            "question": (
                f"Which topic is explicitly covered in the '{chapter_pairs[0][1]}' section?"
                if chapter_pairs
                else f"When implementing concepts from {req.channel or 'this tutorial'}, what matters most in production?"
            ),
            "options": [
                "Hardcoding credentials directly into source files",
                "Clear system boundaries, reproducibility, and error handling",
                "Skipping environment configuration",
                "Ignoring latency and memory constraints",
            ],
            "correctIndex": 1,
            "explanation": sentences[1] if len(sentences) > 1 else "Production engineering emphasizes reproducibility, clean boundaries, and resilience.",
        },
        {
            "question": f"Which follow-up step best reinforces mastery after watching this {cat_label} module?",
            "options": [
                "Replicating the implementation locally and testing edge cases",
                "Deleting all notes immediately",
                "Avoiding hands-on practice",
                "Deploying untested prototypes straight to production",
            ],
            "correctIndex": 0,
            "explanation": "Hands-on replication and active-recall testing cement engineering concepts.",
        },
    ]

    if groq_key and (transcript_excerpt or chapter_pairs):
        try:
            from groq import Groq
            client = Groq(api_key=groq_key, timeout=20.0)
            chapters_txt = "\n".join(f"- {ts}s: {lbl}" for ts, lbl in chapter_pairs) or "None"
            prompt = f"""Create exactly 3 technical multiple-choice comprehension questions grounded in this developer video:
Title: {req.title}
Channel: {req.channel}
Category: {cat_label}
Chapters:
{chapters_txt}
Transcript:
{transcript_excerpt or 'Use title and chapters'}

Return ONLY raw JSON:
{{
  "questions": [
    {{
      "question": "Specific technical question",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "1-sentence explanation"
    }}
  ]
}}"""
            loop = asyncio.get_event_loop()
            res = await loop.run_in_executor(
                None,
                lambda: client.chat.completions.create(
                    model="qwen/qwen3.8-27b",
                    messages=[
                        {"role": "system", "content": "Respond ONLY with valid raw JSON."},
                        {"role": "user", "content": prompt},
                    ],
                    temperature=0.2,
                    max_tokens=750,
                ),
            )
            raw = res.choices[0].message.content.strip()
            if raw.startswith("```"):
                raw = re.sub(r"^```(?:json)?\n?", "", raw).rstrip("`").strip()
            parsed = json.loads(raw)
            qs = parsed.get("questions") or []
            if isinstance(qs, list) and len(qs) >= 3:
                return {"success": True, "engine": "groq-qwen3.8-27b", "questions": qs[:3]}
        except Exception as exc:
            print(f"[Quiz Error] {exc}")

    return {"success": True, "engine": "local-fallback", "questions": fallback_questions}


if __name__ == "__main__":
    import uvicorn
    print("Starting DevTube Real-Time AI & Streaming API on http://127.0.0.1:8000 ...")
    uvicorn.run(app, host="127.0.0.1", port=8000)

