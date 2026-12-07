import { NextResponse } from "next/server";
import { buildClearRoomCookie } from "@/lib/room-auth";
import {
  isSecureRequest,
  mapRoomErrorResponse,
  NO_STORE_HEADERS,
  requireActiveRoomAndMember,
} from "@/lib/room-http";
import { revokeMember } from "@/lib/room-store";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  const { code } = await context.params;
  const gate = await requireActiveRoomAndMember(request, code);
  if (!gate.ok) {
    return gate.response;
  }

  try {
    await revokeMember(gate.room, gate.member.id, gate.member);
    const response = NextResponse.json(
      { status: "left", message: "You left the room." },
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
