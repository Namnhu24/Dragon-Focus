import { supabase } from './supabase';

function getSupabase() {
  if (!supabase) {
    throw new Error('Chưa cấu hình Supabase. Hãy thêm VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY trong Netlify Environment variables.');
  }
  return supabase;
}

export type FocusSession = { id: string; state: 'running'|'paused'|'completed'|'cancelled'; planned_seconds: number; elapsed_ms: number; remaining_ms: number };
export async function getGameState() { const { data, error } = await getSupabase().rpc('get_state'); if (error) throw error; return data; }
export async function startFocus(minutes: number, taskId: string|null = null) {
  const { data, error } = await getSupabase().rpc('focus_start', { p_key: crypto.randomUUID(), p_planned_minutes: minutes, p_task_id: taskId });
  if (error) throw error; return data as FocusSession;
}
export async function heartbeatFocus(sessionId: string) { const { data, error } = await getSupabase().rpc('focus_heartbeat', { p_session: sessionId }); if (error) throw error; return data; }
export async function pauseFocus(sessionId: string) { const { data, error } = await getSupabase().rpc('focus_pause', { p_key: crypto.randomUUID(), p_session: sessionId }); if (error) throw error; return data; }
export async function resumeFocus(sessionId: string) { const { data, error } = await getSupabase().rpc('focus_resume', { p_key: crypto.randomUUID(), p_session: sessionId }); if (error) throw error; return data; }
export async function cancelFocus(sessionId: string) { const { data, error } = await getSupabase().rpc('focus_cancel', { p_key: crypto.randomUUID(), p_session: sessionId }); if (error) throw error; return data; }
export async function completeFocus(sessionId: string) { const { data, error } = await getSupabase().rpc('focus_complete', { p_key: crypto.randomUUID(), p_session: sessionId }); if (error) throw error; return data; }
export async function importLegacyOnce(coins: number, focusMinutes: number, sourceVersion: string, sourceHash: string) {
  const { data, error } = await getSupabase().rpc('import_legacy_state', { p_legacy_coins: coins, p_legacy_focus_minutes: focusMinutes, p_source_version: sourceVersion, p_source_hash: sourceHash });
  if (error) throw error; return data;
}
