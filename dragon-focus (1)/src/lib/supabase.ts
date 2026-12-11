import { createClient, SupabaseClient } from '@supabase/supabase-js';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
const rawUrl = env?.VITE_SUPABASE_URL;
const rawAnonKey = env?.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  rawUrl &&
    rawAnonKey &&
    rawUrl.startsWith('http') &&
    !rawUrl.includes('MY_') &&
    !rawAnonKey.includes('MY_')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl!, rawAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
