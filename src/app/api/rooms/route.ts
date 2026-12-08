import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { buildRoomCookie } from "@/lib/room-auth";
import {
  isSecureRequest,
  mapRoomErrorResponse,
  NO_STORE_HEADERS,
} from "@/lib/room-http";
import { createRoom } from "@/lib/room-store";
import { isRoomsConfigured } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

const CREATE_ROOM_LIMIT = 10;
const CREATE_ROOM_WINDOW_MS = 60 * 60 * 1000;

export async function POST(request: Request): Promise<NextResponse> {
  if (!isRoomsConfigured()) {
    return NextResponse.json(
      { status: "unconfigured", message: "Private rooms are unavailable right now." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const ip = getClientIp(request.headers);
  const rate = checkRateLimit(
    `room-create:${ip}`,
    CREATE_ROOM_LIMIT,
    CREATE_ROOM_WINDOW_MS,
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        status: "error",
        message: "Too many rooms created recently. Please wait a bit.",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rate.retryAfterSec),
        },
      },
    );
  }

  let body: { roomName?: unknown; hostName?: unknown; micMode?: unknown } = {};
  try {
    body = (await request.json()) as {
      roomName?: unknown;
      hostName?: unknown;
      micMode?: unknown;
    };
  } catch {
    body = {};
  }

  try {
    const { room, rawMemberToken, snapshot } = await createRoom(body);
    const response = NextResponse.json(snapshot, {
      status: 201,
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
