import fs from "node:fs";
import path from "node:path";
import {
  evaluateKaraokeCandidate,
  normalizeText,
  type RawYouTubeVideo,
} from "../src/lib/karaoke-filter";
import type {
  CatalogManifest,
  ChannelAllowlistEntry,
  KaraokeTrack,
  MoodTag,
} from "../src/lib/types";

interface ChannelLookupResponse {
  items?: Array<{
    id?: string;
    snippet?: { title?: string };
    contentDetails?: { relatedPlaylists?: { uploads?: string } };
  }>;
}

interface PlaylistItemsResponse {
  nextPageToken?: string;
  items?: Array<{
    contentDetails?: { videoId?: string };
  }>;
}

interface VideosListResponse {
  items?: Array<{
    id?: string;
    snippet?: {
      title?: string;
      description?: string;
      channelId?: string;
      channelTitle?: string;
      liveBroadcastContent?: string;
      publishedAt?: string;
      thumbnails?: {
        medium?: { url?: string };
        high?: { url?: string };
        default?: { url?: string };
      };
    };
    contentDetails?: {
      duration?: string;
      regionRestriction?: {
        allowed?: string[];
        blocked?: string[];
      };
    };
    status?: {
      embeddable?: boolean;
      privacyStatus?: string;
    };
  }>;
}

function parseArgs(): { maxPerChannel: number } {
  const flag = process.argv.find((a) => a.startsWith("--max-per-channel="));
  if (!flag) {
    return { maxPerChannel: 100 };
  }
  const parsed = Number.parseInt(flag.split("=")[1] || "100", 10);
  return {
    maxPerChannel: Number.isFinite(parsed) && parsed > 0 ? parsed : 100,
  };
}

async function fetchJson<T>(url: URL): Promise<T> {
  const res = await fetch(url.toString());
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`YouTube API error (${res.status}): ${body}`);
  }
  return (await res.json()) as T;
}

async function resolveChannel(
  entry: ChannelAllowlistEntry,
  apiKey: string,
): Promise<{
  channelId: string;
  channelTitle: string;
  uploadsPlaylistId: string;
} | null> {
  const url = new URL("https://www.googleapis.com/youtube/v3/channels");
  url.searchParams.set("part", "contentDetails,snippet");
  if (entry.channelId) {
    url.searchParams.set("id", entry.channelId);
  } else if (entry.handle) {
    url.searchParams.set("forHandle", entry.handle.replace(/^@/, ""));
  } else {
    return null;
  }
  url.searchParams.set("key", apiKey);

  const data = await fetchJson<ChannelLookupResponse>(url);
  const first = data.items?.[0];
  const uploadsPlaylistId =
    first?.contentDetails?.relatedPlaylists?.uploads || "";
  if (!first?.id || !uploadsPlaylistId) {
    return null;
  }
  return {
    channelId: first.id,
    channelTitle: first.snippet?.title || entry.label,
    uploadsPlaylistId,
  };
}

async function fetchPlaylistVideoIds(
  playlistId: string,
  maxItems: number,
  apiKey: string,
): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;

  while (ids.length < maxItems) {
    const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
    url.searchParams.set("part", "contentDetails");
    url.searchParams.set("playlistId", playlistId);
    url.searchParams.set("maxResults", "50");
    url.searchParams.set("key", apiKey);
    if (pageToken) {
      url.searchParams.set("pageToken", pageToken);
    }

    const data = await fetchJson<PlaylistItemsResponse>(url);
    for (const item of data.items || []) {
      if (item.contentDetails?.videoId) {
        ids.push(item.contentDetails.videoId);
        if (ids.length >= maxItems) {
          break;
        }
      }
    }

    if (!data.nextPageToken) {
      break;
    }
    pageToken = data.nextPageToken;
  }

  return ids;
}

async function main(): Promise<void> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) {
    console.error(
      "Missing YOUTUBE_API_KEY. Set it in your environment before running `npm run catalog:sync`.",
    );
    process.exit(1);
  }

  const regionCode = (process.env.YOUTUBE_REGION_CODE || "PH").toUpperCase();
  const { maxPerChannel } = parseArgs();

  const allowlistPath = path.join(
    process.cwd(),
    "data",
    "karaoke-channels.json",
  );
  const allowlist = JSON.parse(fs.readFileSync(allowlistPath, "utf8")) as {
    channels: ChannelAllowlistEntry[];
  };

  const allowlistedChannelIds = new Set<string>();
  const allowlistedChannelNames = new Set<string>();
  const resolvedChannels: Array<{
    entry: ChannelAllowlistEntry;
    channelId: string;
    uploadsPlaylistId: string;
  }> = [];

  for (const entry of allowlist.channels) {
    const resolved = await resolveChannel(entry, apiKey);
    if (!resolved) {
      console.warn(`Could not resolve channel: ${entry.label}`);
      continue;
    }
    allowlistedChannelIds.add(resolved.channelId);
    allowlistedChannelNames.add(normalizeText(resolved.channelTitle));
    allowlistedChannelNames.add(normalizeText(entry.label));
    resolvedChannels.push({
      entry,
      channelId: resolved.channelId,
      uploadsPlaylistId: resolved.uploadsPlaylistId,
    });
  }

  const nowIso = new Date().toISOString();
  const seen = new Set<string>();
  const tracks: KaraokeTrack[] = [];

  for (const ch of resolvedChannels) {
    const videoIds = await fetchPlaylistVideoIds(
      ch.uploadsPlaylistId,
      maxPerChannel,
      apiKey,
    );

    for (let i = 0; i < videoIds.length; i += 50) {
      const batch = videoIds.slice(i, i + 50);
      const url = new URL("https://www.googleapis.com/youtube/v3/videos");
      url.searchParams.set("part", "snippet,contentDetails,status");
      url.searchParams.set("id", batch.join(","));
      url.searchParams.set("key", apiKey);

      const data = await fetchJson<VideosListResponse>(url);
      for (const item of data.items || []) {
        if (!item.id || !item.snippet || seen.has(item.id)) {
          continue;
        }
        seen.add(item.id);

        const raw: RawYouTubeVideo = {
          videoId: item.id,
          title: item.snippet.title || "",
          description: item.snippet.description,
          channelId: item.snippet.channelId || ch.channelId,
          channelTitle: item.snippet.channelTitle || ch.entry.label,
          durationIso: item.contentDetails?.duration,
          embeddable: item.status?.embeddable,
          privacyStatus: item.status?.privacyStatus,
          liveBroadcastContent: item.snippet.liveBroadcastContent,
          regionRestriction: item.contentDetails?.regionRestriction,
          thumbnailUrl:
            item.snippet.thumbnails?.medium?.url ||
            `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`,
          publishedAt: item.snippet.publishedAt,
        };

        const verdict = evaluateKaraokeCandidate(raw, {
          allowlistedChannelIds,
          allowlistedChannelNames,
          regionCode,
        });

        if (!verdict.allowed) {
          continue;
        }

        const isOpm = Boolean(ch.entry.isOpm);
        const tags: MoodTag[] = Array.from(
          new Set<MoodTag>([
            ...(isOpm ? (["OPM"] as MoodTag[]) : []),
            ...(ch.entry.defaultTags || ["Sing-Alongs"]),
          ]),
        );

        tracks.push({
          videoId: raw.videoId,
          title: verdict.parsedTitle,
          artist: verdict.parsedArtist,
          channelId: raw.channelId,
          channelTitle: raw.channelTitle,
          durationSec: verdict.durationSec,
          thumbnailUrl:
            raw.thumbnailUrl ||
            `https://i.ytimg.com/vi/${raw.videoId}/mqdefault.jpg`,
          isOpm,
          tags,
          trustedChannel: verdict.trustedChannel,
          status: "verified",
          verifiedAt: nowIso,
          source: "catalog",
        });
      }
    }
  }

  const version = `v${nowIso.slice(0, 10).replace(/-/g, "")}`;
  const catalogFile = `catalog.${version}.json`;
  const catalogDir = path.join(process.cwd(), "public", "catalog");
  fs.mkdirSync(catalogDir, { recursive: true });

  fs.writeFileSync(
    path.join(catalogDir, catalogFile),
    `${JSON.stringify(tracks, null, 2)}\n`,
    "utf8",
  );

  const manifest: CatalogManifest = {
    version,
    generatedAt: nowIso,
    isSample: false,
    catalogFile,
    totalTracks: tracks.length,
    verifiedTracks: tracks.length,
    opmTracks: tracks.filter((t) => t.isOpm).length,
    notes: "Synced from allowlisted karaoke channels via YouTube Data API v3.",
  };

  fs.writeFileSync(
    path.join(catalogDir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );

  console.log(
    `Catalog sync complete: ${tracks.length} verified tracks (${manifest.opmTracks} OPM) written to public/catalog/${catalogFile}.`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
