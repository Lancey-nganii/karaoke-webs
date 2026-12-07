---
name: VideOK
description: Warm, low-glare Listening Lounge design system for simple, karaoke-only web singing.
colors:
  walnut-ground: "#1d1a18"
  video-matte: "#141210"
  left-rail: "#161311"
  right-rail: "#231f1c"
  smoked-umber: "#272320"
  queue-surface: "#2c2723"
  active-surface: "#2a2420"
  active-pill: "#3d332b"
  rail-divider: "#302a26"
  hairline-border: "#36302b"
  input-border: "#3b342e"
  stage-border: "#3a322c"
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
    fontSize: "56px"
    fontWeight: "700"
    lineHeight: "1"
    letterSpacing: "-0.03em"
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
    padding: "10px 18px"
  button-secondary:
    backgroundColor: "{colors.smoked-umber}"
    color: "{colors.oat-cream}"
    borderColor: "{colors.input-border}"
    borderRadius: "{rounded.md}"
    padding: "10px 15px"
  chip-ready:
    backgroundColor: "rgba(123, 163, 130, 0.18)"
    color: "{colors.sage-text}"
    borderRadius: "{rounded.sm}"
    padding: "6px 12px"
  card-song:
    backgroundColor: "{colors.smoked-umber}"
    borderColor: "{colors.hairline-border}"
    borderRadius: "{rounded.lg}"
    padding: "12px"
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

VideOK uses low-glare walnut-charcoal grounds (`#1d1a18`), smoked-umber surfaces (`#272320`), and soft oat-cream text (`#f0e9de`) for comfortable dim-room and daytime karaoke singing without harsh pure-black/white halation.

## Colors

- **Primary:** Amber Ochre (`#d9944a`, hover `#e3a35d`) reserved strictly for primary CTAs (`+ Queue`, `Start with mic`, `Expand Full Stage`), active filter pills, active mic dot, and the 0–100 score numeral.
- **Secondary:** Sage Moss (`#7ba382`, text `#a5cba9`) for `Queued` and `Up Next` readiness.
- **Neutrals:** `#161311` (left rail), `#1d1a18` (ground), `#231f1c` (right rail), `#272320` (cards/search), `#2c2723` (queue rows), `#36302b` (hairline borders), `#f0e9de` / `#cfc3b4` / `#b8ac9d` / `#a39585` (warm text).

## Typography

**Font:** `Figtree` (`400`–`700` variable WOFF2, self-hosted in `public/fonts/`) with `tabular-nums` for durations, wait estimates, meter percentages, and the 0–100 score. Scale steps: `13px`, `14px`, `15px`, `16px`, `20px`, `24px`, `32px`, `56px`.

## Layout, Elevation & Shapes

Desktop uses a 3-zone grid (`228px minmax(0, 1fr) 360px`) collapsing to a single mobile column with a sticky mini-bar and bottom tabs (`44px+` tap targets). Surfaces rely on tonal layering and hairline `1px` borders with zero drop shadows or glow halos. The Warm Stage Halo (`radial-gradient(circle at 50% 35%, #34281e 0%, #241f1c 72%)`) stays strictly outside the official YouTube iframe.

## Do's and Don'ts

- **Do** keep the single YouTube player mounted across view changes and keep controls outside the iframe.
- **Do** maintain `>= 4.5:1` text contrast and honor `prefers-reduced-motion`.
- **Don't** use pure `#000000`/`#ffffff`, glow shadows, gradient text, side-tab borders, eyebrow kickers, nested cards, party mode, or song numbers.
