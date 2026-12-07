import { NextResponse } from "next/server";
import {
  mapRoomErrorResponse,
  NO_STORE_HEADERS,
  requireActiveRoomAndMember,
} from "@/lib/room-http";
import { mutateRoomQueueItem, removeRoomQueueItem } from "@/lib/room-store";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ code: string; itemId: string }> },
): Promise<NextResponse> {
  const { code, itemId: rawItemId } = await context.params;
  const gate = await requireActiveRoomAndMember(request, code);
  if (!gate.ok) {
    return gate.response;
  }

  const itemId = Number.parseInt(rawItemId, 10);
  if (!Number.isFinite(itemId) || itemId <= 0) {
    return NextResponse.json(
      { status: "error", message: "Invalid queue item." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  let body: { action?: unknown; attemptId?: unknown } = {};
  try {
    body = (await request.json()) as { action?: unknown; attemptId?: unknown };
  } catch {
    body = {};
  }

  const action = body.action;
  if (
    action !== "move_up" &&
    action !== "move_down" &&
    action !== "play_now"
  ) {
    return NextResponse.json(
      { status: "error", message: "Unsupported queue action." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const snapshot = await mutateRoomQueueItem(
      gate.room,
      itemId,
      action,
      gate.member,
      undefined,
      body.attemptId,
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
  context: { params: Promise<{ code: string; itemId: string }> },
): Promise<NextResponse> {
  const { code, itemId: rawItemId } = await context.params;
  const gate = await requireActiveRoomAndMember(request, code);
  if (!gate.ok) {
    return gate.response;
  }

  const itemId = Number.parseInt(rawItemId, 10);
  if (!Number.isFinite(itemId) || itemId <= 0) {
    return NextResponse.json(
      { status: "error", message: "Invalid queue item." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const snapshot = await removeRoomQueueItem(gate.room, itemId, gate.member);
    return NextResponse.json(snapshot, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    return mapRoomErrorResponse(error);
  }
}
