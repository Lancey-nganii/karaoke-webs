import "server-only";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  generateInviteToken,
  generateMemberToken,
  generateRoomCode,
  hashToken,
  ROOM_CODE_RE,
  safeTokenEqual,
  sanitizeDisplayName,
  sanitizeRoomName,
} from "./room-auth";
import { getSupabaseAdmin } from "./supabase-server";
import type {
  KaraokeTrack,
  RoomMember,
  RoomMicMode,
  RoomPlaybackState,
  RoomQueueItem,
  RoomStateResponse,
  RoomSummary,
  ScoreResult,
  UnscorableReason,
} from "./types";

function sanitizeMicMode(
  raw: unknown,
  fallback: RoomMicMode = "manual",
): RoomMicMode {
  return raw === "automatic" || raw === "manual" ? raw : fallback;
}

const MAX_ACTIVE_MEMBERS = 30;
const MAX_QUEUE_ITEMS = 50;

const VALID_UNSCORABLE_REASONS = new Set<UnscorableReason>([
  "insufficient_singing",
  "insufficient_phrases",
  "excessive_clipping",
  "excessive_noise",
  "seek_bypassed",
  "mic_unavailable",
]);

function sanitizeAttemptId(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80) {
    return null;
  }
  return trimmed;
}

function toFiniteNonNeg(raw: unknown, fallback = 0): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0
    ? raw
    : fallback;
}

function clampIntScore(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return null;
  }
  return Math.max(0, Math.min(100, Math.round(raw)));
}

function sanitizeRemoteScoreResult(
  raw: unknown,
  attemptId: string,
  videoId: string,
): ScoreResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new RoomStoreError("bad_request", "Invalid score payload.");
  }
  const rec = raw as Record<string, unknown>;
  let scorable = Boolean(rec.scorable);
  const totalScore = scorable ? clampIntScore(rec.totalScore) : null;
  let reason: UnscorableReason | undefined =
    typeof rec.reason === "string" &&
    VALID_UNSCORABLE_REASONS.has(rec.reason as UnscorableReason)
      ? (rec.reason as UnscorableReason)
      : undefined;

  if (scorable && totalScore === null) {
    scorable = false;
    reason = reason ?? "insufficient_singing";
  }

  return {
    attemptId,
    videoId,
    scorable,
    totalScore,
    steadinessScore: scorable ? clampIntScore(rec.steadinessScore) : null,
    clarityScore: scorable ? clampIntScore(rec.clarityScore) : null,
    voicedDurationSec: toFiniteNonNeg(rec.voicedDurationSec),
    phraseCount: Math.floor(toFiniteNonNeg(rec.phraseCount)),
    segmentCount: Math.floor(toFiniteNonNeg(rec.segmentCount)),
    clippedRatio: Math.min(1, toFiniteNonNeg(rec.clippedRatio)),
    ...(reason ? { reason } : {}),
    message:
      typeof rec.message === "string" ? rec.message.slice(0, 240) : "",
    explanation:
      typeof rec.explanation === "string" ? rec.explanation.slice(0, 240) : "",
  };
}

export interface RoomRow {
  id: number;
  code: string;
  name: string;
  invite_token: string;
  is_locked: boolean;
  mic_mode?: RoomMicMode;
  current_track: KaraokeTrack | null;
  current_track_added_by_member_id?: number | null;
  current_track_added_by_name?: string | null;
  current_playback_state: RoomPlaybackState;
  last_score: number | null;
  last_score_title: string | null;
  active_mic_member_id?: number | null;
  active_mic_name?: string | null;
  current_attempt_id?: string | null;
  pending_score_attempt_id?: string | null;
  pending_score_result?: ScoreResult | null;
  version: number;
  created_at: string;
  updated_at: string;
  expires_at: string;
}

export interface MemberRow {
  id: number;
  room_id: number;
  display_name: string;
  role: "host" | "guest";
  token_hash: string;
  revoked_at: string | null;
  joined_at: string;
  last_seen_at: string;
}

export interface QueueRow {
  id: number;
  room_id: number;
  video_id: string;
  title: string;
  artist: string;
  channel_id: string;
  channel_title: string;
  duration_sec: number;
  thumbnail_url: string;
  trusted_channel: boolean;
  added_by_member_id: number | null;
  added_by_name: string;
  position: number;
  created_at: string;
}

export class RoomStoreError extends Error {
  readonly code:
    | "not_found"
    | "forbidden"
    | "locked"
    | "limit_reached"
    | "bad_request"
    | "conflict";

  constructor(
    code:
      | "not_found"
      | "forbidden"
      | "locked"
      | "limit_reached"
      | "bad_request"
      | "conflict",
    message: string,
  ) {
    super(message);
    this.code = code;
    this.name = "RoomStoreError";
  }
}

function toRoomSummary(row: RoomRow): RoomSummary {
  return {
    code: row.code,
    name: row.name,
    isLocked: row.is_locked,
    micMode: sanitizeMicMode(row.mic_mode),
    currentTrack: row.current_track,
    currentTrackAddedByMemberId: row.current_track_added_by_member_id ?? null,
    currentTrackAddedByName: row.current_track_added_by_name ?? null,
    currentPlaybackState: row.current_playback_state,
    lastScore: row.last_score,
    lastScoreTitle: row.last_score_title,
    activeMicMemberId: row.active_mic_member_id ?? null,
    activeMicName: row.active_mic_name ?? null,
    currentAttemptId: row.current_attempt_id ?? null,
    pendingScoreAttemptId: row.pending_score_attempt_id ?? null,
    pendingScoreResult: row.pending_score_result ?? null,
    version: row.version,
    expiresAt: row.expires_at,
  };
}

function toMember(row: MemberRow): RoomMember {
  return {
    id: row.id,
    displayName: row.display_name,
    role: row.role,
    joinedAt: row.joined_at,
  };
}

function toQueueItem(row: QueueRow): RoomQueueItem {
  return {
    id: row.id,
    position: row.position,
    addedByMemberId: row.added_by_member_id,
    addedByName: row.added_by_name,
    createdAt: row.created_at,
    track: {
      videoId: row.video_id,
      title: row.title,
      artist: row.artist,
      channelId: row.channel_id,
      channelTitle: row.channel_title,
      durationSec: row.duration_sec,
      thumbnailUrl: row.thumbnail_url,
      isOpm: false,
      tags: [],
      trustedChannel: row.trusted_channel,
      status: "verified",
      verifiedAt: row.created_at,
      source: "youtube_search",
    },
  };
}

async function bumpRoomVersion(
  db: SupabaseClient,
  roomId: number,
  currentVersion?: number,
): Promise<void> {
  if (typeof currentVersion === "number") {
    await db
      .from("videok_rooms")
      .update({
        version: currentVersion + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", roomId);
    return;
  }

  const { data } = await db
    .from("videok_rooms")
    .select("version")
    .eq("id", roomId)
    .maybeSingle();

  const nextVersion = ((data as { version?: number } | null)?.version ?? 1) + 1;
  await db
    .from("videok_rooms")
    .update({
      version: nextVersion,
      updated_at: new Date().toISOString(),
    })
    .eq("id", roomId);
}

export async function createRoom(
  input: { roomName?: unknown; hostName?: unknown; micMode?: unknown },
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<{
  room: RoomRow;
  host: MemberRow;
  rawMemberToken: string;
  snapshot: Extract<RoomStateResponse, { status: "ok" }>;
}> {
  const name = sanitizeRoomName(input.roomName);
  const hostDisplayName = sanitizeDisplayName(input.hostName, "Host");
  const micMode = sanitizeMicMode(input.micMode);
  const inviteToken = generateInviteToken();
  const rawMemberToken = generateMemberToken();
  const tokenHash = hashToken(rawMemberToken);

  let createdRoom: RoomRow | null = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateRoomCode(8);
    const { data, error } = await db
      .from("videok_rooms")
      .insert({
        code,
        name,
        invite_token: inviteToken,
        mic_mode: micMode,
      })
      .select("*")
      .single();

    if (!error && data) {
      createdRoom = data as RoomRow;
      break;
    }
    if (error?.code !== "23505") {
      throw new Error(error?.message || "Could not create room.");
    }
  }

  if (!createdRoom) {
    throw new Error("Could not generate a unique room code.");
  }

  const { data: hostData, error: hostErr } = await db
    .from("videok_room_members")
    .insert({
      room_id: createdRoom.id,
      display_name: hostDisplayName,
      role: "host",
      token_hash: tokenHash,
    })
    .select("*")
    .single();

  if (hostErr || !hostData) {
    await db.from("videok_rooms").delete().eq("id", createdRoom.id);
    throw new Error(hostErr?.message || "Could not register room host.");
  }

  const host = hostData as MemberRow;
  return {
    room: createdRoom,
    host,
    rawMemberToken,
    snapshot: {
      status: "ok",
      room: toRoomSummary(createdRoom),
      inviteToken: createdRoom.invite_token,
      me: toMember(host),
      members: [toMember(host)],
      queue: [],
    },
  };
}

export async function findActiveRoomByCode(
  rawCode: string,
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<RoomRow | null> {
  const code = rawCode.trim().toUpperCase();
  if (!ROOM_CODE_RE.test(code)) {
    return null;
  }

  const { data, error } = await db
    .from("videok_rooms")
    .select("*")
    .eq("code", code)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  if (error || !data) {
    return null;
  }
  return data as RoomRow;
}

export async function authenticateRoomMember(
  roomId: number,
  rawMemberToken: string | null,
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<
  | { status: "active"; member: MemberRow }
  | { status: "revoked" }
  | { status: "none" }
> {
  if (!rawMemberToken) {
    return { status: "none" };
  }

  const tokenHash = hashToken(rawMemberToken);
  const { data, error } = await db
    .from("videok_room_members")
    .select("*")
    .eq("room_id", roomId)
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error || !data) {
    return { status: "none" };
  }

  const member = data as MemberRow;
  if (member.revoked_at) {
    return { status: "revoked" };
  }

  const lastSeenMs = Date.parse(member.last_seen_at);
  if (Number.isNaN(lastSeenMs) || Date.now() - lastSeenMs > 30_000) {
    await db
      .from("videok_room_members")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", member.id);
  }

  return { status: "active", member };
}

export async function loadRoomSnapshot(
  room: RoomRow,
  me: MemberRow,
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<Extract<RoomStateResponse, { status: "ok" }>> {
  const [membersRes, queueRes] = await Promise.all([
    db
      .from("videok_room_members")
      .select("*")
      .eq("room_id", room.id)
      .is("revoked_at", null)
      .order("id", { ascending: true }),
    db
      .from("videok_room_queue")
      .select("*")
      .eq("room_id", room.id)
      .order("position", { ascending: true })
      .order("id", { ascending: true }),
  ]);

  if (membersRes.error) {
    throw new Error(membersRes.error.message);
  }
  if (queueRes.error) {
    throw new Error(queueRes.error.message);
  }

  const members = ((membersRes.data || []) as MemberRow[]).map(toMember);
  const queue = ((queueRes.data || []) as QueueRow[]).map(toQueueItem);

  return {
    status: "ok",
    room: toRoomSummary(room),
    ...(me.role === "host" ? { inviteToken: room.invite_token } : {}),
    me: toMember(me),
    members,
    queue,
  };
}

export async function joinRoomWithInvite(
  room: RoomRow,
  inviteToken: string,
  rawDisplayName: unknown,
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<{
  member: MemberRow;
  rawMemberToken: string;
  snapshot: Extract<RoomStateResponse, { status: "ok" }>;
}> {
  if (!safeTokenEqual(inviteToken.trim(), room.invite_token)) {
    throw new RoomStoreError(
      "forbidden",
      "This invite link is invalid or has expired.",
    );
  }

  if (room.is_locked) {
    throw new RoomStoreError(
      "locked",
      "The host locked this room. Ask them to unlock it to join.",
    );
  }

  const { count } = await db
    .from("videok_room_members")
    .select("id", { count: "exact", head: true })
    .eq("room_id", room.id)
    .is("revoked_at", null);

  if ((count ?? 0) >= MAX_ACTIVE_MEMBERS) {
    throw new RoomStoreError(
      "limit_reached",
      "This room has reached its guest limit.",
    );
  }

  const displayName = sanitizeDisplayName(rawDisplayName, "Guest");
  const rawMemberToken = generateMemberToken();
  const tokenHash = hashToken(rawMemberToken);

  const { data: guestData, error: guestErr } = await db
    .from("videok_room_members")
    .insert({
      room_id: room.id,
      display_name: displayName,
      role: "guest",
      token_hash: tokenHash,
    })
    .select("*")
    .single();

  if (guestErr || !guestData) {
    throw new Error(guestErr?.message || "Could not join room.");
  }

  await bumpRoomVersion(db, room.id, room.version);
  const refreshed = (await findActiveRoomByCode(room.code, db)) || {
    ...room,
    version: room.version + 1,
  };

  const guest = guestData as MemberRow;
  const snapshot = await loadRoomSnapshot(refreshed, guest, db);
  return { member: guest, rawMemberToken, snapshot };
}

export async function updateRoomHost(
  room: RoomRow,
  me: MemberRow,
  patch: {
    isLocked?: boolean;
    rotateInvite?: boolean;
    name?: unknown;
    micMode?: RoomMicMode;
    currentTrack?: KaraokeTrack | null;
    currentAttemptId?: string | null;
    currentPlaybackState?: RoomPlaybackState;
    lastScore?: number | null;
    lastScoreTitle?: string | null;
    clearActiveMic?: boolean;
  },
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<Extract<RoomStateResponse, { status: "ok" }>> {
  if (me.role !== "host") {
    throw new RoomStoreError(
      "forbidden",
      "Only the room host can update room settings.",
    );
  }

  const effectiveMicMode =
    patch.micMode === "automatic" || patch.micMode === "manual"
      ? patch.micMode
      : sanitizeMicMode(room.mic_mode);

  const updates: Record<string, unknown> = {
    version: room.version + 1,
    updated_at: new Date().toISOString(),
  };

  if (typeof patch.isLocked === "boolean") {
    updates.is_locked = patch.isLocked;
  }
  if (patch.rotateInvite) {
    updates.invite_token = generateInviteToken();
  }
  if (patch.name !== undefined) {
    updates.name = sanitizeRoomName(patch.name);
  }
  if (patch.micMode === "automatic" || patch.micMode === "manual") {
    updates.mic_mode = patch.micMode;
  }
  if (patch.currentTrack !== undefined) {
    updates.current_track = patch.currentTrack;
    if (patch.currentTrack === null) {
      updates.current_attempt_id = null;
      updates.pending_score_attempt_id = null;
      updates.pending_score_result = null;
      updates.current_track_added_by_member_id = null;
      updates.current_track_added_by_name = null;
    } else {
      updates.current_track_added_by_member_id = me.id;
      updates.current_track_added_by_name = me.display_name;
      if (effectiveMicMode === "automatic") {
        updates.active_mic_member_id = null;
        updates.active_mic_name = null;
      }
    }
  }
  if (patch.currentAttemptId !== undefined) {
    const cleanAttempt = sanitizeAttemptId(patch.currentAttemptId);
    updates.current_attempt_id = cleanAttempt;
    if (cleanAttempt !== (room.current_attempt_id ?? null)) {
      updates.pending_score_attempt_id = null;
      updates.pending_score_result = null;
    }
  }
  if (patch.currentPlaybackState !== undefined) {
    updates.current_playback_state = patch.currentPlaybackState;
  }
  if (patch.lastScore !== undefined) {
    updates.last_score =
      patch.lastScore === null
        ? null
        : Math.max(0, Math.min(100, Math.round(patch.lastScore)));
  }
  if (patch.lastScoreTitle !== undefined) {
    updates.last_score_title = patch.lastScoreTitle;
  }
  if (patch.clearActiveMic === true) {
    updates.active_mic_member_id = null;
    updates.active_mic_name = null;
  }

  const { data, error } = await db
    .from("videok_rooms")
    .update(updates)
    .eq("id", room.id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not update room.");
  }

  return loadRoomSnapshot(data as RoomRow, me, db);
}

export async function deleteRoom(
  roomId: number,
  me: MemberRow,
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<void> {
  if (me.role !== "host") {
    throw new RoomStoreError(
      "forbidden",
      "Only the room host can end the room.",
    );
  }
  const { error } = await db.from("videok_rooms").delete().eq("id", roomId);
  if (error) {
    throw new Error(error.message);
  }
}

export async function revokeMember(
  room: RoomRow,
  targetMemberId: number,
  actor: MemberRow,
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<Extract<RoomStateResponse, { status: "ok" }> | null> {
  const isSelfLeave = actor.id === targetMemberId;
  if (!isSelfLeave && actor.role !== "host") {
    throw new RoomStoreError(
      "forbidden",
      "Only the room host can remove guests.",
    );
  }
  if (isSelfLeave && actor.role === "host") {
    throw new RoomStoreError(
      "bad_request",
      "The host cannot leave without ending the room.",
    );
  }

  const { data: targetData } = await db
    .from("videok_room_members")
    .select("*")
    .eq("room_id", room.id)
    .eq("id", targetMemberId)
    .is("revoked_at", null)
    .maybeSingle();

  if (!targetData) {
    throw new RoomStoreError("not_found", "Guest not found in this room.");
  }

  const target = targetData as MemberRow;
  if (target.role === "host") {
    throw new RoomStoreError("bad_request", "Cannot remove the room host.");
  }

  await db
    .from("videok_room_members")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", targetMemberId);

  if (room.active_mic_member_id === targetMemberId) {
    await db
      .from("videok_rooms")
      .update({
        active_mic_member_id: null,
        active_mic_name: null,
        version: room.version + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", room.id);
  } else {
    await bumpRoomVersion(db, room.id, room.version);
  }

  if (isSelfLeave) {
    return null;
  }

  const refreshed = (await findActiveRoomByCode(room.code, db)) || {
    ...room,
    version: room.version + 1,
  };
  return loadRoomSnapshot(refreshed, actor, db);
}

export async function addTrackToRoomQueue(
  room: RoomRow,
  track: KaraokeTrack,
  actor: MemberRow,
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<{
  alreadyQueued: boolean;
  snapshot: Extract<RoomStateResponse, { status: "ok" }>;
}> {
  const { data: existingRows, error: listErr } = await db
    .from("videok_room_queue")
    .select("id, video_id, position")
    .eq("room_id", room.id)
    .order("position", { ascending: true });

  if (listErr) {
    throw new Error(listErr.message);
  }

  const rows = (existingRows || []) as Array<{
    id: number;
    video_id: string;
    position: number;
  }>;

  if (rows.some((r) => r.video_id === track.videoId)) {
    const snapshot = await loadRoomSnapshot(room, actor, db);
    return { alreadyQueued: true, snapshot };
  }

  if (rows.length >= MAX_QUEUE_ITEMS) {
    throw new RoomStoreError(
      "limit_reached",
      `The room queue is full (${MAX_QUEUE_ITEMS} songs max).`,
    );
  }

  const nextPos =
    rows.length > 0 ? Math.max(...rows.map((r) => r.position)) + 1 : 1;

  const { error: insertErr } = await db.from("videok_room_queue").insert({
    room_id: room.id,
    video_id: track.videoId,
    title: track.title.slice(0, 200),
    artist: track.artist.slice(0, 160),
    channel_id: track.channelId || "",
    channel_title: track.channelTitle.slice(0, 160),
    duration_sec: track.durationSec,
    thumbnail_url: track.thumbnailUrl || "",
    trusted_channel: track.trustedChannel,
    added_by_member_id: actor.id,
    added_by_name: actor.display_name,
    position: nextPos,
  });

  if (insertErr) {
    throw new Error(insertErr.message);
  }

  await bumpRoomVersion(db, room.id, room.version);
  const refreshed = (await findActiveRoomByCode(room.code, db)) || {
    ...room,
    version: room.version + 1,
  };
  const snapshot = await loadRoomSnapshot(refreshed, actor, db);
  return { alreadyQueued: false, snapshot };
}

export async function mutateRoomQueueItem(
  room: RoomRow,
  itemId: number,
  action: "move_up" | "move_down" | "play_now",
  actor: MemberRow,
  db: SupabaseClient = getSupabaseAdmin(),
  rawAttemptId?: unknown,
): Promise<Extract<RoomStateResponse, { status: "ok" }>> {
  if (actor.role !== "host") {
    throw new RoomStoreError(
      "forbidden",
      "Only the room host can reorder or start queued songs.",
    );
  }

  const { data: queueData, error: queueErr } = await db
    .from("videok_room_queue")
    .select("*")
    .eq("room_id", room.id)
    .order("position", { ascending: true })
    .order("id", { ascending: true });

  if (queueErr) {
    throw new Error(queueErr.message);
  }

  const rows = (queueData || []) as QueueRow[];
  const idx = rows.findIndex((r) => r.id === itemId);
  if (idx < 0) {
    throw new RoomStoreError("not_found", "Song is no longer in the queue.");
  }

  const targetRow = rows[idx];

  if (action === "play_now") {
    const chosenTrack = toQueueItem(targetRow).track;
    const nextAttemptId = sanitizeAttemptId(rawAttemptId) ?? randomUUID();
    await db.from("videok_room_queue").delete().eq("id", targetRow.id);

    const roomUpdate: Record<string, unknown> = {
      current_track: chosenTrack,
      current_track_added_by_member_id: targetRow.added_by_member_id,
      current_track_added_by_name: targetRow.added_by_name,
      current_playback_state: "ready",
      current_attempt_id: nextAttemptId,
      pending_score_attempt_id: null,
      pending_score_result: null,
      version: room.version + 1,
      updated_at: new Date().toISOString(),
    };

    if (sanitizeMicMode(room.mic_mode) === "automatic") {
      let nextMicMemberId: number | null = null;
      let nextMicName: string | null = null;
      if (targetRow.added_by_member_id !== null) {
        const { data: pickerData } = await db
          .from("videok_room_members")
          .select("id, display_name, role")
          .eq("id", targetRow.added_by_member_id)
          .eq("room_id", room.id)
          .is("revoked_at", null)
          .maybeSingle();

        const picker = pickerData as {
          id: number;
          display_name: string;
          role: "host" | "guest";
        } | null;
        if (picker && picker.role === "guest") {
          nextMicMemberId = picker.id;
          nextMicName = picker.display_name;
        }
      }
      roomUpdate.active_mic_member_id = nextMicMemberId;
      roomUpdate.active_mic_name = nextMicName;
    }

    const { data: updatedRoom, error: upErr } = await db
      .from("videok_rooms")
      .update(roomUpdate)
      .eq("id", room.id)
      .select("*")
      .single();

    if (upErr || !updatedRoom) {
      throw new Error(upErr?.message || "Could not start song.");
    }
    return loadRoomSnapshot(updatedRoom as RoomRow, actor, db);
  }

  const swapIdx = action === "move_up" ? idx - 1 : idx + 1;
  if (swapIdx >= 0 && swapIdx < rows.length) {
    const other = rows[swapIdx];
    await Promise.all([
      db
        .from("videok_room_queue")
        .update({ position: other.position })
        .eq("id", targetRow.id),
      db
        .from("videok_room_queue")
        .update({ position: targetRow.position })
        .eq("id", other.id),
    ]);
    await bumpRoomVersion(db, room.id, room.version);
  }

  const refreshed = (await findActiveRoomByCode(room.code, db)) || {
    ...room,
    version: room.version + 1,
  };
  return loadRoomSnapshot(refreshed, actor, db);
}

export async function removeRoomQueueItem(
  room: RoomRow,
  itemId: number,
  actor: MemberRow,
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<Extract<RoomStateResponse, { status: "ok" }>> {
  const { data: targetData } = await db
    .from("videok_room_queue")
    .select("*")
    .eq("room_id", room.id)
    .eq("id", itemId)
    .maybeSingle();

  if (!targetData) {
    throw new RoomStoreError("not_found", "Song is no longer in the queue.");
  }

  const target = targetData as QueueRow;
  if (actor.role !== "host" && target.added_by_member_id !== actor.id) {
    throw new RoomStoreError(
      "forbidden",
      "You can only remove songs that you added.",
    );
  }

  await db.from("videok_room_queue").delete().eq("id", itemId);
  await bumpRoomVersion(db, room.id, room.version);

  const refreshed = (await findActiveRoomByCode(room.code, db)) || {
    ...room,
    version: room.version + 1,
  };
  return loadRoomSnapshot(refreshed, actor, db);
}

export async function clearRoomQueue(
  room: RoomRow,
  actor: MemberRow,
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<Extract<RoomStateResponse, { status: "ok" }>> {
  if (actor.role !== "host") {
    throw new RoomStoreError(
      "forbidden",
      "Only the room host can clear the queue.",
    );
  }

  await db.from("videok_room_queue").delete().eq("room_id", room.id);
  await bumpRoomVersion(db, room.id, room.version);

  const refreshed = (await findActiveRoomByCode(room.code, db)) || {
    ...room,
    version: room.version + 1,
  };
  return loadRoomSnapshot(refreshed, actor, db);
}

export async function setRoomActiveMic(
  room: RoomRow,
  actor: MemberRow,
  action: "claim" | "release",
  db: SupabaseClient = getSupabaseAdmin(),
): Promise<Extract<RoomStateResponse, { status: "ok" }>> {
  let nextMemberId: number | null = null;
  let nextMicName: string | null = null;

  if (action === "claim") {
    if (actor.role === "guest") {
      nextMemberId = actor.id;
      nextMicName = actor.display_name;
    }
  } else {
    if (actor.role !== "host" && room.active_mic_member_id !== actor.id) {
      throw new RoomStoreError(
        "forbidden",
        "Only the host or active mic holder can unlink the mic.",
      );
    }
  }

  const { data, error } = await db
    .from("videok_rooms")
    .update({
      active_mic_member_id: nextMemberId,
      active_mic_name: nextMicName,
      version: room.version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", room.id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not update active microphone.");
  }

  return loadRoomSnapshot(data as RoomRow, actor, db);
}

export async function submitRemoteMicScore(
  room: RoomRow,
  actor: MemberRow,
  rawResult: unknown,
  db: SupabaseClient = getSupabaseAdmin(),
  isFinal = true,
): Promise<Extract<RoomStateResponse, { status: "ok" }>> {
  if (room.active_mic_member_id !== actor.id) {
    throw new RoomStoreError(
      "forbidden",
      "Only the linked mic device can submit a score.",
    );
  }

  const currentAttemptId = room.current_attempt_id ?? null;
  const rawAttemptId = sanitizeAttemptId(
    rawResult && typeof rawResult === "object"
      ? (rawResult as { attemptId?: unknown }).attemptId
      : null,
  );

  if (
    !room.current_track ||
    !currentAttemptId ||
    !rawAttemptId ||
    rawAttemptId !== currentAttemptId
  ) {
    return loadRoomSnapshot(room, actor, db);
  }

  const sanitized = sanitizeRemoteScoreResult(
    rawResult,
    currentAttemptId,
    room.current_track.videoId,
  );

  const updates: Record<string, unknown> = {
    pending_score_attempt_id: currentAttemptId,
    pending_score_result: sanitized,
    version: room.version + 1,
    updated_at: new Date().toISOString(),
  };

  if (isFinal && sanitized.scorable && sanitized.totalScore !== null) {
    updates.last_score = sanitized.totalScore;
    updates.last_score_title = room.current_track.title;
  }

  const { data, error } = await db
    .from("videok_rooms")
    .update(updates)
    .eq("id", room.id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not save score.");
  }

  return loadRoomSnapshot(data as RoomRow, actor, db);
}
