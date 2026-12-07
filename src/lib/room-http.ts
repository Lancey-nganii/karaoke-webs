import { NextResponse } from "next/server";
import {
  getRoomCookieName,
  isSecureRequest,
  normalizeRoomCode,
  parseCookieHeader,
  ROOM_CODE_RE,
} from "./room-auth";
import {
  authenticateRoomMember,
  findActiveRoomByCode,
  RoomStoreError,
  type MemberRow,
  type RoomRow,
} from "./room-store";
import { isRoomsConfigured, RoomConfigError } from "./supabase-server";

export const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export function getRawMemberToken(request: Request, code: string): string | null {
  return parseCookieHeader(
    request.headers.get("cookie"),
    getRoomCookieName(code),
  );
}

export async function requireActiveRoomAndMember(
  request: Request,
  rawCode: string,
): Promise<
  | { ok: true; room: RoomRow; member: MemberRow }
  | { ok: false; response: NextResponse }
> {
  if (!isRoomsConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          status: "unconfigured",
          message: "Private rooms are unavailable right now.",
        },
        { status: 503, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const code = normalizeRoomCode(rawCode);
  if (!ROOM_CODE_RE.test(code)) {
    return {
      ok: false,
      response: NextResponse.json(
        { status: "not_found", message: "This room wasn't found or has ended." },
        { status: 404, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const room = await findActiveRoomByCode(code);
  if (!room) {
    return {
      ok: false,
      response: NextResponse.json(
        { status: "not_found", message: "This room wasn't found or has ended." },
        { status: 404, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const rawToken = getRawMemberToken(request, code);
  const auth = await authenticateRoomMember(room.id, rawToken);
  if (auth.status === "revoked") {
    return {
      ok: false,
      response: NextResponse.json(
        {
          status: "removed",
          message: "You were removed from this room by the host.",
        },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  if (auth.status === "none") {
    return {
      ok: false,
      response: NextResponse.json(
        {
          status: "invite_required",
          message: "You need an invite link from the host to enter this room.",
        },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  return { ok: true, room, member: auth.member };
}

export function mapRoomErrorResponse(error: unknown): NextResponse {
  if (error instanceof RoomConfigError) {
    return NextResponse.json(
      { status: "unconfigured", message: "Private rooms are unavailable right now." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
  if (error instanceof RoomStoreError) {
    const statusMap: Record<RoomStoreError["code"], number> = {
      not_found: 404,
      forbidden: 403,
      locked: 403,
      limit_reached: 409,
      bad_request: 400,
      conflict: 409,
    };
    return NextResponse.json(
      { status: "error", message: error.message },
      { status: statusMap[error.code], headers: NO_STORE_HEADERS },
    );
  }
  return NextResponse.json(
    { status: "error", message: "Something went wrong. Please try again." },
    { status: 500, headers: NO_STORE_HEADERS },
  );
}

export { isSecureRequest };
