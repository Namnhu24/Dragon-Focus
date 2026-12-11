import {
  BUILDING_CATALOG,
  CREATURE_SPECIES,
  CROP_OPTIONS,
  INITIAL_GAME_STATE,
  INITIAL_INVENTORY,
  ISLAND_REGIONS,
  STORAGE_LEVELS,
  TRAINING_DAILY_COIN_CAP,
  TRAINING_DAILY_REWARD_WINS,
  getBuildingCatalogItem,
  getBuildingUpgradeCost,
  getCreatureSpecies,
  getCreatureXpCap,
  getFarmYieldAmount,
  getItemMeta,
  getRegionConfig,
  getStorageCapacity,
  getTotalInventoryCount,
} from '../data/gameData';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  ActiveFocusSession,
  BuildingType,
  CreatureAnimState,
  FocusLog,
  GameState,
  InventoryMap,
  IslandId,
  ItemId,
  OwnedCreature,
  PersonalTask,
  PlacedBuilding,
} from '../types/game';
import {
  ensureTodayTaskDailyReward,
  getLocalDateString,
  getSessionRemainingMs,
  isYesterday,
} from '../utils/storage';
import { validateBuildingPlacement } from '../world/regionMaps';

export interface MutationResult {
  ok: boolean;
  state: GameState;
  message: string;
  data?: Record<string, unknown>;
}

export interface AuthUserSummary {
  id: string;
  email: string | null;
}

function makeActivity(
  type: GameState['activityLogs'][number]['type'],
  message: string,
  nowMs: number = Date.now()
) {
  return {
    id: `act_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    message,
    timestamp: nowMs,
  };
}

function withActivity(
  state: GameState,
  type: GameState['activityLogs'][number]['type'],
  message: string,
  nowMs: number = Date.now()
): GameState['activityLogs'] {
  return [makeActivity(type, message, nowMs), ...state.activityLogs].slice(0, 50);
}

// ============================================================================
// Pure Authoritative State Transition Engine (Shared with Tests & Local Fallback)
// ============================================================================

export function applyCompleteFocusSession(
  state: GameState,
  session: ActiveFocusSession,
  nowMs: number = Date.now()
): MutationResult {
  if (state.focusLogs.some((l) => l.id === session.id)) {
    return {
      ok: false,
      state,
      message: 'Phiên Focus này đã được nhận thưởng trước đó.',
    };
  }

  const remainingMs = getSessionRemainingMs(session, nowMs);
  // Allow 10s tolerance just like server RPC
  if (remainingMs > 10_000) {
    return {
      ok: false,
      state,
      message: 'Đồng hồ Focus chưa hoàn thành đủ thời gian quy định.',
    };
  }

  const coinsEarned = session.durationMinutes; // 1 valid min Focus = 1 Coin
  const newTotalMinutes = state.totalFocusMinutes + session.durationMinutes;
  const todayStr = getLocalDateString(new Date(nowMs));

  let nextStreak = state.streak.current;
  if (state.streak.lastFocusDate === todayStr) {
    nextStreak = state.streak.current;
  } else if (
    state.streak.lastFocusDate &&
    isYesterday(state.streak.lastFocusDate, todayStr)
  ) {
    nextStreak = state.streak.current + 1;
  } else {
    nextStreak = 1;
  }

  const log: FocusLog = {
    id: session.id,
    taskTitle: session.taskTitle || 'Phiên tập trung',
    category: session.category,
    durationMinutes: session.durationMinutes,
    coinsEarned,
    source: 'verified',
    completedAt: nowMs,
  };

  // Boost happiness of active creatures on Focus completion (XP comes strictly from Training/PvP battles)
  const boostedCreatures = state.creatures.map((c) => ({
    ...c,
    happiness: Math.min(100, c.happiness + 5),
    moodState: 'happy' as const,
    moodUpdatedAt: nowMs,
  }));

  const nextState: GameState = {
    ...state,
    profile: {
      ...state.profile,
      playerLevel: Math.max(1, 1 + Math.floor(newTotalMinutes / 60)),
    },
    currencies: {
      ...state.currencies,
      coins: state.currencies.coins + coinsEarned,
    },
    streak: {
      current: nextStreak,
      best: Math.max(state.streak.best, nextStreak),
      lastFocusDate: todayStr,
    },
    totalFocusMinutes: newTotalMinutes,
    completedFocusSessions: state.completedFocusSessions + 1,
    activeSession: null,
    creatures: boostedCreatures,
    focusLogs: [log, ...state.focusLogs],
    activityLogs: withActivity(
      state,
      'focus',
      `Hoàn thành ${session.durationMinutes}p Focus (${session.taskTitle}) → +${coinsEarned} Coin!`,
      nowMs
    ),
  };

  return {
    ok: true,
    state: nextState,
    message: `Hoàn thành Focus! Nhận +${coinsEarned} Coin.`,
    data: { coinsEarned, totalFocusMinutes: newTotalMinutes },
  };
}

export function applyImportLegacyFocus(
  state: GameState,
  legacyMinutes: number,
  legacyCoins: number,
  nowMs: number = Date.now()
): MutationResult {
  if (state.profile.legacyImported) {
    return {
      ok: false,
      state,
      message: 'Dữ liệu Focus cũ đã được nhập 1 lần duy nhất trước đó.',
    };
  }

  const safeMinutes = Math.max(0, Math.min(100_000, Math.floor(legacyMinutes)));
  const safeCoins = Math.max(0, Math.min(100_000, Math.floor(legacyCoins)));

  if (safeMinutes <= 0 && safeCoins <= 0) {
    return {
      ok: false,
      state,
      message: 'Không có dữ liệu Focus cũ hợp lệ để nhập.',
    };
  }

  const newTotalMinutes = state.totalFocusMinutes + safeMinutes;
  const legacyLog: FocusLog = {
    id: `legacy_${nowMs}`,
    taskTitle: 'Dữ liệu Focus cũ (Legacy Import)',
    category: 'Học tập',
    durationMinutes: safeMinutes,
    coinsEarned: safeCoins,
    source: 'legacy',
    completedAt: nowMs,
  };

  const nextState: GameState = {
    ...state,
    profile: {
      ...state.profile,
      playerLevel: Math.max(1, 1 + Math.floor(newTotalMinutes / 60)),
      legacyImported: true,
      legacyImportedAt: nowMs,
    },
    currencies: {
      ...state.currencies,
      coins: state.currencies.coins + safeCoins,
    },
    totalFocusMinutes: newTotalMinutes,
    focusLogs: [legacyLog, ...state.focusLogs],
    activityLogs: withActivity(
      state,
      'focus',
      `Đã nhập dữ liệu cũ 1 lần: +${safeMinutes} phút Focus & +${safeCoins} Coin.`,
      nowMs
    ),
  };

  return {
    ok: true,
    state: nextState,
    message: `Đã nhập thành công +${safeMinutes} phút Focus & +${safeCoins} Coin.`,
  };
}

export function applyCreateTask(
  state: GameState,
  title: string,
  description: string,
  scheduledDate: string,
  nowMs: number = Date.now()
): MutationResult {
  const cleanTitle = title.trim();
  if (!cleanTitle) {
    return { ok: false, state, message: 'Vui lòng nhập tên task.' };
  }
  const todayStr = getLocalDateString(new Date(nowMs));
  const task: PersonalTask = {
    id: `task_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    title: cleanTitle,
    description: description.trim(),
    createdDate: todayStr,
    scheduledDate: scheduledDate || todayStr,
    status: 'pending',
    rewardClaimed: false,
    completedAt: null,
  };

  return {
    ok: true,
    state: {
      ...state,
      tasks: [task, ...state.tasks],
    },
    message: `Đã tạo task "${cleanTitle}".`,
    data: { task },
  };
}

export function applyCompleteTaskWithReward(
  state: GameState,
  taskId: string,
  nowMs: number = Date.now()
): MutationResult {
  const target = state.tasks.find((t) => t.id === taskId);
  if (!target) {
    return { ok: false, state, message: 'Không tìm thấy task.' };
  }
  if (target.status === 'completed' || target.rewardClaimed) {
    return {
      ok: false,
      state,
      message: 'Task này đã hoàn thành và nhận thưởng trước đó.',
    };
  }

  const todayStr = getLocalDateString(new Date(nowMs));
  const daily = ensureTodayTaskDailyReward(state.taskDailyReward, todayStr);
  const canReward = daily.rewardedCount < 5;
  const coinAwarded = canReward ? 1 : 0;

  const updatedDaily = canReward
    ? {
        date: todayStr,
        rewardedCount: daily.rewardedCount + 1,
        coinsEarned: daily.coinsEarned + 1,
      }
    : daily;

  const updatedTasks = state.tasks.map((t) =>
    t.id === taskId
      ? {
          ...t,
          status: 'completed' as const,
          rewardClaimed: true,
          completedAt: nowMs,
        }
      : t
  );

  const msg = canReward
    ? `Hoàn thành "${target.title}" → +1 Coin (${updatedDaily.rewardedCount}/5 hôm nay).`
    : `Hoàn thành "${target.title}" (Đã đạt tối đa 5/5 task nhận Coin hôm nay).`;

  return {
    ok: true,
    state: {
      ...state,
      currencies: {
        ...state.currencies,
        coins: state.currencies.coins + coinAwarded,
      },
      tasks: updatedTasks,
      taskDailyReward: updatedDaily,
      activityLogs: withActivity(state, 'task', msg, nowMs),
    },
    message: msg,
    data: { coinAwarded, rewardedCount: updatedDaily.rewardedCount },
  };
}

export function applyDeleteTask(state: GameState, taskId: string): MutationResult {
  return {
    ok: true,
    state: {
      ...state,
      tasks: state.tasks.filter((t) => t.id !== taskId),
    },
    message: 'Đã xóa task.',
  };
}

export function applyBuyAndPlaceBuilding(
  state: GameState,
  type: BuildingType,
  islandId: IslandId,
  gridX: number,
  gridY: number,
  rotation: 0 | 90 | 180 | 270 = 0,
  nowMs: number = Date.now()
): MutationResult {
  const catalog = getBuildingCatalogItem(type);
  if (state.totalFocusMinutes < catalog.unlockFocusMinutes) {
    return {
      ok: false,
      state,
      message: `${catalog.name} cần ${catalog.unlockFocusMinutes} phút Focus để mở khóa.`,
    };
  }

  // Validate bounds, terrain, region unlock, and collision BEFORE deducting Coins
  const placement = validateBuildingPlacement(
    islandId,
    gridX,
    gridY,
    catalog.width,
    catalog.height,
    state.buildings,
    state.totalFocusMinutes
  );

  if (!placement.valid) {
    return {
      ok: false,
      state,
      message: placement.reason || 'Vị trí đặt công trình không hợp lệ.',
    };
  }

  const missing: string[] = [];
  if (state.currencies.coins < catalog.costCoins) {
    missing.push(`Coin (cần ${catalog.costCoins}, có ${state.currencies.coins})`);
  }
  if (state.inventory.wood < catalog.costWood) {
    missing.push(`Gỗ (cần ${catalog.costWood}, có ${state.inventory.wood})`);
  }
  if (state.inventory.stone < catalog.costStone) {
    missing.push(`Đá (cần ${catalog.costStone}, có ${state.inventory.stone})`);
  }
  if (missing.length > 0) {
    return {
      ok: false,
      state,
      message: `Không đủ tài nguyên xây ${catalog.name}: thiếu ${missing.join('; ')}.`,
    };
  }

  const newBuilding: PlacedBuilding = {
    id: `b_${type}_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    islandId,
    gridX,
    gridY,
    width: catalog.width,
    height: catalog.height,
    rotation,
    level: 1,
    placedAt: nowMs,
  };

  const nextFarms =
    type === 'farm_plot'
      ? {
          ...state.farms,
          [newBuilding.id]: {
            cropType: null,
            plantedAt: null,
            readyAt: null,
          },
        }
      : state.farms;

  const regionName = getRegionConfig(islandId).name;

  return {
    ok: true,
    state: {
      ...state,
      currencies: {
        ...state.currencies,
        coins: state.currencies.coins - catalog.costCoins,
      },
      inventory: {
        ...state.inventory,
        wood: state.inventory.wood - catalog.costWood,
        stone: state.inventory.stone - catalog.costStone,
      },
      buildings: [...state.buildings, newBuilding],
      farms: nextFarms,
      activityLogs: withActivity(
        state,
        'building',
        `Xây dựng ${catalog.name} tại ${regionName} (-${catalog.costCoins} Coin, -${catalog.costWood} Gỗ, -${catalog.costStone} Đá).`,
        nowMs
      ),
    },
    message: `Đã xây ${catalog.name} thành công (-${catalog.costWood} Gỗ, -${catalog.costStone} Đá)!`,
    data: { building: newBuilding },
  };
}

export function applyMoveOrRotateBuilding(
  state: GameState,
  buildingId: string,
  islandId: IslandId,
  gridX: number,
  gridY: number,
  rotation: 0 | 90 | 180 | 270
): MutationResult {
  const b = state.buildings.find((item) => item.id === buildingId);
  if (!b) {
    return { ok: false, state, message: 'Không tìm thấy công trình.' };
  }

  const validation = validateBuildingPlacement(
    islandId,
    gridX,
    gridY,
    b.width,
    b.height,
    state.buildings,
    state.totalFocusMinutes,
    buildingId
  );

  if (!validation.valid) {
    return {
      ok: false,
      state,
      message: validation.reason || 'Không thể di chuyển công trình tới ô này.',
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      buildings: state.buildings.map((item) =>
        item.id === buildingId
          ? { ...item, islandId, gridX, gridY, rotation }
          : item
      ),
    },
    message: 'Đã cập nhật vị trí/hướng công trình.',
  };
}

export function applyRemoveBuilding(
  state: GameState,
  buildingId: string,
  nowMs: number = Date.now()
): MutationResult {
  const b = state.buildings.find((item) => item.id === buildingId);
  if (!b) return { ok: false, state, message: 'Không tìm thấy công trình.' };
  if (b.type === 'main_hall') {
    return { ok: false, state, message: 'Không thể tháo dỡ Nhà Chính.' };
  }

  const catalog = getBuildingCatalogItem(b.type);
  const refundCoins = Math.floor(catalog.costCoins * 0.5);
  const rawRefundWood = Math.floor(catalog.costWood * 0.5);
  const rawRefundStone = Math.floor(catalog.costStone * 0.5);

  const storageCap = getStorageCapacity(state.storageLevel);
  const freeSpace = Math.max(
    0,
    storageCap - getTotalInventoryCount(state.inventory)
  );
  const refundWood = Math.min(rawRefundWood, freeSpace);
  const refundStone = Math.min(
    rawRefundStone,
    Math.max(0, freeSpace - refundWood)
  );

  const nextFarms = { ...state.farms };
  delete nextFarms[buildingId];

  const refundParts = [`+${refundCoins} Coin`];
  if (refundWood > 0) refundParts.push(`+${refundWood} Gỗ`);
  if (refundStone > 0) refundParts.push(`+${refundStone} Đá`);
  const refundSummary = refundParts.join(', ');

  return {
    ok: true,
    state: {
      ...state,
      currencies: {
        ...state.currencies,
        coins: state.currencies.coins + refundCoins,
      },
      inventory: {
        ...state.inventory,
        wood: state.inventory.wood + refundWood,
        stone: state.inventory.stone + refundStone,
      },
      buildings: state.buildings.filter((item) => item.id !== buildingId),
      farms: nextFarms,
      activityLogs: withActivity(
        state,
        'building',
        `Đã tháo dỡ ${catalog.name} và hoàn lại ${refundSummary}.`,
        nowMs
      ),
    },
    message: `Đã tháo dỡ ${catalog.name} (${refundSummary}).`,
  };
}

export function applyUpgradeBuilding(
  state: GameState,
  buildingId: string,
  nowMs: number = Date.now()
): MutationResult {
  const b = state.buildings.find((item) => item.id === buildingId);
  if (!b) return { ok: false, state, message: 'Không tìm thấy công trình.' };
  if (b.level >= 5) {
    return { ok: false, state, message: 'Công trình đã đạt cấp tối đa (Lv.5).' };
  }
  const cost = getBuildingUpgradeCost(b.level);
  const missing: string[] = [];
  if (state.currencies.coins < cost.coins) {
    missing.push(`${cost.coins} Coin (có ${state.currencies.coins})`);
  }
  if (state.inventory.wood < cost.wood) {
    missing.push(`${cost.wood} Gỗ (có ${state.inventory.wood})`);
  }
  if (state.inventory.stone < cost.stone) {
    missing.push(`${cost.stone} Đá (có ${state.inventory.stone})`);
  }
  if (missing.length > 0) {
    return {
      ok: false,
      state,
      message: `Chưa đủ tài nguyên nâng cấp Lv.${b.level + 1}: cần ${missing.join(', ')}.`,
    };
  }
  const catalog = getBuildingCatalogItem(b.type);

  return {
    ok: true,
    state: {
      ...state,
      currencies: {
        ...state.currencies,
        coins: state.currencies.coins - cost.coins,
      },
      inventory: {
        ...state.inventory,
        wood: state.inventory.wood - cost.wood,
        stone: state.inventory.stone - cost.stone,
      },
      buildings: state.buildings.map((item) =>
        item.id === buildingId ? { ...item, level: item.level + 1 } : item
      ),
      activityLogs: withActivity(
        state,
        'building',
        `Nâng cấp ${catalog.name} lên Lv.${b.level + 1} (-${cost.coins} Coin, -${cost.wood} Gỗ, -${cost.stone} Đá).`,
        nowMs
      ),
    },
    message: `Đã nâng cấp ${catalog.name} lên Lv.${b.level + 1}!`,
  };
}

export function applyPlantFarm(
  state: GameState,
  buildingId: string,
  cropType: ItemId,
  nowMs: number = Date.now()
): MutationResult {
  const building = state.buildings.find(
    (b) => b.id === buildingId && b.type === 'farm_plot'
  );
  if (!building) {
    return { ok: false, state, message: 'Không tìm thấy ô Nông Trại.' };
  }
  const existing = state.farms[buildingId];
  if (existing && existing.cropType) {
    return { ok: false, state, message: 'Ô nông trại này đang có cây trồng.' };
  }
  const crop = CROP_OPTIONS.find((c) => c.itemId === cropType);
  if (!crop) {
    return { ok: false, state, message: 'Loại cây trồng không hợp lệ.' };
  }

  const readyAt = nowMs + crop.durationSeconds * 1000;
  return {
    ok: true,
    state: {
      ...state,
      farms: {
        ...state.farms,
        [buildingId]: {
          cropType,
          plantedAt: nowMs,
          readyAt,
        },
      },
      activityLogs: withActivity(
        state,
        'farm',
        `Gieo trồng ${crop.name} tại Nông Trại.`,
        nowMs
      ),
    },
    message: `Đã gieo trồng ${crop.name}!`,
  };
}

export function applyHarvestFarm(
  state: GameState,
  buildingId: string,
  nowMs: number = Date.now()
): MutationResult {
  const building = state.buildings.find(
    (b) => b.id === buildingId && b.type === 'farm_plot'
  );
  if (!building) {
    return { ok: false, state, message: 'Không tìm thấy ô Nông Trại.' };
  }
  const farm = state.farms[buildingId];
  if (!farm || !farm.cropType || !farm.readyAt) {
    return { ok: false, state, message: 'Chưa có cây trồng để thu hoạch.' };
  }
  if (nowMs < farm.readyAt) {
    return { ok: false, state, message: 'Cây trồng chưa đủ thời gian chín.' };
  }

  const crop = CROP_OPTIONS.find((c) => c.itemId === farm.cropType);
  const yieldAmount = getFarmYieldAmount(
    building.level,
    crop?.baseYield ?? 8
  );
  const currentTotal = getTotalInventoryCount(state.inventory);
  const cap = getStorageCapacity(state.storageLevel);

  if (currentTotal + yieldAmount > cap) {
    return {
      ok: false,
      state,
      message: `Kho đã đầy (${currentTotal}/${cap}). Hãy nâng cấp kho trước khi thu hoạch +${yieldAmount} vật phẩm!`,
    };
  }

  const itemMeta = getItemMeta(farm.cropType);
  return {
    ok: true,
    state: {
      ...state,
      inventory: {
        ...state.inventory,
        [farm.cropType]: (state.inventory[farm.cropType] || 0) + yieldAmount,
      },
      farms: {
        ...state.farms,
        [buildingId]: {
          cropType: null,
          plantedAt: null,
          readyAt: null,
        },
      },
      activityLogs: withActivity(
        state,
        'farm',
        `Thu hoạch +${yieldAmount} ${itemMeta.name} vào kho!`,
        nowMs
      ),
    },
    message: `Thu hoạch thành công +${yieldAmount} ${itemMeta.name}!`,
    data: { yieldAmount, itemId: farm.cropType },
  };
}

function grantCreatureXp(
  creature: OwnedCreature,
  xpGain: number,
  hungerGain: number,
  happinessGain: number,
  energyDelta: number,
  defaultMood: CreatureAnimState,
  nowMs: number
): OwnedCreature {
  let xp = creature.xp + xpGain;
  let level = creature.level;
  let leveledUp = false;
  let cap = getCreatureXpCap(level);

  while (xp >= cap) {
    xp -= cap;
    level += 1;
    leveledUp = true;
    cap = getCreatureXpCap(level);
  }

  const levelDiff = level - creature.level;
  const maxHp = creature.maxHp + levelDiff * 4;
  return {
    ...creature,
    level,
    xp,
    maxHp,
    hp: Math.min(maxHp, creature.hp + levelDiff * 4 + 12),
    atk: creature.atk + levelDiff * 2,
    def: creature.def + levelDiff * 2,
    spd: creature.spd + levelDiff * 2,
    hunger: Math.max(0, Math.min(100, creature.hunger + hungerGain)),
    happiness: Math.max(0, Math.min(100, creature.happiness + happinessGain)),
    energy: Math.max(0, Math.min(100, creature.energy + energyDelta)),
    moodState: leveledUp ? 'level_up' : defaultMood,
    moodUpdatedAt: nowMs,
    lastHungerUpdateAt: nowMs,
  };
}

export function applyFeedCreature(
  state: GameState,
  creatureId: string,
  itemId: ItemId,
  nowMs: number = Date.now()
): MutationResult {
  const item = getItemMeta(itemId);
  if (item.category !== 'food') {
    return { ok: false, state, message: 'Vật phẩm này không phải thức ăn.' };
  }
  if ((state.inventory[itemId] || 0) < 1) {
    return {
      ok: false,
      state,
      message: `Trong kho không còn ${item.name}.`,
    };
  }
  const target = state.creatures.find((c) => c.id === creatureId);
  if (!target) {
    return { ok: false, state, message: 'Không tìm thấy Triki.' };
  }

  const updated = grantCreatureXp(
    target,
    0,
    item.hungerRestore,
    12,
    8,
    'eat',
    nowMs
  );

  return {
    ok: true,
    state: {
      ...state,
      inventory: {
        ...state.inventory,
        [itemId]: state.inventory[itemId] - 1,
      },
      creatures: state.creatures.map((c) => (c.id === creatureId ? updated : c)),
      activityLogs: withActivity(
        state,
        'creature',
        `Cho ${target.nickname} ăn ${item.name} (+${item.hungerRestore} Độ no, +12 Vui vẻ).`,
        nowMs
      ),
    },
    message: `${target.nickname} ăn ${item.name} rất ngon miệng (+${item.hungerRestore} Độ no)!`,
    data: { leveledUp: false, newLevel: target.level },
  };
}

export function applyInteractCreature(
  state: GameState,
  creatureId: string,
  action: 'pet' | 'play' | 'sleep' | 'train',
  nowMs: number = Date.now()
): MutationResult {
  const target = state.creatures.find((c) => c.id === creatureId);
  if (!target) return { ok: false, state, message: 'Không tìm thấy Triki.' };

  let updated = target;
  let msg = '';

  if (action === 'pet') {
    updated = grantCreatureXp(target, 0, 0, 14, 0, 'happy', nowMs);
    msg = `${target.nickname} vui vẻ vẫy chào (+14 Vui vẻ).`;
  } else if (action === 'play') {
    if (target.energy < 15) {
      return {
        ok: false,
        state,
        message: `${target.nickname} đang mệt, hãy cho nghỉ ngơi trước!`,
      };
    }
    updated = grantCreatureXp(target, 0, -4, 18, -12, 'run', nowMs);
    msg = `${target.nickname} chạy nhảy nô đùa (+18 Vui vẻ)!`;
  } else if (action === 'sleep') {
    updated = grantCreatureXp(target, 0, -2, 6, 35, 'sleep', nowMs);
    msg = `${target.nickname} đánh một giấc ngon lành (+35 Năng lượng).`;
  } else if (action === 'train') {
    if (target.energy < 20) {
      return {
        ok: false,
        state,
        message: `${target.nickname} cần ít nhất 20 Energy để khởi động.`,
      };
    }
    updated = grantCreatureXp(target, 0, -6, 8, -18, 'attack', nowMs);
    msg = `${target.nickname} khởi động kỹ năng (+8 Vui vẻ — đấu Đấu Tập hoặc PvP để tăng EXP)!`;
  }

  return {
    ok: true,
    state: {
      ...state,
      creatures: state.creatures.map((c) => (c.id === creatureId ? updated : c)),
    },
    message: msg,
  };
}

export function applyEvolveCreature(
  state: GameState,
  creatureId: string,
  nowMs: number = Date.now()
): MutationResult {
  const target = state.creatures.find((c) => c.id === creatureId);
  if (!target) return { ok: false, state, message: 'Không tìm thấy Triki.' };

  const curSp = getCreatureSpecies(target.speciesId);
  if (!curSp.evolvesTo || !curSp.evolveLevel) {
    return {
      ok: false,
      state,
      message: `${target.nickname} đã ở cấp tiến hóa tối đa.`,
    };
  }
  if (target.level < curSp.evolveLevel) {
    return {
      ok: false,
      state,
      message: `Cần đạt cấp ${curSp.evolveLevel} để tiến hóa (hiện tại Lv.${target.level}).`,
    };
  }

  const nextSp = getCreatureSpecies(curSp.evolvesTo);
  const newMaxHp = nextSp.baseStats.hp + (target.level - 1) * 4;
  const evolved: OwnedCreature = {
    ...target,
    speciesId: nextSp.id,
    nickname:
      target.nickname === curSp.name ? nextSp.name : target.nickname,
    maxHp: newMaxHp,
    hp: newMaxHp,
    atk: nextSp.baseStats.atk + (target.level - 1) * 2,
    def: nextSp.baseStats.def + (target.level - 1) * 2,
    spd: nextSp.baseStats.spd + (target.level - 1) * 2,
    moodState: 'evolution',
    moodUpdatedAt: nowMs,
    evolutionHistory: [
      ...target.evolutionHistory,
      {
        fromSpeciesId: curSp.id,
        toSpeciesId: nextSp.id,
        evolvedAt: nowMs,
      },
    ],
  };

  return {
    ok: true,
    state: {
      ...state,
      creatures: state.creatures.map((c) => (c.id === creatureId ? evolved : c)),
      activityLogs: withActivity(
        state,
        'creature',
        `${curSp.name} tiến hóa thành công thành ${nextSp.name}!`,
        nowMs
      ),
    },
    message: `Tiến hóa thành công: ${curSp.name} → ${nextSp.name}!`,
    data: { from: curSp.id, to: nextSp.id },
  };
}

export function applyRecruitCreature(
  state: GameState,
  speciesId: string,
  nowMs: number = Date.now()
): MutationResult {
  const sp = CREATURE_SPECIES.find((c) => c.id === speciesId);
  if (!sp || !sp.recruitCostCoins) {
    return {
      ok: false,
      state,
      message: 'Chỉ có thể chiêu mộ Triki giai đoạn 1 tại Nhà Triki.',
    };
  }

  const houses = state.buildings.filter((b) => b.type === 'creature_house');
  const maxSlots = Math.max(3, houses.length * 3);
  if (state.creatures.length >= maxSlots) {
    return {
      ok: false,
      state,
      message: `Nhà Triki đã đầy (${state.creatures.length}/${maxSlots}). Hãy xây thêm Nhà Triki!`,
    };
  }

  if (state.currencies.coins < sp.recruitCostCoins) {
    return {
      ok: false,
      state,
      message: `Cần ${sp.recruitCostCoins} Coin để chiêu mộ ${sp.name}.`,
    };
  }

  const newCreature: OwnedCreature = {
    id: `c_${sp.id}_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    speciesId: sp.id,
    nickname: sp.name,
    level: 1,
    xp: 0,
    hp: sp.baseStats.hp,
    maxHp: sp.baseStats.hp,
    atk: sp.baseStats.atk,
    def: sp.baseStats.def,
    spd: sp.baseStats.spd,
    hunger: 88,
    happiness: 92,
    energy: 95,
    moodState: 'happy',
    moodUpdatedAt: nowMs,
    habitatId: houses[0]?.id ?? null,
    evolutionHistory: [],
    lastHungerUpdateAt: nowMs,
    obtainedAt: nowMs,
  };

  return {
    ok: true,
    state: {
      ...state,
      currencies: {
        ...state.currencies,
        coins: state.currencies.coins - sp.recruitCostCoins,
      },
      creatures: [...state.creatures, newCreature],
      activityLogs: withActivity(
        state,
        'creature',
        `Chiêu mộ thêm ${sp.name} (${sp.dexNumber}) về đảo!`,
        nowMs
      ),
    },
    message: `Chào mừng ${sp.name} gia nhập đội hình!`,
  };
}

export function applyUpgradeStorage(
  state: GameState,
  nowMs: number = Date.now()
): MutationResult {
  const curRow = STORAGE_LEVELS.find((l) => l.level === state.storageLevel);
  if (!curRow || curRow.upgradeCostCoins <= 0 || state.storageLevel >= 6) {
    return { ok: false, state, message: 'Kho đã đạt cấp tối đa.' };
  }
  if (state.currencies.coins < curRow.upgradeCostCoins) {
    return {
      ok: false,
      state,
      message: `Cần ${curRow.upgradeCostCoins} Coin để nâng cấp kho.`,
    };
  }
  const nextCap = getStorageCapacity(state.storageLevel + 1);
  return {
    ok: true,
    state: {
      ...state,
      currencies: {
        ...state.currencies,
        coins: state.currencies.coins - curRow.upgradeCostCoins,
      },
      storageLevel: state.storageLevel + 1,
      activityLogs: withActivity(
        state,
        'building',
        `Nâng cấp sức chứa kho lên ${nextCap} ô (-${curRow.upgradeCostCoins} Coin).`,
        nowMs
      ),
    },
    message: `Đã nâng cấp kho lên ${nextCap} sức chứa!`,
  };
}

export function applyGatherWorldResource(
  state: GameState,
  islandId: IslandId,
  nodeId: string,
  nowMs: number = Date.now()
): MutationResult {
  const region = getRegionConfig(islandId);
  if (state.totalFocusMinutes < region.unlockFocusMinutes) {
    return { ok: false, state, message: 'Khu vực này chưa được mở khóa.' };
  }
  const node = region.resourceNodes.find((n) => n.id === nodeId);
  if (!node) {
    return { ok: false, state, message: 'Không tìm thấy điểm tài nguyên.' };
  }
  const readyAt = state.resourceCooldowns[node.id] ?? 0;
  if (nowMs < readyAt) {
    const secs = Math.ceil((readyAt - nowMs) / 1000);
    return {
      ok: false,
      state,
      message: `${node.label} đang hồi phục (còn ${secs} giây).`,
    };
  }

  const totalInv = getTotalInventoryCount(state.inventory);
  const cap = getStorageCapacity(state.storageLevel);
  if (totalInv + node.amount > cap) {
    return {
      ok: false,
      state,
      message: `Kho đã đầy (${totalInv}/${cap}). Hãy nâng cấp kho trước khi thu thập!`,
    };
  }

  const meta = getItemMeta(node.itemId);
  return {
    ok: true,
    state: {
      ...state,
      inventory: {
        ...state.inventory,
        [node.itemId]: (state.inventory[node.itemId] || 0) + node.amount,
      },
      resourceCooldowns: {
        ...state.resourceCooldowns,
        [node.id]: nowMs + node.cooldownSeconds * 1000,
      },
      activityLogs: withActivity(
        state,
        'explore',
        `Thu thập +${node.amount} ${meta.name} tại ${node.label}.`,
        nowMs
      ),
    },
    message: `Thu thập +${node.amount} ${meta.name}!`,
  };
}

export interface BattleCompletionInput {
  mode: 'training' | 'pvp_ranked' | 'pvp_local';
  difficulty: 'easy' | 'normal' | 'hard' | 'boss';
  won: boolean;
  participantCreatureIds: string[];
  enemyAverageLevel: number;
  enemyCount: number;
}

export function applyCompleteBattle(
  state: GameState,
  input: BattleCompletionInput,
  nowMs: number = Date.now()
): MutationResult {
  const prevStats = state.battleStats ?? {
    pvpRating: 1000,
    pvpWins: 0,
    pvpLosses: 0,
    pvpStreak: 0,
    trainingWins: 0,
  };

  if (input.mode === 'pvp_local') {
    return {
      ok: true,
      state: {
        ...state,
        activityLogs: withActivity(
          state,
          'creature',
          input.won
            ? 'Hoàn thành trận PvP Triki 2 người cùng máy!'
            : 'Hoàn thành trận PvP giao hữu 2 người cùng máy.',
          nowMs
        ),
      },
      message: 'Trận PvP 2 người đã kết thúc!',
      data: { coinsEarned: 0, xpPerCreature: 0, eloDelta: 0 },
    };
  }

  const diffMult =
    input.difficulty === 'easy'
      ? 0.85
      : input.difficulty === 'hard'
      ? 1.35
      : input.difficulty === 'boss'
      ? 1.75
      : 1.0;

  const baseXp = Math.round(
    (16 + input.enemyAverageLevel * 2.4 + input.enemyCount * 6) *
      diffMult *
      (input.won ? 1 : 0.35)
  );
  const xpPerCreature = Math.max(6, baseXp);

  const todayStr = getLocalDateString(new Date(nowMs));
  const sameTrainingDay = prevStats.trainingRewardDate === todayStr;
  const prevTrainingCoinsToday = sameTrainingDay
    ? prevStats.trainingCoinsToday ?? 0
    : 0;
  const prevTrainingWinsToday = sameTrainingDay
    ? prevStats.trainingWinsToday ?? 0
    : 0;

  let coinsEarned = 0;
  let trainingCapReached = false;
  if (input.won) {
    if (input.mode === 'pvp_ranked') {
      coinsEarned = Math.max(
        10,
        Math.round(
          22 * diffMult +
            input.enemyAverageLevel * 0.7 +
            input.enemyCount * 4
        )
      );
    } else {
      const trainingCoinByDiff: Record<BattleCompletionInput['difficulty'], number> = {
        easy: 2,
        normal: 3,
        hard: 5,
        boss: 7,
      };
      const rawCoin = trainingCoinByDiff[input.difficulty];
      const remainingCoins = Math.max(
        0,
        TRAINING_DAILY_COIN_CAP - prevTrainingCoinsToday
      );
      const remainingWinSlots = Math.max(
        0,
        TRAINING_DAILY_REWARD_WINS - prevTrainingWinsToday
      );
      if (remainingCoins > 0 && remainingWinSlots > 0) {
        coinsEarned = Math.min(rawCoin, remainingCoins);
      } else {
        coinsEarned = 0;
        trainingCapReached = true;
      }
    }
  }

  let eloDelta = 0;
  let nextStats = { ...prevStats };
  if (input.mode === 'pvp_ranked') {
    if (input.won) {
      eloDelta = 24 + Math.min(8, prevStats.pvpStreak * 2);
      nextStats = {
        ...prevStats,
        pvpRating: prevStats.pvpRating + eloDelta,
        pvpWins: prevStats.pvpWins + 1,
        pvpStreak: prevStats.pvpStreak + 1,
      };
    } else {
      eloDelta = -Math.min(15, Math.max(0, prevStats.pvpRating - 800));
      nextStats = {
        ...prevStats,
        pvpRating: Math.max(800, prevStats.pvpRating + eloDelta),
        pvpLosses: prevStats.pvpLosses + 1,
        pvpStreak: 0,
      };
    }
  } else {
    nextStats = {
      ...prevStats,
      trainingWins: input.won ? prevStats.trainingWins + 1 : prevStats.trainingWins,
      trainingRewardDate: todayStr,
      trainingCoinsToday: prevTrainingCoinsToday + coinsEarned,
      trainingWinsToday:
        prevTrainingWinsToday + (input.won && coinsEarned > 0 ? 1 : 0),
    };
  }

  const participantSet = new Set(input.participantCreatureIds);
  const leveledNames: string[] = [];
  const nextCreatures = state.creatures.map((c) => {
    if (!participantSet.has(c.id)) return c;
    const updated = grantCreatureXp(
      c,
      xpPerCreature,
      -4,
      input.won ? 10 : 3,
      -8,
      input.won ? 'happy' : 'idle',
      nowMs
    );
    if (updated.level > c.level) {
      leveledNames.push(`${updated.nickname} (Lv.${updated.level})`);
    }
    return updated;
  });

  // Bonus food drop only in Ranked PvP or Boss Training while daily training reward slots remain
  let bonusItemMsg = '';
  let nextInventory = state.inventory;
  if (
    input.won &&
    (input.mode === 'pvp_ranked' ||
      (input.mode === 'training' &&
        input.difficulty === 'boss' &&
        coinsEarned > 0))
  ) {
    const cap = getStorageCapacity(state.storageLevel);
    const totalInv = getTotalInventoryCount(state.inventory);
    if (totalInv + 1 <= cap) {
      nextInventory = {
        ...state.inventory,
        creature_food: (state.inventory.creature_food || 0) + 1,
      };
      bonusItemMsg = ', +1 Thức ăn Triki';
    }
  }

  const modeLabel =
    input.mode === 'pvp_ranked' ? 'PvP Đấu Hạng' : 'Đấu Tập Triki';
  const summaryMsg = input.won
    ? input.mode === 'training' && trainingCapReached
      ? `Thắng ${modeLabel}! +${xpPerCreature} EXP/Triki (đã hết hạn mức ${TRAINING_DAILY_COIN_CAP} Coin / ${TRAINING_DAILY_REWARD_WINS} trận thưởng hôm nay).`
      : `Thắng ${modeLabel}! +${coinsEarned} Coin, +${xpPerCreature} EXP/Triki${bonusItemMsg}${
          eloDelta !== 0 ? `, +${eloDelta} Elo` : ''
        }.`
    : `Thua ${modeLabel} (+${xpPerCreature} EXP rèn luyện${
        eloDelta !== 0 ? `, ${eloDelta} Elo` : ''
      }).`;

  return {
    ok: true,
    state: {
      ...state,
      currencies: {
        ...state.currencies,
        coins: state.currencies.coins + coinsEarned,
      },
      inventory: nextInventory,
      creatures: nextCreatures,
      battleStats: nextStats,
      activityLogs: withActivity(
        state,
        'creature',
        leveledNames.length > 0
          ? `${summaryMsg} Lên cấp: ${leveledNames.join(', ')}`
          : summaryMsg,
        nowMs
      ),
    },
    message: summaryMsg,
    data: {
      coinsEarned,
      xpPerCreature,
      eloDelta,
      leveledNames,
      trainingCapReached,
    },
  };
}

// ============================================================================
// Supabase Auth + Cloud State Sync Adapter
// ============================================================================

export const gameApi = {
  isCloudReady(): boolean {
    return isSupabaseConfigured && Boolean(supabase);
  },

  async getSessionUser(): Promise<AuthUserSummary | null> {
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    return { id: data.user.id, email: data.user.email ?? null };
  },

  async signUp(
    email: string,
    password: string,
    username: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!supabase) {
      return {
        ok: false,
        error:
          'Chưa cấu hình VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY trong .env.',
      };
    }
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) return { ok: false, error: error.message };
    if (data.session) {
      await supabase.rpc('bootstrap_new_player', { p_username: username });
    }
    return { ok: true };
  },

  async signIn(
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!supabase) {
      return {
        ok: false,
        error:
          'Chưa cấu hình VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY trong .env.',
      };
    }
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) return { ok: false, error: error.message };
    await supabase.rpc('bootstrap_new_player', {});
    return { ok: true };
  },

  async signOut(): Promise<void> {
    if (!supabase) return;
    await supabase.auth.signOut();
  },

  async loadCloudGameState(fallbackLocal: GameState): Promise<GameState | null> {
    if (!supabase) return null;
    const { data: userRes } = await supabase.auth.getUser();
    const user = userRes.user;
    if (!user) return null;

    await supabase.rpc('bootstrap_new_player', {
      p_username: fallbackLocal.profile.username,
    });

    const todayStr = getLocalDateString();

    const [
      profRes,
      bldgRes,
      farmRes,
      invRes,
      creatRes,
      taskRes,
      dailyRes,
      focusRes,
    ] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', user.id).single(),
      supabase.from('buildings').select('*').eq('user_id', user.id),
      supabase.from('farms').select('*').eq('user_id', user.id),
      supabase.from('inventory').select('*').eq('user_id', user.id),
      supabase.from('player_creatures').select('*').eq('user_id', user.id),
      supabase
        .from('tasks')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('task_daily_rewards')
        .select('*')
        .eq('user_id', user.id)
        .eq('reward_date', todayStr)
        .maybeSingle(),
      supabase
        .from('focus_sessions')
        .select('*')
        .eq('user_id', user.id)
        .order('completed_at', { ascending: false })
        .limit(100),
    ]);

    if (profRes.error || !profRes.data) return null;
    const p = profRes.data;

    const inv: InventoryMap = { ...INITIAL_INVENTORY };
    (Object.keys(inv) as ItemId[]).forEach((k) => {
      inv[k] = 0;
    });
    for (const row of invRes.data ?? []) {
      const id = row.item_id as ItemId;
      if (id in inv) inv[id] = row.quantity;
    }

    const buildings: PlacedBuilding[] = (bldgRes.data ?? []).map((b) => ({
      id: b.id,
      type: b.type as BuildingType,
      islandId: b.island_id as IslandId,
      gridX: b.grid_x,
      gridY: b.grid_y,
      width: b.width,
      height: b.height,
      rotation: (b.rotation ?? 0) as 0 | 90 | 180 | 270,
      level: b.level,
      placedAt: new Date(b.placed_at).getTime(),
    }));

    const farms: GameState['farms'] = {};
    for (const f of farmRes.data ?? []) {
      farms[f.building_id] = {
        cropType: (f.crop_type as ItemId) ?? null,
        plantedAt: f.planted_at ? new Date(f.planted_at).getTime() : null,
        readyAt: f.ready_at ? new Date(f.ready_at).getTime() : null,
      };
    }

    const creatures: OwnedCreature[] = (creatRes.data ?? []).map((c) => ({
      id: c.id,
      speciesId: c.species_id,
      nickname: c.nickname,
      level: c.level,
      xp: c.xp,
      hp: c.hp,
      maxHp: c.max_hp,
      atk: c.atk,
      def: c.def,
      spd: c.spd,
      hunger: c.hunger,
      happiness: c.happiness,
      energy: c.energy,
      moodState: (c.mood_state ?? 'idle') as CreatureAnimState,
      moodUpdatedAt: Date.now(),
      habitatId: c.habitat_building_id,
      evolutionHistory: Array.isArray(c.evolution_history)
        ? c.evolution_history
        : [],
      lastHungerUpdateAt: new Date(c.last_hunger_update_at).getTime(),
      obtainedAt: new Date(c.obtained_at).getTime(),
    }));

    const tasks: PersonalTask[] = (taskRes.data ?? []).map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description ?? '',
      createdDate: t.created_at
        ? String(t.created_at).slice(0, 10)
        : todayStr,
      scheduledDate: t.scheduled_date,
      status: t.status,
      rewardClaimed: t.reward_claimed,
      completedAt: t.completed_at ? new Date(t.completed_at).getTime() : null,
    }));

    const focusLogs: FocusLog[] = (focusRes.data ?? []).map((f) => ({
      id: f.id,
      taskTitle: f.task_title,
      category: f.category,
      durationMinutes: f.duration_minutes,
      coinsEarned: f.coins_earned,
      source: f.source,
      completedAt: new Date(f.completed_at).getTime(),
    }));

    return {
      ...INITIAL_GAME_STATE,
      ...fallbackLocal,
      profile: {
        username: p.username,
        playerLevel: p.player_level,
        legacyImported: Boolean(p.legacy_imported),
        legacyImportedAt: p.legacy_imported_at
          ? new Date(p.legacy_imported_at).getTime()
          : null,
      },
      currencies: {
        coins: p.coins,
        gems: p.gems,
      },
      inventory: inv,
      storageLevel: p.storage_level,
      streak: {
        current: p.streak_current,
        best: p.streak_best,
        lastFocusDate: p.last_focus_date,
      },
      totalFocusMinutes: p.total_focus_minutes,
      completedFocusSessions: focusLogs.length,
      buildings,
      farms,
      creatures,
      tasks,
      taskDailyReward: {
        date: todayStr,
        rewardedCount: dailyRes.data?.rewarded_count ?? 0,
        coinsEarned: dailyRes.data?.coins_earned ?? 0,
      },
      focusLogs,
    };
  },

  async completeFocusSession(
    state: GameState,
    session: ActiveFocusSession,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { error } = await supabase.rpc('complete_focus_session', {
        p_session_id: session.id,
        p_task_title: session.taskTitle,
        p_category: session.category,
        p_duration_minutes: session.durationMinutes,
        p_started_at: new Date(session.startedAt).toISOString(),
        p_accumulated_pause_ms: session.accumulatedPauseMs,
      });
      if (error) {
        return { ok: false, state, message: error.message };
      }
      const synced = await this.loadCloudGameState(state);
      return {
        ok: true,
        state: synced ?? applyCompleteFocusSession(state, session).state,
        message: `Đã lưu Focus & nhận +${session.durationMinutes} Coin lên máy chủ!`,
      };
    }
    return applyCompleteFocusSession(state, session);
  },

  async importLegacyFocus(
    state: GameState,
    legacyMinutes: number,
    legacyCoins: number,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { error } = await supabase.rpc('import_legacy_focus', {
        p_legacy_minutes: legacyMinutes,
        p_legacy_coins: legacyCoins,
      });
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      return {
        ok: true,
        state:
          synced ?? applyImportLegacyFocus(state, legacyMinutes, legacyCoins).state,
        message: `Đã đồng bộ +${legacyMinutes} phút Focus cũ lên Supabase!`,
      };
    }
    return applyImportLegacyFocus(state, legacyMinutes, legacyCoins);
  },

  async createTask(
    state: GameState,
    title: string,
    description: string,
    scheduledDate: string,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { data: userRes } = await supabase.auth.getUser();
      if (!userRes.user) {
        return { ok: false, state, message: 'Phiên đăng nhập đã hết hạn.' };
      }
      const { error } = await supabase.from('tasks').insert({
        user_id: userRes.user.id,
        title: title.trim(),
        description: description.trim(),
        scheduled_date: scheduledDate,
      });
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      return {
        ok: true,
        state:
          synced ??
          applyCreateTask(state, title, description, scheduledDate).state,
        message: `Đã tạo task "${title.trim()}".`,
      };
    }
    return applyCreateTask(state, title, description, scheduledDate);
  },

  async completeTaskWithReward(
    state: GameState,
    taskId: string,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { data, error } = await supabase.rpc('complete_task_with_reward', {
        p_task_id: taskId,
      });
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      const awarded = (data as { coin_awarded?: number })?.coin_awarded ?? 0;
      return {
        ok: true,
        state: synced ?? applyCompleteTaskWithReward(state, taskId).state,
        message:
          awarded > 0
            ? 'Hoàn thành task → +1 Coin!'
            : 'Hoàn thành task (đã đạt giới hạn 5/5 task thưởng Coin hôm nay).',
      };
    }
    return applyCompleteTaskWithReward(state, taskId);
  },

  async deleteTask(
    state: GameState,
    taskId: string,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { error } = await supabase.from('tasks').delete().eq('id', taskId);
      if (error) return { ok: false, state, message: error.message };
    }
    return applyDeleteTask(state, taskId);
  },

  async buyAndPlaceBuilding(
    state: GameState,
    type: BuildingType,
    islandId: IslandId,
    gridX: number,
    gridY: number,
    rotation: 0 | 90 | 180 | 270,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    const localPreview = applyBuyAndPlaceBuilding(
      state,
      type,
      islandId,
      gridX,
      gridY,
      rotation
    );
    if (!localPreview.ok) return localPreview;

    if (cloudAuthed && supabase) {
      const { error } = await supabase.rpc('buy_and_place_building', {
        p_type: type,
        p_island_id: islandId,
        p_grid_x: gridX,
        p_grid_y: gridY,
        p_rotation: rotation,
      });
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      return {
        ok: true,
        state: synced ?? localPreview.state,
        message: localPreview.message,
      };
    }
    return localPreview;
  },

  async moveOrRotateBuilding(
    state: GameState,
    buildingId: string,
    islandId: IslandId,
    gridX: number,
    gridY: number,
    rotation: 0 | 90 | 180 | 270,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    const localPreview = applyMoveOrRotateBuilding(
      state,
      buildingId,
      islandId,
      gridX,
      gridY,
      rotation
    );
    if (!localPreview.ok) return localPreview;

    if (cloudAuthed && supabase) {
      const { error } = await supabase.rpc('move_or_rotate_building', {
        p_building_id: buildingId,
        p_island_id: islandId,
        p_grid_x: gridX,
        p_grid_y: gridY,
        p_rotation: rotation,
      });
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      return {
        ok: true,
        state: synced ?? localPreview.state,
        message: localPreview.message,
      };
    }
    return localPreview;
  },

  async removeBuilding(
    state: GameState,
    buildingId: string,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { error } = await supabase.rpc('remove_building', {
        p_building_id: buildingId,
      });
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      const localRemove = applyRemoveBuilding(state, buildingId);
      return {
        ok: true,
        state: synced ?? localRemove.state,
        message: 'Đã tháo dỡ công trình và hoàn 50% tài nguyên.',
      };
    }
    return applyRemoveBuilding(state, buildingId);
  },

  async upgradeBuilding(
    state: GameState,
    buildingId: string,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { error } = await supabase.rpc('upgrade_building', {
        p_building_id: buildingId,
      });
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      return {
        ok: true,
        state: synced ?? applyUpgradeBuilding(state, buildingId).state,
        message: 'Nâng cấp công trình thành công!',
      };
    }
    return applyUpgradeBuilding(state, buildingId);
  },

  async plantFarm(
    state: GameState,
    buildingId: string,
    cropType: ItemId,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { error } = await supabase.rpc('plant_farm', {
        p_building_id: buildingId,
        p_crop_type: cropType,
      });
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      return {
        ok: true,
        state: synced ?? applyPlantFarm(state, buildingId, cropType).state,
        message: 'Đã gieo trồng nông trại!',
      };
    }
    return applyPlantFarm(state, buildingId, cropType);
  },

  async harvestFarm(
    state: GameState,
    buildingId: string,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { error } = await supabase.rpc('harvest_farm', {
        p_building_id: buildingId,
      });
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      return {
        ok: true,
        state: synced ?? applyHarvestFarm(state, buildingId).state,
        message: 'Thu hoạch nông trại thành công!',
      };
    }
    return applyHarvestFarm(state, buildingId);
  },

  async feedCreature(
    state: GameState,
    creatureId: string,
    itemId: ItemId,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { error } = await supabase.rpc('feed_creature', {
        p_player_creature_id: creatureId,
        p_item_id: itemId,
      });
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      return {
        ok: true,
        state: synced ?? applyFeedCreature(state, creatureId, itemId).state,
        message: 'Đã cho sinh vật ăn!',
      };
    }
    return applyFeedCreature(state, creatureId, itemId);
  },

  async evolveCreature(
    state: GameState,
    creatureId: string,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { error } = await supabase.rpc('evolve_creature', {
        p_player_creature_id: creatureId,
      });
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      return {
        ok: true,
        state: synced ?? applyEvolveCreature(state, creatureId).state,
        message: 'Sinh vật đã tiến hóa thành công!',
      };
    }
    return applyEvolveCreature(state, creatureId);
  },

  async upgradeStorage(
    state: GameState,
    cloudAuthed: boolean
  ): Promise<MutationResult> {
    if (cloudAuthed && supabase) {
      const { error } = await supabase.rpc('upgrade_storage');
      if (error) return { ok: false, state, message: error.message };
      const synced = await this.loadCloudGameState(state);
      return {
        ok: true,
        state: synced ?? applyUpgradeStorage(state).state,
        message: 'Đã nâng cấp sức chứa kho!',
      };
    }
    return applyUpgradeStorage(state);
  },
};

export { BUILDING_CATALOG, ISLAND_REGIONS };
