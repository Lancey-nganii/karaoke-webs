import type { CatalogFilter } from "./catalog";
import type { KaraokeTrack, QueueItem } from "./types";

const KEYS = {
  queue: "videok:queue:v1",
  recents: "videok:recents:v1",
  hidden: "videok:hidden:v1",
  volume: "videok:volume:v1",
  filter: "videok:filter:v1",
} as const;

const MAX_RECENTS = 12;

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readJson<T>(key: string, fallback: T): T {
  if (!canUseStorage()) {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (!canUseStorage()) {
    return;
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private-browsing errors cleanly.
  }
}

export function loadQueue(): QueueItem[] {
  const items = readJson<QueueItem[]>(KEYS.queue, []);
  return Array.isArray(items)
    ? items.filter(
        (item) =>
          item &&
          typeof item.queueId === "string" &&
          item.track &&
          typeof item.track.videoId === "string",
      )
    : [];
}

export function saveQueue(queue: QueueItem[]): void {
  writeJson(KEYS.queue, queue);
}

export function loadRecents(): KaraokeTrack[] {
  const items = readJson<KaraokeTrack[]>(KEYS.recents, []);
  return Array.isArray(items) ? items.slice(0, MAX_RECENTS) : [];
}

export function saveRecents(tracks: KaraokeTrack[]): void {
  writeJson(KEYS.recents, tracks.slice(0, MAX_RECENTS));
}

export function loadHiddenVideoIds(): string[] {
  const ids = readJson<string[]>(KEYS.hidden, []);
  return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
}

export function saveHiddenVideoIds(ids: string[]): void {
  writeJson(KEYS.hidden, ids);
}

export function loadVolume(): number {
  const vol = readJson<number>(KEYS.volume, 85);
  if (typeof vol !== "number" || Number.isNaN(vol)) {
    return 85;
  }
  return Math.max(0, Math.min(100, Math.round(vol)));
}

export function saveVolume(volume: number): void {
  writeJson(KEYS.volume, Math.max(0, Math.min(100, Math.round(volume))));
}

export function loadActiveFilter(): CatalogFilter {
  const value = readJson<string>(KEYS.filter, "All");
  if (
    value === "All" ||
    value === "OPM" ||
    value === "Sing-Alongs" ||
    value === "Duets" ||
    value === "90s" ||
    value === "Classics"
  ) {
    return value;
  }
  return "All";
}

export function saveActiveFilter(filter: CatalogFilter): void {
  writeJson(KEYS.filter, filter);
}

export function clearAllLocalData(): void {
  if (!canUseStorage()) {
    return;
  }
  try {
    for (const key of Object.values(KEYS)) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors.
  }
}
