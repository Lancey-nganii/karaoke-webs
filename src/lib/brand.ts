export const BRAND = {
  name: "VideOK",
  lead: "Vide",
  accent: "OK",
  tagline: "Simple, low-glare karaoke with local mic scoring.",
  repoUrl:
    process.env.NEXT_PUBLIC_GITHUB_REPO_URL ||
    "https://github.com/Lancey-nganii/karaoke-webs",
} as const;

function ensureKaraokeSearchTerm(query: string): string {
  const trimmed = query.trim();
  if (!trimmed) {
    return "karaoke";
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.includes("karaoke") ||
    lower.includes("videoke") ||
    lower.includes("minus one")
  ) {
    return trimmed;
  }
  return `${trimmed} karaoke`;
}

export function buildExternalYouTubeSearchUrl(query: string): string {
  const searchQuery = ensureKaraokeSearchTerm(query);
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;
}

export function buildReportIssueUrl(
  track: { videoId: string; title: string; channelTitle: string },
  reason: "broken" | "not_karaoke",
): string {
  const base = BRAND.repoUrl.replace(/\/+$/, "");
  const label =
    reason === "broken"
      ? "Broken / unplayable karaoke video"
      : "Non-karaoke video leaked into results";
  const title = `[Report] ${label}: ${track.title} (${track.videoId})`;
  const body = [
    `Reason: ${label}`,
    `Video ID: ${track.videoId}`,
    `Title: ${track.title}`,
    `Channel: ${track.channelTitle}`,
    `YouTube URL: https://www.youtube.com/watch?v=${track.videoId}`,
    "",
    "Notes (optional):",
  ].join("\n");
  return `${base}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}
