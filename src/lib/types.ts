export type MoodTag = "OPM" | "Sing-Alongs" | "Duets" | "90s" | "Classics";

export type TrackStatus = "verified" | "sample";

export type TrackSource = "catalog" | "youtube_search" | "youtube_link";

export interface KaraokeTrack {
  videoId: string;
  title: string;
  artist: string;
  channelId: string;
  channelTitle: string;
  durationSec: number;
  thumbnailUrl: string;
  isOpm: boolean;
  tags: MoodTag[];
  trustedChannel: boolean;
  status: TrackStatus;
  verifiedAt: string;
  source: TrackSource;
}

export interface CatalogManifest {
  version: string;
  generatedAt: string;
  isSample: boolean;
  catalogFile: string;
  totalTracks: number;
  verifiedTracks: number;
  opmTracks: number;
  notes?: string;
}

export interface ChannelAllowlistEntry {
  label: string;
  handle?: string;
  channelId?: string;
  isOpm?: boolean;
  defaultTags?: MoodTag[];
  notes?: string;
}

export type RejectionReason =
  | "invalid_id"
  | "shorts_url"
  | "not_found"
  | "not_public"
  | "not_embeddable"
  | "livestream"
  | "region_blocked"
  | "too_short"
  | "too_long"
  | "blocked_keyword"
  | "plain_lyrics"
  | "missing_karaoke_signal"
  | "unverified_no_api_key"
  | "quota_exceeded"
  | "upstream_error";

export interface SearchApiResponse {
  query: string;
  normalizedQuery: string;
  effectiveQuery: string;
  opmOnly: boolean;
  results: KaraokeTrack[];
  filteredOutCount: number;
  status:
    | "ok"
    | "empty"
    | "quota_exceeded"
    | "api_unconfigured"
    | "rate_limited"
    | "error";
  message?: string;
}

export interface VideoCheckApiResponse {
  allowed: boolean;
  track?: KaraokeTrack;
  reason?: RejectionReason;
  message: string;
}

export interface QueueItem {
  queueId: string;
  track: KaraokeTrack;
  addedAt: number;
}

export type ScoringMode = "mic" | "no_mic";

export type UnscorableReason =
  | "insufficient_singing"
  | "insufficient_phrases"
  | "excessive_clipping"
  | "excessive_noise"
  | "seek_bypassed"
  | "mic_unavailable";

export interface ScoreResult {
  attemptId: string;
  videoId: string;
  scorable: boolean;
  totalScore: number | null;
  steadinessScore: number | null;
  clarityScore: number | null;
  voicedDurationSec: number;
  phraseCount: number;
  segmentCount: number;
  clippedRatio: number;
  reason?: UnscorableReason;
  message: string;
  explanation: string;
}

export type RoomRole = "host" | "guest";

export type RoomMicMode = "automatic" | "manual";

export type RoomPlaybackState =
  | "idle"
  | "ready"
  | "playing"
  | "paused"
  | "ended";

export interface RoomMember {
  id: number;
  displayName: string;
  role: RoomRole;
  joinedAt: string;
}

export interface RoomQueueItem {
  id: number;
  position: number;
  addedByMemberId: number | null;
  addedByName: string;
  createdAt: string;
  track: KaraokeTrack;
}

export interface RoomSummary {
  code: string;
  name: string;
  isLocked: boolean;
  micMode: RoomMicMode;
  currentTrack: KaraokeTrack | null;
  currentTrackAddedByMemberId: number | null;
  currentTrackAddedByName: string | null;
  currentPlaybackState: RoomPlaybackState;
  lastScore: number | null;
  lastScoreTitle: string | null;
  activeMicMemberId: number | null;
  activeMicName: string | null;
  currentAttemptId: string | null;
  pendingScoreAttemptId: string | null;
  pendingScoreResult: ScoreResult | null;
  version: number;
  expiresAt: string;
}

export type RoomStateResponse =
  | {
      status: "ok";
      room: RoomSummary;
      inviteToken?: string;
      me: RoomMember;
      members: RoomMember[];
      queue: RoomQueueItem[];
    }
  | {
      status: "unchanged";
      version: number;
    }
  | {
      status: "invite_valid";
      roomName: string;
      isLocked: boolean;
    }
  | {
      status: "invite_required" | "removed" | "not_found" | "unconfigured" | "error";
      message: string;
    };
