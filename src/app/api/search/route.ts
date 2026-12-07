import { NextResponse } from "next/server";
import {
  buildYouTubeKaraokeQuery,
  MAX_SEARCH_QUERY_LENGTH,
  normalizeSearchQuery,
} from "@/lib/karaoke-filter";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { SearchApiResponse } from "@/lib/types";
import { searchYouTubeKaraoke, YouTubeApiError } from "@/lib/youtube-api";

export const dynamic = "force-dynamic";

const SEARCH_RATE_LIMIT = 15;
const SEARCH_WINDOW_MS = 10 * 60 * 1000;

export async function GET(request: Request): Promise<NextResponse<SearchApiResponse>> {
  const { searchParams } = new URL(request.url);
  const rawQuery = (searchParams.get("q") || "").replace(/\s+/g, " ").trim();
  const opmParam = searchParams.get("opm");
  const opmOnly = opmParam === "1" || opmParam === "true";

  if (!rawQuery || rawQuery.length > MAX_SEARCH_QUERY_LENGTH) {
    return NextResponse.json(
      {
        query: rawQuery,
        normalizedQuery: "",
        effectiveQuery: "",
        opmOnly,
        results: [],
        filteredOutCount: 0,
        status: "error",
        message: `Enter a song title or artist between 1 and ${MAX_SEARCH_QUERY_LENGTH} characters.`,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const normalizedQuery = normalizeSearchQuery(rawQuery);
  const effectiveQuery = buildYouTubeKaraokeQuery(rawQuery, opmOnly);

  const ip = getClientIp(request.headers);
  const rate = checkRateLimit(
    `search:${ip}`,
    SEARCH_RATE_LIMIT,
    SEARCH_WINDOW_MS,
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        query: rawQuery,
        normalizedQuery,
        effectiveQuery,
        opmOnly,
        results: [],
        filteredOutCount: 0,
        status: "rate_limited",
        message: `Too many live searches. Try again in ${rate.retryAfterSec} seconds, or filter the local catalog.`,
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
    const { tracks, filteredOutCount } = await searchYouTubeKaraoke(
      rawQuery,
      opmOnly,
    );

    if (tracks.length === 0) {
      return NextResponse.json(
        {
          query: rawQuery,
          normalizedQuery,
          effectiveQuery,
          opmOnly,
          results: [],
          filteredOutCount,
          status: "empty",
          message: "No karaoke videos found for that search.",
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
        query: rawQuery,
        normalizedQuery,
        effectiveQuery,
        opmOnly,
        results: tracks,
        filteredOutCount,
        status: "ok",
      },
      {
        status: 200,
        headers: {
          "Cache-Control":
            "public, s-maxage=86400, stale-while-revalidate=604800",
        },
      },
    );
  } catch (error) {
    if (error instanceof YouTubeApiError) {
      if (error.code === "MISSING_KEY") {
        return NextResponse.json(
          {
            query: rawQuery,
            normalizedQuery,
            effectiveQuery,
            opmOnly,
            results: [],
            filteredOutCount: 0,
            status: "api_unconfigured",
            message:
              "Live YouTube search is not configured yet. Add YOUTUBE_API_KEY on the server to enable it.",
          },
          { status: 200, headers: { "Cache-Control": "no-store" } },
        );
      }
      if (error.code === "QUOTA_EXCEEDED") {
        return NextResponse.json(
          {
            query: rawQuery,
            normalizedQuery,
            effectiveQuery,
            opmOnly,
            results: [],
            filteredOutCount: 0,
            status: "quota_exceeded",
            message:
              "Daily live YouTube search quota reached. Browse the local catalog or try again after midnight Pacific Time.",
          },
          {
            status: 429,
            headers: { "Cache-Control": "public, s-maxage=300" },
          },
        );
      }
    }

    return NextResponse.json(
      {
        query: rawQuery,
        normalizedQuery,
        effectiveQuery,
        opmOnly,
        results: [],
        filteredOutCount: 0,
        status: "error",
        message: "Live YouTube search is temporarily unavailable. Try again shortly.",
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
