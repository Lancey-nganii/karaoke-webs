import { NextResponse } from "next/server";
import {
  mapRoomErrorResponse,
  NO_STORE_HEADERS,
  requireActiveRoomAndMember,
} from "@/lib/room-http";
import { setRoomActiveMic, submitRemoteMicScore } from "@/lib/room-store";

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

  let body: { action?: unknown } = {};
  try {
    body = (await request.json()) as { action?: unknown };
  } catch {
    body = {};
  }

  if (body.action !== "claim" && body.action !== "release") {
    return NextResponse.json(
      { status: "error", message: "Invalid mic action." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const snapshot = await setRoomActiveMic(gate.room, gate.member, body.action);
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
