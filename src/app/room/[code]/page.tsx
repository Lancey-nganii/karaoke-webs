import { RoomClient } from "@/components/RoomClient";
import { normalizeRoomCode } from "@/lib/room-auth";
import { isRoomsConfigured } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export default async function RoomPage(props: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ invite?: string }>;
}) {
  const [{ code }, { invite }] = await Promise.all([
    props.params,
    props.searchParams,
  ]);

  return (
    <RoomClient
      code={normalizeRoomCode(code)}
      initialInvite={typeof invite === "string" ? invite : ""}
      roomsConfigured={isRoomsConfigured()}
    />
  );
}
