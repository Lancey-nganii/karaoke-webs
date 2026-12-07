import fs from "node:fs";
import path from "node:path";
import {
  MAX_DURATION_SEC,
  MIN_DURATION_SEC,
} from "../src/lib/karaoke-filter";
import type { CatalogManifest, KaraokeTrack } from "../src/lib/types";
import { VIDEO_ID_RE } from "../src/lib/youtube-url";

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function main(): void {
  const strictRelease = process.argv.includes("--strict-release");
  const catalogDir = path.join(process.cwd(), "public", "catalog");
  const manifestPath = path.join(catalogDir, "manifest.json");

  if (!fs.existsSync(manifestPath)) {
    console.error("Missing public/catalog/manifest.json");
    process.exit(1);
  }

  const manifest = JSON.parse(
    fs.readFileSync(manifestPath, "utf8"),
  ) as CatalogManifest;
  const catalogPath = path.join(catalogDir, manifest.catalogFile);

  if (!fs.existsSync(catalogPath)) {
    console.error(`Missing catalog file: ${catalogPath}`);
    process.exit(1);
  }

  const tracks = JSON.parse(
    fs.readFileSync(catalogPath, "utf8"),
  ) as KaraokeTrack[];

  if (!Array.isArray(tracks)) {
    console.error("Catalog file must contain a JSON array.");
    process.exit(1);
  }

  const errors: string[] = [];
  const seenIds = new Set<string>();
  const nowMs = Date.now();
  let verifiedCount = 0;
  let sampleCount = 0;
  let opmCount = 0;

  for (let i = 0; i < tracks.length; i += 1) {
    const t = tracks[i];
    if (!VIDEO_ID_RE.test(t.videoId)) {
      errors.push(`Row ${i}: invalid videoId "${t.videoId}"`);
    }
    if (seenIds.has(t.videoId)) {
      errors.push(`Row ${i}: duplicate videoId "${t.videoId}"`);
    }
    seenIds.add(t.videoId);

    if (!t.title?.trim() || !t.artist?.trim() || !t.channelTitle?.trim()) {
      errors.push(`Row ${i} (${t.videoId}): missing title/artist/channelTitle`);
    }

    if (
      typeof t.durationSec !== "number" ||
      t.durationSec < MIN_DURATION_SEC ||
      t.durationSec > MAX_DURATION_SEC
    ) {
      errors.push(
        `Row ${i} (${t.videoId}): durationSec ${t.durationSec} outside ${MIN_DURATION_SEC}..${MAX_DURATION_SEC}`,
      );
    }

    const verifiedMs = Date.parse(t.verifiedAt);
    if (Number.isNaN(verifiedMs)) {
      errors.push(`Row ${i} (${t.videoId}): invalid verifiedAt "${t.verifiedAt}"`);
    }

    if (t.status === "verified") {
      verifiedCount += 1;
      if (!Number.isNaN(verifiedMs) && nowMs - verifiedMs > MAX_AGE_MS) {
        errors.push(
          `Row ${i} (${t.videoId}): verifiedAt exceeds 30-day YouTube API metadata policy.`,
        );
      }
    } else if (t.status === "sample") {
      sampleCount += 1;
      if (strictRelease || !manifest.isSample) {
        errors.push(
          `Row ${i} (${t.videoId}): sample fixture entry is not allowed in a live release catalog.`,
        );
      }
    } else {
      errors.push(`Row ${i} (${t.videoId}): invalid status "${String(t.status)}"`);
    }

    if (t.isOpm) {
      opmCount += 1;
    }
  }

  if (manifest.totalTracks !== tracks.length) {
    errors.push(
      `Manifest totalTracks (${manifest.totalTracks}) does not match track count (${tracks.length}).`,
    );
  }
  if (manifest.verifiedTracks !== verifiedCount) {
    errors.push(
      `Manifest verifiedTracks (${manifest.verifiedTracks}) does not match verified count (${verifiedCount}).`,
    );
  }
  if (manifest.opmTracks !== opmCount) {
    errors.push(
      `Manifest opmTracks (${manifest.opmTracks}) does not match OPM count (${opmCount}).`,
    );
  }

  if (errors.length > 0) {
    console.error("Catalog validation failed:");
    for (const err of errors) {
      console.error(`- ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `Catalog valid (${manifest.version}): ${verifiedCount} verified live tracks, ${sampleCount} sample starter entries, ${opmCount} OPM tracks.`,
  );
}

main();
