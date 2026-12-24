/**
 * Shared Zero-Quota YouTube Live Channel Feed & WebSub Atom XML Parser
 * Runs identically in Cloudflare Workers, Netlify Functions, and Node.js ESM tests.
 */

export const DEFAULT_LIVE_CHANNEL_HANDLES = [
  '@krishnaik06',
  '@piyushgargdev',
  '@chaiaurcode',
  '@CodeWithHarry',
  '@AndrejKarpathy',
  '@Fireship',
  '@ByteByteGo',
  '@NeetCode',
  '@freecodecamp',
  '@t3dotgg',
  '@ThePrimeagen',
  '@statquest',
  '@TechWorldwithNana',
  '@NetworkChuck',
  '@hnasr',
  '@umarjamilai',
  '@YannicKilcher',
  '@LangChain',
  '@aiDotEngineer',
  '@ColeMedin',
  '@HuggingFace',
  '@anthropic-ai',
  '@OpenAI',
  '@AsliEngineering',
  '@LowLevelTV',
  '@jonhoo',
  '@takeUforward',
];

const VALID_YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const YT_BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  Cookie: 'SOCS=CAI',
};

export function decodeXmlText(raw) {
  return String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function parseIso8601Duration(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const m = iso.trim().toUpperCase().match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  const days = parseInt(m[1] || '0', 10);
  const hrs = parseInt(m[2] || '0', 10);
  const mins = parseInt(m[3] || '0', 10);
  const secs = parseInt(m[4] || '0', 10);
  return days * 86400 + hrs * 3600 + mins * 60 + secs;
}

export function parseDurationAny(input) {
  if (typeof input === 'number') {
    return Number.isFinite(input) && input > 0 ? Math.round(input) : 0;
  }
  if (!input) return 0;
  const str = String(input).trim();
  if (!str) return 0;
  if (str.toUpperCase().startsWith('P')) {
    return parseIso8601Duration(str);
  }
  if (str.includes(':')) {
    const parts = str.split(':').map((p) => Number(p.trim())).filter((n) => !Number.isNaN(n));
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
  }
  const num = Number(str);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

const CHANNEL_PRIORS = [
  { pattern: /krish\s*naik|karpathy|sam\s*witteveen|cole\s*medin|dave\s*ebbelaar|deeplearning|statquest|3blue1brown|two\s*minute|yannic|ai\s*explained|sentdex|nicholas\s*renotte|codebasics|prompt\s*engineering|umar\s*jamil|welch\s*labs|machine\s*learning\s*street|dwarkesh|lex\s*fridman|stanford|mit\s*opencourseware|alexander\s*amini|serrano|arxiv\s*insights|codeemporium|henry\s*ai|discover\s*ai|bycloud|ai\s*coffee|canziani|deep\s*mind|langchain|ai\s*engineer|assemblyai|ai\s*jason|kamradt|llamaindex|hugging\s*face|weights\s*&\s*biases|anthropic|open\s*ai|shaw\s*talebi|mervin\s*praison|campusx|aladdin\s*persson|daniel\s*bourke|mlops|data\s*science|statistics|pydata|kaggle|pytorch|tensorflow/i, domain: 'AI & Machine Learning' },
  { pattern: /piyush\s*garg|bytebytego|hussein\s*nasser|hnasr|techworld|nana|networkchuck|jeff\s*geerling|stephane\s*maarek|continuous\s*delivery|dave\s*farley|gkcs|ibm\s*technology|jordan\s*has\s*no\s*life|arpit\s*bhayani|kleppmann|tech\s*dummies|codekarle|infoq|goto|christian\s*lempa|coding\s*tech|cloudflare|google\s*cloud|system\s*design\s*fight/i, domain: 'Cloud & DevOps' },
  { pattern: /primeagen|primetime|theprimetimeagen|ddd\s*europe|neetcode|take\s*u\s*forward|striver|kunal\s*kushwaha|abdul\s*bari|errichto|williamfiset|ndc\s*conferences|cs50/i, domain: 'Software Engineering Practice' },
  { pattern: /kevin\s*powell|web\s*dev\s*simplified|t3\.gg|theo|traversy|net\s*ninja|javascript\s*mastery|designcourse|codevolution|lama\s*dev|developedbyed|ania\s*kubow|florin\s*pop|academind|fireship|hitesh\s*choudhary/i, domain: 'Web Development' },
  { pattern: /chai\s*aur\s*code|codewithharry|freecodecamp|programming\s*with\s*mosh|bro\s*code|apna\s*college|telusko|coding\s*train|low\s*level|tsoding|casey\s*muratori|molly\s*rocket|jonathan\s*blow|the\s*cherno|cppcon|no\s*boilerplate|jon\s*gjengset|lets\s*get\s*rusty|mcoding|arjancodes|corey\s*schafer|dreams\s*of\s*code|anthonygg|ben\s*eater|julia|ruby|audio\s*program|\bdsp\b|\bjuce\b/i, domain: 'Programming Languages' },
  { pattern: /flutter|react\s*native|swiftui|hacking\s*with\s*swift|sean\s*allen|philipp\s*lackner|resocoder/i, domain: 'Mobile Development' },
  { pattern: /computerphile|simplilearn|alex\s*the\s*analyst|luke\s*barousse|guy\s*in\s*a\s*cube|cmu\s*database|seattle\s*data|confluent|planetscale|liveoverflow|rstats|tidyverse|databricks/i, domain: 'Security & Data' },
];

const DEV_ALLOW_RE =
  /\b(ai|ml|llm|gpt|claude|gemini|open\s*ai|deep\s*mind|anthropic|langchain|langgraph|rag|agent|agentic|neural|transformer|deep\s*learning|machine\s*learning|data\s*science|statistics|pydata|rstats|tidyverse|kaggle|databricks|hugging\s*face|pytorch|tensorflow|computer\s*science|programming|audio\s*programming|dsp|juce|software|developer|coding|code|algorithm|data\s*structure|leetcode|dsa|python|javascript|typescript|rust|golang|java|c\+\+|kotlin|swift(?:ui|\s+programming|\s+ios|\s+tutorial|\s+language)|julia(?:lang|\s+programming|\s+tutorial|\s+language)|ruby|react|next\.?js|vue|svelte|node\.?js|fastapi|django|spring|html|css|tailwind|api|graphql|grpc|docker|kubernetes|k8s|terraform|devops|sre|ci\/cd|github|git|linux|cloud|aws|azure|gcp|database|sql|postgres|mysql|mongodb|redis|kafka|spark|cybersecurity|cryptography|oauth|jwt|sso|system\s*design|distributed|microservice|backend|frontend|fullstack|full-stack|mobile|flutter|react\s*native|ios|android|webassembly|wasm|figma|ui\/ux|open\s*source|terminal|cli|bash|vim|neovim|harness|testing|qa|compiler|operating\s*system)\b/i;

const NON_DEV_BLOCK_RE =
  /\b(us\s+government|world\s+history|american\s+history|european\s+history|civics|constitution|supreme\s+court|congress|presidential\s+election|senate|federalism|biology|anatomy|physiology|organic\s+chemistry|astronomy|mythology|theology|philosophy\s+#\d+|psychology\s+#\d+|literature|lets\s+catch\s+up|let'?s\s+catch\s+up|live\s+streaming|i\s+am\s+game\s+dev|we\s+make\s+unreal\s+game|chill\s+stream|q\s*&\s*a\s+stream)\b/i;

const STRICT_NON_DEV_EXCLUDE_RE =
  /\b(scam|scammed|scammer|fraud|ponzi|parcel\s*fraud|crypto\s*scam|job\s*scam|fake\s*course|exposed|exposing|scam\s*explained|jewelry\s*thief|gta\s*\d+|heist|true\s*crime|holiday\s*fireplace|music\s*videos?|monthly\s*catch[\s-]?up|catch[\s-]?up\s+with|welcome\s+to\s+anthropic|our\s+new\s+podcast|what\s+did\s+you\s+ship|what\s+happened\s+to\s+coding|brutal\s+truth|nobody\s+tells\s+you|stocks?\s+and\s+bonds?|day\s+in\s+(?:the\s+)?life|desk\s+setup|room\s+tour|house\s+tour|unboxing|giveaway|salary\s+reveal|ctc\s+reveal|package\s+reveal|honest\s+truth|why\s+i\s+(?:left|quit)|storytime|morning\s+routine|highest\s+paying\s+skills|high\s+income\s+skills|make\s+money\s+online|passive\s+income|become\s+rich|zero\s+to\s+(?:hero|crore|millionaire)|coding\s+is\s+dead|don'?t\s+learn\s+(?:coding|to\s+code)|vlog|gaming\s+stream)\b/i;

const CONCRETE_TECH_STACK_RE =
  /\b(python|javascript|typescript|rust|golang|java\b|c\+\+|kotlin|swift(?:ui|\s+programming|\s+ios|\s+tutorial|\s+language)|julia(?:lang|\s+programming|\s+tutorial|\s+language)|ruby|react|next\.?js|vue|svelte|node\.?js|fastapi|django|spring\s*boot|spring|graphql|grpc|docker|kubernetes|k8s|terraform|linux|postgres|postgresql|mysql|mongodb|redis|kafka|spark|pytorch|tensorflow|langchain|langgraph|llm|rag|embedding|embeddings|vector\s*db|typesense|diffusers|sql|oauth|jwt|xss|sqli|csrf|compiler|operating\s*system|data\s*structures?|algorithms?|leetcode|stl|dsa|system\s*design|distributed\s*systems?|microservice|webassembly|wasm|jetpack\s*compose|flutter|react\s*native|ci\/cd|neural\s*network|transformer|fine[-\s]?tuning|implementation|tutorial|crash\s*course|full\s*course|source\s*code|database|production\s*traffic|pull\s*request|git|github|harness|benchmark|exploit|vulnerability|page\s*cache|linear\s*discriminant|claude\s*code|api|mcp|ai\s*agent|agentic)\b/i;

const FINANCE_MACRO_NOISE_RE =
  /\b(stocks?\s+and\s+bonds?|bond\s*duration|safest\s+investment|trading\s+strategy|call\s+option|black[\s-]?scholes|sharpe\b|backtest(?:ing)?|stock\s*market|bond\s*yield|federal\s*reserve|interest\s*rates?|inflation\s+in\s+20\d\d|recession|macroeconomics?|crypto\s*price|portfolio\s+optimization|mutual\s*funds?)\b/i;

const CODE_DATA_LIBRARY_RE =
  /\b(pandas|numpy|matplotlib|scikit|scipy|jupyter|notebook|sql|api|pipeline|etl)\b/i;

const GENERIC_CAREER_ROADMAP_RE =
  /\b(roadmap|tier\s*list|truth\s+about|reality\s+check|advice\s+for|big\s+mistakes|should\s+you\s+learn|which\s+(?:language|framework)|future\s+of|jobs?\s+in\s+202\d|how\s+to\s+become\s+a\s+software\s+developer)\b/i;

export function isShortFeedVideo(item) {
  const dur = Number(item?.duration || 0);
  const url = String(item?.url || '').toLowerCase();
  const title = String(item?.title || '').toLowerCase();
  const tags = Array.isArray(item?.tags) ? item.tags.join(' ').toLowerCase() : '';
  return (
    (dur > 0 && dur <= 60) ||
    url.includes('/shorts/') ||
    title.includes('#shorts') ||
    /\bshorts?\b/.test(tags)
  );
}

export function isDeveloperFeedItem(title, channel = '', description = '', opts = {}) {
  const t = String(title || '').trim();
  if (!t) return false;
  const strictTechOnly = opts?.strictTechOnly !== false;
  const ch = String(channel || '').toLowerCase();
  if (ch.includes('crashcourse') || ch.includes('crash course')) {
    return /\b(computer\s*science|artificial\s*intelligence|\bai\b|programming|machine\s*learning|neural|algorithm|software|operating\s*system|natural\s*language|computer\s*vision|cybersecurity|data\s*structures)\b/i.test(t);
  }
  const combined = `${t} ${description || ''}`;
  // Casual non-technical streams / chat streams must be rejected even on known dev channels
  if (/\b(lets\s+catch\s+up|let'?s\s+catch\s+up|live\s+streaming|i\s+am\s+game\s+dev|we\s+make\s+unreal\s+game|chill\s+stream|gaming\s+stream)\b/i.test(t)) {
    return false;
  }
  if (NON_DEV_BLOCK_RE.test(combined) && !CONCRETE_TECH_STACK_RE.test(t)) return false;

  if (strictTechOnly) {
    if (FINANCE_MACRO_NOISE_RE.test(t) && !CODE_DATA_LIBRARY_RE.test(t)) {
      return false;
    }
    if (STRICT_NON_DEV_EXCLUDE_RE.test(t)) {
      const hasExplicitCodeSignal = /\b(code|script|api|python|node\.?js|react|sql|xss|sqli|csrf|oauth|jwt|smart\s*contract|solidity|tutorial|build|implementation)\b/i.test(t);
      if (!hasExplicitCodeSignal || /\b(gta\s*\d+|jewelry\s*thief|parcel\s*fraud|scam\s*explained|holiday\s*fireplace|music\s*videos?|monthly\s*catch[\s-]?up|what\s+did\s+you\s+ship|our\s+new\s+podcast)\b/i.test(t)) {
        return false;
      }
    }
    if (GENERIC_CAREER_ROADMAP_RE.test(t) && !CONCRETE_TECH_STACK_RE.test(t)) {
      return false;
    }
    // Under Strict Tech Only, require positive concrete engineering/coding signal in title (do NOT blind-trust CHANNEL_PRIORS)
    return CONCRETE_TECH_STACK_RE.test(t);
  }

  if (CHANNEL_PRIORS.some((p) => p.pattern.test(channel))) return true;
  return DEV_ALLOW_RE.test(combined);
}

export function inferFeedDomain(title, channel = '', description = '') {
  const lower = `${title || ''} ${description ? String(description).slice(0, 300) : ''}`.toLowerCase();
  const scores = new Map([
    ['AI & Machine Learning', 0],
    ['Mobile Development', 0],
    ['Cloud & DevOps', 0],
    ['Security & Data', 0],
    ['Web Development', 0],
    ['Programming Languages', 0],
    ['Emerging Tech', 0],
    ['Software Engineering Practice', 0],
  ]);
  const bump = (dom, w) => scores.set(dom, (scores.get(dom) || 0) + w);

  if (/\b(ai|gpt|llm|rag|langchain|langgraph|open\s*ai|anthropic|claude|gemini|ollama|pytorch|tensorflow|neural|deep\s*learning|machine\s*learning|transformer|nlp|computer\s*vision|mlops|agentic|ai\s*agent)\b/.test(lower)) {
    bump('AI & Machine Learning', 12);
  }
  if (/\b(react\s*native|flutter|ios|swiftui|android|jetpack\s*compose|mobile\s*app|expo)\b/.test(lower)) {
    bump('Mobile Development', 12);
  }
  if (/\b(docker|kubernetes|k8s|devops|sre|aws|azure|gcp|terraform|ci\/cd|github\s*actions|harness|linux|nginx|cloudflare|helm|system\s*design|distributed|microservice)\b/.test(lower)) {
    bump('Cloud & DevOps', 12);
  }
  if (/\b(security|cybersecurity|oauth|jwt|sso|cryptography|sql|postgres|postgresql|mysql|nosql|mongodb|redis|vector\s*db|pinecone|data\s*engineering|kafka|spark|airflow|dbt|etl|power\s*bi|tableau|business\s*analytics|business\s*intelligence|data\s*analytics|mis\s*analyst|excel|spreadsheet|power\s*query)\b/.test(lower)) {
    bump('Security & Data', 12);
  }
  if (/\b(react|next\.?js|vue|angular|svelte|html|css|tailwind|frontend|backend|node\.?js|fastapi|django|graphql|rest\s*api|wasm|webassembly|web\s*dev)\b/.test(lower)) {
    bump('Web Development', 12);
  }
  if (/\b(python|javascript|typescript|rust|golang|go\s+programming|java|c\+\+|cpp|c#|kotlin|swift)\b/.test(lower)) {
    bump('Programming Languages', 10);
  }
  if (/\b(web3|blockchain|solidity|quantum|iot|ar\/vr|edge\s*computing)\b/.test(lower)) {
    bump('Emerging Tech', 11);
  }
  if (/\b(dsa|leetcode|algorithm|data\s*structure|clean\s*code|testing|git|github|open\s*source|agile|figma)\b/.test(lower)) {
    bump('Software Engineering Practice', 10);
  }

  const prior = CHANNEL_PRIORS.find((p) => p.pattern.test(channel || ''));
  if (prior) {
    bump(prior.domain, 6);
  }

  let bestDom = prior?.domain || 'Software Engineering Practice';
  let bestScore = -1;
  for (const [dom, sc] of scores.entries()) {
    if (sc > bestScore) {
      bestScore = sc;
      bestDom = dom;
    }
  }
  if (bestScore < 8 && prior) {
    return prior.domain;
  }
  return bestDom;
}

function parseDurSec(durStr) {
  return parseDurationAny(durStr);
}

function parseViewNum(viewStr) {
  if (!viewStr) return 120000;
  const m = String(viewStr).replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([KMB])?/i);
  if (!m) return 120000;
  const num = parseFloat(m[1]);
  const unit = (m[2] || '').toUpperCase();
  if (unit === 'B') return Math.round(num * 1_000_000_000);
  if (unit === 'M') return Math.round(num * 1_000_000);
  if (unit === 'K') return Math.round(num * 1_000);
  return Math.round(num) || 120000;
}

export function parseRelativeTimeMs(text, nowMs = Date.now()) {
  if (!text) return null;
  const m = String(text).match(/(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago/i);
  if (!m) return null;
  const val = parseInt(m[1], 10);
  const unit = m[2].toLowerCase();
  const secMap = {
    second: 1,
    minute: 60,
    hour: 3600,
    day: 86400,
    week: 604800,
    month: 2592000,
    year: 31536000,
  };
  return nowMs - val * (secMap[unit] || 86400) * 1000;
}

export function parseYouTubeAtomXml(
  xmlText,
  { fallbackHandle = '', fallbackChannel = 'YouTube Creator', limit = 8, channelIdCache = null } = {}
) {
  if (!xmlText || !String(xmlText).includes('<entry')) return [];
  const normalizeAtomCid = (rawId) => {
    const clean = String(rawId || '').trim();
    if (/^UC[a-zA-Z0-9_-]{20,}$/.test(clean)) return clean;
    if (/^[a-zA-Z0-9_-]{22}$/.test(clean)) return `UC${clean}`;
    return clean;
  };
  const headerChannelMatch = String(xmlText).match(/<feed[\s\S]*?<author>\s*<name>([\s\S]*?)<\/name>/i);
  const feedAuthor = headerChannelMatch ? decodeXmlText(headerChannelMatch[1]) : fallbackChannel;
  const feedChanIdMatch = String(xmlText).match(/<feed[\s\S]*?<yt:channelId>([^<]+)<\/yt:channelId>/i);
  const feedChannelId = normalizeAtomCid(feedChanIdMatch ? feedChanIdMatch[1] : '');

  if (channelIdCache && fallbackHandle.startsWith('@') && /^UC[a-zA-Z0-9_-]{20,}$/.test(feedChannelId)) {
    channelIdCache.set(fallbackHandle.toLowerCase(), feedChannelId);
  }

  const out = [];
  const nowMs = Date.now();
  const entryRe = /<entry>([\s\S]*?)<\/entry>/gi;
  let match;
  let idx = 0;

  while ((match = entryRe.exec(String(xmlText))) !== null && out.length < limit) {
    const block = match[1];
    const vidMatch = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i);
    const vid = vidMatch ? vidMatch[1].trim() : '';
    if (!vid || !VALID_YT_ID_RE.test(vid)) continue;

    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const authorMatch = block.match(/<author>\s*<name>([\s\S]*?)<\/name>/i);
    const chanIdMatch = block.match(/<yt:channelId>([^<]+)<\/yt:channelId>/i);
    const pubMatch = block.match(/<published>([^<]+)<\/published>/i) || block.match(/<updated>([^<]+)<\/updated>/i);
    const viewsMatch = block.match(/<media:statistics[^>]+views=["'](\d+)["']/i);

    const title = titleMatch ? decodeXmlText(titleMatch[1]) : `Upload (${vid})`;
    const entryChannel = authorMatch ? decodeXmlText(authorMatch[1]) : '';
    const entryChannelId = normalizeAtomCid(chanIdMatch ? chanIdMatch[1] : feedChannelId);
    const belongsToFeedOwner =
      !feedChannelId || !entryChannelId || entryChannelId === feedChannelId;
    const channel = entryChannel || (belongsToFeedOwner ? feedAuthor : '') || 'YouTube Creator';
    const descMatch = block.match(/<media:description[^>]*>([\s\S]*?)<\/media:description>/i);
    const description = descMatch ? decodeXmlText(descMatch[1]).slice(0, 600) : '';
    const durTagMatch = block.match(/<yt:duration[^>]+seconds=["'](\d+)["']/i);
    const parsedDur = durTagMatch ? parseInt(durTagMatch[1], 10) : 0;

    if (!isDeveloperFeedItem(title, channel, description)) {
      continue;
    }

    const channelId = entryChannelId;
    const resolvedHandle = belongsToFeedOwner ? fallbackHandle : '';
    const publishedAt = pubMatch ? pubMatch[1].trim() : new Date(nowMs - idx * 60_000).toISOString();
    const parsedTs = Date.parse(publishedAt);
    const timestamp = Number.isFinite(parsedTs) ? parsedTs : nowMs - idx * 60_000;
    const viewCount = viewsMatch ? Math.max(1, parseInt(viewsMatch[1], 10)) : 120000;
    const inferredDomain = inferFeedDomain(title, channel, description);

    out.push({
      id: `live-${vid}`,
      videoId: vid,
      title,
      channel: channel || 'YouTube Creator',
      channelId,
      handle: resolvedHandle,
      publishedAt,
      timestamp,
      duration: parsedDur,
      description,
      url: `https://www.youtube.com/watch?v=${vid}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
      viewCount,
      domain: inferredDomain,
      category: inferredDomain,
      source: 'search',
    });
    idx++;
  }

  return out;
}

async function fetchWithTimeout(fetchImpl, url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function extractLockupDuration(lv) {
  const overlays = lv?.contentImage?.thumbnailViewModel?.overlays || [];
  for (const ov of overlays) {
    if (!ov || typeof ov !== 'object') continue;
    const candidate =
      ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]?.thumbnailBadgeViewModel?.text ||
      ov?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text ||
      ov?.thumbnailBadgeViewModel?.text ||
      '';
    if (candidate && /\d/.test(String(candidate))) {
      return parseDurSec(candidate);
    }
  }
  return 0;
}

export function resolveChannelUploadsPlaylistId(channelId) {
  const cid = String(channelId || '').trim();
  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(cid)) {
    return `UU${cid.slice(2)}`;
  }
  return '';
}

const PLAYLIST_ETAG_CACHE = new Map();

export async function fetchVideoDurationsMap(
  videoIds,
  { youtubeApiKey = '', fetchImpl = fetch } = {}
) {
  const cleanIds = [...new Set((videoIds || []).filter((id) => VALID_YT_ID_RE.test(String(id || ''))))];
  const durations = {};
  if (cleanIds.length === 0) return durations;

  // 1. Official YouTube Data API v3 contentDetails.duration (ISO 8601 PT#H#M#S) when key is configured (50 IDs/request = 1 quota unit)
  if (youtubeApiKey) {
    for (let i = 0; i < cleanIds.length; i += 50) {
      const chunk = cleanIds.slice(i, i + 50);
      try {
        const apiUrl = `https://www.googleapis.com/youtube/v3/videos?part=contentDetails,snippet&id=${encodeURIComponent(chunk.join(','))}&key=${encodeURIComponent(youtubeApiKey)}`;
        const res = await fetchWithTimeout(fetchImpl, apiUrl, {}, 5000);
        if (res.ok) {
          const data = await res.json();
          for (const item of data?.items || []) {
            const vid = item?.id;
            const iso = item?.contentDetails?.duration;
            const sec = parseIso8601Duration(iso);
            if (vid && sec > 0) {
              durations[vid] = sec;
            }
          }
        }
      } catch {}
    }
  }

  // 2. Zero-quota InnerTube + watch-page lengthSeconds fallback for any remaining IDs
  const remaining = cleanIds.filter((id) => !durations[id]).slice(0, 36);
  if (remaining.length > 0) {
    const settled = await Promise.allSettled(
      remaining.map(async (vid) => {
        try {
          const res = await fetchWithTimeout(
            fetchImpl,
            'https://www.youtube.com/youtubei/v1/player',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14)',
              },
              body: JSON.stringify({
                context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38' } },
                videoId: vid,
              }),
            },
            3500
          );
          if (res.ok) {
            const pData = await res.json();
            const lenSec = parseInt(pData?.videoDetails?.lengthSeconds || '0', 10);
            if (lenSec > 0) return { vid, lenSec };
          }
          const pageRes = await fetchWithTimeout(
            fetchImpl,
            `https://www.youtube.com/watch?v=${vid}`,
            { headers: YT_BROWSER_HEADERS },
            3500
          );
          if (pageRes.ok) {
            const html = await pageRes.text();
            const lm = html.match(/"lengthSeconds":"(\d+)"/) || html.match(/itemprop="duration"[^>]*content="(PT[^"]+)"/i);
            if (lm) {
              const parsed = lm[1].startsWith('P') ? parseIso8601Duration(lm[1]) : parseInt(lm[1], 10);
              if (parsed > 0) return { vid, lenSec: parsed };
            }
          }
          return null;
        } catch {
          return null;
        }
      })
    );
    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value?.vid && r.value?.lenSec > 0) {
        durations[r.value.vid] = r.value.lenSec;
      }
    }
  }

  return durations;
}

export function parseYouTubeChannelInput(handleOrId) {
  const raw = String(handleOrId || '').trim();
  if (!raw) return { raw: '', channelPath: '', channelId: '', handleLabel: '', isPlaylist: false };

  if (/(?:^|youtube\.com\/)playlist(?:[/?#]|$)/i.test(raw) || /[?&]list=/.test(raw)) {
    return { raw, channelPath: '', channelId: '', handleLabel: '', isPlaylist: true };
  }

  const pathMatch = raw.match(
    /(?:youtube\.com\/|^\/?)((?:@[^/?#]+)|(?:channel\/[^/?#]+)|(?:c\/[^/?#]+)|(?:user\/[^/?#]+))/i
  );
  if (pathMatch) {
    const seg = pathMatch[1].replace(/^(channel|c|user)\//i, (_, prefix) => `${prefix.toLowerCase()}/`);
    const channelPath = `/${seg}`;
    const handleLabel = seg.startsWith('@') ? seg : '';
    const cidMatch = seg.match(/^channel\/(UC[a-zA-Z0-9_-]{20,})$/);
    const channelId = cidMatch ? cidMatch[1] : '';
    return { raw, channelPath, channelId, handleLabel, isPlaylist: false };
  }

  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(raw)) {
    return { raw, channelPath: `/channel/${raw}`, channelId: raw, handleLabel: '', isPlaylist: false };
  }

  const legacyUrlMatch = raw.match(/youtube\.com\/([a-zA-Z0-9_.-]+)(?:[/?#]|$)/i);
  if (
    legacyUrlMatch &&
    !['watch', 'playlist', 'results', 'shorts', 'feed', 'feeds', 'embed', 'live', 'channel', 'c', 'user', 'redirect'].includes(
      legacyUrlMatch[1].toLowerCase()
    )
  ) {
    return { raw, channelPath: `/${legacyUrlMatch[1]}`, channelId: '', handleLabel: '', isPlaylist: false };
  }

  return {
    raw,
    channelPath: `/@${raw.replace(/[^a-zA-Z0-9_.-]/g, '')}`,
    channelId: '',
    handleLabel: '',
    isPlaylist: false,
  };
}

export async function fetchSingleChannelLiveUploads(
  handleOrId,
  { perChannelLimit = 4, channelIdCache = null, youtubeApiKey = '', fetchImpl = fetch } = {}
) {
  const parsed = parseYouTubeChannelInput(handleOrId);
  if (!parsed.raw || parsed.isPlaylist) return [];
  const raw = parsed.raw;
  const key = raw.toLowerCase();
  const handleLabel = parsed.handleLabel;
  const directCid = parsed.channelId || channelIdCache?.get(key) || '';

  // Quota-safe YouTube Data API v3 upload playlist fetch (UU... costs 1 unit vs 100 units for search.list) with ETag caching
  if (directCid && youtubeApiKey) {
    const uploadsPlId = resolveChannelUploadsPlaylistId(directCid);
    if (uploadsPlId) {
      const etagEntry = PLAYLIST_ETAG_CACHE.get(uploadsPlId);
      try {
        const headers = etagEntry?.etag ? { 'If-None-Match': etagEntry.etag } : {};
        const plRes = await fetchWithTimeout(
          fetchImpl,
          `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(uploadsPlId)}&maxResults=${Math.min(10, perChannelLimit + 2)}&key=${encodeURIComponent(youtubeApiKey)}`,
          { headers },
          5000
        );
        if (plRes.status === 304 && etagEntry?.items) {
          return etagEntry.items;
        }
        if (plRes.ok) {
          const data = await plRes.json();
          const newEtag = plRes.headers.get('etag') || data?.etag || '';
          const mapped = [];
          for (const item of data?.items || []) {
            const sn = item?.snippet || {};
            const vid = item?.contentDetails?.videoId || sn?.resourceId?.videoId || '';
            const title = String(sn.title || '').trim();
            const chName = String(sn.channelTitle || handleLabel.replace(/^@/, '') || 'YouTube Creator').trim();
            const desc = String(sn.description || '');
            if (!vid || !VALID_YT_ID_RE.test(vid) || !title || !isDeveloperFeedItem(title, chName, desc)) continue;
            const pubIso = item?.contentDetails?.videoPublishedAt || sn.publishedAt || '';
            const tsMs = Date.parse(pubIso) || Date.now();
            const domain = inferFeedDomain(title, chName, desc);
            mapped.push({
              id: `live-${vid}`,
              videoId: vid,
              title,
              channel: chName,
              channelId: directCid,
              handle: handleLabel,
              publishedAt: pubIso || new Date(tsMs).toISOString(),
              timestamp: tsMs,
              duration: 0,
              description: desc.slice(0, 600),
              url: `https://www.youtube.com/watch?v=${vid}`,
              thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
              domain,
              category: domain,
              source: 'search',
              tags: ['live-upload', 'youtube-realtime'],
            });
            if (mapped.length >= perChannelLimit) break;
          }
          if (mapped.length > 0) {
            const durMap = await fetchVideoDurationsMap(mapped.map((m) => m.videoId), { youtubeApiKey, fetchImpl });
            for (const m of mapped) {
              if (durMap[m.videoId]) m.duration = durMap[m.videoId];
            }
            PLAYLIST_ETAG_CACHE.set(uploadsPlId, { etag: newEtag, items: mapped });
            return mapped;
          }
        }
      } catch {}
    }
  }

  if (directCid) {
    try {
      const rssRes = await fetchWithTimeout(
        fetchImpl,
        `https://www.youtube.com/feeds/videos.xml?channel_id=${directCid}`,
        { headers: { 'User-Agent': YT_BROWSER_HEADERS['User-Agent'] } },
        5000
      );
      if (rssRes.ok) {
        const xmlText = await rssRes.text();
        const rssItems = parseYouTubeAtomXml(xmlText, {
          fallbackHandle: handleLabel,
          limit: perChannelLimit,
          channelIdCache,
        });
        if (rssItems.length > 0) return rssItems;
      }
    } catch {}
  }

  const channelPath = directCid ? `/channel/${directCid}` : parsed.channelPath;

  const items = [];
  const seen = new Set();
  const nowMs = Date.now();

  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      `https://www.youtube.com${channelPath}/videos`,
      { headers: YT_BROWSER_HEADERS },
      6500
    );
    if (!res.ok) return items;
    const html = await res.text();
    const start = html.indexOf('ytInitialData = ');
    const htmlDurations = new Map();
    let data = null;
    if (start !== -1) {
      const jsStart = start + 'ytInitialData = '.length;
      const end = html.indexOf(';</script>', jsStart);
      if (end !== -1) {
        try {
          data = JSON.parse(html.slice(jsStart, end));
        } catch {}
      }
    }

    const canonicalCidMatch =
      html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["'][^"']*\/channel\/(UC[a-zA-Z0-9_-]{20,})/i) ||
      html.match(/<meta[^>]+itemprop=["'](?:identifier|channelId)["'][^>]+content=["'](UC[a-zA-Z0-9_-]{20,})["']/i) ||
      html.match(/"externalId":"(UC[a-zA-Z0-9_-]{20,})"/);
    const rendererCid = data?.metadata?.channelMetadataRenderer?.externalId || '';
    const fallbackCidMatch = html.match(/"channelId":"(UC[a-zA-Z0-9_-]{20,})"/);
    const discoveredCid =
      directCid ||
      (/^UC[a-zA-Z0-9_-]{20,}$/.test(rendererCid) ? rendererCid : '') ||
      canonicalCidMatch?.[1] ||
      fallbackCidMatch?.[1] ||
      '';

    const channelName = String(
      data?.metadata?.channelMetadataRenderer?.title || handleLabel.replace(/^@/, '') || 'YouTube Creator'
    ).trim();

    if (data) {
      const readRunText = (node) =>
        String(node?.simpleText || (node?.runs || []).map((r) => r.text || '').join('')).trim();
      const extractRendererOwner = (vr) => {
        const rawOwner =
          readRunText(vr?.ownerText) ||
          readRunText(vr?.shortBylineText) ||
          readRunText(vr?.longBylineText);
        const ownerBrowseId =
          vr?.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
          vr?.shortBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
          vr?.longBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
          '';
        return { rawOwner, ownerBrowseId };
      };
      const extractLockupOwner = (lv) => {
        const rows = lv?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
        for (const row of rows) {
          for (const part of row?.metadataParts || []) {
            const txt = String(part?.text?.content || '').trim();
            if (
              txt &&
              !/^\s*[\d,.]+\s*[KMB]?\s*$/i.test(txt) &&
              !/\b(views?|watching|ago|streamed|subscribers?)\b/i.test(txt) &&
              /[a-zA-Z]{2,}/.test(txt)
            ) {
              return txt;
            }
          }
        }
        return '';
      };

      const tabs = data?.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
      const videosTabContent =
        tabs.find((t) => /videos/i.test(String(t?.tabRenderer?.title || '')) || t?.tabRenderer?.selected)?.tabRenderer?.content ||
        data;

      const walk = (obj) => {
        if (!obj || typeof obj !== 'object') return;
        if (Array.isArray(obj)) {
          for (const it of obj) walk(it);
          return;
        }
        if (obj.videoRenderer) {
          const vr = obj.videoRenderer;
          const vid = vr.videoId;
          const durSec = parseDurSec(vr.lengthText?.simpleText || '');
          if (vid && durSec > 0) htmlDurations.set(vid, durSec);
          if (items.length < perChannelLimit && vid && VALID_YT_ID_RE.test(vid) && !seen.has(vid)) {
            seen.add(vid);
            const title = readRunText(vr.title);
            const pubTxt = vr.publishedTimeText?.simpleText || '';
            const tsMs = parseRelativeTimeMs(pubTxt, nowMs) || nowMs - items.length * 300_000;
            const { rawOwner, ownerBrowseId } = extractRendererOwner(vr);
            const ownerMatchesTarget =
              (!ownerBrowseId || !discoveredCid || ownerBrowseId === discoveredCid) &&
              (!rawOwner || rawOwner.toLowerCase() === channelName.toLowerCase());
            const resolvedChannel = rawOwner || channelName;
            const resolvedCid = ownerBrowseId || (ownerMatchesTarget ? discoveredCid : '');
            const resolvedHandle = ownerMatchesTarget ? handleLabel : '';
            if (title && isDeveloperFeedItem(title, resolvedChannel)) {
              const domain = inferFeedDomain(title, resolvedChannel);
              items.push({
                id: `live-${vid}`,
                videoId: vid,
                title,
                channel: resolvedChannel,
                channelId: resolvedCid,
                handle: resolvedHandle,
                publishedAt: new Date(tsMs).toISOString(),
                publishedText: pubTxt,
                timestamp: tsMs,
                duration: durSec,
                url: `https://www.youtube.com/watch?v=${vid}`,
                thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
                viewCount: parseViewNum(vr.viewCountText?.simpleText || ''),
                domain,
                category: domain,
                source: 'search',
              });
            }
          }
        } else if (obj.lockupViewModel) {
          const lv = obj.lockupViewModel;
          const vid = lv.contentId;
          const durSec = extractLockupDuration(lv);
          if (vid && durSec > 0) htmlDurations.set(vid, durSec);
          const title = String(lv.metadata?.lockupMetadataViewModel?.title?.content || '').trim();
          const lockupOwner = extractLockupOwner(lv);
          const ownerMatchesTarget = !lockupOwner || lockupOwner.toLowerCase() === channelName.toLowerCase();
          const resolvedChannel = lockupOwner || channelName;
          const resolvedCid = ownerMatchesTarget ? discoveredCid : '';
          const resolvedHandle = ownerMatchesTarget ? handleLabel : '';
          if (items.length < perChannelLimit && vid && VALID_YT_ID_RE.test(vid) && !seen.has(vid) && title && isDeveloperFeedItem(title, resolvedChannel)) {
            seen.add(vid);
            const tsMs = nowMs - items.length * 300_000;
            const domain = inferFeedDomain(title, resolvedChannel);
            items.push({
              id: `live-${vid}`,
              videoId: vid,
              title,
              channel: resolvedChannel,
              channelId: resolvedCid,
              handle: resolvedHandle,
              publishedAt: new Date(tsMs).toISOString(),
              timestamp: tsMs,
              duration: durSec,
              url: `https://www.youtube.com/watch?v=${vid}`,
              thumbnailUrl: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
              viewCount: 120000,
              domain,
              category: domain,
              source: 'search',
            });
          }
        }
        for (const val of Object.values(obj)) walk(val);
      };
      walk(videosTabContent);
      if (items.length === 0 && videosTabContent !== data) {
        walk(data);
      }
    }

    if (discoveredCid) {
      if (channelIdCache) channelIdCache.set(key, discoveredCid);
      try {
        const rssRes = await fetchWithTimeout(
          fetchImpl,
          `https://www.youtube.com/feeds/videos.xml?channel_id=${discoveredCid}`,
          { headers: { 'User-Agent': YT_BROWSER_HEADERS['User-Agent'] } },
          4500
        );
        if (rssRes.ok) {
          const rssItems = parseYouTubeAtomXml(await rssRes.text(), {
            fallbackHandle: handleLabel,
            limit: perChannelLimit,
            channelIdCache,
          });
          if (rssItems.length > 0) {
            return rssItems.map((it) => ({
              ...it,
              duration: it.duration > 0 ? it.duration : (htmlDurations.get(it.videoId) || 0),
            }));
          }
        }
      } catch {}
    }
  } catch {}
  return items;
}

export async function collectLiveChannelUploads({
  handlesParam = '',
  limit = 24,
  force = false,
  strictTechOnly = true,
  cacheMap = null,
  channelIdCache = null,
  youtubeApiKey = '',
  fetchImpl = fetch,
} = {}) {
  const rawHandles = String(handlesParam || '').trim()
    ? String(handlesParam)
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean)
    : DEFAULT_LIVE_CHANNEL_HANDLES;
  const seenHandleKeys = new Set();
  const dedupHandles = [];
  for (const h of rawHandles) {
    const norm = h.toLowerCase();
    if (!seenHandleKeys.has(norm)) {
      seenHandleKeys.add(norm);
      dedupHandles.push(h);
    }
    if (dedupHandles.length >= 45) break;
  }
  const safeLimit = Math.max(1, Math.min(Number(limit) || 24, 120));
  const cacheKey = `${dedupHandles.join(',')}|${safeLimit}|${strictTechOnly ? 1 : 0}`;
  const nowMs = Date.now();

  if (!force && cacheMap?.has(cacheKey)) {
    const entry = cacheMap.get(cacheKey);
    if (nowMs - entry.ts < 180_000) {
      return { ...entry.payload, uploads: entry.payload.uploads.map((u) => ({ ...u })), cached: true };
    }
  }

  const batches = [];
  const CONCURRENCY = 10;
  for (let i = 0; i < dedupHandles.length; i += CONCURRENCY) {
    const chunk = dedupHandles.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(
      chunk.map((h) =>
        fetchSingleChannelLiveUploads(h, { perChannelLimit: 4, channelIdCache, youtubeApiKey, fetchImpl })
      )
    );
    batches.push(...settled);
  }

  const seen = new Set();
  const uploads = [];
  for (const res of batches) {
    if (res.status !== 'fulfilled' || !Array.isArray(res.value)) continue;
    for (const item of res.value) {
      if (!item?.videoId || seen.has(item.videoId)) continue;
      if (strictTechOnly && !isDeveloperFeedItem(item.title, item.channel, item.description || '', { strictTechOnly: true })) {
        continue;
      }
      seen.add(item.videoId);
      uploads.push({ ...item });
    }
  }

  // Enrich any RSS-sourced items missing durations using YouTube Data API or InnerTube
  const missingDurIds = uploads.filter((u) => !u.duration || u.duration <= 0).map((u) => u.videoId);
  if (missingDurIds.length > 0) {
    const durMap = await fetchVideoDurationsMap(missingDurIds, { youtubeApiKey, fetchImpl });
    for (const u of uploads) {
      if ((!u.duration || u.duration <= 0) && durMap[u.videoId]) {
        u.duration = durMap[u.videoId];
      }
    }
  }

  uploads.sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
  const verifiedUploads = uploads.filter(
    (u) => Boolean(u?.videoId && String(u?.title || '').trim() && String(u?.channel || '').trim())
  );
  const trimmed = verifiedUploads.slice(0, safeLimit);
  const payload = {
    success: trimmed.length > 0,
    cached: false,
    fetchedAt: nowMs,
    channelsChecked: dedupHandles.length,
    total: trimmed.length,
    uploads: trimmed,
  };
  cacheMap?.set(cacheKey, { ts: nowMs, payload });
  return payload;
}

export function computeRecBatchHash(items) {
  const canonical = (items || [])
    .filter((c) => Boolean(c?.videoId))
    .map((c) => `${c.videoId}:${Math.round(Number(c.duration || 0))}:${Math.round(Number(c.timestamp || 0))}`)
    .sort()
    .join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildRankedRecommendationsBatch(
  items,
  { domain = '', strictTechOnly = true, limit = 24 } = {}
) {
  const cleanDomain = String(domain || '').trim().toLowerCase();
  const seen = new Set();
  const filtered = [];
  for (const it of items || []) {
    if (!it?.videoId || seen.has(it.videoId)) continue;
    seen.add(it.videoId);
    if (strictTechOnly && !isDeveloperFeedItem(it.title, it.channel, it.description || '')) continue;
    if (isShortFeedVideo(it)) continue;
    if (cleanDomain && String(it.domain || '').toLowerCase() !== cleanDomain) continue;
    filtered.push(it);
  }
  filtered.sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
  const ranked = filtered.slice(0, Math.max(1, Math.min(Number(limit) || 24, 60)));
  const batchHash = computeRecBatchHash(ranked);
  const eventId = `rec:${batchHash}`;
  return {
    success: true,
    eventId,
    batchHash,
    etag: `"${batchHash}"`,
    publishedAt: Date.now(),
    total: ranked.length,
    items: ranked,
  };
}
