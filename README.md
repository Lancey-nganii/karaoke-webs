# VideOK

Clean, low-glare karaoke web app built with **Next.js (App Router) + TypeScript** for **Vercel**, with **Supabase**-backed private invite-link rooms.

Search karaoke videos by song title, artist name, or pasted YouTube karaoke link (no song numbers and no preset filler songs). Only verified karaoke videos are allowed to appear or play. Queue songs in **Up Next**, sing with your microphone for a centered confetti **0–100** score reveal at the end, or start a **Private Room** so friends with your invite link can add songs to Up Next from their phones while the video plays on your screen.

---

## Features

- **Karaoke-Only Search & Link Gate (`src/lib/karaoke-filter.ts`):**
  - `/api/search` proxy calling YouTube Data API v3 (`search.list` + batched `videos.list`) and filtering out official music videos, plain lyric videos, covers, reactions, Shorts (`< 1:15`), and nonstop medleys (`> 10:00`).
  - `/api/video` link verification using the exact same gate, failing closed if a pasted link is not a karaoke video.
- **Centered Score Reveal + Confetti (`src/components/ScoreModal.tsx`):**
  - Local-only Web Audio microphone analysis (`AnalyserNode` meter + McLeod Pitch Method via `AudioWorklet` with `requestAnimationFrame` fallback).
  - Weighted **0–100** score (**60% Note steadiness** + **40% Tone clarity**) presented in a centered celebration modal with animated count-up and canvas confetti (`prefers-reduced-motion` respected).
  - Zero mic audio is routed to speakers, stored, or uploaded.
- **Private Invite-Link Rooms (`src/app/room/[code]/page.tsx`, `src/lib/room-store.ts`):**
  - Host creates a room and copies a secret invite link (`/room/<code>?invite=<token>`).
  - Only invited guests can enter; `?invite=` is stripped from the URL after joining and sessions use `HttpOnly` cookies backed by `public.videok_*` tables in Supabase.
  - Host screen plays the karaoke video & scores; guests search and queue songs from their phones. Host can lock/unlock the room, rotate the invite link, remove guests, or end the room.

---

## Local Setup

Requires **Node.js 22.x LTS**.

```bash
npm install
cp .env.example .env.local
```

Configure `.env.local` (server-only keys):

```env
YOUTUBE_API_KEY=your_google_cloud_youtube_data_api_v3_key
YOUTUBE_REGION_CODE=PH
SUPABASE_URL=https://ohjeloskpjsynhbddgch.supabase.co
SUPABASE_SECRET_KEY=your_supabase_secret_or_service_role_key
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
| `npm test` | Run Vitest unit, room auth/API, and scoring tests |
| `npm run catalog:sync` | Optional: sync allowlisted channels in `data/karaoke-channels.json` |
| `npm run catalog:validate` | Validate `public/catalog/manifest.json` and catalog JSON |

---

## Deploying to Vercel

1. Push `main` to `https://github.com/Lancey-nganii/karaoke-webs`.
2. In **Vercel → Project Settings → Environment Variables**, configure:
   - `YOUTUBE_API_KEY` — Google Cloud YouTube Data API v3 key
   - `YOUTUBE_REGION_CODE` — `PH`
   - `SUPABASE_URL` — `https://ohjeloskpjsynhbddgch.supabase.co`
   - `SUPABASE_SECRET_KEY` — Secret key (`sb_secret_...`) or legacy `service_role` key from Supabase Dashboard → Settings → API Keys
3. Redeploy.

### Increasing YouTube API Quota (Free)

New Google Cloud projects start with a **100 calls/day** default limit on `search.list` (and **10,000 units/day** for `videos.list` and `playlistItems.list`). Once VideOK is live with `/privacy` and `/terms`, you can request a free quota extension via Google's [YouTube API Services — Audit and Quota Extension Form](https://support.google.com/youtube/contact/yt_api_form).
