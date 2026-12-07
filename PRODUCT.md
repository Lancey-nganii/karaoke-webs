# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js (App Router) + TypeScript on Vercel + Supabase (private invite-link room sync)

## Users

Solo singers and small groups sharing a karaoke session — search songs cleanly without jargon, song numbers, or category clutter, play official YouTube karaoke videos, get a celebratory 0–100 score at the end, or start a private invite-link room so friends can queue songs from their phones.

## Product Purpose

Provide **VideOK**, a clean, low-glare, karaoke-only web app where users search by song title, artist name, or pasted YouTube karaoke link (failing closed on non-karaoke links), play YouTube karaoke videos on stage, manage an uncluttered Up Next queue, celebrate finished takes with a centered confetti score modal, and optionally host private invite-link rooms.

## Positioning

Simple, welcoming, production-ready karaoke without technical clutter, preset filler songs, or category/genre badges.

## Operating Context

Evening and daytime singing on phones, laptops, and TVs; host screen plays the video and runs local mic scoring while invited room guests browse and add songs to Up Next from their own devices.

## Capabilities and Constraints

- Core flows: General karaoke-only search (`/api/search`), gated YouTube URL check (`/api/video`), uncluttered **Up Next** queue (zero preset songs), persistent YouTube IFrame stage, centered **ScoreModal** with warm confetti celebration (`60%` note steadiness / `40%` tone clarity), and **Private Rooms** via secret invite links (`/room/[code]?invite=...`).
- Architecture: Next.js App Router + TypeScript on Vercel; server-only `YOUTUBE_API_KEY`, `SUPABASE_URL`, and `SUPABASE_SECRET_KEY`; Supabase RLS enabled with `anon`/`authenticated` access revoked (`public.videok_*` tables accessed only through authenticated server Route Handlers).
- Scope constraints: Karaoke-only strict filter (fail closed — zero video shown if non-karaoke); no sample/preset songs in production UI; no genre/era badges (`OPM`/`90s`); no song numbers; no mic audio uploaded or routed to speakers.

## Brand Commitments

- Name: **VideOK**
- Visual direction: Locked **Listening Lounge** palette (`#1D1A18` ground, `#272320` surfaces, `#F0E9DE` oat-cream text, `#D9944A` amber accent, `#7BA382` sage queued state, `Figtree` typography).
- Binding user constraints: Low-glare comfort, plain language, aligned buttons, and easy navigation.

## Evidence on Hand

Production Next.js + TypeScript application backed by `public.videok_rooms`, `public.videok_room_members`, and `public.videok_room_queue` in Supabase (`ohjeloskpjsynhbddgch`). Local catalog starts empty (`0` preset/sample entries).

## Product Principles

- Eyes first: Every surface respects dim-room viewing comfort without harsh halation.
- Karaoke only: Non-karaoke videos, MVs, plain lyric videos, Shorts, and marathons are filtered out strictly.
- Clean by default: Plain words, aligned controls, zero test notices or preset filler.
- Private rooms by invite: Only guests with the host's secret link can enter and queue songs.

## Accessibility & Inclusion

WCAG AA/AAA warm text contrast, `44px+` mobile tap targets, visible focus rings, keyboard navigation (`/`, `Space`, `F`, `Esc`), and `prefers-reduced-motion` support (skips confetti and count-up animations).
