import { describe, expect, it } from "vitest";
import {
  buildYouTubeKaraokeQuery,
  evaluateKaraokeCandidate,
  filterAndRankKaraokeResults,
  parseTrackDisplay,
  type RawYouTubeVideo,
} from "@/lib/karaoke-filter";

function makeCandidate(
  overrides: Partial<RawYouTubeVideo> = {},
): RawYouTubeVideo {
  return {
    videoId: "abc123DEF45",
    title: "Ang Huling El Bimbo - Eraserheads (Karaoke Version)",
    channelId: "UC_OTHER_CHANNEL",
    channelTitle: "Pinoy Karaoke Hub",
    durationSec: 260,
    embeddable: true,
    privacyStatus: "public",
    liveBroadcastContent: "none",
    ...overrides,
  };
}

const DEFAULT_OPTS = {
  allowlistedChannelIds: new Set(["UC_TRUSTED_SINGKING", "UC_TRUSTED_COVERSPH"]),
  allowlistedChannelNames: new Set(["sing king", "coversph"]),
  regionCode: "PH",
};

describe("buildYouTubeKaraokeQuery", () => {
  it("appends karaoke unless already present", () => {
    expect(buildYouTubeKaraokeQuery("Eraserheads Huling El Bimbo", false)).toBe(
      "Eraserheads Huling El Bimbo karaoke",
    );
    expect(buildYouTubeKaraokeQuery("Tadhana karaoke", false)).toBe(
      "Tadhana karaoke",
    );
    expect(buildYouTubeKaraokeQuery("My Way minus one", false)).toBe(
      "My Way minus one",
    );
  });

  it("appends OPM when opmOnly is enabled", () => {
    expect(buildYouTubeKaraokeQuery("Harana", true)).toBe("Harana karaoke OPM");
    expect(buildYouTubeKaraokeQuery("OPM 90s karaoke", true)).toBe(
      "OPM 90s karaoke",
    );
  });
});

describe("evaluateKaraokeCandidate", () => {
  it("accepts positive karaoke variants (OPM minus one, videoke, key variants, acoustic)", () => {
    const validTitles = [
      "Tadhana - Up Dharma Down (Minus One)",
      "Halik - Aegis [Videoke]",
      "Dancing Queen - ABBA (Female Key Karaoke)",
      "My Way - Frank Sinatra (Lower Key Karaoke)",
      "Stand by Me (Acoustic Karaoke)",
      "Sundo (Instrumental with Lyrics)",
      "Harana - Off Vocal",
      "Shallow - Sing Along Version",
    ];

    for (const title of validTitles) {
      const result = evaluateKaraokeCandidate(
        makeCandidate({ title }),
        DEFAULT_OPTS,
      );
      expect(result.allowed, `Expected "${title}" to pass`).toBe(true);
    }
  });

  it("accepts allowlisted karaoke channels even without 'karaoke' in title", () => {
    const result = evaluateKaraokeCandidate(
      makeCandidate({
        title: "Eraserheads - Ang Huling El Bimbo",
        channelId: "UC_TRUSTED_COVERSPH",
        channelTitle: "CoversPH",
      }),
      DEFAULT_OPTS,
    );
    expect(result.allowed).toBe(true);
    if (result.allowed) {
      expect(result.trustedChannel).toBe(true);
    }
  });

  it("rejects non-karaoke videos (official MV, plain lyrics, covers, reactions, nightcore, concerts)", () => {
    const badTitles = [
      "Eraserheads - Ang Huling El Bimbo (Official Music Video)",
      "Up Dharma Down - Tadhana (Official Audio)",
      "Tadhana (Official MV)",
      "Tadhana (Lyrics)",
      "Tadhana - Up Dharma Down Lyric Video",
      "Ang Huling El Bimbo Guitar Cover",
      "Dancing Queen Piano Cover",
      "My Way Vocal Cover",
      "Reaction to Huling El Bimbo",
      "How to play Harana Guitar Tutorial",
      "Eraserheads Live at Mall of Asia Concert",
      "Tadhana Nightcore",
      "Tadhana Slowed + Reverb",
      "My Way (Full Song)",
    ];

    for (const title of badTitles) {
      const result = evaluateKaraokeCandidate(
        makeCandidate({ title }),
        DEFAULT_OPTS,
      );
      expect(result.allowed, `Expected "${title}" to be rejected`).toBe(false);
    }
  });

  it("rejects Shorts, too-short (<75s), and 1-hour nonstop medleys (>600s) even on allowlisted channels", () => {
    expect(
      evaluateKaraokeCandidate(
        makeCandidate({
          channelId: "UC_TRUSTED_SINGKING",
          channelTitle: "Sing King",
          title: "1 Hour Nonstop OPM Karaoke Medley",
          durationSec: 400,
        }),
        DEFAULT_OPTS,
      ).allowed,
    ).toBe(false);

    expect(
      evaluateKaraokeCandidate(
        makeCandidate({
          channelId: "UC_TRUSTED_SINGKING",
          durationSec: 55,
        }),
        DEFAULT_OPTS,
      ).allowed,
    ).toBe(false);

    expect(
      evaluateKaraokeCandidate(
        makeCandidate({
          channelId: "UC_TRUSTED_SINGKING",
          durationSec: 900,
        }),
        DEFAULT_OPTS,
      ).allowed,
    ).toBe(false);

    expect(
      evaluateKaraokeCandidate(
        makeCandidate({
          channelId: "UC_TRUSTED_SINGKING",
          title: "Quick Chorus #Shorts",
        }),
        DEFAULT_OPTS,
      ).allowed,
    ).toBe(false);
  });

  it("rejects unembeddable, unlisted/private, livestreams, and region-blocked videos", () => {
    expect(
      evaluateKaraokeCandidate(
        makeCandidate({ embeddable: false }),
        DEFAULT_OPTS,
      ),
    ).toEqual({ allowed: false, reason: "not_embeddable" });

    expect(
      evaluateKaraokeCandidate(
        makeCandidate({ privacyStatus: "unlisted" }),
        DEFAULT_OPTS,
      ),
    ).toEqual({ allowed: false, reason: "not_public" });

    expect(
      evaluateKaraokeCandidate(
        makeCandidate({ liveBroadcastContent: "live" }),
        DEFAULT_OPTS,
      ),
    ).toEqual({ allowed: false, reason: "livestream" });

    expect(
      evaluateKaraokeCandidate(
        makeCandidate({ regionRestriction: { blocked: ["PH"] } }),
        DEFAULT_OPTS,
      ),
    ).toEqual({ allowed: false, reason: "region_blocked" });

    expect(
      evaluateKaraokeCandidate(
        makeCandidate({ regionRestriction: { allowed: ["US", "CA"] } }),
        DEFAULT_OPTS,
      ),
    ).toEqual({ allowed: false, reason: "region_blocked" });
  });
});

describe("filterAndRankKaraokeResults", () => {
  it("boosts allowlisted karaoke channels above others and fails closed when all fail", () => {
    const nonTrusted = makeCandidate({
      videoId: "11111111111",
      title: "Huling El Bimbo (Karaoke Version)",
      channelId: "UC_OTHER",
      channelTitle: "Random Karaoke",
    });
    const trusted = makeCandidate({
      videoId: "22222222222",
      title: "Eraserheads - Ang Huling El Bimbo (Karaoke)",
      channelId: "UC_TRUSTED_COVERSPH",
      channelTitle: "CoversPH",
    });
    const blocked = makeCandidate({
      videoId: "33333333333",
      title: "Ang Huling El Bimbo (Official Music Video)",
    });

    const { tracks, filteredOutCount } = filterAndRankKaraokeResults(
      [nonTrusted, blocked, trusted],
      "Huling El Bimbo",
      DEFAULT_OPTS,
    );

    expect(filteredOutCount).toBe(1);
    expect(tracks).toHaveLength(2);
    expect(tracks[0].videoId).toBe("22222222222");
    expect(tracks[0].trustedChannel).toBe(true);

    const failClosed = filterAndRankKaraokeResults(
      [blocked],
      "Huling El Bimbo",
      DEFAULT_OPTS,
    );
    expect(failClosed.tracks).toEqual([]);
    expect(failClosed.filteredOutCount).toBe(1);
  });
});

describe("parseTrackDisplay", () => {
  it("treats hyphenated titles as Title - Artist by default", () => {
    expect(
      parseTrackDisplay("Pwede Ba - Al James (Karaoke)", "CoversPH"),
    ).toEqual({
      parsedTitle: "Pwede Ba",
      parsedArtist: "Al James",
    });
  });

  it("keeps Artist - Title ordering for known artist-first karaoke channels", () => {
    expect(
      parseTrackDisplay("Ed Sheeran - Perfect (Karaoke Version)", "Sing King"),
    ).toEqual({
      parsedTitle: "Perfect",
      parsedArtist: "Ed Sheeran",
    });

    expect(
      parseTrackDisplay("Adele - Easy On Me (Karaoke)", "KaraFun Karaoke"),
    ).toEqual({
      parsedTitle: "Easy On Me",
      parsedArtist: "Adele",
    });
  });

  it("strips trailing karaoke/off-vocal suffixes and falls back to channelTitle", () => {
    expect(
      parseTrackDisplay("Harana - Off Vocal", "Pinoy Karaoke Hub"),
    ).toEqual({
      parsedTitle: "Harana",
      parsedArtist: "Pinoy Karaoke Hub",
    });

    expect(
      parseTrackDisplay("Sundo (Instrumental with Lyrics)", "CoversPH"),
    ).toEqual({
      parsedTitle: "Sundo",
      parsedArtist: "CoversPH",
    });

    expect(
      parseTrackDisplay("CREEP - Radiohead (HD Karaoke)", "Pinoy Karaoke"),
    ).toEqual({
      parsedTitle: "CREEP",
      parsedArtist: "Radiohead",
    });
  });
});
