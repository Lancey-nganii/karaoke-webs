# VideOK

Simple, low-glare karaoke web app built with **Next.js (App Router) + TypeScript** for **Vercel**.

Search OPM and international karaoke videos by song title, artist name, or pasted YouTube karaoke link (no song numbers and no party mode). Only verified karaoke videos are allowed to appear or play. Queue songs in **Up Next**, stream the karaoke video with lyrics on screen via the official YouTube IFrame Player, and optionally get a local **0–100** singing score from your device microphone.

---

## Features

- **Karaoke-Only Search & Link Gate (`src/lib/karaoke-filter.ts`):**
  - **Layer 1 (0 quota):** Instant filtering over a local curated karaoke catalog (`public/catalog/`).
  - **Layer 2 (submit-only):** Cached `/api/search` proxy calling YouTube Data API v3 (`search.list` + batched `videos.list`), filtering out official music videos, plain lyric videos, covers, reactions, Shorts (`< 1:15`), and nonstop medleys/compilations (`> 10:00`).
  - **Gated link paste (`/api/video`):** Validates pasted YouTube links (`1` unit) through the exact same Karaoke-Only Gate and fails closed if the video is not karaoke or cannot be verified.
- **Single Persistent YouTube Stage (`src/components/YouTubeStage.tsx`):**
  - Reuses one official YouTube IFrame player across **Discover**, **Up Next**, and **Full Stage** so playback never resets.
- **Local-Only Microphone Scoring (`src/lib/scoring/`):**
  - Opt-in `getUserMedia` capture analyzed strictly in memory (`AnalyserNode` meter + McLeod Pitch Method via `AudioWorklet` with `requestAnimationFrame` fallback).
  - Weighted **0–100** score: **Note steadiness (60%)** + **Tone clarity (40%)** with ambient room-noise calibration, vibrato tolerance, phrase gating, clipping checks, and seek protection.
  - Zero mic audio is routed to speakers, stored, or uploaded.
- **Simple Local Persistence (`src/lib/storage.ts`):**
  - Stores your **Up Next** queue, recent songs, hidden IDs, volume, and active filter in browser `localStorage`, with a reset action on `/privacy`.

---

## Catalog Status

- **Verified live tracks included by default:** `0`
- **Sample starter entries included (`public/catalog/catalog.v1.json`):** `12` (6 OPM + 6 international classics, explicitly tagged `status: "sample"` for offline UI & mic testing until you run a live sync).

---

## Local Setup

Requires **Node.js 22.x LTS**.

```bash
npm install
cp .env.example .env.local
```

Add your server-only Google Cloud **YouTube Data API v3** key to `.env.local`:

```env
YOUTUBE_API_KEY=your_google_cloud_youtube_data_api_v3_key
YOUTUBE_REGION_CODE=PH
NEXT_PUBLIC_GITHUB_REPO_URL=https://github.com/Lancey-nganii/karaoke-webs
```

Run locally:

```bash
npm run dev
```

Open `http://localhost:3000`.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Production Next.js build |
| `npm run typecheck` | Run TypeScript check (`tsc --noEmit`) |
| `npm test` | Run Vitest unit & audio-fixture scoring tests |
| `npm run catalog:sync` | Sync allowlisted channels in `data/karaoke-channels.json` via YouTube Data API v3 |
| `npm run catalog:validate` | Validate `public/catalog/manifest.json` and active catalog JSON |

To generate a live verified catalog before production launch:

```bash
# Requires YOUTUBE_API_KEY in environment
npm run catalog:sync
npm run catalog:validate -- --strict-release
```

*(Note: Under YouTube API Developer Policies, refresh or replace cached YouTube API metadata at least every 30 calendar days.)*

---

## Deploying to Vercel

1. Push this repository to `https://github.com/Lancey-nganii/karaoke-webs`.
2. Import the repository in **Vercel** (framework preset: **Next.js**).
3. Add **Environment Variables** in Vercel Project Settings:
   - `YOUTUBE_API_KEY` (Server-only — never prefix with `NEXT_PUBLIC_`)
   - `YOUTUBE_REGION_CODE` (optional, defaults to `PH`)
   - `NEXT_PUBLIC_GITHUB_REPO_URL` (optional, defaults to `https://github.com/Lancey-nganii/karaoke-webs`)
4. Deploy. Verify HTTPS mic permission (`getUserMedia`), `/api/search`, `/api/video`, `/help`, `/privacy`, and `/terms`.

### Increasing YouTube API Quota (Free)

New Google Cloud projects start with a **100 calls/day** default limit on `search.list` (and **10,000 units/day** for `videos.list` and `playlistItems.list`). Once VideOK is deployed with visible `/privacy` and `/terms` links and official YouTube attribution, you can request a free quota extension via Google's [YouTube API Services — Audit and Quota Extension Form](https://support.google.com/youtube/contact/yt_api_form).
