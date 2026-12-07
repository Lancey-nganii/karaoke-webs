import { VideOkApp } from "@/components/VideOkApp";
import { readServerCatalog } from "@/lib/server-catalog";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const { manifest, tracks } = readServerCatalog();

  return <VideOkApp initialCatalog={tracks} initialManifest={manifest} />;
}
