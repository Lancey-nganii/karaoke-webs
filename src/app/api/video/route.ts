import { NextResponse } from "next/server";
import { getRejectionMessage } from "@/lib/karaoke-filter";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { findVerifiedCatalogTrack } from "@/lib/server-catalog";
import type { VideoCheckApiResponse } from "@/lib/types";
import { verifyYouTubeVideoById, YouTubeApiError } from "@/lib/youtube-api";
import { parseYouTubeInput, VIDEO_ID_RE } from "@/lib/youtube-url";

export const dynamic = "force-dynamic";

const VIDEO_RATE_LIMIT = 30;
const VIDEO_WINDOW_MS = 10 * 60 * 1000;

export async function GET(
  request: Request,
): Promise<NextResponse<VideoCheckApiResponse>> {
  const { searchParams } = new URL(request.url);
  const rawInput = (searchParams.get("input") || "").trim();
  const rawId = (searchParams.get("id") || "").trim();

  let videoId: string | null = null;

  if (rawId) {
    if (!VIDEO_ID_RE.test(rawId)) {
      return NextResponse.json(
        {
          allowed: false,
          reason: "invalid_id",
          message: getRejectionMessage("invalid_id"),
        },
        { status: 200, headers: { "Cache-Control": "public, s-maxage=3600" } },
      );
    }
    videoId = rawId;
  } else {
    const parsed = parseYouTubeInput(rawInput);
    if (parsed.kind === "shorts") {
      return NextResponse.json(
        {
          allowed: false,
          reason: "shorts_url",
          message: getRejectionMessage("shorts_url"),
        },
        { status: 200, headers: { "Cache-Control": "public, s-maxage=3600" } },
      );
    }
    if (parsed.kind !== "video_id") {
      return NextResponse.json(
        {
          allowed: false,
          reason: "invalid_id",
          message: getRejectionMessage("invalid_id"),
        },
        { status: 200, headers: { "Cache-Control": "public, s-maxage=3600" } },
      );
    }
    videoId = parsed.videoId;
  }

  // Verified local catalog matches cost zero YouTube API quota.
  const catalogMatch = findVerifiedCatalogTrack(videoId);
  if (catalogMatch) {
    return NextResponse.json(
      {
        allowed: true,
        track: catalogMatch,
        message: "Verified karaoke video.",
      },
      {
        status: 200,
        headers: {
          "Cache-Control":
            "public, s-maxage=86400, stale-while-revalidate=604800",
        },
      },
    );
  }

  const ip = getClientIp(request.headers);
  const rate = checkRateLimit(
    `video:${ip}`,
    VIDEO_RATE_LIMIT,
    VIDEO_WINDOW_MS,
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        allowed: false,
        reason: "upstream_error",
        message: `Too many link checks. Try again in ${rate.retryAfterSec} seconds.`,
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(rate.retryAfterSec),
        },
      },
    );
  }

  try {
    const result = await verifyYouTubeVideoById(videoId);
    if (result.allowed && result.track) {
      return NextResponse.json(
        {
          allowed: true,
          track: result.track,
          message: result.message,
        },
        {
          status: 200,
          headers: {
            "Cache-Control":
              "public, s-maxage=86400, stale-while-revalidate=604800",
          },
        },
      );
    }

    return NextResponse.json(
      {
        allowed: false,
        reason: result.reason,
        message: result.message,
      },
      {
        status: 200,
        headers: { "Cache-Control": "public, s-maxage=3600" },
      },
    );
  } catch (error) {
    if (error instanceof YouTubeApiError) {
      if (error.code === "MISSING_KEY") {
        return NextResponse.json(
          {
            allowed: false,
            reason: "unverified_no_api_key",
            message: getRejectionMessage("unverified_no_api_key"),
          },
          { status: 200, headers: { "Cache-Control": "no-store" } },
        );
      }
      if (error.code === "QUOTA_EXCEEDED") {
        return NextResponse.json(
          {
            allowed: false,
            reason: "quota_exceeded",
            message: getRejectionMessage("quota_exceeded"),
          },
          { status: 429, headers: { "Cache-Control": "no-store" } },
        );
      }
    }

    return NextResponse.json(
      {
        allowed: false,
        reason: "upstream_error",
        message: getRejectionMessage("upstream_error"),
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
