import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export class RoomConfigError extends Error {
  constructor(message = "Private rooms are not configured on this server.") {
    super(message);
    this.name = "RoomConfigError";
  }
}

let cachedClient: SupabaseClient | null = null;

function readSupabaseConfig(): { url: string; secretKey: string } | null {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  ).trim();
  const secretKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();

  if (!url || !secretKey) {
    return null;
  }
  return { url, secretKey };
}

export function isRoomsConfigured(): boolean {
  return readSupabaseConfig() !== null;
}

export function getSupabaseAdmin(): SupabaseClient {
  const config = readSupabaseConfig();
  if (!config) {
    throw new RoomConfigError();
  }
  if (!cachedClient) {
    cachedClient = createClient(config.url, config.secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return cachedClient;
}
