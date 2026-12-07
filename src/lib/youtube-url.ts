export const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export type ParsedYouTubeInput =
  | { kind: "video_id"; videoId: string }
  | { kind: "shorts"; videoId?: string }
  | { kind: "invalid_url" }
  | { kind: "search_query" };

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
  "www.youtu.be",
]);

export function looksLikeUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) {
    return false;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return true;
  }
  if (/^(www\.)?(youtube\.com|m\.youtube\.com|music\.youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(trimmed)) {
    return true;
  }
  return false;
}

export function parseYouTubeInput(input: string): ParsedYouTubeInput {
  const trimmed = input.trim();
  if (!trimmed) {
    return { kind: "search_query" };
  }

  if (!looksLikeUrl(trimmed)) {
    return { kind: "search_query" };
  }

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { kind: "invalid_url" };
  }

  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) {
    return { kind: "invalid_url" };
  }

  const pathSegments = parsed.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" || host === "www.youtu.be") {
    const candidateId = pathSegments[0] ?? "";
    if (VIDEO_ID_RE.test(candidateId)) {
      return { kind: "video_id", videoId: candidateId };
    }
    return { kind: "invalid_url" };
  }

  if (pathSegments[0]?.toLowerCase() === "shorts") {
    const candidateId = pathSegments[1];
    return {
      kind: "shorts",
      videoId: candidateId && VIDEO_ID_RE.test(candidateId) ? candidateId : undefined,
    };
  }

  if (pathSegments[0]?.toLowerCase() === "watch" || parsed.pathname === "/") {
    const v = parsed.searchParams.get("v") ?? "";
    if (VIDEO_ID_RE.test(v)) {
      return { kind: "video_id", videoId: v };
    }
    return { kind: "invalid_url" };
  }

  if (
    pathSegments[0]?.toLowerCase() === "embed" ||
    pathSegments[0]?.toLowerCase() === "live" ||
    pathSegments[0]?.toLowerCase() === "v"
  ) {
    if (pathSegments[0].toLowerCase() === "live") {
      return { kind: "invalid_url" };
    }
    const candidateId = pathSegments[1] ?? "";
    if (VIDEO_ID_RE.test(candidateId)) {
      return { kind: "video_id", videoId: candidateId };
    }
    return { kind: "invalid_url" };
  }

  const fallbackV = parsed.searchParams.get("v") ?? "";
  if (VIDEO_ID_RE.test(fallbackV)) {
    return { kind: "video_id", videoId: fallbackV };
  }

  return { kind: "invalid_url" };
}
