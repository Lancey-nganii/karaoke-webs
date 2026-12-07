# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js (App Router) + TypeScript on Vercel

## Users

People who want a simple, calm, distraction-free karaoke website to search OPM and international karaoke videos and sing on a phone, laptop, or TV — with no accounts, no song numbers, and no party or room-host mode complexity.

## Product Purpose

Provide **VideOK**, an effortless, karaoke-only web app where users search by song title, artist name, or pasted YouTube karaoke link (failing closed on non-karaoke links), play official YouTube karaoke videos with on-screen lyrics, manage a simple local Up Next queue, and optionally score their singing locally (`0–100`) using the device microphone.

## Positioning

Built for relaxed, eye-friendly singing rather than noisy nightclub kiosks or generic video sites — low-glare warm surfaces in dim rooms, three-second clarity, and zero non-karaoke video clutter.

## Operating Context

Evening and dim room lighting (also usable in daytime) across phone, laptop, and TV screens; single-screen switching between browsing songs, managing Up Next, and singing in Full Stage without interrupting playback or scoring.

## Capabilities and Constraints

- Core flows: Instant local catalog filtering + submit-only YouTube karaoke search (`/api/search`), strictly gated YouTube karaoke URL paste (`/api/video`), simple local **Up Next** queue (no singer tags or party mode), official YouTube IFrame player with lyrics on screen, and local-only Web Audio microphone scoring (`0–100` based on 60% note steadiness and 40% tone clarity).
- Architecture: Next.js App Router + TypeScript on Vercel; server-only `YOUTUBE_API_KEY`; zero backend database; client `localStorage` for queue and preferences with a clear-data control.
- Scope constraints: Karaoke-only strict filter (fail closed — zero video shown if non-karaoke); no song numbers or keypad; no party mode or singer roster; no mic audio uploaded or routed to speakers.

## Brand Commitments

- Name: **VideOK**
- Visual direction: Locked **Listening Lounge** palette (`#1D1A18` warm walnut-charcoal ground, `#272320` smoked umber surfaces, `#F0E9DE` oat-cream text, `#D9944A` warm amber-ochre primary accent, `#7BA382` sage-moss queued state, `Figtree` typography).
- Binding user constraints: Must feel welcoming, not hurt the eyes (low glare, soft contrast without harsh halation or glaring neon), and stay simple and easy to navigate.

## Evidence on Hand

Greenfield workspace starting a fresh Next.js + TypeScript build for `Lancey-nganii/karaoke-webs`. Bundled starter catalog entries are explicitly labeled as illustrative sample fixtures (`status: "sample"`, `0` verified live tracks) until `npm run catalog:sync` runs with a configured `YOUTUBE_API_KEY`. Do not invent commercial claims, licensing claims, or user counts.

## Product Principles

- Eyes first: Every surface, contrast pair, and transition respects prolonged dim-room viewing comfort.
- Karaoke only: Non-karaoke videos, MVs, plain lyric videos, Shorts, and marathons are filtered out strictly and fail closed.
- Uninterrupted stage: Browsing songs and managing Up Next never resets playback or drops an active mic take.
- Honest local scoring: Microphone audio never leaves the device, and scores clearly state they measure note steadiness and tone clarity.

## Accessibility & Inclusion

Comfortable WCAG AA/AAA text legibility without harsh pure-white-on-pure-black halation; large `44px+` tap targets; keyboard shortcuts (`/`, `Space`, `F`, `Escape`) with visible focus rings; screen-reader labels; `prefers-reduced-motion` support.
