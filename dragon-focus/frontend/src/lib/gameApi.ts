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
  plot_occupied: 'Ô đất này đang có cây.',
  invalid_plot: 'Ô đất không hợp lệ.',
  unknown_crop: 'Loại cây này không tồn tại.',
  task_not_done: 'Hãy đánh dấu nhiệm vụ hoàn thành trước.',
  invalid_timezone: 'Múi giờ không hợp lệ.',
  timezone_locked: 'Chỉ đổi múi giờ được một lần mỗi 24 giờ.',
  inventory_full: 'Kho đã đầy. Hãy bán bớt hoặc xây thêm Warehouse.',
  insufficient_food: 'Không đủ thức ăn.',
  dragon_not_hungry: 'Rồng đang no, chưa cần ăn.',
  pet_cooldown: 'Vừa vuốt ve xong, hãy quay lại sau ít phút.',
  level_too_low: 'Rồng chưa đủ cấp để tiến hóa.',
  max_evolution: 'Rồng đã tiến hóa tối đa.',
  farm_has_crops: 'Hãy thu hoạch hết cây trước khi thu hồi Farm.',
  invalid_request: 'Yêu cầu không hợp lệ.',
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
  food_not_allowed: 'Loài rồng này không ăn món đó. Hãy xem danh sách món ưa thích trong chi tiết rồng.',
  network: 'Mất kết nối mạng. Hãy thử lại.',
};
export function explainError(e: unknown): string {
  const code = e instanceof GameError ? e.code : (e as { message?: string } | null)?.message ?? '';
  if (code.includes('game_transactions_once')) return 'Thao tác bị trùng với một giao dịch đã ghi. Hãy tải lại trang rồi thử lại.';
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

export async function getFarm() { const { data, error } = await getSupabase().rpc('get_farm'); if (error) throw new GameError(error.message); return data as Record<string, any>; }
export const plantCrop = (building: string, plot: number, crop: string) => command<any>('plant_crop', { p_building: building, p_plot: plot, p_crop: crop });
export const harvestCrop = (building: string, plot: number) => command<{ crop: string; harvested: number; inventory_full: boolean }>('harvest_crop', { p_building: building, p_plot: plot });
export const sellFood = (crop: string, qty: number) => command<any>('sell_food', { p_crop: crop, p_qty: qty });
export const gemFood = () => command<any>('gem_food', {});
export const feedDragon = (dragon: string, crop: string) => command<{ hunger: number; leveled_up: boolean; dragon_level: number }>('feed_dragon', { p_dragon: dragon, p_crop: crop });
export const petDragon = (dragon: string) => command<any>('pet_dragon', { p_dragon: dragon });
export const evolveDragon = (dragon: string) => command<{ evolution: number }>('evolve_dragon', { p_dragon: dragon });
export const claimIncome = () => command<{ paid: number; coins: number }>('claim_income', {});

export async function listTasks() { const { data, error } = await getSupabase().from('tasks').select('*').order('created_at'); if (error) throw new GameError(error.message); return data as any[]; }
export async function insertTask(row: Record<string, unknown>) { const { data, error } = await getSupabase().from('tasks').insert(row).select().single(); if (error) throw new GameError(error.message); return data as any; }
export async function updateTask(id: string, row: Record<string, unknown>) { const { error } = await getSupabase().from('tasks').update(row).eq('id', id); if (error) throw new GameError(error.message); }
export async function removeTask(id: string) { const { error } = await getSupabase().from('tasks').delete().eq('id', id); if (error) throw new GameError(error.message); }
export async function claimAchievements() { const { data, error } = await getSupabase().rpc('claim_achievements'); if (error) throw new GameError(error.message); return data as { earned: string[]; all: string[]; gems: number }; }
export const claimTaskReward = (taskId: string) => command<{ task_id: string; rewarded: boolean; reason: 'paid' | 'already_rewarded' | 'daily_cap'; coins_awarded: number; rewarded_today: number; daily_cap: number; coins: number }>('claim_task_reward', { p_task: taskId });
export async function taskRewardStatus() { const { data, error } = await getSupabase().rpc('task_reward_status'); if (error) throw new GameError(error.message); return data as { rewarded_today: number; daily_cap: number; reward_coins: number }; }
export async function setTimezone(tz: string) { const { data, error } = await getSupabase().rpc('set_timezone', { p_tz: tz }); if (error) throw new GameError(error.message); return data as string; }
