import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as searchGet } from "@/app/api/search/route";
import { GET as videoGet } from "@/app/api/video/route";

describe("API routes (/api/search and /api/video)", () => {
  const originalKey = process.env.YOUTUBE_API_KEY;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.YOUTUBE_API_KEY = "test-secret-api-key-value";
  });

  afterEach(() => {
    process.env.YOUTUBE_API_KEY = originalKey;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns 400 for empty or oversized search queries", async () => {
    const emptyRes = await searchGet(
      new Request("http://localhost/api/search?q=   ", {
        headers: { "x-forwarded-for": "10.0.0.1" },
      }),
    );
    expect(emptyRes.status).toBe(400);

    const longQuery = "a".repeat(125);
    const longRes = await searchGet(
      new Request(`http://localhost/api/search?q=${longQuery}`, {
        headers: { "x-forwarded-for": "10.0.0.1" },
      }),
    );
    expect(longRes.status).toBe(400);
  });

  it("returns api_unconfigured when YOUTUBE_API_KEY is missing", async () => {
    delete process.env.YOUTUBE_API_KEY;
    const res = await searchGet(
      new Request("http://localhost/api/search?q=tadhana", {
        headers: { "x-forwarded-for": "10.0.0.2" },
      }),
    );
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.status).toBe("api_unconfigured");
    expect(data.results).toEqual([]);
  });

  it("filters non-karaoke results out of /api/search and sets CDN cache headers", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              { id: { videoId: "kar123DEF45" } },
              { id: { videoId: "mv1234DEF45" } },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                id: "kar123DEF45",
                snippet: {
                  title: "Up Dharma Down - Tadhana (Karaoke Version)",
                  channelId: "UC_KAR",
                  channelTitle: "CoversPH",
                  liveBroadcastContent: "none",
                },
                contentDetails: { duration: "PT3M55S" },
                status: { embeddable: true, privacyStatus: "public" },
              },
              {
                id: "mv1234DEF45",
                snippet: {
                  title: "Up Dharma Down - Tadhana (Official Music Video)",
                  channelId: "UC_BAND",
                  channelTitle: "UDD Official",
                  liveBroadcastContent: "none",
                },
                contentDetails: { duration: "PT3M55S" },
                status: { embeddable: true, privacyStatus: "public" },
              },
            ],
          }),
          { status: 200 },
        ),
      ) as typeof fetch;

    const res = await searchGet(
      new Request("http://localhost/api/search?q=tadhana&opm=1", {
        headers: { "x-forwarded-for": "10.0.0.3" },
      }),
    );
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=86400");
    expect(data.status).toBe("ok");
    expect(data.filteredOutCount).toBe(1);
    expect(data.results).toHaveLength(1);
    expect(data.results[0].videoId).toBe("kar123DEF45");
  });

  it("fails closed with empty results when YouTube returns only non-karaoke videos", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [{ id: { videoId: "mv1234DEF45" } }] }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                id: "mv1234DEF45",
                snippet: {
                  title: "Tadhana (Official Music Video)",
                  channelId: "UC_BAND",
                  channelTitle: "Band",
                  liveBroadcastContent: "none",
                },
                contentDetails: { duration: "PT3M55S" },
                status: { embeddable: true, privacyStatus: "public" },
              },
            ],
          }),
          { status: 200 },
        ),
      ) as typeof fetch;

    const res = await searchGet(
      new Request("http://localhost/api/search?q=tadhana", {
        headers: { "x-forwarded-for": "10.0.0.4" },
      }),
    );
    const data = await res.json();
    expect(data.status).toBe("empty");
    expect(data.results).toEqual([]);
  });

  it("handles quotaExceeded without leaking YOUTUBE_API_KEY", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { errors: [{ reason: "quotaExceeded" }] },
        }),
        { status: 403 },
      ),
    ) as typeof fetch;

    const res = await searchGet(
      new Request("http://localhost/api/search?q=harana", {
        headers: { "x-forwarded-for": "10.0.0.5" },
      }),
    );
    const text = await res.text();
    const data = JSON.parse(text);

    expect(res.status).toBe(429);
    expect(data.status).toBe("quota_exceeded");
    expect(text).not.toContain("test-secret-api-key-value");
  });

  it("rejects Shorts and non-karaoke pasted links in /api/video with zero track payload", async () => {
    const shortsRes = await videoGet(
      new Request(
        "http://localhost/api/video?input=https://www.youtube.com/shorts/abc123DEF45",
        { headers: { "x-forwarded-for": "10.0.0.6" } },
      ),
    );
    const shortsData = await shortsRes.json();
    expect(shortsData.allowed).toBe(false);
    expect(shortsData.reason).toBe("shorts_url");
    expect(shortsData.track).toBeUndefined();

    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              id: "dQw4w9WgXcQ",
              snippet: {
                title: "Rick Astley - Never Gonna Give You Up (Official Video)",
                channelId: "UC_RICK",
                channelTitle: "Rick Astley",
                liveBroadcastContent: "none",
              },
              contentDetails: { duration: "PT3M33S" },
              status: { embeddable: true, privacyStatus: "public" },
            },
          ],
        }),
        { status: 200 },
      ),
    ) as typeof fetch;

    const badLinkRes = await videoGet(
      new Request(
        "http://localhost/api/video?input=https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        { headers: { "x-forwarded-for": "10.0.0.7" } },
      ),
    );
    const badLinkData = await badLinkRes.json();
    expect(badLinkData.allowed).toBe(false);
    expect(badLinkData.reason).toBe("blocked_keyword");
    expect(badLinkData.track).toBeUndefined();
  });

  it("allows verified karaoke links in /api/video", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              id: "kar999DEF45",
              snippet: {
                title: "Ben E. King - Stand by Me (Karaoke Version)",
                channelId: "UC_SK",
                channelTitle: "Sing King",
                liveBroadcastContent: "none",
              },
              contentDetails: { duration: "PT2M58S" },
              status: { embeddable: true, privacyStatus: "public" },
            },
          ],
        }),
        { status: 200 },
      ),
    ) as typeof fetch;

    const okRes = await videoGet(
      new Request(
        "http://localhost/api/video?input=https://youtu.be/kar999DEF45",
        { headers: { "x-forwarded-for": "10.0.0.8" } },
      ),
    );
    const okData = await okRes.json();
    expect(okData.allowed).toBe(true);
    expect(okData.track.videoId).toBe("kar999DEF45");
    expect(okData.track.source).toBe("youtube_link");
  });
});
