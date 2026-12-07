import fs from "node:fs";
import path from "node:path";
import type { CatalogManifest, KaraokeTrack } from "./types";

const CATALOG_DIR = path.join(process.cwd(), "public", "catalog");

export function readServerCatalog(): {
  manifest: CatalogManifest;
  tracks: KaraokeTrack[];
} {
  const manifestPath = path.join(CATALOG_DIR, "manifest.json");
  const manifestRaw = fs.readFileSync(manifestPath, "utf8");
  const manifest = JSON.parse(manifestRaw) as CatalogManifest;

  const catalogPath = path.join(CATALOG_DIR, manifest.catalogFile);
  const tracksRaw = fs.readFileSync(catalogPath, "utf8");
  const tracks = JSON.parse(tracksRaw) as KaraokeTrack[];

  return { manifest, tracks };
}

export function findVerifiedCatalogTrack(videoId: string): KaraokeTrack | null {
  try {
    const { tracks } = readServerCatalog();
    return (
      tracks.find((t) => t.videoId === videoId && t.status === "verified") ??
      null
    );
  } catch {
    return null;
  }
}
