import { NextResponse } from "next/server";
import {
  mapRoomErrorResponse,
  NO_STORE_HEADERS,
  requireActiveRoomAndMember,
} from "@/lib/room-http";
import { revokeMember } from "@/lib/room-store";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ code: string; memberId: string }> },
): Promise<NextResponse> {
  const { code, memberId: rawMemberId } = await context.params;
  const gate = await requireActiveRoomAndMember(request, code);
  if (!gate.ok) {
    return gate.response;
  }

  const targetId = Number.parseInt(rawMemberId, 10);
  if (!Number.isFinite(targetId) || targetId <= 0) {
    return NextResponse.json(
      { status: "error", message: "Invalid guest ID." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const snapshot = await revokeMember(gate.room, targetId, gate.member);
    return NextResponse.json(snapshot, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    return mapRoomErrorResponse(error);
  }
}
