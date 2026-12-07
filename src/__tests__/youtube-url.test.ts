import { describe, expect, it } from "vitest";
import { parseYouTubeInput } from "@/lib/youtube-url";

describe("parseYouTubeInput", () => {
  it("extracts valid 11-character video IDs from standard YouTube URLs", () => {
    expect(
      parseYouTubeInput("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
    ).toEqual({ kind: "video_id", videoId: "dQw4w9WgXcQ" });

    expect(
      parseYouTubeInput(
        "https://m.youtube.com/watch?v=abc123DEF45&t=42s&list=PL123",
      ),
    ).toEqual({ kind: "video_id", videoId: "abc123DEF45" });

    expect(
      parseYouTubeInput("https://music.youtube.com/watch?v=xyz_987-AbC"),
    ).toEqual({ kind: "video_id", videoId: "xyz_987-AbC" });

    expect(parseYouTubeInput("https://youtu.be/abc123DEF45?si=test")).toEqual({
      kind: "video_id",
      videoId: "abc123DEF45",
    });

    expect(
      parseYouTubeInput("https://www.youtube.com/embed/abc123DEF45"),
    ).toEqual({ kind: "video_id", videoId: "abc123DEF45" });
  });

  it("identifies YouTube Shorts URLs for rejection", () => {
    expect(
      parseYouTubeInput("https://www.youtube.com/shorts/abc123DEF45"),
    ).toEqual({ kind: "shorts", videoId: "abc123DEF45" });
  });

  it("rejects malformed YouTube URLs and non-YouTube URLs", () => {
    expect(parseYouTubeInput("https://www.youtube.com/watch?v=short")).toEqual({
      kind: "invalid_url",
    });
    expect(
      parseYouTubeInput("https://www.youtube.com/playlist?list=PL12345"),
    ).toEqual({ kind: "invalid_url" });
    expect(parseYouTubeInput("https://vimeo.com/123456789")).toEqual({
      kind: "invalid_url",
    });
  });

  it("treats plain text as search queries", () => {
    expect(parseYouTubeInput("Eraserheads Huling El Bimbo")).toEqual({
      kind: "search_query",
    });
  });
});
