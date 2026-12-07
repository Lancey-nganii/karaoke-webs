import { normalizeText } from "./karaoke-filter";
import type { KaraokeTrack, MoodTag } from "./types";

export type CatalogFilter = "All" | MoodTag;

export function filterLocalCatalog(
  tracks: KaraokeTrack[],
  rawQuery: string,
  filter: CatalogFilter,
  hiddenVideoIds: Set<string> = new Set(),
): KaraokeTrack[] {
  const normQuery = normalizeText(rawQuery);
  const queryTokens = normQuery ? normQuery.split(" ").filter(Boolean) : [];

  const filtered = tracks.filter((track) => {
    if (hiddenVideoIds.has(track.videoId)) {
      return false;
    }
    if (filter !== "All") {
      if (filter === "OPM") {
        if (!track.isOpm && !track.tags.includes("OPM")) {
          return false;
        }
      } else if (!track.tags.includes(filter)) {
        return false;
      }
    }
    if (queryTokens.length === 0) {
      return true;
    }

    const haystack = normalizeText(
      `${track.title} ${track.artist} ${track.channelTitle} ${track.tags.join(" ")}`,
    );
    return queryTokens.every((token) => haystack.includes(token));
  });

  if (queryTokens.length === 0) {
    return filtered;
  }

  return [...filtered].sort((a, b) => {
    const scoreA = matchPriority(a, normQuery);
    const scoreB = matchPriority(b, normQuery);
    return scoreB - scoreA;
  });
}

function matchPriority(track: KaraokeTrack, normQuery: string): number {
  const titleNorm = normalizeText(track.title);
  const artistNorm = normalizeText(track.artist);
  let score = track.trustedChannel ? 10 : 0;

  if (titleNorm === normQuery) {
    score += 100;
  } else if (titleNorm.startsWith(normQuery)) {
    score += 60;
  } else if (titleNorm.includes(normQuery)) {
    score += 35;
  }

  if (artistNorm === normQuery) {
    score += 80;
  } else if (artistNorm.startsWith(normQuery)) {
    score += 45;
  } else if (artistNorm.includes(normQuery)) {
    score += 25;
  }

  return score;
}
