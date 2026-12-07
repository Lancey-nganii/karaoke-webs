import { parseIsoDurationToSeconds } from "./duration";
import type { KaraokeTrack, MoodTag, RejectionReason } from "./types";
import { VIDEO_ID_RE } from "./youtube-url";

export const MIN_DURATION_SEC = 75;
export const MAX_DURATION_SEC = 600;
export const MAX_SEARCH_QUERY_LENGTH = 120;

export interface RawYouTubeVideo {
  videoId: string;
  title: string;
  description?: string;
  channelId: string;
  channelTitle: string;
  durationIso?: string;
  durationSec?: number;
  embeddable?: boolean;
  privacyStatus?: string;
  liveBroadcastContent?: string;
  regionRestriction?: {
    allowed?: string[];
    blocked?: string[];
  };
  thumbnailUrl?: string;
  publishedAt?: string;
}

export interface KaraokeGateOptions {
  allowlistedChannelIds: Set<string>;
  allowlistedChannelNames?: Set<string>;
  regionCode?: string;
}

export type KaraokeGateResult =
  | {
      allowed: true;
      trustedChannel: boolean;
      parsedTitle: string;
      parsedArtist: string;
      durationSec: number;
    }
  | {
      allowed: false;
      reason: RejectionReason;
    };

const POSITIVE_KARAOKE_PHRASES = [
  "karaoke version",
  "instrumental with lyrics",
  "backing track with lyrics",
  "no vocals with lyrics",
  "female key karaoke",
  "male key karaoke",
  "lower key karaoke",
  "higher key karaoke",
  "acoustic karaoke",
  "piano karaoke",
  "guitar karaoke",
  "minus one",
  "minus 1",
  "off vocal",
  "sing along",
  "sing-along",
  "in the style of",
  "karaoke",
  "videoke",
];

const ALWAYS_BLOCKED_PATTERNS: RegExp[] = [
  /#shorts\b/i,
  /\bshorts\b/i,
  /\bnon[\s-]?stop\b/i,
  /\b[1-9]\s*hours?\b/i,
  /\bfull album\b/i,
  /\bmegamix\b/i,
  /\bmedley\b/i,
  /\bkaraoke playlist\b/i,
  /\bcompilation\b/i,
];

const HARD_NEGATIVE_PATTERNS: RegExp[] = [
  /\bofficial music video\b/i,
  /\bofficial video\b/i,
  /\bofficial audio\b/i,
  /\bofficial visualizer\b/i,
  /\bvisualizer\b/i,
  /\bmv\b/i,
  /\bm\s+v\b/i,
  /\breaction\b/i,
  /\btutorial\b/i,
  /\bguitar lesson\b/i,
  /\bpiano lesson\b/i,
  /\bvocal lesson\b/i,
  /\blesson\b/i,
  /\bguitar cover\b/i,
  /\bpiano cover\b/i,
  /\bdrum cover\b/i,
  /\bbass cover\b/i,
  /\bviolin cover\b/i,
  /\bvocal cover\b/i,
  /\blive performance\b/i,
  /\blive at\b/i,
  /\bconcert\b/i,
  /\bfancam\b/i,
  /\bnightcore\b/i,
  /\bslowed\b/i,
  /\breverb\b/i,
  /\b8d audio\b/i,
  /\bpodcast\b/i,
  /\binterview\b/i,
  /\btrailer\b/i,
  /\bparody\b/i,
  /\bbehind the scenes\b/i,
  /\bsped up\b/i,
  /\bchipmunk\b/i,
  /\bringtone\b/i,
  /\bteaser\b/i,
  /\bunboxing\b/i,
  /\bvlog\b/i,
  /\bfull song\b/i,
];

const EXPLICIT_LYRIC_KARAOKE_SIGNALS = [
  "karaoke",
  "videoke",
  "minus one",
  "minus 1",
  "off vocal",
  "instrumental",
  "backing track",
  "sing along",
];

export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-_–—|/\\()[\]{}"'`.,!?:;+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeSearchQuery(raw: string): string {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  return collapsed.slice(0, MAX_SEARCH_QUERY_LENGTH).toLowerCase();
}

export function buildYouTubeKaraokeQuery(
  raw: string,
  opmOnly: boolean,
): string {
  const trimmed = raw.replace(/\s+/g, " ").trim().slice(0, MAX_SEARCH_QUERY_LENGTH);
  const norm = normalizeText(trimmed);

  const parts = [trimmed];
  if (
    !norm.includes("karaoke") &&
    !norm.includes("videoke") &&
    !norm.includes("minus one") &&
    !norm.includes("minus 1")
  ) {
    parts.push("karaoke");
  }
  if (opmOnly && !/\bopm\b/.test(norm)) {
    parts.push("OPM");
  }
  return parts.join(" ").trim();
}

function hasPositiveKaraokeSignal(normalizedTitle: string): boolean {
  for (const phrase of POSITIVE_KARAOKE_PHRASES) {
    const normPhrase = normalizeText(phrase);
    if (normalizedTitle.includes(normPhrase)) {
      return true;
    }
  }
  return false;
}

function hasPlainLyricsOnly(normalizedTitle: string): boolean {
  if (!/\blyrics?\b/.test(normalizedTitle)) {
    return false;
  }
  return !EXPLICIT_LYRIC_KARAOKE_SIGNALS.some((sig) =>
    normalizedTitle.includes(normalizeText(sig)),
  );
}

function isRegionBlocked(
  restriction: RawYouTubeVideo["regionRestriction"],
  regionCode: string,
): boolean {
  if (!restriction) {
    return false;
  }
  const target = regionCode.toUpperCase();
  if (Array.isArray(restriction.blocked)) {
    const blockedSet = new Set(restriction.blocked.map((c) => c.toUpperCase()));
    if (blockedSet.has(target)) {
      return true;
    }
  }
  if (Array.isArray(restriction.allowed) && restriction.allowed.length > 0) {
    const allowedSet = new Set(restriction.allowed.map((c) => c.toUpperCase()));
    if (!allowedSet.has(target)) {
      return true;
    }
  }
  return false;
}

const ARTIST_FIRST_CHANNELS = [
  "sing king",
  "karafun",
  "karaoke version",
  "stingray karaoke",
];

export function parseTrackDisplay(
  rawTitle: string,
  channelTitle: string,
): { parsedTitle: string; parsedArtist: string } {
  let cleaned = rawTitle
    .replace(
      /\s*[\[(]\s*(?:(?:official|hd|hq|4k|high\s+quality)\s+)*(?:karaoke|videoke|minus\s*one|minus\s*1|off\s*vocal|instrumental(?:\s+with\s+lyrics)?|with\s+lyrics)(?:\s+version)?\s*[\])]/gi,
      "",
    )
    .replace(
      /\s*\|\s*(?:karaoke|videoke|minus\s*one|karaoke\s+version).*$/i,
      "",
    )
    .replace(
      /\s*[-–—]\s*(?:karaoke(?:\s+version)?|videoke|minus\s*one|minus\s*1|off\s*vocal|instrumental(?:\s+with\s+lyrics)?|sing[- ]along(?:\s+version)?)$/i,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    cleaned = rawTitle.trim();
  }

  const sepMatch = /^(.+?)\s+[-–—]\s+(.+)$/.exec(cleaned);
  if (sepMatch) {
    const left = sepMatch[1].trim();
    const right = sepMatch[2].trim();
    if (left && right) {
      const normChannel = normalizeText(channelTitle || "");
      const isArtistFirst = ARTIST_FIRST_CHANNELS.some((name) =>
        normChannel.includes(name),
      );
      return isArtistFirst
        ? { parsedTitle: right, parsedArtist: left }
        : { parsedTitle: left, parsedArtist: right };
    }
  }

  return {
    parsedTitle: cleaned,
    parsedArtist: channelTitle || "Karaoke Track",
  };
}

export function evaluateKaraokeCandidate(
  candidate: RawYouTubeVideo,
  options: KaraokeGateOptions,
): KaraokeGateResult {
  if (!VIDEO_ID_RE.test(candidate.videoId)) {
    return { allowed: false, reason: "invalid_id" };
  }

  if (
    candidate.privacyStatus &&
    candidate.privacyStatus.toLowerCase() !== "public"
  ) {
    return { allowed: false, reason: "not_public" };
  }

  if (candidate.embeddable !== true) {
    return { allowed: false, reason: "not_embeddable" };
  }

  if (
    candidate.liveBroadcastContent &&
    candidate.liveBroadcastContent.toLowerCase() !== "none"
  ) {
    return { allowed: false, reason: "livestream" };
  }

  const regionCode = (options.regionCode || "PH").toUpperCase();
  if (isRegionBlocked(candidate.regionRestriction, regionCode)) {
    return { allowed: false, reason: "region_blocked" };
  }

  const durationSec =
    typeof candidate.durationSec === "number" && candidate.durationSec > 0
      ? candidate.durationSec
      : candidate.durationIso
        ? parseIsoDurationToSeconds(candidate.durationIso)
        : null;

  if (durationSec === null || durationSec < MIN_DURATION_SEC) {
    return { allowed: false, reason: "too_short" };
  }
  if (durationSec > MAX_DURATION_SEC) {
    return { allowed: false, reason: "too_long" };
  }

  const rawTitle = candidate.title || "";
  const normTitle = normalizeText(rawTitle);
  const normChannel = normalizeText(candidate.channelTitle || "");

  for (const pattern of ALWAYS_BLOCKED_PATTERNS) {
    if (pattern.test(rawTitle) || pattern.test(normTitle)) {
      return { allowed: false, reason: "blocked_keyword" };
    }
  }

  const trustedById = options.allowlistedChannelIds.has(candidate.channelId);
  const trustedByName = Boolean(
    options.allowlistedChannelNames &&
      normChannel &&
      options.allowlistedChannelNames.has(normChannel),
  );
  const trustedChannel = trustedById || trustedByName;

  if (!trustedChannel) {
    for (const pattern of HARD_NEGATIVE_PATTERNS) {
      if (pattern.test(rawTitle) || pattern.test(normTitle)) {
        return { allowed: false, reason: "blocked_keyword" };
      }
    }

    if (hasPlainLyricsOnly(normTitle)) {
      return { allowed: false, reason: "plain_lyrics" };
    }

    if (!hasPositiveKaraokeSignal(normTitle)) {
      return { allowed: false, reason: "missing_karaoke_signal" };
    }
  }

  const { parsedTitle, parsedArtist } = parseTrackDisplay(
    rawTitle,
    candidate.channelTitle,
  );

  return {
    allowed: true,
    trustedChannel,
    parsedTitle,
    parsedArtist,
    durationSec,
  };
}

function inferTags(
  rawTitle: string,
  channelTitle: string,
  isOpmHint: boolean,
): { isOpm: boolean; tags: MoodTag[] } {
  const norm = `${normalizeText(rawTitle)} ${normalizeText(channelTitle)}`;
  const isOpm =
    isOpmHint ||
    /\b(opm|tagalog|pinoy|eraserheads|parokya|rivermaya|aegis|imago|up dharma|yeng|regine|lea salonga|gary valenciano|martin nievera|moira|ben ben|zack tabudlo|sponge cola|kamikazee|cueshe|silento|coversph)\b/.test(
      norm,
    );
  const tags: MoodTag[] = [];
  if (isOpm) {
    tags.push("OPM");
  }
  if (/\bduet\b/.test(norm)) {
    tags.push("Duets");
  }
  if (/\b(90s|199\d)\b/.test(norm)) {
    tags.push("90s");
  }
  if (tags.length === 0) {
    tags.push("Sing-Alongs");
  }
  return { isOpm, tags };
}

function scoreQueryRelevance(
  track: KaraokeTrack,
  rawQuery: string,
): number {
  const normQuery = normalizeText(rawQuery);
  if (!normQuery) {
    return 0;
  }
  const tokens = normQuery
    .split(" ")
    .filter((t) => t.length > 1 && t !== "karaoke" && t !== "opm");
  const haystack = normalizeText(
    `${track.title} ${track.artist} ${track.channelTitle}`,
  );
  let score = track.trustedChannel ? 50 : 0;
  if (haystack.includes(normQuery)) {
    score += 30;
  }
  for (const token of tokens) {
    if (haystack.includes(token)) {
      score += 10;
    }
  }
  return score;
}

export function filterAndRankKaraokeResults(
  candidates: RawYouTubeVideo[],
  rawQuery: string,
  options: KaraokeGateOptions & {
    opmHint?: boolean;
    source?: KaraokeTrack["source"];
    verifiedAt?: string;
  },
): { tracks: KaraokeTrack[]; filteredOutCount: number } {
  const seen = new Set<string>();
  const accepted: KaraokeTrack[] = [];
  let filteredOutCount = 0;
  const nowIso = options.verifiedAt || new Date().toISOString();
  const source = options.source || "youtube_search";

  for (const candidate of candidates) {
    if (seen.has(candidate.videoId)) {
      continue;
    }
    seen.add(candidate.videoId);

    const verdict = evaluateKaraokeCandidate(candidate, options);
    if (!verdict.allowed) {
      filteredOutCount += 1;
      continue;
    }

    const { isOpm, tags } = inferTags(
      candidate.title,
      candidate.channelTitle,
      Boolean(options.opmHint),
    );

    accepted.push({
      videoId: candidate.videoId,
      title: verdict.parsedTitle,
      artist: verdict.parsedArtist,
      channelId: candidate.channelId,
      channelTitle: candidate.channelTitle,
      durationSec: verdict.durationSec,
      thumbnailUrl:
        candidate.thumbnailUrl ||
        `https://i.ytimg.com/vi/${candidate.videoId}/mqdefault.jpg`,
      isOpm,
      tags,
      trustedChannel: verdict.trustedChannel,
      status: "verified",
      verifiedAt: nowIso,
      source,
    });
  }

  accepted.sort((a, b) => {
    if (a.trustedChannel !== b.trustedChannel) {
      return a.trustedChannel ? -1 : 1;
    }
    return scoreQueryRelevance(b, rawQuery) - scoreQueryRelevance(a, rawQuery);
  });

  return { tracks: accepted, filteredOutCount };
}

export function getRejectionMessage(reason: RejectionReason): string {
  switch (reason) {
    case "shorts_url":
      return "Shorts can't be added. Try a full karaoke video link.";
    case "invalid_id":
      return "That doesn't look like a valid YouTube link.";
    case "not_found":
    case "not_public":
      return "That video wasn't found or isn't public.";
    case "not_embeddable":
      return "That video can't be played here.";
    case "livestream":
      return "Livestreams can't be added. Try a finished karaoke video.";
    case "region_blocked":
      return "That video isn't available in this region.";
    case "too_short":
      return "That video is too short to be a full karaoke song.";
    case "too_long":
      return "That video is over 10 minutes. Pick a single song.";
    case "plain_lyrics":
      return "That looks like a regular lyric video, not karaoke.";
    case "blocked_keyword":
    case "missing_karaoke_signal":
      return "Only karaoke videos can be added here.";
    case "unverified_no_api_key":
      return "Link checking is temporarily unavailable.";
    case "quota_exceeded":
      return "Daily search limit reached. Try again later.";
    case "upstream_error":
    default:
      return "Couldn't check that link right now. Please try again.";
  }
}
