import {
  INITIAL_GAME_STATE,
  INITIAL_INVENTORY,
  ISLAND_REGIONS,
  getCreatureSpecies,
  getLiveCreatureHunger,
} from '../data/gameData';
import {
  ActiveFocusSession,
  BuildingType,
  FocusLog,
  GameState,
  InventoryMap,
  IslandId,
  OwnedCreature,
  PlacedBuilding,
  TaskDailyRewardState,
} from '../types/game';

const STORAGE_KEY_V4 = 'dragon_focus_rpg_state_v4';
const LEGACY_STORAGE_KEY_V1 = 'dragon_focus_state_v1';

export interface LegacySnapshot {
  focusMinutes: number;
  coins: number;
  detectedAt: number;
}

export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ensureTodayTaskDailyReward(
  daily: TaskDailyRewardState | undefined,
  todayStr: string = getLocalDateString()
): TaskDailyRewardState {
  if (daily && daily.date === todayStr) {
    return {
      date: todayStr,
      rewardedCount: Math.max(0, Math.min(5, daily.rewardedCount ?? 0)),
      coinsEarned: Math.max(0, Math.min(5, daily.coinsEarned ?? 0)),
    };
  }
  return {
    date: todayStr,
    rewardedCount: 0,
    coinsEarned: 0,
  };
}

function mapLegacyDragonToSpeciesId(dragonId: string | undefined): string {
  const id = (dragonId || '').toLowerCase();
  if (id.includes('fire') || id.includes('lightning')) return 'kien_lua';
  if (id.includes('water') || id.includes('ice') || id.includes('crystal'))
    return 'nghe';
  return 'hat_lua';
}

function mapLegacyBuildingType(oldType: string | undefined): BuildingType {
  switch (oldType) {
    case 'hatchery':
      return 'main_hall';
    case 'habitat':
      return 'creature_house';
    case 'farm':
      return 'farm_plot';
    case 'food_storage':
      return 'food_storage';
    default:
      return 'decor_lantern';
  }
}

function mapLegacyIslandId(oldIsland: string | undefined): IslandId {
  switch (oldIsland) {
    case 'forest':
      return 'rice_fields';
    case 'volcano':
      return 'fire_forest';
    case 'ice':
      return 'aquatic_marsh';
    default:
      return 'starter';
  }
}

function migrateLegacyV1State(rawJson: string): GameState {
  const nowMs = Date.now();
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  const legacyCurrencies = (parsed.currencies ?? {}) as {
    coins?: number;
    gems?: number;
  };
  const legacyStats = (parsed.stats ?? {}) as {
    totalFocusMinutes?: number;
    completedSessions?: number;
  };
  const legacyDragons = Array.isArray(parsed.dragons) ? parsed.dragons : [];
  const legacyLogs = Array.isArray(parsed.focusLogs) ? parsed.focusLogs : [];
  const legacyBuildings = Array.isArray(parsed.buildings) ? parsed.buildings : [];

  const totalFocusMinutes = Math.max(0, Number(legacyStats.totalFocusMinutes || 0));
  const legacyCoins = Math.max(0, Number(legacyCurrencies.coins ?? 120));

  const migratedCreatures: OwnedCreature[] =
    legacyDragons.length > 0
      ? legacyDragons.slice(0, 9).map((d: Record<string, unknown>, idx: number) => {
          const spId = mapLegacyDragonToSpeciesId(String(d.speciesId ?? ''));
          const sp = getCreatureSpecies(spId);
          const lvl = Math.max(1, Number(d.level ?? 1));
          return {
            id: String(d.id ?? `c_migrated_${idx}`),
            speciesId: sp.id,
            nickname: String(d.name ?? sp.name),
            level: lvl,
            xp: Math.max(0, Number(d.xp ?? 0)),
            hp: sp.baseStats.hp + (lvl - 1) * 4,
            maxHp: sp.baseStats.hp + (lvl - 1) * 4,
            atk: sp.baseStats.atk + (lvl - 1) * 2,
            def: sp.baseStats.def + (lvl - 1) * 2,
            spd: sp.baseStats.spd + (lvl - 1) * 2,
            hunger: Math.max(0, Math.min(100, Number(d.hunger ?? 85))),
            happiness: Math.max(0, Math.min(100, Number(d.happiness ?? 90))),
            energy: Math.max(0, Math.min(100, Number(d.energy ?? 95))),
            moodState: 'idle',
            moodUpdatedAt: nowMs,
            habitatId: 'b_creature_house_1',
            evolutionHistory: [],
            lastHungerUpdateAt: nowMs,
            obtainedAt: Number(d.hatchedAt ?? nowMs),
          };
        })
      : INITIAL_GAME_STATE.creatures;

  const migratedFocusLogs: FocusLog[] = legacyLogs.map(
    (l: Record<string, unknown>, idx: number) => ({
      id: String(l.id ?? `legacy_log_${idx}`),
      taskTitle: String(l.taskTitle ?? 'Phiên tập trung cũ'),
      category: 'Học tập',
      durationMinutes: Math.max(1, Number(l.durationMinutes ?? 25)),
      coinsEarned: Math.max(0, Number(l.coinsEarned ?? 25)),
      source: 'legacy',
      completedAt: Number(l.completedAt ?? nowMs),
    })
  );

  // Remap legacy buildings cleanly onto non-overlapping starter tiles if valid
  const placedBuildings: PlacedBuilding[] = [...INITIAL_GAME_STATE.buildings];
  let extraOffsetX = 4;
  for (const rawB of legacyBuildings) {
    const b = rawB as Record<string, unknown>;
    const mappedType = mapLegacyBuildingType(String(b.type ?? ''));
    if (
      mappedType === 'main_hall' ||
      mappedType === 'creature_house' ||
      mappedType === 'food_storage'
    ) {
      continue;
    }
    const islandId = mapLegacyIslandId(String(b.islandId ?? 'starter'));
    const gx = Math.max(2, Math.min(26, extraOffsetX));
    extraOffsetX += 3;
    placedBuildings.push({
      id: String(b.id ?? `b_mig_${gx}`),
      type: mappedType,
      islandId,
      gridX: gx,
      gridY: 14,
      width: mappedType === 'decor_lantern' ? 1 : 2,
      height: mappedType === 'decor_lantern' ? 1 : 2,
      rotation: 0,
      level: Math.max(1, Math.min(5, Number(b.level ?? 1))),
      placedAt: Number(b.placedAt ?? nowMs),
    });
  }

  return {
    ...INITIAL_GAME_STATE,
    profile: {
      username: 'Nhà Thám Hiểm',
      playerLevel: Math.max(1, 1 + Math.floor(totalFocusMinutes / 60)),
      legacyImported: totalFocusMinutes > 0,
      legacyImportedAt: totalFocusMinutes > 0 ? nowMs : null,
    },
    currencies: {
      coins: legacyCoins,
      gems: Math.max(0, Number(legacyCurrencies.gems ?? 5)),
    },
    totalFocusMinutes,
    completedFocusSessions: Math.max(
      migratedFocusLogs.length,
      Number(legacyStats.completedSessions ?? 0)
    ),
    buildings: placedBuildings,
    creatures: migratedCreatures,
    focusLogs: migratedFocusLogs,
    activityLogs: [
      {
        id: `act_mig_${nowMs}`,
        type: 'explore',
        message: `Đã chuyển đổi an toàn ${totalFocusMinutes} phút Focus & ${legacyCoins} Coin từ phiên bản cũ sang Pixel RPG!`,
        timestamp: nowMs,
      },
      ...INITIAL_GAME_STATE.activityLogs,
    ],
  };
}

function sanitizeInventory(rawInv: unknown): InventoryMap {
  if (!rawInv || typeof rawInv !== 'object') return { ...INITIAL_INVENTORY };
  const obj = rawInv as Partial<InventoryMap>;
  return {
    seed: Math.max(0, Number(obj.seed ?? 0)),
    rice: Math.max(0, Number(obj.rice ?? 0)),
    vegetable: Math.max(0, Number(obj.vegetable ?? 0)),
    fruit: Math.max(0, Number(obj.fruit ?? 0)),
    creature_food: Math.max(0, Number(obj.creature_food ?? 0)),
    wood: Math.max(0, Number(obj.wood ?? 0)),
    stone: Math.max(0, Number(obj.stone ?? 0)),
    magic_crystal: Math.max(0, Number(obj.magic_crystal ?? 0)),
  };
}

export function readLegacySnapshot(): LegacySnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY_V1);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const legacyStats = (parsed.stats ?? {}) as { totalFocusMinutes?: number };
    const legacyCurrencies = (parsed.currencies ?? {}) as { coins?: number };
    const focusMinutes = Math.max(0, Number(legacyStats.totalFocusMinutes ?? 0));
    const coins = Math.max(0, Number(legacyCurrencies.coins ?? 0));
    if (focusMinutes <= 0 && coins <= 0) return null;
    return {
      focusMinutes,
      coins,
      detectedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export function loadGameState(): GameState {
  if (typeof window === 'undefined') return INITIAL_GAME_STATE;
  const nowMs = Date.now();
  try {
    const rawV4 = window.localStorage.getItem(STORAGE_KEY_V4);
    if (rawV4) {
      const parsed = JSON.parse(rawV4) as Partial<GameState>;
      if (parsed && typeof parsed === 'object') {
        const creatures: OwnedCreature[] = Array.isArray(parsed.creatures)
          ? parsed.creatures.map((c) => ({
              ...c,
              hunger: getLiveCreatureHunger(c, nowMs),
              lastHungerUpdateAt: nowMs,
              moodState: 'idle',
            }))
          : INITIAL_GAME_STATE.creatures;

        return {
          ...INITIAL_GAME_STATE,
          ...parsed,
          version: 4,
          profile: {
            ...INITIAL_GAME_STATE.profile,
            ...(parsed.profile ?? {}),
          },
          currencies: {
            ...INITIAL_GAME_STATE.currencies,
            ...(parsed.currencies ?? {}),
          },
          inventory: sanitizeInventory(parsed.inventory),
          streak: {
            ...INITIAL_GAME_STATE.streak,
            ...(parsed.streak ?? {}),
          },
          player: {
            ...INITIAL_GAME_STATE.player,
            ...(parsed.player ?? {}),
            isMoving: false,
          },
          buildings: Array.isArray(parsed.buildings)
            ? parsed.buildings
            : INITIAL_GAME_STATE.buildings,
          farms:
            parsed.farms && typeof parsed.farms === 'object'
              ? parsed.farms
              : INITIAL_GAME_STATE.farms,
          creatures,
          tasks: Array.isArray(parsed.tasks)
            ? parsed.tasks
            : INITIAL_GAME_STATE.tasks,
          taskDailyReward: ensureTodayTaskDailyReward(parsed.taskDailyReward),
          focusLogs: Array.isArray(parsed.focusLogs) ? parsed.focusLogs : [],
          resourceCooldowns:
            parsed.resourceCooldowns && typeof parsed.resourceCooldowns === 'object'
              ? parsed.resourceCooldowns
              : {},
          activityLogs: Array.isArray(parsed.activityLogs)
            ? parsed.activityLogs.slice(0, 50)
            : INITIAL_GAME_STATE.activityLogs,
          soundSettings: {
            ...INITIAL_GAME_STATE.soundSettings,
            ...(parsed.soundSettings ?? {}),
          },
          battleStats: {
            ...(INITIAL_GAME_STATE.battleStats ?? {
              pvpRating: 1000,
              pvpWins: 0,
              pvpLosses: 0,
              pvpStreak: 0,
              trainingWins: 0,
            }),
            ...(parsed.battleStats ?? {}),
          },
        };
      }
    }

    // Fallback: migrate from v1/v3 dragon_focus_state_v1 automatically
    const rawV1 = window.localStorage.getItem(LEGACY_STORAGE_KEY_V1);
    if (rawV1) {
      const migrated = migrateLegacyV1State(rawV1);
      saveGameState(migrated);
      return migrated;
    }

    return INITIAL_GAME_STATE;
  } catch {
    return INITIAL_GAME_STATE;
  }
}

export function saveGameState(state: GameState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY_V4, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function getSessionRemainingMs(
  session: ActiveFocusSession,
  nowMs: number = Date.now()
): number {
  const effectiveNow = session.pausedAt ?? nowMs;
  const elapsedMs = Math.max(
    0,
    effectiveNow - session.startedAt - session.accumulatedPauseMs
  );
  return Math.max(0, session.durationMs - elapsedMs);
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(
      2,
      '0'
    )}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationLabel(totalSeconds: number): string {
  if (totalSeconds >= 3600) {
    const hrs = totalSeconds / 3600;
    return `${hrs} giờ`;
  }
  const mins = Math.round(totalSeconds / 60);
  return `${mins} phút`;
}

export function isYesterday(prevDateStr: string, todayStr: string): boolean {
  const prev = new Date(`${prevDateStr}T00:00:00`);
  const today = new Date(`${todayStr}T00:00:00`);
  const diffDays = Math.round(
    (today.getTime() - prev.getTime()) / (1000 * 60 * 60 * 24)
  );
  return diffDays === 1;
}

export function isIslandUnlocked(
  unlockFocusMinutes: number,
  totalFocusMinutes: number
): boolean {
  return totalFocusMinutes >= unlockFocusMinutes;
}

export function getUnlockedIslandCount(totalFocusMinutes: number): number {
  return ISLAND_REGIONS.filter(
    (i) => totalFocusMinutes >= i.unlockFocusMinutes
  ).length;
}
