import { NextResponse } from "next/server";
import {
  buildClearRoomCookie,
  normalizeRoomCode,
  ROOM_CODE_RE,
  safeTokenEqual,
} from "@/lib/room-auth";
import {
  getRawMemberToken,
  isSecureRequest,
  mapRoomErrorResponse,
  NO_STORE_HEADERS,
  requireActiveRoomAndMember,
} from "@/lib/room-http";
import {
  authenticateRoomMember,
  deleteRoom,
  findActiveRoomByCode,
  loadRoomSnapshot,
  submitRemoteMicScore,
  updateRoomHost,
} from "@/lib/room-store";
import { isRoomsConfigured } from "@/lib/supabase-server";
import type { KaraokeTrack, RoomMicMode, RoomPlaybackState } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  const { code: rawCode } = await context.params;
  if (!isRoomsConfigured()) {
    return NextResponse.json(
      { status: "unconfigured", message: "Private rooms are unavailable right now." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const code = normalizeRoomCode(rawCode);
  if (!ROOM_CODE_RE.test(code)) {
    return NextResponse.json(
      { status: "not_found", message: "This room wasn't found or has ended." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const room = await findActiveRoomByCode(code);
  if (!room) {
    return NextResponse.json(
      { status: "not_found", message: "This room wasn't found or has ended." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const rawToken = getRawMemberToken(request, code);
  const auth = await authenticateRoomMember(room.id, rawToken);

  if (auth.status === "revoked") {
    return NextResponse.json(
      { status: "removed", message: "You were removed from this room by the host." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const { searchParams } = new URL(request.url);

  if (auth.status === "active") {
    const sinceParam = searchParams.get("since");
    if (sinceParam !== null) {
      const since = Number.parseInt(sinceParam, 10);
      if (!Number.isNaN(since) && since === room.version) {
        return NextResponse.json(
          { status: "unchanged", version: room.version },
          { status: 200, headers: NO_STORE_HEADERS },
        );
      }
    }

    try {
      const snapshot = await loadRoomSnapshot(room, auth.member);
      return NextResponse.json(snapshot, {
        status: 200,
        headers: NO_STORE_HEADERS,
      });
    } catch (error) {
      return mapRoomErrorResponse(error);
    }
  }

  // Unauthenticated pre-join check: only validate the invite token without leaking queue/members.
  const invite = (searchParams.get("invite") || "").trim();
  if (invite && safeTokenEqual(invite, room.invite_token)) {
    return NextResponse.json(
      {
        status: "invite_valid",
        roomName: room.name,
        isLocked: room.is_locked,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      status: "invite_required",
      message: "You need an invite link from the host to enter this room.",
    },
    { status: 403, headers: NO_STORE_HEADERS },
  );
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  const { code } = await context.params;
  const gate = await requireActiveRoomAndMember(request, code);
  if (!gate.ok) {
    return gate.response;
  }

  let body: {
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
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { status: "error", message: "Invalid update payload." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const snapshot = await updateRoomHost(gate.room, gate.member, body);
    return NextResponse.json(snapshot, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    return mapRoomErrorResponse(error);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  const { code } = await context.params;
  const gate = await requireActiveRoomAndMember(request, code);
  if (!gate.ok) {
    return gate.response;
  }

  let body: { result?: unknown; isFinal?: unknown } = {};
  try {
    body = (await request.json()) as { result?: unknown; isFinal?: unknown };
  } catch {
    body = {};
  }

  if (
    !body.result ||
    typeof body.result !== "object" ||
    Array.isArray(body.result)
  ) {
    return NextResponse.json(
      { status: "error", message: "Invalid score payload." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const isFinal = body.isFinal !== false;

  try {
    const snapshot = await submitRemoteMicScore(
      gate.room,
      gate.member,
      body.result,
      undefined,
      isFinal,
    );
    return NextResponse.json(snapshot, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    return mapRoomErrorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  const { code } = await context.params;
  const gate = await requireActiveRoomAndMember(request, code);
  if (!gate.ok) {
    return gate.response;
  }

  try {
    await deleteRoom(gate.room.id, gate.member);
    const response = NextResponse.json(
      { status: "ended", message: "Room ended." },
      { status: 200, headers: NO_STORE_HEADERS },
    );
    response.headers.append(
      "Set-Cookie",
      buildClearRoomCookie(gate.room.code, isSecureRequest(request)),
    );
    return response;
  } catch (error) {
    return mapRoomErrorResponse(error);
  }
}
