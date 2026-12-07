import type { KaraokeTrack, QueueItem } from "./types";

const KEYS = {
  queue: "videok:queue:v1",
  recents: "videok:recents:v1",
  hidden: "videok:hidden:v1",
  volume: "videok:volume:v1",
} as const;

const MAX_RECENTS = 8;

function canUseStorage(): boolean {
  return (
    typeof window !== "undefined" && typeof window.localStorage !== "undefined"
  );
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
    // Ignore storage quota or private-browsing errors cleanly.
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
          typeof item.track.videoId === "string" &&
          item.track.status === "verified",
      )
    : [];
}

export function saveQueue(queue: QueueItem[]): void {
  writeJson(KEYS.queue, queue);
}

export function loadRecents(): KaraokeTrack[] {
  const items = readJson<KaraokeTrack[]>(KEYS.recents, []);
  return Array.isArray(items)
    ? items
        .filter((item) => item && item.status === "verified")
        .slice(0, MAX_RECENTS)
    : [];
}

export function saveRecents(tracks: KaraokeTrack[]): void {
  writeJson(
    KEYS.recents,
    tracks.filter((item) => item.status === "verified").slice(0, MAX_RECENTS),
  );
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

export function clearAllLocalData(): void {
  if (!canUseStorage()) {
    return;
  }
  try {
    for (const key of Object.values(KEYS)) {
      window.localStorage.removeItem(key);
    }
    window.localStorage.removeItem("videok:filter:v1");
  } catch {
    // Ignore storage access errors.
  }
}
