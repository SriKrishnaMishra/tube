# Task 12: Stitch + Figma Studio UI Skill & Workspace Redesign

## Goal
Replace AI-template dark-mode glow washes, rainbow gradients, and stacked hero clutter with a crisp Figma / YouTube Studio precision UI system, backed by a dedicated repository design skill.

## What Was Built
1. **Repository Design Skill (`.agents/skills/stitch-figma-ui/SKILL.md`)**:
   - Defines flat Studio surfaces (`#0D0D0F` canvas, `#141417` chrome, `#18181C` cards in Dark Mode; `#F5F5F7` canvas, `#FFFFFF` chrome/cards in Light Mode) separated by `1px` hairline borders.
   - Enforces single-accent discipline with Figma Azure (`#0D99FF`), zero decorative multi-stop button/card gradients, zero neon shadows, `rounded-lg`/`rounded-md` studio frame geometry, crisp Lucide icons without emoji chrome clutter, and above-the-fold media density.
2. **Figma Shell, Tokens & Navigation (`src/index.css`, `src/themeConfig.ts`, `src/components/Sidebar.tsx`, `src/App.tsx`, `src/components/GlobalSearch.tsx`)**:
   - Removed dark radial-gradient purple fog on `html.dark body` and tinted scrollbars.
   - Styled `Sidebar.tsx` (`w-60`) like Figma's Left Panel with grouped `Discover` and `Learning Tools` sections, dense `rounded-md` items, and `#0D99FF` active states.
   - Tightened header height to `h-12`, replaced gradient/shadow buttons with flat `#0D99FF` primary actions, updated `GlobalSearch.tsx` to a crisp `h-8` command bar, and flattened the mobile bottom bar (`h-14`).
3. **Studio Workspace Panels (`src/components/ChannelHub.tsx`, `src/components/RegionalHubBanner.tsx`, `src/components/CommunityFeedView.tsx`, `src/components/FlashcardsView.tsx`)**:
   - Collapsed `showImportPlaylistForm` and `RegionalHubBanner` by default into sleek toolbar toggles so Creator Studios and 16:9 video frames load directly above the fold.
   - Removed emoji filter prefixes (`Bharat Hubs`, `Following`, `Global`, `Shorts` paired with Lucide icons) and gradient card washes across Community Feed, Study Rooms, and Flashcards Readiness bars.
