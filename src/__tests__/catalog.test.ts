import { describe, expect, it } from "vitest";
import { filterLocalCatalog } from "@/lib/catalog";
import type { KaraokeTrack } from "@/lib/types";

const SAMPLE_TRACKS: KaraokeTrack[] = [
  {
    videoId: "SAMPLEopm01",
    title: "Ang Huling El Bimbo",
    artist: "Eraserheads",
    channelId: "CH1",
    channelTitle: "Sample OPM",
    durationSec: 334,
    thumbnailUrl: "",
    isOpm: true,
    tags: ["OPM", "90s"],
    trustedChannel: true,
    status: "sample",
    verifiedAt: "2026-12-07T00:00:00.000Z",
    source: "catalog",
  },
  {
    videoId: "SAMPLEint01",
    title: "Huling",
    artist: "Some Other Artist",
    channelId: "CH2",
    channelTitle: "Sample Intl",
    durationSec: 210,
    thumbnailUrl: "",
    isOpm: false,
    tags: ["Classics"],
    trustedChannel: false,
    status: "sample",
    verifiedAt: "2026-12-07T00:00:00.000Z",
    source: "catalog",
  },
  {
    videoId: "SAMPLEint02",
    title: "Señorita",
    artist: "Shawn Mendes",
    channelId: "CH2",
    channelTitle: "Sample Intl",
    durationSec: 190,
    thumbnailUrl: "",
    isOpm: false,
    tags: ["Duets"],
    trustedChannel: true,
    status: "sample",
    verifiedAt: "2026-12-07T00:00:00.000Z",
    source: "catalog",
  },
];

describe("filterLocalCatalog", () => {
  it("matches case, punctuation, and accent insensitively", () => {
    const res = filterLocalCatalog(SAMPLE_TRACKS, "senorita", "All");
    expect(res).toHaveLength(1);
    expect(res[0].videoId).toBe("SAMPLEint02");
  });

  it("ranks exact title matches ahead of substring matches", () => {
    const res = filterLocalCatalog(SAMPLE_TRACKS, "huling", "All");
    expect(res).toHaveLength(2);
    expect(res[0].videoId).toBe("SAMPLEint01");
  });

  it("filters by OPM/mood and respects hidden video IDs", () => {
    const opm = filterLocalCatalog(SAMPLE_TRACKS, "", "OPM");
    expect(opm).toHaveLength(1);
    expect(opm[0].videoId).toBe("SAMPLEopm01");

    const hidden = filterLocalCatalog(
      SAMPLE_TRACKS,
      "",
      "All",
      new Set(["SAMPLEopm01"]),
    );
    expect(hidden).toHaveLength(2);
  });
});
