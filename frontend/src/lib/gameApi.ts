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
export type DragonStatusRow = {
  dragon_id: string; hunger: number; happiness: number;
  last_fed_at: string | null; last_pet_at: string | null; last_income_at: string | null;
  income_day: string | null; income_day_total: number; income_fraction: number;
};
export type FarmPlotRow = {
  id: string; building_id: string; plot_index: number; crop: string;
  planted_at: string; ready_at: string; harvested_at: string | null; yield: number; version: number;
};
export type PlayerProgress = {
  level: number; xp: number; xp_into_level?: number; xp_for_next_level?: number | null;
  max_level?: number; total_focus_minutes?: number; levels_gained?: number; server_now?: string;
};
export type CropCatalogItem = { seed: number; minutes: number; xp: number; dragon_xp: number; hunger: number; sell: number; name: string };
export type DragonCatalog = {
  max_level: number; evolve_at: number[]; evolve_cost: number[];
  xp_curve: { base: number; step: number }; feed_xp: number; feed_hunger: number;
  pet_happiness: number; pet_xp: number; pet_cooldown_s: number;
  income_base: number; income_per_level: number;
  income_rarity_mult: Record<string, number>; income_boost_mult: number[];
  income_cap_per_day: number; claim_min_seconds: number;
};
export type WorldFoodCatalog = {
  cap_per_warehouse_level: number; base_cap: number; harvest_yield_base: number;
  harvest_yield_per_farm_level: number; boost_per_focus_minute: number; boost_cap: number;
  gem_food_cost: number; gem_food_amount: number; farm_upgrade_food: Array<[string, number]>;
};
export type WorldState = {
  server_now: string; total_focus_minutes: number; coins: number; hatchery_slots: number; dragon_capacity: number;
  islands_unlocked: string[]; buildings: BuildingRow[]; eggs: EggRow[]; dragons: DragonRow[];
  dragon_status?: DragonStatusRow[]; player?: PlayerProgress;
  catalog: {
    eggs: Record<string, { idx: number; price: number; minutes: number; odds: Record<string, number> }>;
    buildings: Record<string, Record<string, unknown>>;
    islands: Array<{ key: string; need: number; x: number; y: number; w: number; h: number; blocked: number[][] }>;
    species: Record<string, string>; world: Record<string, unknown>;
    crops?: Record<string, CropCatalogItem>; dragon?: DragonCatalog; world_food?: WorldFoodCatalog;
  };
};
export type FarmState = {
  server_now: string; coins: number; gems: number; player: PlayerProgress;
  food_cap: number; food_used: number; food: Record<string, number>;
  plots: FarmPlotRow[]; dragon_status: DragonStatusRow[];
  catalog: { crops: Record<string, CropCatalogItem>; dragon: DragonCatalog; world_food: WorldFoodCatalog };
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
  upgrade_needs_food_module: 'Nâng cấp Farm cần kho thức ăn trên máy chủ (chưa chạy migration mới).',
  unknown_egg: 'Loại trứng không tồn tại.',
  unknown_building: 'Loại công trình không tồn tại.',
  unknown_crop: 'Loại cây/thức ăn không tồn tại.',
  invalid_plot: 'Ô đất không hợp lệ.',
  plot_occupied: 'Ô đất này đang có cây.',
  inventory_full: 'Kho thức ăn đã đầy. Hãy nâng cấp Warehouse, cho rồng ăn hoặc bán bớt.',
  insufficient_food: 'Không đủ thức ăn trong kho.',
  dragon_not_hungry: 'Rồng đang no (100%), chưa cần cho ăn.',
  pet_cooldown: 'Vừa được vuốt ve, hãy quay lại sau ít giây.',
  max_evolution: 'Rồng đã đạt cấp tiến hóa tối đa.',
  level_too_low: 'Cấp độ rồng chưa đủ để tiến hóa.',
  farm_has_crops: 'Hãy thu hoạch hết cây trước khi thu hồi Farm.',
  invalid_request: 'Yêu cầu không hợp lệ.',
  not_ready: 'Chưa sẵn sàng theo đồng hồ máy chủ.',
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

/* ===== Module 3: farm, food inventory, market, dragon care & income ===== */
export async function getFarm() {
  const { data, error } = await getSupabase().rpc('get_farm');
  if (error) throw new GameError(error.message);
  return data as FarmState;
}
export async function getPlayer() {
  const { data, error } = await getSupabase().rpc('get_player');
  if (error) throw new GameError(error.message);
  return data as PlayerProgress;
}
export const plantCrop = (buildingId: string, plotIndex: number, crop: string) =>
  command<{ plot: FarmPlotRow; coins: number; server_now: string }>('plant_crop', { p_building: buildingId, p_plot: plotIndex, p_crop: crop });
export const harvestCrop = (buildingId: string, plotIndex: number) =>
  command<{ plot: FarmPlotRow; crop: string; harvested: number; inventory_full: boolean; xp_gained: number; player: PlayerProgress; server_now: string }>('harvest_crop', { p_building: buildingId, p_plot: plotIndex });
export const sellFood = (crop: string, qty: number) =>
  command<{ crop: string; sold: number; coins: number }>('sell_food', { p_crop: crop, p_qty: qty });
export const buyFood = (crop: string, qty: number) =>
  command<{ crop: string; bought: number; coins: number }>('buy_food', { p_crop: crop, p_qty: qty });
export const gemFood = () =>
  command<{ gems: number; food: number; crop: string }>('gem_food', {});
export const feedDragon = (dragonId: string, crop: string) =>
  command<{ dragon: DragonRow; hunger: number; crop: string; dragon_xp: number; leveled_up: boolean; dragon_level: number; player: PlayerProgress; server_now: string }>('feed_dragon', { p_dragon: dragonId, p_crop: crop });
export const petDragon = (dragonId: string) =>
  command<{ dragon: DragonRow; leveled_up: boolean; player: PlayerProgress; server_now: string }>('pet_dragon', { p_dragon: dragonId });
export const evolveDragon = (dragonId: string) =>
  command<{ dragon: DragonRow; evolution: number; cost: number; player: PlayerProgress; server_now: string }>('evolve_dragon', { p_dragon: dragonId });
export const claimIncome = () =>
  command<{ paid: number; coins: number; income_day_total: number; income_cap_per_day: number; server_now: string }>('claim_income', {});
