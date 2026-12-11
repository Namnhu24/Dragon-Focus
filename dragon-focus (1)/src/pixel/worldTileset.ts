import { IslandId, TileKind } from '../types/game';

const ISO_W = 28;
const ISO_H = 14;
const HALF_W = ISO_W / 2;
const HALF_H = ISO_H / 2;

function createOffscreen(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function insideIsoDiamond(x: number, y: number): boolean {
  const dx = Math.abs(x + 0.5 - HALF_W) / HALF_W;
  const dy = Math.abs(y + 0.5 - HALF_H) / HALF_H;
  return dx + dy <= 1.02;
}

function isIsoEdge(x: number, y: number): boolean {
  const dx = Math.abs(x + 0.5 - HALF_W) / HALF_W;
  const dy = Math.abs(y + 0.5 - HALF_H) / HALF_H;
  const s = dx + dy;
  return s > 0.88 && s <= 1.02;
}

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  w = 1,
  h = 1
) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

// Deterministic pseudo-random helper for crisp tile texture variation
function hash2(a: number, b: number, c: number): number {
  const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

// ============================================================================
// 1. Isometric Pixel Art Terrain Tileset (28x14)
// ============================================================================

const tileCache = new Map<string, HTMLCanvasElement>();

export function getIsoTileSprite(
  islandId: IslandId,
  tile: TileKind,
  unlocked: boolean,
  variant: number,
  animFrame: number
): HTMLCanvasElement {
  const isAnimated =
    tile === 'water' ||
    tile === 'lava' ||
    tile === 'paddy' ||
    tile === 'flower' ||
    tile === 'portal' ||
    tile === 'crystal_floor';
  const f = isAnimated ? animFrame % 4 : 0;
  const v = variant % 4;
  const key = `${islandId}:${tile}:${unlocked ? 1 : 0}:${v}:${f}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const canvas = createOffscreen(ISO_W, ISO_H);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Palette per biome
  const palettes: Record<
    IslandId,
    {
      grassA: string;
      grassB: string;
      grassHi: string;
      grassSh: string;
      pathA: string;
      pathB: string;
      pathEdge: string;
      waterA: string;
      waterB: string;
    }
  > = {
    starter: {
      grassA: '#659B5E',
      grassB: '#588D52',
      grassHi: '#85BF74',
      grassSh: '#447241',
      pathA: '#D2B783',
      pathB: '#C3A670',
      pathEdge: '#9E8254',
      waterA: '#4697BF',
      waterB: '#5FB4DC',
    },
    rice_fields: {
      grassA: '#8AB04B',
      grassB: '#7BA03E',
      grassHi: '#AAD163',
      grassSh: '#5D802D',
      pathA: '#DAC18B',
      pathB: '#C8AE76',
      pathEdge: '#9D8350',
      waterA: '#50A2BD',
      waterB: '#70C1DB',
    },
    fire_forest: {
      grassA: '#994E34',
      grassB: '#86422B',
      grassHi: '#BA6544',
      grassSh: '#612D1E',
      pathA: '#B87E58',
      pathB: '#A36B48',
      pathEdge: '#73472E',
      waterA: '#DF5824',
      waterB: '#FF922B',
    },
    aquatic_marsh: {
      grassA: '#4E8E7E',
      grassB: '#427E6F',
      grassHi: '#6BB09E',
      grassSh: '#316256',
      pathA: '#9BA88D',
      pathB: '#89967B',
      pathEdge: '#657159',
      waterA: '#357FA1',
      waterB: '#54A2C4',
    },
    spirit_mountain: {
      grassA: '#655D8F',
      grassB: '#574F80',
      grassHi: '#857CB5',
      grassSh: '#413963',
      pathA: '#ACA4CA',
      pathB: '#978FB5',
      pathEdge: '#6E678C',
      waterA: '#6C64B8',
      waterB: '#948CE3',
    },
  };

  const p = palettes[islandId] ?? palettes.starter;

  for (let y = 0; y < ISO_H; y++) {
    for (let x = 0; x < ISO_W; x++) {
      if (!insideIsoDiamond(x, y)) continue;
      const edge = isIsoEdge(x, y);
      const r = hash2(x, y, v);

      if (!unlocked) {
        ctx.fillStyle = edge ? '#28332E' : r > 0.72 ? '#3F4F48' : '#35433D';
        ctx.fillRect(x, y, 1, 1);
        continue;
      }

      if (tile === 'path') {
        let col = r > 0.65 ? p.pathB : p.pathA;
        if (edge) col = p.pathEdge;
        else if ((x + y + v) % 7 === 0 && r > 0.5) col = p.pathB;
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 'water') {
        const wave = ((x + f * 2 + (y % 2) * 3) % 8) < 2;
        ctx.fillStyle = edge
          ? '#2B6280'
          : wave
          ? p.waterB
          : r > 0.7
          ? '#3C88AD'
          : p.waterA;
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 'lava') {
        const glow = ((x + y + f) % 6) < 2;
        ctx.fillStyle = edge
          ? '#8A2B11'
          : glow
          ? '#FFD43B'
          : r > 0.5
          ? '#FF7B29'
          : '#D94318';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 'bridge') {
        const plank = x % 4 === 0;
        ctx.fillStyle = edge
          ? '#52341F'
          : plank
          ? '#6E4629'
          : y === 3 || y === 10
          ? '#C28C5D'
          : '#9E6B43';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 'paddy') {
        ctx.fillStyle = edge ? '#375E2D' : r > 0.6 ? '#4E7E3E' : '#457337';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 'mud') {
        ctx.fillStyle = edge
          ? '#4D3C31'
          : r > 0.68
          ? '#5C483C'
          : '#6E5A4C';
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 'crystal_floor') {
        const shimmer = (x + y + f) % 7 === 0 && r > 0.6;
        ctx.fillStyle = edge
          ? '#3A335C'
          : shimmer
          ? '#D0BFFF'
          : r > 0.65
          ? p.grassB
          : p.grassA;
        ctx.fillRect(x, y, 1, 1);
      } else if (tile === 'portal') {
        const dist =
          Math.abs(x + 0.5 - HALF_W) / HALF_W +
          Math.abs(y + 0.5 - HALF_H) / HALF_H;
        if (edge) ctx.fillStyle = '#3B425E';
        else if (dist < 0.35) ctx.fillStyle = f % 2 === 0 ? '#FFFFFF' : '#C5F6FA';
        else if (dist < 0.65) ctx.fillStyle = f % 2 === 0 ? '#66D9E8' : '#99E9F2';
        else ctx.fillStyle = '#4C6EF5';
        ctx.fillRect(x, y, 1, 1);
      } else {
        // Grass / grass_alt / flower / tree base / rock base
        let col = tile === 'grass_alt' ? p.grassB : p.grassA;
        if (edge) col = p.grassSh;
        else if (r > 0.84) col = p.grassHi;
        else if (r < 0.14) col = p.grassSh;
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  if (unlocked) {
    // Grass tufts
    if (tile === 'grass' || tile === 'grass_alt') {
      if (v === 1) {
        px(ctx, 11, 5, p.grassHi, 1, 2);
        px(ctx, 13, 6, p.grassSh, 1, 2);
      } else if (v === 2) {
        px(ctx, 15, 7, p.grassHi, 1, 2);
        px(ctx, 16, 6, p.grassHi, 1, 2);
      }
    } else if (tile === 'water') {
      // Crisp white foam sparkles
      px(ctx, 9 + (f % 3) * 2, 5, '#E7F5FF', 3, 1);
      px(ctx, 14 - (f % 2), 9, '#C5F6FA', 2, 1);
    } else if (tile === 'paddy') {
      // Swaying golden rice stalks
      const sway = f % 2;
      for (let sx = 7; sx <= 19; sx += 4) {
        px(ctx, sx, 6, '#74B84E', 1, 3);
        px(ctx, sx + sway, 4, '#F2C94C', 2, 2);
      }
    } else if (tile === 'flower') {
      const sway = f === 1 ? 1 : f === 3 ? -1 : 0;
      // Flower 1
      px(ctx, 9, 7, '#3D8040', 1, 2);
      px(ctx, 8 + sway, 5, '#FFE066', 3, 2);
      px(ctx, 9 + sway, 5, '#FFFFFF', 1, 1);
      // Flower 2
      px(ctx, 17, 8, '#3D8040', 1, 2);
      px(ctx, 16 + sway, 6, '#FF87B2', 3, 2);
      px(ctx, 17 + sway, 7, '#FFE066', 1, 1);
    } else if (tile === 'crystal_floor' && v % 2 === 0) {
      px(ctx, 13, 4, '#E599F7', 2, 3);
      px(ctx, 13, 3, '#FFFFFF', 1, 1);
    }
  }

  tileCache.set(key, canvas);
  return canvas;
}

// ============================================================================
// 2. Detailed Environmental Sprites (Trees, Rocks, NPCs, Pixel Clouds)
// ============================================================================

const propCache = new Map<string, HTMLCanvasElement>();

export function getTreeSprite(
  islandId: IslandId,
  animFrame: number
): HTMLCanvasElement {
  const f = animFrame % 2;
  const key = `tree:${islandId}:${f}`;
  const cached = propCache.get(key);
  if (cached) return cached;

  const c = createOffscreen(26, 30);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const isFire = islandId === 'fire_forest';
  const isRice = islandId === 'rice_fields';
  const isSpirit = islandId === 'spirit_mountain';

  const leafDark = isFire
    ? '#7A2518'
    : isSpirit
    ? '#433570'
    : isRice
    ? '#467028'
    : '#21542B';
  const leafMid = isFire
    ? '#B8412A'
    : isSpirit
    ? '#6B58A8'
    : isRice
    ? '#6BA13D'
    : '#357A40';
  const leafHi = isFire
    ? '#EE7744'
    : isSpirit
    ? '#A28EE0'
    : isRice
    ? '#9ED158'
    : '#59AD5E';

  // Ground shadow
  px(ctx, 6, 25, 'rgba(0,0,0,0.34)', 14, 3);

  // Textured bark trunk + roots
  px(ctx, 10, 17, '#3D2618', 6, 10);
  px(ctx, 11, 17, '#6B452B', 4, 9);
  px(ctx, 12, 18, '#87593A', 1, 7);
  px(ctx, 9, 25, '#4A2F1D', 2, 2);
  px(ctx, 15, 25, '#4A2F1D', 2, 2);

  // Dark silhouette outline for canopy
  const sway = f;
  px(ctx, 4 + sway, 7, '#1B1A20', 18, 13);
  px(ctx, 6 + sway, 4, '#1B1A20', 14, 17);
  px(ctx, 8 + sway, 2, '#1B1A20', 10, 4);

  // Shaded leaf clusters
  px(ctx, 5 + sway, 8, leafDark, 16, 11);
  px(ctx, 7 + sway, 5, leafMid, 12, 11);
  px(ctx, 9 + sway, 3, leafMid, 8, 5);
  // Top highlights + blossoms
  px(ctx, 8 + sway, 4, leafHi, 6, 4);
  px(ctx, 6 + sway, 9, leafHi, 4, 4);
  px(ctx, 15 + sway, 8, leafHi, 4, 3);
  if (isFire || isSpirit || isRice) {
    px(
      ctx,
      10 + sway,
      6,
      isFire ? '#FFD43B' : isSpirit ? '#F3D9FA' : '#FFF3B0',
      2,
      2
    );
    px(
      ctx,
      16 + sway,
      11,
      isFire ? '#FFE066' : isSpirit ? '#D0BFFF' : '#FFE066',
      2,
      2
    );
  }

  propCache.set(key, c);
  return c;
}

export function getRockSprite(islandId: IslandId): HTMLCanvasElement {
  const key = `rock:${islandId}`;
  const cached = propCache.get(key);
  if (cached) return cached;

  const c = createOffscreen(22, 18);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const isFire = islandId === 'fire_forest';
  const isSpirit = islandId === 'spirit_mountain';

  // Shadow
  px(ctx, 3, 14, 'rgba(0,0,0,0.32)', 16, 3);

  // Outline
  px(ctx, 4, 6, '#1D2026', 14, 9);
  px(ctx, 6, 4, '#1D2026', 10, 11);

  // Body
  px(ctx, 5, 7, isFire ? '#4A3434' : isSpirit ? '#49426E' : '#55606B', 12, 7);
  px(ctx, 7, 5, isFire ? '#6B4842' : isSpirit ? '#6C629C' : '#73808F', 8, 6);
  px(ctx, 8, 6, isFire ? '#946256' : isSpirit ? '#9B8FD4' : '#9AA7B5', 5, 3);

  // Crystal / Lava / Moss detail
  if (isSpirit) {
    px(ctx, 13, 3, '#E599F7', 3, 5);
    px(ctx, 14, 2, '#FFFFFF', 1, 2);
  } else if (isFire) {
    px(ctx, 9, 10, '#FF922B', 3, 2);
  } else {
    px(ctx, 6, 8, '#5CA852', 4, 2);
  }

  propCache.set(key, c);
  return c;
}

export function getNpcSprite(
  npcId: string,
  animFrame: number
): HTMLCanvasElement {
  const f = animFrame % 2;
  const key = `npc:${npcId}:${f}`;
  const cached = propCache.get(key);
  if (cached) return cached;

  const c = createOffscreen(24, 30);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Different colors per village NPC
  let robe = '#8F5834';
  let trim = '#D4A373';
  let hat = '#E7C77A';
  if (npcId.includes('chi')) {
    robe = '#4B8B59';
    trim = '#A9D99B';
    hat = '#F4D58D';
  } else if (npcId.includes('minh')) {
    robe = '#963E2E';
    trim = '#F08C4B';
    hat = '#544541';
  } else if (npcId.includes('hoa')) {
    robe = '#3A7CA5';
    trim = '#9AE0EE';
    hat = '#E8C574';
  } else if (npcId.includes('lam')) {
    robe = '#5E4B8B';
    trim = '#D0BFFF';
    hat = '#E5DBFF';
  }

  const bob = f;
  // Ground shadow
  px(ctx, 6, 26, 'rgba(0,0,0,0.36)', 12, 3);
  // Outline
  px(ctx, 6, 6 + bob, '#1E1A24', 12, 20);
  // Robe & sash
  px(ctx, 7, 15 + bob, robe, 10, 10);
  px(ctx, 9, 16 + bob, trim, 6, 8);
  px(ctx, 7, 24 + bob, '#3E2B24', 4, 2);
  px(ctx, 13, 24 + bob, '#3E2B24', 4, 2);
  // Head & eyes
  px(ctx, 8, 9 + bob, '#F4C7A1', 8, 6);
  px(ctx, 9, 11 + bob, '#232026', 1, 2);
  px(ctx, 14, 11 + bob, '#232026', 1, 2);
  // Conical hat or sage hood
  px(ctx, 5, 6 + bob, '#1E1A24', 14, 3);
  px(ctx, 6, 6 + bob, hat, 12, 3);
  px(ctx, 8, 4 + bob, hat, 8, 2);

  propCache.set(key, c);
  return c;
}

export function getPixelCloudSprite(variant: number): HTMLCanvasElement {
  const v = variant % 2;
  const key = `cloud:${v}`;
  const cached = propCache.get(key);
  if (cached) return cached;

  const c = createOffscreen(64, 24);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const drawpuff = (cx: number, cy: number, rx: number, ry: number) => {
    for (let y = -ry; y <= ry; y++) {
      for (let x = -rx; x <= rx; x++) {
        if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) {
          ctx.fillStyle =
            y > ry * 0.4
              ? 'rgba(130, 168, 178, 0.22)'
              : 'rgba(225, 242, 245, 0.24)';
          ctx.fillRect(cx + x, cy + y, 1, 1);
        }
      }
    }
  };

  drawpuff(20, 14, 14, 7);
  drawpuff(34, 11, 16, 9);
  drawpuff(47, 15, 12, 6);

  propCache.set(key, c);
  return c;
}
