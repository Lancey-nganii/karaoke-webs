import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  buildRoomCookie,
  normalizeRoomCode,
  ROOM_CODE_RE,
} from "@/lib/room-auth";
import {
  isSecureRequest,
  mapRoomErrorResponse,
  NO_STORE_HEADERS,
} from "@/lib/room-http";
import { findActiveRoomByCode, joinRoomWithInvite } from "@/lib/room-store";
import { isRoomsConfigured } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

const JOIN_LIMIT = 20;
const JOIN_WINDOW_MS = 10 * 60 * 1000;

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  if (!isRoomsConfigured()) {
    return NextResponse.json(
      { status: "unconfigured", message: "Private rooms are unavailable right now." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);
  if (!ROOM_CODE_RE.test(code)) {
    return NextResponse.json(
      { status: "not_found", message: "This room wasn't found or has ended." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const ip = getClientIp(request.headers);
  const rate = checkRateLimit(`room-join:${ip}`, JOIN_LIMIT, JOIN_WINDOW_MS);
  if (!rate.allowed) {
    return NextResponse.json(
      { status: "error", message: "Too many join attempts. Please wait a bit." },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rate.retryAfterSec),
        },
      },
    );
  }

  let body: { invite?: unknown; displayName?: unknown } = {};
  try {
    body = (await request.json()) as { invite?: unknown; displayName?: unknown };
  } catch {
    body = {};
  }

  const invite = typeof body.invite === "string" ? body.invite : "";
  if (!invite.trim()) {
    return NextResponse.json(
      {
        status: "invite_required",
        message: "You need an invite link from the host to enter this room.",
      },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const room = await findActiveRoomByCode(code);
  if (!room) {
    return NextResponse.json(
      { status: "not_found", message: "This room wasn't found or has ended." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const { rawMemberToken, snapshot } = await joinRoomWithInvite(
      room,
      invite,
      body.displayName,
    );
    const response = NextResponse.json(snapshot, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
    response.headers.append(
      "Set-Cookie",
      buildRoomCookie(room.code, rawMemberToken, isSecureRequest(request)),
    );
    return response;
  } catch (error) {
    return mapRoomErrorResponse(error);
  }
}
