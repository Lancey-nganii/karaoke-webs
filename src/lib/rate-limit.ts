// Lightweight sliding-window per-IP rate limiter.
// In-memory state resets per serverless instance cold start and acts as a
// first-line defense alongside Vercel CDN caching.

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();
let lastPruneAt = 0;

function pruneExpired(now: number, maxWindowMs: number): void {
  if (now - lastPruneAt < 60_000) {
    return;
  }
  lastPruneAt = now;
  for (const [key, bucket] of buckets.entries()) {
    const recent = bucket.timestamps.filter((t) => now - t < maxWindowMs);
    if (recent.length === 0) {
      buckets.delete(key);
    } else {
      bucket.timestamps = recent;
    }
  }
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  const realIp = headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  pruneExpired(now, windowMs);

  const existing = buckets.get(key) ?? { timestamps: [] };
  const valid = existing.timestamps.filter((ts) => now - ts < windowMs);

  if (valid.length >= limit) {
    const oldest = valid[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((windowMs - (now - oldest)) / 1000),
    );
    existing.timestamps = valid;
    buckets.set(key, existing);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  valid.push(now);
  existing.timestamps = valid;
  buckets.set(key, existing);

  return {
    allowed: true,
    remaining: Math.max(0, limit - valid.length),
    retryAfterSec: 0,
  };
}
