import { VideOkApp } from "@/components/VideOkApp";
import { readServerCatalog } from "@/lib/server-catalog";

export const dynamic = "force-dynamic";

export default function HomePage() {
  let tracks = [] as ReturnType<typeof readServerCatalog>["tracks"];
  try {
    tracks = readServerCatalog().tracks.filter((t) => t.status === "verified");
  } catch {
    tracks = [];
  }

  return <VideOkApp initialCatalog={tracks} />;
}
