import { describe, expect, it } from "vitest";
import { filterLocalCatalog } from "@/lib/catalog";
import type { KaraokeTrack } from "@/lib/types";

const TRACKS: KaraokeTrack[] = [
  {
    videoId: "abc123DEF45",
    title: "Ang Huling El Bimbo",
    artist: "Eraserheads",
    channelId: "CH1",
    channelTitle: "CoversPH",
    durationSec: 334,
    thumbnailUrl: "",
    isOpm: true,
    tags: [],
    trustedChannel: true,
    status: "verified",
    verifiedAt: "2026-12-07T00:00:00.000Z",
    source: "catalog",
  },
  {
    videoId: "xyz123DEF45",
    title: "Huling",
    artist: "Some Other Artist",
    channelId: "CH2",
    channelTitle: "Sing King",
    durationSec: 210,
    thumbnailUrl: "",
    isOpm: false,
    tags: [],
    trustedChannel: false,
    status: "verified",
    verifiedAt: "2026-12-07T00:00:00.000Z",
    source: "catalog",
  },
  {
    videoId: "sen123DEF45",
    title: "Señorita",
    artist: "Shawn Mendes",
    channelId: "CH2",
    channelTitle: "Sing King",
    durationSec: 190,
    thumbnailUrl: "",
    isOpm: false,
    tags: [],
    trustedChannel: true,
    status: "verified",
    verifiedAt: "2026-12-07T00:00:00.000Z",
    source: "catalog",
  },
];

describe("filterLocalCatalog", () => {
  it("matches case, punctuation, and accent insensitively", () => {
    const res = filterLocalCatalog(TRACKS, "senorita");
    expect(res).toHaveLength(1);
    expect(res[0].videoId).toBe("sen123DEF45");
  });

  it("ranks exact title matches ahead of substring matches", () => {
    const res = filterLocalCatalog(TRACKS, "huling");
    expect(res).toHaveLength(2);
    expect(res[0].videoId).toBe("xyz123DEF45");
  });

  it("excludes hidden video IDs", () => {
    const visible = filterLocalCatalog(TRACKS, "", new Set(["abc123DEF45"]));
    expect(visible).toHaveLength(2);
  });
});
