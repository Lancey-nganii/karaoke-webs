import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildClearRoomCookie,
  buildRoomCookie,
  generateInviteToken,
  generateMemberToken,
  generateRoomCode,
  getRoomCookieName,
  hashToken,
  parseCookieHeader,
  ROOM_CODE_RE,
  safeTokenEqual,
} from "@/lib/room-auth";
import type { RoomRow } from "@/lib/room-store";
import type { RoomMember, RoomSummary } from "@/lib/types";

const mockRoomRow: RoomRow = {
  id: 1,
  code: "ABCD2345",
  name: "Living Room",
  invite_token: "secret_invite_token_123456",
  is_locked: false,
  mic_mode: "manual",
  current_track: null,
  current_track_added_by_member_id: null,
  current_track_added_by_name: null,
  current_playback_state: "idle",
  last_score: null,
  last_score_title: null,
  active_mic_member_id: null,
  active_mic_name: null,
  current_attempt_id: null,
  pending_score_attempt_id: null,
  pending_score_result: null,
  version: 2,
  created_at: "2026-12-07T00:00:00.000Z",
  updated_at: "2026-12-07T00:00:00.000Z",
  expires_at: "2026-12-08T00:00:00.000Z",
};

const hostMember = {
  id: 10,
  room_id: 1,
  display_name: "Host",
  role: "host" as const,
  token_hash: "host_hash",
  revoked_at: null,
  joined_at: "2026-12-07T00:00:00.000Z",
  last_seen_at: "2026-12-07T00:00:00.000Z",
};

const guestMember = {
  id: 20,
  room_id: 1,
  display_name: "Alex",
  role: "guest" as const,
  token_hash: "guest_hash",
  revoked_at: null,
  joined_at: "2026-12-07T00:00:00.000Z",
  last_seen_at: "2026-12-07T00:00:00.000Z",
};

const mockStore = {
  isRoomsConfigured: vi.fn(() => true),
  createRoom: vi.fn(),
  findActiveRoomByCode: vi.fn(async () => mockRoomRow),
  authenticateRoomMember: vi.fn(),
  loadRoomSnapshot: vi.fn(),
  joinRoomWithInvite: vi.fn(),
  updateRoomHost: vi.fn(),
  deleteRoom: vi.fn(),
  revokeMember: vi.fn(),
  addTrackToRoomQueue: vi.fn(),
  mutateRoomQueueItem: vi.fn(),
  removeRoomQueueItem: vi.fn(),
  clearRoomQueue: vi.fn(),
  setRoomActiveMic: vi.fn(),
  submitRemoteMicScore: vi.fn(),
};

vi.mock("@/lib/supabase-server", () => ({
  isRoomsConfigured: () => mockStore.isRoomsConfigured(),
  RoomConfigError: class extends Error {},
  getSupabaseAdmin: vi.fn(),
}));

vi.mock("@/lib/room-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/room-store")>();
  return {
    ...actual,
    createRoom: (...args: unknown[]) =>
      mockStore.createRoom(...(args as [])),
    findActiveRoomByCode: (...args: unknown[]) =>
      mockStore.findActiveRoomByCode(...(args as [])),
    authenticateRoomMember: (...args: unknown[]) =>
      mockStore.authenticateRoomMember(...(args as [])),
    loadRoomSnapshot: (...args: unknown[]) =>
      mockStore.loadRoomSnapshot(...(args as [])),
    joinRoomWithInvite: (...args: unknown[]) =>
      mockStore.joinRoomWithInvite(...(args as [])),
    updateRoomHost: (...args: unknown[]) =>
      mockStore.updateRoomHost(...(args as [])),
    deleteRoom: (...args: unknown[]) => mockStore.deleteRoom(...(args as [])),
    revokeMember: (...args: unknown[]) =>
      mockStore.revokeMember(...(args as [])),
    addTrackToRoomQueue: (...args: unknown[]) =>
      mockStore.addTrackToRoomQueue(...(args as [])),
    mutateRoomQueueItem: (...args: unknown[]) =>
      mockStore.mutateRoomQueueItem(...(args as [])),
    removeRoomQueueItem: (...args: unknown[]) =>
      mockStore.removeRoomQueueItem(...(args as [])),
    clearRoomQueue: (...args: unknown[]) =>
      mockStore.clearRoomQueue(...(args as [])),
    setRoomActiveMic: (...args: unknown[]) =>
      mockStore.setRoomActiveMic(...(args as [])),
    submitRemoteMicScore: (...args: unknown[]) =>
      mockStore.submitRemoteMicScore(...(args as [])),
  };
});

const mockVerify = vi.fn();
vi.mock("@/lib/youtube-api", () => ({
  verifyYouTubeVideoById: (...args: unknown[]) => mockVerify(...(args as [])),
  YouTubeApiError: class extends Error {
    code: string;
    constructor(code: string, msg: string) {
      super(msg);
      this.code = code;
    }
  },
}));

import { POST as roomsPost } from "@/app/api/rooms/route";
import {
  GET as roomGet,
  PATCH as roomPatch,
  PUT as roomPut,
} from "@/app/api/rooms/[code]/route";
import { POST as joinPost } from "@/app/api/rooms/[code]/join/route";
import { POST as micPost, PUT as micPut } from "@/app/api/rooms/[code]/mic/route";
import { POST as queuePost } from "@/app/api/rooms/[code]/queue/route";
import { DELETE as queueItemDelete } from "@/app/api/rooms/[code]/queue/[itemId]/route";

describe("room-auth helpers", () => {
  it("generates valid room codes, distinct tokens, hashes, and safe comparison", () => {
    const code = generateRoomCode(8);
    expect(ROOM_CODE_RE.test(code)).toBe(true);

    const t1 = generateInviteToken();
    const t2 = generateMemberToken();
    expect(t1.length).toBeGreaterThanOrEqual(24);
    expect(t2.length).toBeGreaterThanOrEqual(32);
    expect(hashToken(t1)).not.toBe(t1);
    expect(hashToken(t1)).toBe(hashToken(t1));

    expect(safeTokenEqual(t1, t1)).toBe(true);
    expect(safeTokenEqual(t1, `${t1}x`)).toBe(false);
    expect(safeTokenEqual("", t1)).toBe(false);
  });

  it("serializes and parses room cookies cleanly", () => {
    const cookieHeader = buildRoomCookie("ABCD2345", "tok_123", true);
    expect(cookieHeader).toContain("HttpOnly");
    expect(cookieHeader).toContain("SameSite=Lax");
    expect(cookieHeader).toContain("Secure");

    const parsed = parseCookieHeader(
      `other=1; ${getRoomCookieName("ABCD2345")}=tok_123`,
      getRoomCookieName("ABCD2345"),
    );
    expect(parsed).toBe("tok_123");

    expect(buildClearRoomCookie("ABCD2345", false)).toContain("Max-Age=0");
  });
});

describe("Private room API authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.isRoomsConfigured.mockReturnValue(true);
    mockStore.findActiveRoomByCode.mockResolvedValue(mockRoomRow);
    mockStore.authenticateRoomMember.mockResolvedValue({ status: "none" });
  });

  it("denies unauthenticated GET without a valid invite token", async () => {
    const res = await roomGet(
      new Request("http://localhost/api/rooms/ABCD2345"),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    const data = await res.json();
    expect(res.status).toBe(403);
    expect(data.status).toBe("invite_required");
    expect(data.queue).toBeUndefined();
  });

  it("returns only roomName and isLocked on valid pre-join invite check", async () => {
    const res = await roomGet(
      new Request(
        "http://localhost/api/rooms/ABCD2345?invite=secret_invite_token_123456",
      ),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data).toEqual({
      status: "invite_valid",
      roomName: "Living Room",
      isLocked: false,
    });
  });

  it("returns 403 removed for revoked members", async () => {
    mockStore.authenticateRoomMember.mockResolvedValue({ status: "revoked" });
    const res = await roomGet(
      new Request("http://localhost/api/rooms/ABCD2345", {
        headers: { cookie: `${getRoomCookieName("ABCD2345")}=old_tok` },
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    const data = await res.json();
    expect(res.status).toBe(403);
    expect(data.status).toBe("removed");
  });

  it("sets HttpOnly cookie when joining with a valid invite and rejects locked rooms", async () => {
    const snapshot = {
      status: "ok" as const,
      room: {
        code: "ABCD2345",
        name: "Living Room",
        isLocked: false,
        micMode: "manual",
        currentTrack: null,
        currentTrackAddedByMemberId: null,
        currentTrackAddedByName: null,
        currentPlaybackState: "idle" as const,
        lastScore: null,
        lastScoreTitle: null,
        activeMicMemberId: null,
        activeMicName: null,
        currentAttemptId: null,
        pendingScoreAttemptId: null,
        pendingScoreResult: null,
        version: 3,
        expiresAt: mockRoomRow.expires_at,
      } satisfies RoomSummary,
      me: {
        id: 20,
        displayName: "Alex",
        role: "guest",
        joinedAt: guestMember.joined_at,
      } satisfies RoomMember,
      members: [],
      queue: [],
    };
    mockStore.joinRoomWithInvite.mockResolvedValueOnce({
      member: guestMember,
      rawMemberToken: "guest_raw_token",
      snapshot,
    });

    const okRes = await joinPost(
      new Request("http://localhost/api/rooms/ABCD2345/join", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.1.1.1",
        },
        body: JSON.stringify({
          invite: "secret_invite_token_123456",
          displayName: "Alex",
        }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Set-Cookie")).toContain("HttpOnly");
    const okData = await okRes.json();
    expect(okData.inviteToken).toBeUndefined();

    const { RoomStoreError } = await import("@/lib/room-store");
    mockStore.joinRoomWithInvite.mockRejectedValueOnce(
      new RoomStoreError("locked", "Room is locked."),
    );
    const lockedRes = await joinPost(
      new Request("http://localhost/api/rooms/ABCD2345/join", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.1.1.2",
        },
        body: JSON.stringify({
          invite: "secret_invite_token_123456",
          displayName: "Bob",
        }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(lockedRes.status).toBe(403);
  });

  it("forbids guests from host PATCH and from deleting another user's queued song", async () => {
    const { RoomStoreError } = await import("@/lib/room-store");
    mockStore.authenticateRoomMember.mockResolvedValue({
      status: "active",
      member: guestMember,
    });
    mockStore.updateRoomHost.mockRejectedValueOnce(
      new RoomStoreError("forbidden", "Only the room host can update room settings."),
    );

    const patchRes = await roomPatch(
      new Request("http://localhost/api/rooms/ABCD2345", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=guest_tok`,
        },
        body: JSON.stringify({ isLocked: true }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(patchRes.status).toBe(403);

    mockStore.removeRoomQueueItem.mockRejectedValueOnce(
      new RoomStoreError("forbidden", "You can only remove songs that you added."),
    );
    const delRes = await queueItemDelete(
      new Request("http://localhost/api/rooms/ABCD2345/queue/99", {
        method: "DELETE",
        headers: { cookie: `${getRoomCookieName("ABCD2345")}=guest_tok` },
      }),
      { params: Promise.resolve({ code: "ABCD2345", itemId: "99" }) },
    );
    expect(delRes.status).toBe(403);
  });

  it("blocks non-karaoke videos from being added to a room queue", async () => {
    mockStore.authenticateRoomMember.mockResolvedValue({
      status: "active",
      member: hostMember,
    });
    mockVerify.mockResolvedValueOnce({
      allowed: false,
      reason: "blocked_keyword",
      message: "Only karaoke videos can be added here.",
    });

    const res = await queuePost(
      new Request("http://localhost/api/rooms/ABCD2345/queue", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=host_tok`,
        },
        body: JSON.stringify({ videoId: "dQw4w9WgXcQ" }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    const data = await res.json();
    expect(res.status).toBe(422);
    expect(data.allowed).toBe(false);
    expect(mockStore.addTrackToRoomQueue).not.toHaveBeenCalled();
  });

  it("lets a guest claim/unlink the room mic and lets host unlink back to host device", async () => {
    mockStore.authenticateRoomMember.mockResolvedValue({
      status: "active",
      member: guestMember,
    });
    const claimedSnapshot = {
      status: "ok" as const,
      room: {
        code: "ABCD2345",
        name: "Living Room",
        isLocked: false,
        micMode: "manual",
        currentTrack: null,
        currentTrackAddedByMemberId: null,
        currentTrackAddedByName: null,
        currentPlaybackState: "idle" as const,
        lastScore: null,
        lastScoreTitle: null,
        activeMicMemberId: 20,
        activeMicName: "Alex",
        currentAttemptId: null,
        pendingScoreAttemptId: null,
        pendingScoreResult: null,
        version: 4,
        expiresAt: mockRoomRow.expires_at,
      } satisfies RoomSummary,
      me: {
        id: 20,
        displayName: "Alex",
        role: "guest" as const,
        joinedAt: guestMember.joined_at,
      },
      members: [],
      queue: [],
    };
    mockStore.setRoomActiveMic.mockResolvedValueOnce(claimedSnapshot);

    const claimRes = await micPost(
      new Request("http://localhost/api/rooms/ABCD2345/mic", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=guest_tok`,
        },
        body: JSON.stringify({ action: "claim" }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(claimRes.status).toBe(200);
    expect((await claimRes.json()).room.activeMicMemberId).toBe(20);
    expect(mockStore.setRoomActiveMic).toHaveBeenCalledWith(
      mockRoomRow,
      guestMember,
      "claim",
    );

    mockStore.authenticateRoomMember.mockResolvedValue({
      status: "active",
      member: hostMember,
    });
    const releasedSnapshot = {
      ...claimedSnapshot,
      room: {
        ...claimedSnapshot.room,
        activeMicMemberId: null,
        activeMicName: null,
        version: 5,
      },
      me: {
        id: 10,
        displayName: "Host",
        role: "host" as const,
        joinedAt: hostMember.joined_at,
      },
    };
    mockStore.setRoomActiveMic.mockResolvedValueOnce(releasedSnapshot);

    const releaseRes = await micPost(
      new Request("http://localhost/api/rooms/ABCD2345/mic", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=host_tok`,
        },
        body: JSON.stringify({ action: "release" }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(releaseRes.status).toBe(200);
    expect((await releaseRes.json()).room.activeMicMemberId).toBeNull();

    const badRes = await micPost(
      new Request("http://localhost/api/rooms/ABCD2345/mic", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=host_tok`,
        },
        body: JSON.stringify({ action: "invalid" }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(badRes.status).toBe(400);
  });

  it("validates and authorizes remote phone score submission", async () => {
    const { RoomStoreError } = await import("@/lib/room-store");
    mockStore.authenticateRoomMember.mockResolvedValue({
      status: "active",
      member: guestMember,
    });

    const badPayloadRes = await micPut(
      new Request("http://localhost/api/rooms/ABCD2345/mic", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=guest_tok`,
        },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(badPayloadRes.status).toBe(400);

    mockStore.submitRemoteMicScore.mockRejectedValueOnce(
      new RoomStoreError("forbidden", "Only the linked mic device can submit a score."),
    );
    const forbiddenRes = await micPut(
      new Request("http://localhost/api/rooms/ABCD2345/mic", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=guest_tok`,
        },
        body: JSON.stringify({
          result: { attemptId: "att_1", videoId: "dQw4w9WgXcQ", scorable: true, totalScore: 88 },
        }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(forbiddenRes.status).toBe(403);

    mockStore.submitRemoteMicScore.mockResolvedValueOnce({
      status: "ok",
      room: {
        code: "ABCD2345",
        name: "Living Room",
        isLocked: false,
        micMode: "manual",
        currentTrack: null,
        currentTrackAddedByMemberId: null,
        currentTrackAddedByName: null,
        currentPlaybackState: "ended",
        lastScore: 88,
        lastScoreTitle: "Sample",
        activeMicMemberId: 20,
        activeMicName: "Alex",
        currentAttemptId: "att_1",
        pendingScoreAttemptId: "att_1",
        pendingScoreResult: {
          attemptId: "att_1",
          videoId: "dQw4w9WgXcQ",
          scorable: true,
          totalScore: 88,
          steadinessScore: 90,
          clarityScore: 85,
          voicedDurationSec: 40,
          phraseCount: 8,
          segmentCount: 12,
          clippedRatio: 0,
          message: "Completed take",
          explanation: "",
        },
        version: 6,
        expiresAt: mockRoomRow.expires_at,
      },
      me: {
        id: 20,
        displayName: "Alex",
        role: "guest",
        joinedAt: guestMember.joined_at,
      },
      members: [],
      queue: [],
    });

    const okRes = await micPut(
      new Request("http://localhost/api/rooms/ABCD2345/mic", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=guest_tok`,
        },
        body: JSON.stringify({
          result: { attemptId: "att_1", videoId: "dQw4w9WgXcQ", scorable: true, totalScore: 88 },
        }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(okRes.status).toBe(200);
    expect((await okRes.json()).room.pendingScoreResult.totalScore).toBe(88);

    const badRoomPutRes = await roomPut(
      new Request("http://localhost/api/rooms/ABCD2345", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=guest_tok`,
        },
        body: JSON.stringify({ result: null }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(badRoomPutRes.status).toBe(400);

    mockStore.submitRemoteMicScore.mockResolvedValueOnce({
      status: "ok",
      room: {
        code: "ABCD2345",
        name: "Living Room",
        isLocked: false,
        micMode: "manual",
        currentTrack: null,
        currentTrackAddedByMemberId: null,
        currentTrackAddedByName: null,
        currentPlaybackState: "ended",
        lastScore: 88,
        lastScoreTitle: "Sample",
        activeMicMemberId: 20,
        activeMicName: "Alex",
        currentAttemptId: "att_1",
        pendingScoreAttemptId: "att_1",
        pendingScoreResult: {
          attemptId: "att_1",
          videoId: "dQw4w9WgXcQ",
          scorable: true,
          totalScore: 88,
          steadinessScore: 90,
          clarityScore: 85,
          voicedDurationSec: 40,
          phraseCount: 8,
          segmentCount: 12,
          clippedRatio: 0,
          message: "Completed take",
          explanation: "",
        },
        version: 7,
        expiresAt: mockRoomRow.expires_at,
      },
      me: {
        id: 20,
        displayName: "Alex",
        role: "guest",
        joinedAt: guestMember.joined_at,
      },
      members: [],
      queue: [],
    });

    const okRoomPutRes = await roomPut(
      new Request("http://localhost/api/rooms/ABCD2345", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=guest_tok`,
        },
        body: JSON.stringify({
          result: { attemptId: "att_1", videoId: "dQw4w9WgXcQ", scorable: true, totalScore: 88 },
        }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(okRoomPutRes.status).toBe(200);
    expect((await okRoomPutRes.json()).room.pendingScoreResult.totalScore).toBe(88);
    expect(mockStore.submitRemoteMicScore).toHaveBeenLastCalledWith(
      mockRoomRow,
      guestMember,
      { attemptId: "att_1", videoId: "dQw4w9WgXcQ", scorable: true, totalScore: 88 },
      undefined,
      true,
    );

    mockStore.submitRemoteMicScore.mockResolvedValueOnce({
      status: "ok",
      room: {
        code: "ABCD2345",
        name: "Living Room",
        isLocked: false,
        micMode: "manual",
        currentTrack: null,
        currentTrackAddedByMemberId: null,
        currentTrackAddedByName: null,
        currentPlaybackState: "playing",
        lastScore: null,
        lastScoreTitle: null,
        activeMicMemberId: 20,
        activeMicName: "Alex",
        currentAttemptId: "att_1",
        pendingScoreAttemptId: "att_1",
        pendingScoreResult: {
          attemptId: "att_1",
          videoId: "dQw4w9WgXcQ",
          scorable: true,
          totalScore: 86,
          steadinessScore: 88,
          clarityScore: 83,
          voicedDurationSec: 25,
          phraseCount: 5,
          segmentCount: 8,
          clippedRatio: 0,
          message: "Completed take",
          explanation: "",
        },
        version: 8,
        expiresAt: mockRoomRow.expires_at,
      },
      me: {
        id: 20,
        displayName: "Alex",
        role: "guest",
        joinedAt: guestMember.joined_at,
      },
      members: [],
      queue: [],
    });

    const checkpointPutRes = await roomPut(
      new Request("http://localhost/api/rooms/ABCD2345", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=guest_tok`,
        },
        body: JSON.stringify({
          result: { attemptId: "att_1", videoId: "dQw4w9WgXcQ", scorable: true, totalScore: 86 },
          isFinal: false,
        }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(checkpointPutRes.status).toBe(200);
    expect((await checkpointPutRes.json()).room.lastScore).toBeNull();
    expect(mockStore.submitRemoteMicScore).toHaveBeenLastCalledWith(
      mockRoomRow,
      guestMember,
      { attemptId: "att_1", videoId: "dQw4w9WgXcQ", scorable: true, totalScore: 86 },
      undefined,
      false,
    );
  });

  it("forwards micMode on POST /api/rooms and host PATCH /api/rooms/[code]", async () => {
    mockStore.createRoom.mockResolvedValueOnce({
      room: { ...mockRoomRow, mic_mode: "automatic" },
      host: hostMember,
      rawMemberToken: "host_raw_tok",
      snapshot: {
        status: "ok",
        room: {
          code: "ABCD2345",
          name: "Living Room",
          isLocked: false,
          micMode: "automatic",
          currentTrack: null,
          currentTrackAddedByMemberId: null,
          currentTrackAddedByName: null,
          currentPlaybackState: "idle",
          lastScore: null,
          lastScoreTitle: null,
          activeMicMemberId: null,
          activeMicName: null,
          currentAttemptId: null,
          pendingScoreAttemptId: null,
          pendingScoreResult: null,
          version: 1,
          expiresAt: mockRoomRow.expires_at,
        },
        inviteToken: mockRoomRow.invite_token,
        me: {
          id: 10,
          displayName: "Host",
          role: "host",
          joinedAt: hostMember.joined_at,
        },
        members: [],
        queue: [],
      },
    });

    const createRes = await roomsPost(
      new Request("http://localhost/api/rooms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.2.2.2",
        },
        body: JSON.stringify({
          roomName: "Living Room",
          hostName: "Host",
          micMode: "automatic",
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    expect((await createRes.json()).room.micMode).toBe("automatic");
    expect(mockStore.createRoom).toHaveBeenCalledWith({
      roomName: "Living Room",
      hostName: "Host",
      micMode: "automatic",
    });

    mockStore.authenticateRoomMember.mockResolvedValue({
      status: "active",
      member: hostMember,
    });
    mockStore.updateRoomHost.mockResolvedValueOnce({
      status: "ok",
      room: {
        code: "ABCD2345",
        name: "Living Room",
        isLocked: false,
        micMode: "automatic",
        currentTrack: null,
        currentTrackAddedByMemberId: null,
        currentTrackAddedByName: null,
        currentPlaybackState: "idle",
        lastScore: null,
        lastScoreTitle: null,
        activeMicMemberId: null,
        activeMicName: null,
        currentAttemptId: null,
        pendingScoreAttemptId: null,
        pendingScoreResult: null,
        version: 3,
        expiresAt: mockRoomRow.expires_at,
      },
      inviteToken: mockRoomRow.invite_token,
      me: {
        id: 10,
        displayName: "Host",
        role: "host",
        joinedAt: hostMember.joined_at,
      },
      members: [],
      queue: [],
    });

    const patchRes = await roomPatch(
      new Request("http://localhost/api/rooms/ABCD2345", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          cookie: `${getRoomCookieName("ABCD2345")}=host_tok`,
        },
        body: JSON.stringify({ micMode: "automatic" }),
      }),
      { params: Promise.resolve({ code: "ABCD2345" }) },
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).room.micMode).toBe("automatic");
    expect(mockStore.updateRoomHost).toHaveBeenCalledWith(
      mockRoomRow,
      hostMember,
      { micMode: "automatic" },
    );
  });

  it("tracks song picker attribution and passes mic automatically in automatic mode only", async () => {
    const { mutateRoomQueueItem: realMutateRoomQueueItem } =
      await vi.importActual<typeof import("@/lib/room-store")>(
        "@/lib/room-store",
      );

    const makeQueueRow = (
      id: number,
      memberId: number | null,
      addedByName: string,
    ) => ({
      id,
      room_id: 1,
      video_id: "dQw4w9WgXcQ",
      title: "Sample Karaoke",
      artist: "Sample Artist",
      channel_id: "ch_1",
      channel_title: "Karaoke Channel",
      duration_sec: 180,
      thumbnail_url: "",
      trusted_channel: true,
      added_by_member_id: memberId,
      added_by_name: addedByName,
      position: 1,
      created_at: "2026-12-08T00:00:00.000Z",
    });

    const createStubDb = (
      baseRoom: RoomRow,
      queueRows: ReturnType<typeof makeQueueRow>[],
      pickerRow: { id: number; display_name: string; role: "host" | "guest" } | null,
    ) => {
      const capturedUpdates: Array<Record<string, unknown>> = [];
      const db = {
        from(table: string) {
          if (table === "videok_room_queue") {
            return {
              select: () => ({
                eq: () => ({
                  order: () => ({
                    order: async () => ({ data: queueRows, error: null }),
                  }),
                }),
              }),
              delete: () => ({
                eq: async () => ({ error: null }),
              }),
            };
          }
          if (table === "videok_room_members") {
            const chain = {
              eq: () => chain,
              is: () => chain,
              order: async () => ({ data: [hostMember, guestMember], error: null }),
              maybeSingle: async () => ({ data: pickerRow, error: null }),
            };
            return { select: () => chain };
          }
          if (table === "videok_rooms") {
            return {
              update: (payload: Record<string, unknown>) => {
                capturedUpdates.push(payload);
                return {
                  eq: () => ({
                    select: () => ({
                      single: async () => ({
                        data: { ...baseRoom, ...payload },
                        error: null,
                      }),
                    }),
                  }),
                };
              },
            };
          }
          throw new Error(`Unexpected table ${table}`);
        },
      };
      return {
        db: db as unknown as Parameters<typeof realMutateRoomQueueItem>[4],
        capturedUpdates,
      };
    };

    // 1) Automatic mode + guest-picked track -> passes active mic to Alex & sets picker
    const autoGuest = createStubDb(
      { ...mockRoomRow, mic_mode: "automatic" },
      [makeQueueRow(101, 20, "Alex")],
      { id: 20, display_name: "Alex", role: "guest" },
    );
    const autoGuestSnap = await realMutateRoomQueueItem(
      { ...mockRoomRow, mic_mode: "automatic" },
      101,
      "play_now",
      hostMember,
      autoGuest.db,
      "att_auto_guest",
    );
    expect(autoGuestSnap.room.activeMicMemberId).toBe(20);
    expect(autoGuestSnap.room.activeMicName).toBe("Alex");
    expect(autoGuestSnap.room.currentTrackAddedByMemberId).toBe(20);
    expect(autoGuestSnap.room.currentTrackAddedByName).toBe("Alex");

    // 2) Automatic mode + host-picked track -> returns mic to host device (null)
    const autoHost = createStubDb(
      {
        ...mockRoomRow,
        mic_mode: "automatic",
        active_mic_member_id: 20,
        active_mic_name: "Alex",
      },
      [makeQueueRow(102, 10, "Host")],
      { id: 10, display_name: "Host", role: "host" },
    );
    const autoHostSnap = await realMutateRoomQueueItem(
      {
        ...mockRoomRow,
        mic_mode: "automatic",
        active_mic_member_id: 20,
        active_mic_name: "Alex",
      },
      102,
      "play_now",
      hostMember,
      autoHost.db,
      "att_auto_host",
    );
    expect(autoHostSnap.room.activeMicMemberId).toBeNull();
    expect(autoHostSnap.room.activeMicName).toBeNull();
    expect(autoHostSnap.room.currentTrackAddedByMemberId).toBe(10);
    expect(autoHostSnap.room.currentTrackAddedByName).toBe("Host");

    // 3) Manual mode + guest-picked track -> sets picker, keeps current active mic untouched
    const manualGuest = createStubDb(
      { ...mockRoomRow, mic_mode: "manual" },
      [makeQueueRow(103, 20, "Alex")],
      { id: 20, display_name: "Alex", role: "guest" },
    );
    const manualGuestSnap = await realMutateRoomQueueItem(
      { ...mockRoomRow, mic_mode: "manual" },
      103,
      "play_now",
      hostMember,
      manualGuest.db,
      "att_manual_guest",
    );
    expect(manualGuestSnap.room.currentTrackAddedByName).toBe("Alex");
    expect(manualGuest.capturedUpdates[0]).not.toHaveProperty("active_mic_member_id");
  });
});
