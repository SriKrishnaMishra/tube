# Task 10: Multi-Language Indian Tech Hubs (Milestone #4)

## Goal
Build **Milestone #4 (Multi-Language Indian Tech Hubs)** for DevTube to empower developers across India to learn full-stack development, AI/ML, Python, Java, Cloud/DevOps, and DSA in their native languages (**Hindi / Hinglish**, **Tamil**, **Telugu**, **Bengali**, and **Marathi**) — with **100% in-portal ad-free playback** and **zero unverified YouTube video IDs**.

---

## What Was Built

### 1. Regional Tech Hub Dataset & Creator Map ([`src/data/indianTechHubs.ts`](../../src/data/indianTechHubs.ts))
- **`INDIAN_LANGUAGES`**: Readonly tuple of supported language filters:
  `'All' | 'Hindi / Hinglish' | 'Tamil' | 'Telugu' | 'Bengali' | 'Marathi'`.
- **`INDIAN_LANGUAGE_META`**: Native script labels (`हिन्दी`, `தமிழ்`, `తెలుగు`, `বাংলা`, `मराठी`), visual accent gradients, active pill classes, and featured creator lists per language.
- **`CREATOR_LANGUAGE_MAP`**: Normalized creator name / channel ID / YouTube handle lookup map (plus `getLanguagesForCreator()` helper) covering creators across all 5 languages.
- **`INDIAN_REGIONAL_VIDEOS`** (`RegionalHubVideo[]`, extending `ContentRecord`): **31 curated, oEmbed-verified masterclasses** across:
  - **Hindi / Hinglish (7 videos)**: Chai aur Code, CodeWithHarry, Krish Naik Hindi, Piyush Garg, Apna College, take U forward (Striver)
  - **Tamil (6 videos)**: Error Makes Clever, code io - Tamil, Logic First Tamil, Balachandra, JVL code
  - **Telugu (6 videos)**: Vamsi Bhavani, PythonLife, telugu web guru, Suresh techs, Telugu Skillhub
  - **Bengali (6 videos)**: Learn with Sumit - LWS - Bangladesh, Stack Learner, Anisul Islam, Ali Hossain, Rabbil Hasan
  - **Marathi (6 videos)**: Marathi Coding Shala, DcodeBits, Code Marathi, gptechsoftwaretrainings

### 2. Interactive Language Switcher Banner ([`src/components/RegionalHubBanner.tsx`](../../src/components/RegionalHubBanner.tsx))
- **Props**:
  - `onPlayInModal?: (record: ContentRecord) => void`
  - `selectedLanguage?: string`
  - `onSelectLanguage?: (lang: string) => void`
- Supports both **controlled** (`selectedLanguage` + `onSelectLanguage`) and **uncontrolled** local state modes.
- Provides language switcher pills with native scripts and verified video counts, per-language featured creator filter chips, a compact flagship overview in `'All'` mode with an expand toggle, and 16:9 video cards with multi-tier thumbnail fallback (`getVideoThumbnail` / `handleThumbnailError`).
- Enforces `GEMINI.md` **zero YouTube redirection** rules: every card streams directly inside DevTube via `onPlayInModal` with zero `target="_blank"` YouTube links.

---

## YouTube oEmbed Verification Log (31 / 31 HTTP 200 Confirmed)

Every `videoId` in `src/data/indianTechHubs.ts` was verified against `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={id}&format=json`:

| # | Language | Video ID | oEmbed Status | Creator (`author_name`) | Verified oEmbed Title |
|---|----------|----------|---------------|--------------------------|-----------------------|
| 1 | Hindi / Hinglish | `vz1RlUyrc3w` | HTTP 200 | Chai aur Code | React JS roadmap \| chai aur react series |
| 2 | Hindi / Hinglish | `UrsmFxEIp5k` | HTTP 200 | CodeWithHarry | Python Tutorial For Beginners in Hindi \| Complete Python Course 🔥 |
| 3 | Hindi / Hinglish | `tVzUXW6siu0` | HTTP 200 | CodeWithHarry | Installing VS Code & How Websites Work \| Sigma Web Development Course - Tutorial #1 |
| 4 | Hindi / Hinglish | `-YTDdSByK6s` | HTTP 200 | Krish Naik Hindi | 1-Roadmap To Learn Generative AI And Agentic AI In Hindi |
| 5 | Hindi / Hinglish | `zCsbp_iBTq8` | HTTP 200 | Piyush Garg | Docker Tutorial For Beginners in Hindi |
| 6 | Hindi / Hinglish | `VTLCoHnyACE` | HTTP 200 | Apna College | Lecture 1 : Flowchart & Pseudocode + Installation \| DSA Series by Shradha Khapra Ma'am \| C++ |
| 7 | Hindi / Hinglish | `OjOcpf3eVas` | HTTP 200 | take U forward | How to prepare DSA for Placements ? Placement Series - Ep-1 |
| 8 | Tamil | `1ZqGu6rhm7o` | HTTP 200 | Error Makes Clever | Full Stack Developer Course 2025 \| Learn Web Development & Build Real Projects #fullstack #career |
| 9 | Tamil | `YZVF4ehkn24` | HTTP 200 | code io - Tamil | Introduction & Road Map to Data Structures \| Ep-1 DS Mastery \| code io - Tamil |
| 10 | Tamil | `KCdbwcjyHvA` | HTTP 200 | code io - Tamil | Python Mastery Ep-1 \| Introduction & Setup \| code io - Tamil |
| 11 | Tamil | `QhBLmwW9Zls` | HTTP 200 | Logic First Tamil | BigO Notation \| O(1) and O(n) \| Time Complexity \| DSA in tamil \| Analysis of array operations |
| 12 | Tamil | `Uv7cKlZFXU8` | HTTP 200 | Balachandra | React Js Tutorial for beginners in Tamil 2025 \|Full Course for Beginners \|Basic to Advanced concepts |
| 13 | Tamil | `lBggLSG1w5g` | HTTP 200 | JVL code | Node JS Crash Course 2025 - Build APIs & Servers in 3 Hours \| Tamil |
| 14 | Telugu | `WJH_jPaNbVg` | HTTP 200 | Vamsi Bhavani | DSA Full Course in 4 Hours in Telugu \| Data Structures & Algorithms \| Vamsi Bhavani |
| 15 | Telugu | `ATgogrQWPFQ` | HTTP 200 | PythonLife | What is Data Science in Telugu \| Data Science Telugu \| Data Science Tutorials in Telugu Pythonlife |
| 16 | Telugu | `25z0Gtz7PUg` | HTTP 200 | PythonLife | DSA with Python in Telugu \| Complete DSA with Python in 12 Hours \| Python Telugu \| PythonLife |
| 17 | Telugu | `UX7Fxg5dq3s` | HTTP 200 | telugu web guru | spring boot tutorial in telugu \| Spring boot tutorial తెలుగులో \| Telugu Web Guru |
| 18 | Telugu | `u7dI0OnM4JU` | HTTP 200 | Suresh techs | HTML and CSS Course in 1 Hour \| Learn Web Design in Telugu |
| 19 | Telugu | `rF5Yor08uGw` | HTTP 200 | Telugu Skillhub | what is ReactJs in telugu - 1 - ReactJs in telugu |
| 20 | Bengali | `5Xy-t8k_M4A` | HTTP 200 | Learn with Sumit - LWS - Bangladesh | #1 What is React and How it works - React Tutorial Bangla Series |
| 21 | Bengali | `NgrljB7UU34` | HTTP 200 | Learn with Sumit - LWS - Bangladesh | Next JS 14 Crash Course - Next.js Bangla Tutorial 2024 |
| 22 | Bengali | `YichBo__Lzc` | HTTP 200 | Stack Learner | Express 101 - The Complete Bangla Tutorial for Express \| NodeJS Bangla Tutorial \| Stack Learner |
| 23 | Bengali | `-JgNMdS-yaM` | HTTP 200 | Anisul Islam | Python Bangla Tutorials 1 : Introduction to Python |
| 24 | Bengali | `xKpED7UCLv8` | HTTP 200 | Ali Hossain | এক ভিডিও তে JavaScript শিখুন \| JavaScript for Absolute Beginner |
| 25 | Bengali | `_8Q5cwfvi64` | HTTP 200 | Rabbil Hasan | ১ ভিডিওতে ডার্ট শিখুন ! ফ্লাটারের প্রস্তুতি ! Dart Tutorial Bangla \| Flutter Tutorial Bangla |
| 26 | Marathi | `3jzWguJ0OTA` | HTTP 200 | Marathi Coding Shala | Day 01:Python म्हणजे काय? आणि Python कसे Install करायचे? \| Introduction + Installation in Marathi |
| 27 | Marathi | `UmKUA7Lm-T4` | HTTP 200 | Marathi Coding Shala | HTML Complete One Shot in 6 Hours 🔥 \| HTML From Zero to Hero \| Complete HTML Course in Marathi |
| 28 | Marathi | `7PeJUtpNBwY` | HTTP 200 | Marathi Coding Shala | Day 01: Web Development Basics \| Internet, IP, Port, DNS, MAC, HTTP vs HTTPS & How Website Loads |
| 29 | Marathi | `gOzgbpLNNhY` | HTTP 200 | DcodeBits | Javascript Introduction in Marathi \| DcodeBits |
| 30 | Marathi | `lQG7PackNOQ` | HTTP 200 | Code Marathi | 02.What is Python Programming Learn How To Make Projects \| Python Tutorial For Beginners in Marathi |
| 31 | Marathi | `xz70mqOhfqE` | HTTP 200 | gptechsoftwaretrainings | Java Full Stack Course in Marathi 🔥 \| Day 38 \| 12 LPA \| Collection \| HashMap \| Java in Marathi |

---

## Verification Summary
- `npx tsc --noEmit`: Passed with 0 errors.
- YouTube oEmbed check across all 31 IDs in `src/data/indianTechHubs.ts`: **31 / 31 HTTP 200**.
- Untouched shared files check: `ChannelHub.tsx`, `curatedChannels.ts`, `App.tsx`, and `README.md` were not modified.
