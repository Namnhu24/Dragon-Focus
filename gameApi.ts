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

/* ===== Module 2: eggs, hatchery, dragons, buildings (all rules live in SQL; see migration 006) ===== */
export type EggType = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythical';
export type EggRow = { id: string; egg_type: EggType; status: 'owned' | 'incubating' | 'hatched'; slot: number | null; purchased_at: string; hatch_started_at: string | null; hatch_ready_at: string | null; hatched_at: string | null; version: number };
export type DragonRow = { id: string; egg_id: string; species: string; rarity: EggType; name: string; level: number; xp: number; evolution: number };
export type BuildingRow = { id: string; island_key: string; type: string; grid_x: number; grid_y: number; rotated: boolean; level: number; version: number };
export type WorldState = {
  server_now: string; total_focus_minutes: number; coins: number; hatchery_slots: number; dragon_capacity: number;
  islands_unlocked: string[]; buildings: BuildingRow[]; eggs: EggRow[]; dragons: DragonRow[];
  catalog: { eggs: Record<string, { idx: number; price: number; minutes: number; odds: Record<string, number> }>; buildings: Record<string, Record<string, unknown>>; islands: Array<{ key: string; need: number; x: number; y: number; w: number; h: number; blocked: number[][] }>; species: Record<string, string>; world: Record<string, unknown> };
};

/** Error whose `code` is the exact exception raised by the SQL function (e.g. "overlap", "insufficient_funds"). */
export class GameError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; this.name = 'GameError'; }
}

const MESSAGES: Record<string, string> = {
  insufficient_funds: 'Không đủ Coins.',
  overlap: 'Vị trí này đang bị công trình khác chiếm.',
  outside_island: 'Công trình phải nằm trọn trong một hòn đảo.',
  island_locked: 'Đảo này chưa mở khóa. Cần đủ phút Focus đã được máy chủ xác minh.',
  blocked_terrain: 'Ô này bị địa hình (cây, đá, nước, dung nham) chiếm.',
  wrong_island: 'Công trình này không xây được trên đảo này.',
  limit_reached: 'Đã đạt giới hạn số lượng.',
  not_purchasable: 'Công trình này không thể mua thêm.',
  not_recallable: 'Công trình này không thể thu hồi.',
  habitat_in_use: 'Chưa đủ chỗ ở cho rồng nếu thu hồi Dragon Habitat này.',
  max_level: 'Đã đạt cấp tối đa.',
  not_upgradable: 'Công trình này không nâng cấp được.',
  upgrade_needs_food_module: 'Nâng cấp Farm cần kho thức ăn trên máy chủ (module sau).',
  unknown_egg: 'Loại trứng không tồn tại.',
  unknown_building: 'Loại công trình không tồn tại.',
  not_ready: 'Trứng chưa ấp xong theo đồng hồ máy chủ.',
  already_hatched: 'Trứng này đã nở rồi.',
  no_free_slot: 'Các ổ ấp đã đầy. Nâng cấp Hatchery để có thêm ổ.',
  slot_occupied: 'Ổ ấp này đang có trứng.',
  invalid_slot: 'Ổ ấp không hợp lệ.',
  invalid_state: 'Trạng thái hiện tại không cho phép thao tác này.',
  no_habitat_space: 'Hết chỗ ở: xây thêm hoặc nâng cấp Dragon Habitat.',
  not_found: 'Không tìm thấy (hoặc không thuộc về bạn).',
  not_finished: 'Phiên chưa đủ thời gian theo máy chủ.',
  idempotency_mismatch: 'Yêu cầu bị trùng khóa nhưng khác nội dung.',
  unauthenticated: 'Bạn cần đăng nhập.',
  network: 'Mất kết nối mạng. Hãy thử lại.',
};
export function explainError(e: unknown): string {
  const code = e instanceof GameError ? e.code : (e as { message?: string } | null)?.message ?? '';
  return MESSAGES[code] ?? (code ? `Lỗi: ${code}` : 'Có lỗi không xác định.');
}

const isNetworkError = (e: { message?: string; code?: string }) => !e.code && /fetch|network|timeout|failed/i.test(e.message ?? '');
/** One idempotency key per user action; network failures retry with the SAME key, so a lost response can never double-charge. */
async function command<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const key = crypto.randomUUID();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await getSupabase().rpc(fn, { p_key: key, ...args });
    if (!error) return data as T;
    if (!isNetworkError(error)) throw new GameError(error.message);
    await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
  }
  throw new GameError('network');
}

export async function getWorld() {
  const { data, error } = await getSupabase().rpc('get_world');
  if (error) throw new GameError(error.message);
  return data as WorldState;
}
export const buyEgg = (type: EggType) => command<{ egg: EggRow; coins: number }>('buy_egg', { p_type: type });
export const incubateEgg = (eggId: string, slot: number | null = null) => command<{ egg: EggRow }>('incubate_egg', { p_egg: eggId, p_slot: slot });
export const hatchEgg = (eggId: string) => command<{ dragon: DragonRow; egg: EggRow }>('hatch_egg', { p_egg: eggId });
export const placeBuilding = (type: string, x: number, y: number, rotated = false) => command<{ building: BuildingRow; coins: number }>('place_building', { p_type: type, p_x: x, p_y: y, p_rotated: rotated });
export const moveBuilding = (id: string, x: number, y: number, rotated = false) => command<{ building: BuildingRow }>('move_building', { p_building: id, p_x: x, p_y: y, p_rotated: rotated });
export const upgradeBuilding = (id: string) => command<{ building: BuildingRow; cost: number; coins: number }>('upgrade_building', { p_building: id });
export const recallBuilding = (id: string) => command<{ building_id: string; refund: number; coins: number }>('recall_building', { p_building: id });
