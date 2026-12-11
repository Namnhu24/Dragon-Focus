export type IslandId =
  | 'starter'
  | 'rice_fields'
  | 'fire_forest'
  | 'aquatic_marsh'
  | 'spirit_mountain';

export type CreatureElement = 'grass' | 'fire' | 'water_earth';

export type CreatureRarity = 'Common' | 'Rare' | 'Epic';

export type CreatureAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'eat'
  | 'sleep'
  | 'happy'
  | 'attack'
  | 'hurt'
  | 'level_up'
  | 'evolution';

export type Direction4 = 'down' | 'up' | 'left' | 'right';

export type ItemId =
  | 'seed'
  | 'rice'
  | 'vegetable'
  | 'fruit'
  | 'creature_food'
  | 'wood'
  | 'stone'
  | 'magic_crystal';

export type ItemCategory = 'food' | 'material';

export type InventoryMap = Record<ItemId, number>;

export type BuildingType =
  | 'main_hall'
  | 'creature_house'
  | 'farm_plot'
  | 'food_storage'
  | 'material_storage'
  | 'water_pond'
  | 'tree_garden'
  | 'research_lab'
  | 'decor_lantern';

export type TaskCategory =
  | 'Học tập'
  | 'Công việc'
  | 'Đọc sách'
  | 'Lập trình'
  | 'Thể thao'
  | 'Cá nhân';

export type FocusDurationMinutes = 15 | 25 | 45 | 60 | 90;

export interface Currencies {
  coins: number;
  gems: number;
}

export interface StreakState {
  current: number;
  best: number;
  lastFocusDate: string | null; // YYYY-MM-DD local date
}

export interface SpriteSheetMetadata {
  frameWidth: number;
  frameHeight: number;
  columns: number;
  animations: Record<
    CreatureAnimState,
    {
      row: number;
      frames: number;
      frameDurationMs: number;
      loop: boolean;
    }
  >;
}

export interface CreatureSpecies {
  id: string;
  dexNumber: string; // #001 .. #009
  name: string;
  element: CreatureElement;
  stage: 1 | 2 | 3;
  rarity: CreatureRarity;
  baseStats: {
    hp: number;
    atk: number;
    def: number;
    spd: number;
  };
  skills: string[];
  description: string;
  evolvesTo: string | null;
  evolveLevel: number | null; // 16 or 36
  recruitCostCoins?: number;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    outline: string;
    glow: string;
  };
  spriteSheet: SpriteSheetMetadata;
}

export interface EvolutionHistoryEntry {
  fromSpeciesId: string;
  toSpeciesId: string;
  evolvedAt: number;
}

export interface OwnedCreature {
  id: string;
  speciesId: string;
  nickname: string;
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  spd: number;
  hunger: number; // 0..100
  happiness: number; // 0..100
  energy: number; // 0..100
  moodState: CreatureAnimState;
  moodUpdatedAt: number;
  habitatId: string | null;
  evolutionHistory: EvolutionHistoryEntry[];
  lastHungerUpdateAt: number;
  obtainedAt: number;
}

export type TileKind =
  | 'grass'
  | 'grass_alt'
  | 'path'
  | 'water'
  | 'bridge'
  | 'paddy'
  | 'lava'
  | 'mud'
  | 'rock'
  | 'crystal_floor'
  | 'tree'
  | 'flower'
  | 'portal';

export interface WorldPortal {
  x: number;
  y: number;
  targetIslandId: IslandId;
  targetX: number;
  targetY: number;
  label: string;
}

export interface WorldResourceNode {
  id: string;
  x: number;
  y: number;
  itemId: ItemId;
  amount: number;
  label: string;
  cooldownSeconds: number;
}

export interface WorldNpc {
  id: string;
  name: string;
  role: string;
  x: number;
  y: number;
  dialogue: string;
}

export interface IslandRegionConfig {
  id: IslandId;
  name: string;
  unlockFocusMinutes: number; // 0, 120, 300, 600, 1200
  biome: string;
  description: string;
  ambientKind: 'meadow' | 'rice' | 'fire' | 'marsh' | 'crystal';
  width: number; // 32 tiles
  height: number; // 20 tiles
  palette: {
    bg: string;
    grassA: string;
    grassB: string;
    path: string;
    water: string;
    accent: string;
  };
  wildCreatureIds: string[];
  portals: WorldPortal[];
  resourceNodes: WorldResourceNode[];
  npc: WorldNpc;
  mapPosition: { x: number; y: number }; // For minimap layout
}

export interface BuildingCatalogItem {
  type: BuildingType;
  name: string;
  category: 'core' | 'habitat' | 'farm' | 'storage' | 'utility' | 'decor';
  description: string;
  effectText: string;
  costCoins: number;
  costWood: number;
  costStone: number;
  width: number;
  height: number;
  unlockFocusMinutes: number;
  creatureCapacity?: number;
  movable: boolean;
}

export interface PlacedBuilding {
  id: string;
  type: BuildingType;
  islandId: IslandId;
  gridX: number;
  gridY: number;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  level: number; // 1..5
  placedAt: number;
}

export interface FarmPlotState {
  cropType: ItemId | null;
  plantedAt: number | null;
  readyAt: number | null;
}

export interface CropOption {
  itemId: ItemId;
  name: string;
  durationSeconds: number;
  baseYield: number;
}

export interface PersonalTask {
  id: string;
  title: string;
  description: string;
  createdDate: string; // YYYY-MM-DD
  scheduledDate: string; // YYYY-MM-DD
  status: 'pending' | 'completed';
  rewardClaimed: boolean;
  completedAt: number | null;
}

export interface TaskDailyRewardState {
  date: string; // YYYY-MM-DD
  rewardedCount: number; // 0..5
  coinsEarned: number; // 0..5
}

export interface ActiveFocusSession {
  id: string;
  taskTitle: string;
  category: TaskCategory;
  durationMinutes: FocusDurationMinutes;
  durationMs: number;
  startedAt: number;
  accumulatedPauseMs: number;
  pausedAt: number | null;
  rainEnabled: boolean;
}

export interface FocusLog {
  id: string;
  taskTitle: string;
  category: TaskCategory;
  durationMinutes: number;
  coinsEarned: number;
  source: 'verified' | 'legacy';
  completedAt: number;
}

export interface ActivityLogEntry {
  id: string;
  type: 'focus' | 'task' | 'farm' | 'creature' | 'building' | 'explore';
  message: string;
  timestamp: number;
}

export interface PlayerAvatarState {
  username: string;
  currentIslandId: IslandId;
  x: number; // tile coord
  y: number;
  direction: Direction4;
  isMoving: boolean;
}

export interface BattleStats {
  pvpRating: number;
  pvpWins: number;
  pvpLosses: number;
  pvpStreak: number;
  trainingWins: number;
  trainingRewardDate?: string;
  trainingCoinsToday?: number;
  trainingWinsToday?: number;
}

export interface GameState {
  version: number;
  profile: {
    username: string;
    playerLevel: number;
    legacyImported: boolean;
    legacyImportedAt: number | null;
  };
  currencies: Currencies;
  inventory: InventoryMap;
  storageLevel: number;
  streak: StreakState;
  totalFocusMinutes: number;
  completedFocusSessions: number;
  player: PlayerAvatarState;
  buildings: PlacedBuilding[];
  farms: Record<string, FarmPlotState>;
  creatures: OwnedCreature[];
  tasks: PersonalTask[];
  taskDailyReward: TaskDailyRewardState;
  activeSession: ActiveFocusSession | null;
  focusLogs: FocusLog[];
  resourceCooldowns: Record<string, number>; // nodeId -> readyAt ms
  activityLogs: ActivityLogEntry[];
  soundSettings: {
    ambientEnabled: boolean;
    volume: number;
  };
  battleStats?: BattleStats;
}
