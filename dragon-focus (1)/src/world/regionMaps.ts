import { ISLAND_REGIONS } from '../data/gameData';
import { IslandId, PlacedBuilding, TileKind } from '../types/game';

export const MAP_COLS = 32;
export const MAP_ROWS = 20;

const cachedMaps = new Map<IslandId, TileKind[][]>();

function createEmptyGrid(fill: TileKind = 'grass'): TileKind[][] {
  const grid: TileKind[][] = [];
  for (let y = 0; y < MAP_ROWS; y++) {
    const row: TileKind[] = [];
    for (let x = 0; x < MAP_COLS; x++) {
      const checker = (x * 7 + y * 13) % 5 === 0 ? 'grass_alt' : fill;
      row.push(checker);
    }
    grid.push(row);
  }
  return grid;
}

function paintRect(
  grid: TileKind[][],
  x: number,
  y: number,
  w: number,
  h: number,
  tile: TileKind
) {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      if (tx >= 0 && tx < MAP_COLS && ty >= 0 && ty < MAP_ROWS) {
        grid[ty][tx] = tile;
      }
    }
  }
}

function paintBorderTrees(grid: TileKind[][], edgeTile: TileKind = 'tree') {
  for (let x = 0; x < MAP_COLS; x++) {
    grid[0][x] = edgeTile;
    grid[MAP_ROWS - 1][x] = edgeTile;
  }
  for (let y = 0; y < MAP_ROWS; y++) {
    grid[y][0] = edgeTile;
    grid[y][MAP_COLS - 1] = edgeTile;
  }
}

function buildStarterMap(): TileKind[][] {
  const g = createEmptyGrid('grass');
  paintBorderTrees(g, 'tree');

  // Decorative grove corners
  paintRect(g, 2, 2, 2, 2, 'tree');
  paintRect(g, 28, 2, 2, 2, 'tree');
  paintRect(g, 2, 16, 2, 2, 'tree');
  paintRect(g, 28, 16, 2, 2, 'tree');

  // Village cross paths (clear of starter buildings at y=6..7 and 10..12)
  paintRect(g, 4, 9, 27, 2, 'path');
  paintRect(g, 15, 3, 2, 16, 'path');

  // Cozy river stream on lower-right with wooden bridge
  paintRect(g, 22, 12, 3, 7, 'water');
  paintRect(g, 22, 14, 3, 2, 'bridge');

  // Wildflowers around village square
  const flowers: [number, number][] = [
    [8, 5],
    [9, 5],
    [13, 5],
    [20, 5],
    [7, 13],
    [8, 14],
    [18, 14],
    [19, 15],
  ];
  for (const [fx, fy] of flowers) {
    g[fy][fx] = 'flower';
  }

  // Natural rocks near stone node (26, 5)
  g[4][25] = 'rock';
  g[4][27] = 'rock';

  return g;
}

function buildRiceFieldsMap(): TileKind[][] {
  const g = createEmptyGrid('grass');
  paintBorderTrees(g, 'tree');

  // Main East-West path
  paintRect(g, 1, 9, 30, 2, 'path');
  paintRect(g, 15, 3, 2, 14, 'path');

  // Vietnamese terraced rice paddies
  paintRect(g, 4, 3, 8, 5, 'paddy');
  paintRect(g, 19, 3, 8, 5, 'paddy');
  paintRect(g, 4, 12, 8, 5, 'paddy');
  paintRect(g, 19, 12, 8, 5, 'paddy');

  // Lotus irrigation canal + bridges
  paintRect(g, 13, 2, 1, 16, 'water');
  g[9][13] = 'bridge';
  g[10][13] = 'bridge';

  // Golden flowers
  g[14][14] = 'flower';
  g[6][17] = 'flower';
  g[15][17] = 'flower';

  return g;
}

function buildFireForestMap(): TileKind[][] {
  const g = createEmptyGrid('grass');
  paintBorderTrees(g, 'rock');

  // Paths
  paintRect(g, 1, 9, 29, 2, 'path');
  paintRect(g, 15, 3, 2, 16, 'path');

  // Lava stream on right side with stone bridge
  paintRect(g, 21, 2, 2, 16, 'lava');
  paintRect(g, 21, 9, 2, 2, 'bridge');

  // Burnt trees & rocks
  paintRect(g, 4, 3, 3, 2, 'tree');
  paintRect(g, 5, 13, 2, 2, 'rock');
  paintRect(g, 26, 13, 3, 2, 'rock');
  g[6][8] = 'flower';
  g[14][12] = 'flower';

  return g;
}

function buildAquaticMarshMap(): TileKind[][] {
  const g = createEmptyGrid('grass');
  paintBorderTrees(g, 'tree');

  // Central wooden pier / paths
  paintRect(g, 15, 1, 2, 17, 'path');
  paintRect(g, 3, 9, 28, 2, 'path');

  // Marsh lakes + muddy buffalo wallows
  paintRect(g, 4, 3, 8, 4, 'water');
  paintRect(g, 20, 3, 8, 4, 'water');
  paintRect(g, 4, 13, 6, 4, 'mud');
  paintRect(g, 20, 13, 7, 4, 'water');
  paintRect(g, 22, 12, 2, 6, 'bridge');

  g[8][6] = 'flower';
  g[8][24] = 'flower';
  g[12][12] = 'flower';

  return g;
}

function buildSpiritMountainMap(): TileKind[][] {
  const g = createEmptyGrid('crystal_floor');
  paintBorderTrees(g, 'rock');

  paintRect(g, 1, 9, 28, 2, 'path');
  paintRect(g, 15, 1, 2, 17, 'path');

  // Crystal formations & sacred moat
  paintRect(g, 5, 4, 4, 3, 'rock');
  paintRect(g, 22, 13, 4, 3, 'rock');
  paintRect(g, 19, 3, 3, 4, 'water');
  paintRect(g, 5, 13, 3, 3, 'water');

  g[7][12] = 'flower';
  g[13][19] = 'flower';
  g[5][14] = 'flower';

  return g;
}

export function getRegionTileMap(islandId: IslandId): TileKind[][] {
  const existing = cachedMaps.get(islandId);
  if (existing) return existing;

  let built: TileKind[][];
  switch (islandId) {
    case 'starter':
      built = buildStarterMap();
      break;
    case 'rice_fields':
      built = buildRiceFieldsMap();
      break;
    case 'fire_forest':
      built = buildFireForestMap();
      break;
    case 'aquatic_marsh':
      built = buildAquaticMarshMap();
      break;
    case 'spirit_mountain':
      built = buildSpiritMountainMap();
      break;
    default:
      built = buildStarterMap();
  }

  // Stamp portal tiles from config
  const region = ISLAND_REGIONS.find((r) => r.id === islandId);
  if (region) {
    for (const p of region.portals) {
      if (p.x >= 0 && p.x < MAP_COLS && p.y >= 0 && p.y < MAP_ROWS) {
        built[p.y][p.x] = 'portal';
      }
    }
  }

  cachedMaps.set(islandId, built);
  return built;
}

export function isTileWalkable(
  islandId: IslandId,
  x: number,
  y: number,
  buildings: PlacedBuilding[] = []
): boolean {
  if (x < 1 || y < 1 || x >= MAP_COLS - 1 || y >= MAP_ROWS - 1) {
    // Allow stepping directly onto portals near border
    const tile = getRegionTileMap(islandId)[y]?.[x];
    if (tile !== 'portal') return false;
  }
  const grid = getRegionTileMap(islandId);
  const tile = grid[y]?.[x];
  if (!tile) return false;
  if (tile === 'water' || tile === 'lava' || tile === 'tree' || tile === 'rock') {
    return false;
  }

  for (const b of buildings) {
    if (b.islandId !== islandId) continue;
    if (
      x >= b.gridX &&
      x < b.gridX + b.width &&
      y >= b.gridY &&
      y < b.gridY + b.height
    ) {
      return false;
    }
  }
  return true;
}

export function isTileBuildable(
  islandId: IslandId,
  x: number,
  y: number
): boolean {
  if (x < 1 || y < 1 || x >= MAP_COLS - 1 || y >= MAP_ROWS - 1) return false;
  const grid = getRegionTileMap(islandId);
  const tile = grid[y]?.[x];
  if (!tile) return false;
  return (
    tile === 'grass' ||
    tile === 'grass_alt' ||
    tile === 'path' ||
    tile === 'flower' ||
    tile === 'crystal_floor' ||
    tile === 'mud'
  );
}

export interface PlacementValidation {
  valid: boolean;
  reason?: string;
}

export function validateBuildingPlacement(
  islandId: IslandId,
  gridX: number,
  gridY: number,
  width: number,
  height: number,
  buildings: PlacedBuilding[],
  totalFocusMinutes: number,
  ignoreBuildingId?: string
): PlacementValidation {
  const region = ISLAND_REGIONS.find((r) => r.id === islandId);
  if (!region) {
    return { valid: false, reason: 'Khu vực không tồn tại' };
  }
  if (totalFocusMinutes < region.unlockFocusMinutes) {
    return {
      valid: false,
      reason: `Cần ${region.unlockFocusMinutes} phút Focus để mở khóa ${region.name}`,
    };
  }
  if (
    gridX < 1 ||
    gridY < 1 ||
    gridX + width > MAP_COLS - 1 ||
    gridY + height > MAP_ROWS - 1
  ) {
    return { valid: false, reason: 'Vị trí nằm ngoài ranh giới bản đồ' };
  }

  // Check terrain tiles, portals, NPC, and resource nodes
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) {
      const tx = gridX + dx;
      const ty = gridY + dy;
      if (!isTileBuildable(islandId, tx, ty)) {
        return {
          valid: false,
          reason: 'Không thể đặt lên nước, đá, cây hoặc cổng dịch chuyển',
        };
      }
      if (region.npc.x === tx && region.npc.y === ty) {
        return { valid: false, reason: 'Không thể đặt đè lên vị trí NPC' };
      }
      if (region.resourceNodes.some((n) => n.x === tx && n.y === ty)) {
        return { valid: false, reason: 'Không thể đặt đè lên điểm tài nguyên' };
      }
      if (region.portals.some((p) => p.x === tx && p.y === ty)) {
        return { valid: false, reason: 'Không thể chặn cổng dịch chuyển' };
      }
    }
  }

  // AABB collision check with existing buildings
  for (const b of buildings) {
    if (b.islandId !== islandId) continue;
    if (ignoreBuildingId && b.id === ignoreBuildingId) continue;
    const noOverlap =
      b.gridX + b.width <= gridX ||
      gridX + width <= b.gridX ||
      b.gridY + b.height <= gridY ||
      gridY + height <= b.gridY;
    if (!noOverlap) {
      return { valid: false, reason: 'Trùng ô với công trình khác' };
    }
  }

  return { valid: true };
}
