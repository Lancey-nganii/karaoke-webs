import { NextResponse } from "next/server";
import { getRejectionMessage } from "@/lib/karaoke-filter";
import {
  mapRoomErrorResponse,
  NO_STORE_HEADERS,
  requireActiveRoomAndMember,
} from "@/lib/room-http";
import { addTrackToRoomQueue, clearRoomQueue } from "@/lib/room-store";
import { findVerifiedCatalogTrack } from "@/lib/server-catalog";
import { verifyYouTubeVideoById, YouTubeApiError } from "@/lib/youtube-api";
import { parseYouTubeInput, VIDEO_ID_RE } from "@/lib/youtube-url";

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

  let body: { videoId?: unknown; input?: unknown } = {};
  try {
    body = (await request.json()) as { videoId?: unknown; input?: unknown };
  } catch {
    return NextResponse.json(
      { status: "error", message: "Invalid request body." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  let videoId: string | null = null;
  if (typeof body.videoId === "string" && VIDEO_ID_RE.test(body.videoId.trim())) {
    videoId = body.videoId.trim();
  } else if (typeof body.input === "string") {
    const parsed = parseYouTubeInput(body.input);
    if (parsed.kind === "shorts") {
      return NextResponse.json(
        { allowed: false, message: getRejectionMessage("shorts_url") },
        { status: 422, headers: NO_STORE_HEADERS },
      );
    }
    if (parsed.kind === "video_id") {
      videoId = parsed.videoId;
    }
  }

  if (!videoId) {
    return NextResponse.json(
      { allowed: false, message: getRejectionMessage("invalid_id") },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    let verifiedTrack = findVerifiedCatalogTrack(videoId);
    if (!verifiedTrack) {
      const check = await verifyYouTubeVideoById(videoId);
      if (!check.allowed || !check.track) {
        return NextResponse.json(
          { allowed: false, reason: check.reason, message: check.message },
          { status: 422, headers: NO_STORE_HEADERS },
        );
      }
      verifiedTrack = check.track;
    }

    const result = await addTrackToRoomQueue(
      gate.room,
      verifiedTrack,
      gate.member,
    );
    return NextResponse.json(
      {
        allowed: true,
        alreadyQueued: result.alreadyQueued,
        snapshot: result.snapshot,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (error instanceof YouTubeApiError) {
      if (error.code === "MISSING_KEY") {
        return NextResponse.json(
          {
            allowed: false,
            message: getRejectionMessage("unverified_no_api_key"),
          },
          { status: 503, headers: NO_STORE_HEADERS },
        );
      }
      if (error.code === "QUOTA_EXCEEDED") {
        return NextResponse.json(
          { allowed: false, message: getRejectionMessage("quota_exceeded") },
          { status: 429, headers: NO_STORE_HEADERS },
        );
      }
    }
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
    const snapshot = await clearRoomQueue(gate.room, gate.member);
    return NextResponse.json(snapshot, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    return mapRoomErrorResponse(error);
  }
}
