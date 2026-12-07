import "server-only";

import allowlistData from "../../data/karaoke-channels.json";
import {
  buildYouTubeKaraokeQuery,
  evaluateKaraokeCandidate,
  filterAndRankKaraokeResults,
  getRejectionMessage,
  normalizeText,
  type RawYouTubeVideo,
} from "./karaoke-filter";
import type {
  ChannelAllowlistEntry,
  KaraokeTrack,
  VideoCheckApiResponse,
} from "./types";

export type YouTubeErrorCode =
  | "MISSING_KEY"
  | "QUOTA_EXCEEDED"
  | "UPSTREAM_ERROR";

export class YouTubeApiError extends Error {
  readonly code: YouTubeErrorCode;

  constructor(code: YouTubeErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "YouTubeApiError";
  }
}

interface YouTubeSearchItem {
  id?: { videoId?: string };
}

interface YouTubeVideoItem {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
    channelId?: string;
    channelTitle?: string;
    liveBroadcastContent?: string;
    publishedAt?: string;
    thumbnails?: {
      medium?: { url?: string };
      high?: { url?: string };
      default?: { url?: string };
    };
  };
  contentDetails?: {
    duration?: string;
    regionRestriction?: {
      allowed?: string[];
      blocked?: string[];
    };
  };
  status?: {
    embeddable?: boolean;
    privacyStatus?: string;
  };
}

function getAllowlistSets(): {
  channelIds: Set<string>;
  channelNames: Set<string>;
} {
  const entries = (allowlistData.channels || []) as ChannelAllowlistEntry[];
  const channelIds = new Set<string>();
  const channelNames = new Set<string>();

  for (const entry of entries) {
    if (entry.channelId) {
      channelIds.add(entry.channelId);
    }
    if (entry.label) {
      channelNames.add(normalizeText(entry.label));
    }
    if (entry.handle) {
      channelNames.add(normalizeText(entry.handle.replace(/^@/, "")));
    }
  }
  return { channelIds, channelNames };
}

function requireApiKey(): string {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key) {
    throw new YouTubeApiError(
      "MISSING_KEY",
      "YOUTUBE_API_KEY is not configured.",
    );
  }
  return key;
}

function getRegionCode(): string {
  const region = process.env.YOUTUBE_REGION_CODE?.trim().toUpperCase();
  return region && /^[A-Z]{2}$/.test(region) ? region : "PH";
}

async function fetchYouTubeJson<T>(url: URL): Promise<T> {
  const res = await fetch(url.toString(), {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (res.ok) {
    return (await res.json()) as T;
  }

  let reason = "";
  try {
    const body = (await res.json()) as {
      error?: { errors?: Array<{ reason?: string }> };
    };
    reason = body.error?.errors?.[0]?.reason || "";
  } catch {
    reason = "";
  }

  if (
    res.status === 403 &&
    (reason === "quotaExceeded" ||
      reason === "dailyLimitExceeded" ||
      reason === "rateLimitExceeded")
  ) {
    throw new YouTubeApiError(
      "QUOTA_EXCEEDED",
      "Daily YouTube Data API quota exceeded.",
    );
  }

  throw new YouTubeApiError(
    "UPSTREAM_ERROR",
    `YouTube Data API returned status ${res.status}.`,
  );
}

function mapVideoItem(item: YouTubeVideoItem): RawYouTubeVideo | null {
  const videoId = item.id;
  if (!videoId || !item.snippet) {
    return null;
  }
  const thumbs = item.snippet.thumbnails;
  const thumbnailUrl =
    thumbs?.medium?.url ||
    thumbs?.high?.url ||
    thumbs?.default?.url ||
    `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

  return {
    videoId,
    title: item.snippet.title || "",
    description: item.snippet.description,
    channelId: item.snippet.channelId || "",
    channelTitle: item.snippet.channelTitle || "",
    durationIso: item.contentDetails?.duration,
    embeddable: item.status?.embeddable,
    privacyStatus: item.status?.privacyStatus,
    liveBroadcastContent: item.snippet.liveBroadcastContent,
    regionRestriction: item.contentDetails?.regionRestriction,
    thumbnailUrl,
    publishedAt: item.snippet.publishedAt,
  };
}

export async function searchYouTubeKaraoke(
  rawQuery: string,
  opmOnly: boolean,
): Promise<{
  effectiveQuery: string;
  tracks: KaraokeTrack[];
  filteredOutCount: number;
}> {
  const apiKey = requireApiKey();
  const regionCode = getRegionCode();
  const effectiveQuery = buildYouTubeKaraokeQuery(rawQuery, opmOnly);

  const searchUrl = new URL("https://www.googleapis.com/youtube/v3/search");
  searchUrl.searchParams.set("part", "snippet");
  searchUrl.searchParams.set("type", "video");
  searchUrl.searchParams.set("videoEmbeddable", "true");
  searchUrl.searchParams.set("videoSyndicated", "true");
  searchUrl.searchParams.set("safeSearch", "moderate");
  searchUrl.searchParams.set("maxResults", "25");
  searchUrl.searchParams.set("regionCode", regionCode);
  searchUrl.searchParams.set("q", effectiveQuery);
  searchUrl.searchParams.set("key", apiKey);

  const searchData = await fetchYouTubeJson<{ items?: YouTubeSearchItem[] }>(
    searchUrl,
  );
  const videoIds = (searchData.items || [])
    .map((item) => item.id?.videoId)
    .filter((id): id is string => Boolean(id));

  if (videoIds.length === 0) {
    return { effectiveQuery, tracks: [], filteredOutCount: 0 };
  }

  const videosUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
  videosUrl.searchParams.set("part", "snippet,contentDetails,status");
  videosUrl.searchParams.set("id", videoIds.slice(0, 25).join(","));
  videosUrl.searchParams.set("key", apiKey);

  const videosData = await fetchYouTubeJson<{ items?: YouTubeVideoItem[] }>(
    videosUrl,
  );
  const rawVideos = (videosData.items || [])
    .map(mapVideoItem)
    .filter((v): v is RawYouTubeVideo => v !== null);

  const { channelIds, channelNames } = getAllowlistSets();
  const { tracks, filteredOutCount } = filterAndRankKaraokeResults(
    rawVideos,
    rawQuery,
    {
      allowlistedChannelIds: channelIds,
      allowlistedChannelNames: channelNames,
      regionCode,
      opmHint: opmOnly,
      source: "youtube_search",
    },
  );

  return {
    effectiveQuery,
    tracks,
    filteredOutCount,
  };
}

export async function verifyYouTubeVideoById(
  videoId: string,
): Promise<VideoCheckApiResponse> {
  const apiKey = requireApiKey();
  const regionCode = getRegionCode();

  const videosUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
  videosUrl.searchParams.set("part", "snippet,contentDetails,status");
  videosUrl.searchParams.set("id", videoId);
  videosUrl.searchParams.set("key", apiKey);

  const data = await fetchYouTubeJson<{ items?: YouTubeVideoItem[] }>(
    videosUrl,
  );
  const first = data.items?.[0];
  if (!first) {
    return {
      allowed: false,
      reason: "not_found",
      message: getRejectionMessage("not_found"),
    };
  }

  const mapped = mapVideoItem(first);
  if (!mapped) {
    return {
      allowed: false,
      reason: "not_found",
      message: getRejectionMessage("not_found"),
    };
  }

  const { channelIds, channelNames } = getAllowlistSets();
  const verdict = evaluateKaraokeCandidate(mapped, {
    allowlistedChannelIds: channelIds,
    allowlistedChannelNames: channelNames,
    regionCode,
  });

  if (!verdict.allowed) {
    return {
      allowed: false,
      reason: verdict.reason,
      message: getRejectionMessage(verdict.reason),
    };
  }

  const { tracks } = filterAndRankKaraokeResults([mapped], mapped.title, {
    allowlistedChannelIds: channelIds,
    allowlistedChannelNames: channelNames,
    regionCode,
    source: "youtube_link",
  });

  const track = tracks[0];
  if (!track) {
    return {
      allowed: false,
      reason: "missing_karaoke_signal",
      message: getRejectionMessage("missing_karaoke_signal"),
    };
  }

  return {
    allowed: true,
    track,
    message: "Verified karaoke video.",
  };
}
