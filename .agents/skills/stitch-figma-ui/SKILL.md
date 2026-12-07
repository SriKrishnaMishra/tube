---
name: stitch-figma-ui
description: Google Stitch and Figma-inspired precision UI design system skill for DevTube. Enforces flat studio surfaces, 1px hairline borders, restrained monochrome hierarchy with crisp Figma Azure (#0D99FF) accents, dense studio geometry, and zero AI-template gradients or emoji clutter.
---

# Stitch + Figma Studio UI Design Skill

Use this skill whenever designing, refactoring, or auditing any DevTube UI surface so every view feels like a human-crafted developer tool (**Figma**, **Linear**, **YouTube Studio**) rather than generic AI-generated SaaS cards.

## 1. Visual Design Tokens (Dark & Light Parity)

### Surfaces (No Gradient Washes on Cards)
- **Dark Mode ("Figma Charcoal Canvas")**:
  - App Canvas: `#0D0D0F` (`bg-[#0D0D0F]`)
  - Sidebar / Chrome / Topbar: `#141417` (`bg-[#141417]`)
  - Surface Card / Panel: `#18181C` (`bg-[#18181C]`)
  - Elevated Hover / Nested Input: `#202026` (`bg-[#202026]`)
  - Hairline Divider / Border: `rgba(255, 255, 255, 0.08)` (`border-white/[0.08]`)
- **Light Mode ("Figma Gallery Frame")**:
  - App Canvas: `#F5F5F7` (`bg-[#F5F5F7]`)
  - Sidebar / Chrome / Cards: `#FFFFFF` (`bg-white`)
  - Nested Wells / Inputs: `#F4F4F5` (`bg-zinc-100`)
  - Hairline Divider / Border: `#E4E4E7` (`border-zinc-200`)

### Accent & Color Discipline
- **Primary Interactive Accent**: Figma Azure `#0D99FF` (hover `#0B87E0`). Reserve for primary buttons (`Play`, `Paste Link`, `Import`, active tabs).
- **Status Colors (Muted Semantic Only)**:
  - Live / Verified / Success: `#10B981` (text/dot only — no glowing backgrounds)
  - Warning / Streaks: `#F59E0B`
  - Error / Destructive: `#EF4444`

## 2. Anti-AI-Slop Rules (Strict Checklist)
1. **NO Decorative Gradients**: Never use `bg-gradient-to-r` / `bg-gradient-to-br` (`from-indigo-600 via-purple-600` etc.) on buttons, hero banners, or cards. Use flat solid colors cleanly.
2. **NO Neon Drop Shadows**: Remove `shadow-indigo-500/20`, `shadow-emerald-500/20`, and radial fog overlays from `body`. Rely on `1px` borders + subtle contrast steps (`shadow-sm` at most on popovers/modals).
3. **NO Emoji Clutter in Chrome**: Never prefix navigation items, section titles, filter pills, or buttons with emojis (`🇮🇳`, `⭐`, `🌍`, `⚡`, `🚀`, `🤖`). Use crisp `14px`–`16px` Lucide stroke icons (`strokeWidth={1.75}`) in neutral zinc/slate tones.
4. **Figma Frame Geometry**:
   - Panels & Cards: `rounded-lg` (`8px`) or `rounded-[10px]` (`10px`), NOT `rounded-3xl` everywhere.
   - Inputs, Buttons, Tabs & Pills: `rounded-md` (`6px`).
   - Avatars: clean circle (`rounded-full`) with subtle `1px` inner ring.
5. **Above-the-Fold Media Density**:
   - Keep header height compact (`h-12` / `48px` or `h-14` / `56px`).
   - Keep secondary importers and filters collapsed into sleek segmented toolbar toggles so primary 16:9 video frames and creator grids sit immediately above the fold on load.
   - Avoid excessive `uppercase tracking-widest` eyebrow headings; use clear sentence-case labels (`12px` `font-medium` `text-zinc-500 dark:text-zinc-400`).

## 3. Google Stitch + Figma Code Connect Workflow
1. Prototype or inspect screen sections at **1440×900** (Desktop Canvas) and **390×844** (Mobile Sheet) using clean 8px spacing multiples (`p-3`, `p-4`, `gap-3`, `gap-4`).
2. Group sidebar navigation cleanly by mental model (`Explore`, `Study`, `Community`, `System`) like Figma's Left Layers Panel.
3. Verify keyboard focus visibility (`focus-visible:ring-2 focus-visible:ring-[#0D99FF]`), Light Mode + Dark Mode legibility, and `npm run typecheck` + `npm run build` after any UI edit.
