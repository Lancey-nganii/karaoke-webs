const ISO_DURATION_RE = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i;

export function parseIsoDurationToSeconds(iso: string): number | null {
  if (!iso || typeof iso !== "string") {
    return null;
  }
  const match = ISO_DURATION_RE.exec(iso.trim());
  if (!match) {
    return null;
  }
  const hours = match[1] ? Number.parseInt(match[1], 10) : 0;
  const minutes = match[2] ? Number.parseInt(match[2], 10) : 0;
  const seconds = match[3] ? Number.parseInt(match[3], 10) : 0;
  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    Number.isNaN(seconds)
  ) {
    return null;
  }
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : null;
}

export function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) {
    return "0:00";
  }
  const rounded = Math.floor(sec);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;
  const paddedSec = seconds.toString().padStart(2, "0");
  if (hours > 0) {
    const paddedMin = minutes.toString().padStart(2, "0");
    return `${hours}:${paddedMin}:${paddedSec}`;
  }
  return `${minutes}:${paddedSec}`;
}

export function formatWaitEstimate(secBefore: number): string {
  if (!Number.isFinite(secBefore) || secBefore <= 0) {
    return "Up Next";
  }
  const mins = Math.max(1, Math.round(secBefore / 60));
  return `~${mins} min`;
}
