---
name: VideOK
description: Clean, low-glare Listening Lounge design system for karaoke singing and private invite-link rooms.
colors:
  walnut-ground: "#1d1a18"
  video-matte: "#141210"
  left-rail: "#161311"
  right-rail: "#231f1c"
  smoked-umber: "#272320"
  queue-surface: "#2c2723"
  active-surface: "#2a2420"
  rail-divider: "#302a26"
  hairline-border: "#36302b"
  input-border: "#3b342e"
  stage-border: "#483c32"
  oat-cream: "#f0e9de"
  warm-sand: "#cfc3b4"
  muted-taupe: "#b8ac9d"
  quiet-umber: "#a39585"
  amber-ochre: "#d9944a"
  amber-hover: "#e3a35d"
  amber-surface: "#332a22"
  sage-moss: "#7ba382"
  sage-text: "#a5cba9"
  terracotta-alert: "#d9776a"
  terracotta-text: "#eea298"
typography:
  score:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "160px"
    fontWeight: "700"
    lineHeight: "1"
    letterSpacing: "-0.04em"
  page-title:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: "700"
    lineHeight: "1.2"
    letterSpacing: "-0.02em"
  display:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: "700"
    lineHeight: "1.25"
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: "700"
    lineHeight: "1.3"
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: "600"
    lineHeight: "1.35"
  body:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: "400"
    lineHeight: "1.5"
  action:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: "600"
    lineHeight: "1.3"
  label:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: "600"
    lineHeight: "1.3"
rounded:
  xs: "6px"
  sm: "8px"
  md: "10px"
  lg: "12px"
  xl: "18px"
  modal: "22px"
  pill: "999px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "14px"
  lg: "20px"
  xl: "28px"
components:
  button-primary:
    backgroundColor: "{colors.amber-ochre}"
    color: "{colors.walnut-ground}"
    borderRadius: "{rounded.md}"
    padding: "8px 16px"
  button-secondary:
    backgroundColor: "{colors.smoked-umber}"
    color: "{colors.oat-cream}"
    borderColor: "{colors.input-border}"
    borderRadius: "{rounded.md}"
    padding: "8px 14px"
  chip-ready:
    backgroundColor: "rgba(123, 163, 130, 0.18)"
    color: "{colors.sage-text}"
    borderRadius: "{rounded.sm}"
    padding: "0 14px"
  card-song:
    backgroundColor: "{colors.smoked-umber}"
    borderColor: "{colors.hairline-border}"
    borderRadius: "{rounded.lg}"
    padding: "10px 14px"
  input-search:
    backgroundColor: "{colors.smoked-umber}"
    color: "{colors.oat-cream}"
    borderColor: "{colors.input-border}"
    borderRadius: "{rounded.lg}"
    padding: "6px 8px 6px 14px"
---

# Design System: VideOK

## Overview

**Creative North Star: "Listening Lounge"**

VideOK uses low-glare walnut-charcoal grounds (`#1d1a18`), smoked-umber rows (`#272320`), and soft oat-cream text (`#f0e9de`) with clean alignment, plain-language labels, and zero visual clutter.

## Colors & Typography

- **Primary:** Amber Ochre (`#d9944a`, hover `#e3a35d`) for primary CTAs (`Queue`, `Search`, `Start Singing`, `Copy Invite Link`), active mic dot, and the centered `0–100` score numeral.
- **Secondary:** Sage Moss (`#7ba382`, text `#a5cba9`) for `Queued`, `Next` wait indicators, and active room status.
- **Font:** `Figtree` (`400`–`700` variable WOFF2, self-hosted in `public/fonts/`) with `tabular-nums` for durations, wait estimates, and scores.

## Layout & Components

- **3-zone desktop shell:** Left navigation (`224px`), center search/results/stage (`1fr`), and pinned right `Up Next` queue (`344px`).
- **Song rows:** Single-column horizontal rows (`thumbnail | title + artist | Play + Queue`) so every button aligns down one vertical edge.
- **Celebration & Countdown Overlays:** Borderless floating `0–100` score numeral with multi-wave warm confetti, expanding ripple rings, applause audio, and 3-second auto-queue countdown.

## Do's and Don'ts

- **Do** keep one persistent YouTube player mounted on solo/host views and keep controls outside the iframe.
- **Don't** add sample/preset songs, genre/category badges, pure `#000000`/`#ffffff`, glow shadows, nested bordered cards, or eyebrow kickers.
