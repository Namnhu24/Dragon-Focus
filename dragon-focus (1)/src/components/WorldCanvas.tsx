import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ISLAND_REGIONS,
  getBuildingCatalogItem,
  getRegionConfig,
} from '../data/gameData';
import {
  getBuildingSprite,
  getCreatureSpriteFrame,
  getItemSprite,
  getPlayerSpriteFrame,
} from '../pixel/pixelSprites';
import {
  getIsoTileSprite,
  getNpcSprite,
  getPixelCloudSprite,
  getRockSprite,
  getTreeSprite,
} from '../pixel/worldTileset';
import {
  BuildingType,
  Direction4,
  GameState,
  IslandId,
  PlacedBuilding,
} from '../types/game';
import {
  MAP_COLS,
  MAP_ROWS,
  getRegionTileMap,
  isTileWalkable,
  validateBuildingPlacement,
} from '../world/regionMaps';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  Hand,
  LocateFixed,
  Lock,
  MessageSquare,
  Minus,
  Move,
  Plus,
  RotateCw,
  X,
} from 'lucide-react';

// 2:1 Pixel Art Isometric Tile Dimensions
const ISO_W = 28;
const ISO_H = 14;
const HALF_W = ISO_W / 2;
const HALF_H = ISO_H / 2;

const ISLAND_ORIGINS: Record<IslandId, { x: number; y: number }> = {
  starter: { x: 520, y: 260 },
  rice_fields: { x: 1300, y: 120 },
  fire_forest: { x: 2080, y: 260 },
  aquatic_marsh: { x: 760, y: 740 },
  spirit_mountain: { x: 1680, y: 720 },
};

const BRIDGE_LINKS: Array<{ from: IslandId; to: IslandId }> = [
  { from: 'starter', to: 'rice_fields' },
  { from: 'rice_fields', to: 'fire_forest' },
  { from: 'starter', to: 'aquatic_marsh' },
  { from: 'aquatic_marsh', to: 'spirit_mountain' },
  { from: 'fire_forest', to: 'spirit_mountain' },
];

export interface BuildModeRequest {
  mode: 'place' | 'move';
  buildingType: BuildingType;
  movingBuildingId?: string;
  rotation: 0 | 90 | 180 | 270;
}

interface WorldCanvasProps {
  state: GameState;
  buildRequest: BuildModeRequest | null;
  onCancelBuildMode: () => void;
  onRotateBuildMode: () => void;
  onAttemptPlaceBuilding: (
    gridX: number,
    gridY: number,
    islandId?: IslandId
  ) => void;
  onStartMoveBuilding: (building: PlacedBuilding) => void;
  onSelectBuilding: (building: PlacedBuilding) => void;
  onSelectCreature: (creatureId: string) => void;
  onMovePlayer: (
    x: number,
    y: number,
    direction: Direction4,
    islandId?: IslandId
  ) => void;
  onGatherResource: (nodeId: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

interface RoamingPos {
  id: string;
  islandId: IslandId;
  x: number;
  y: number;
  facing: Direction4;
}

function isoToWorld(islandId: IslandId, gx: number, gy: number) {
  const orig = ISLAND_ORIGINS[islandId];
  return {
    x: orig.x + (gx - gy) * HALF_W,
    y: orig.y + (gx + gy) * HALF_H,
  };
}

function worldToIsoTile(
  islandId: IslandId,
  wx: number,
  wy: number
): { x: number; y: number } {
  const orig = ISLAND_ORIGINS[islandId];
  const rx = wx - orig.x;
  const ry = wy - orig.y;
  const gx = Math.floor((rx / HALF_W + ry / HALF_H) / 2);
  const gy = Math.floor((ry / HALF_H - rx / HALF_W) / 2);
  return { x: gx, y: gy };
}

function getIslandCenterWorld(islandId: IslandId) {
  return isoToWorld(islandId, MAP_COLS / 2, MAP_ROWS / 2);
}

function drawIsoDiamond(
  ctx: CanvasRenderingContext2D,
  topX: number,
  topY: number,
  fill: string,
  stroke?: string,
  wScale = 1,
  hScale = 1
) {
  const hw = HALF_W * wScale;
  const hh = HALF_H * hScale;
  ctx.beginPath();
  ctx.moveTo(topX, topY);
  ctx.lineTo(topX + hw, topY + hh);
  ctx.lineTo(topX, topY + hh * 2);
  ctx.lineTo(topX - hw, topY + hh);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

export const WorldCanvas: React.FC<WorldCanvasProps> = ({
  state,
  buildRequest,
  onCancelBuildMode,
  onRotateBuildMode,
  onAttemptPlaceBuilding,
  onStartMoveBuilding,
  onSelectBuilding,
  onSelectCreature,
  onMovePlayer,
  onGatherResource,
  onNotify,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [viewportSize, setViewportSize] = useState({ w: 1200, h: 720 });
  const [zoom, setZoom] = useState(1.1);
  const [cameraCenter, setCameraCenter] = useState<{ x: number; y: number }>(
    () => getIslandCenterWorld(state.player.currentIslandId)
  );
  const [hoverTile, setHoverTile] = useState<{
    islandId: IslandId;
    x: number;
    y: number;
  } | null>(null);
  const [npcDialogue, setNpcDialogue] = useState<{
    name: string;
    role: string;
    text: string;
  } | null>(null);
  const [regionBanner, setRegionBanner] = useState<string | null>(null);
  const [movePickMode, setMovePickMode] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origCamX: number;
    origCamY: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    origCamX: 0,
    origCamY: 0,
  });

  const lastStepTimeRef = useRef<number>(0);
  const lastWalkAnimRef = useRef<number>(0);
  const roamingRef = useRef<RoamingPos[]>([]);

  const region = useMemo(
    () => getRegionConfig(state.player.currentIslandId),
    [state.player.currentIslandId]
  );

  // Measure container cleanly for crisp canvas resolution
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      setViewportSize({
        w: Math.max(320, el.clientWidth),
        h: Math.max(300, el.clientHeight),
      });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Center camera onto active island when island changes (keeps fixed camera during walk)
  useEffect(() => {
    setCameraCenter(getIslandCenterWorld(region.id));
    setRegionBanner(`${region.name} — ${region.biome}`);
    const t = window.setTimeout(() => setRegionBanner(null), 2200);
    return () => clearTimeout(t);
  }, [region.id, region.name, region.biome]);

  // Sync roaming creatures across all unlocked islands
  useEffect(() => {
    const next: RoamingPos[] = state.creatures.map((c, idx) => {
      const existing = roamingRef.current.find((r) => r.id === c.id);
      if (existing) return existing;
      const home = state.buildings.find((b) => b.id === c.habitatId);
      const islandId: IslandId = home?.islandId ?? 'starter';
      const baseX = home ? home.gridX + (idx % 2) : 12 + (idx % 3) * 2;
      const baseY = home ? home.gridY + 2 : 12;
      return {
        id: c.id,
        islandId,
        x: Math.max(2, Math.min(MAP_COLS - 3, baseX)),
        y: Math.max(2, Math.min(MAP_ROWS - 3, baseY)),
        facing: idx % 2 === 0 ? 'right' : 'left',
      };
    });
    roamingRef.current = next;
  }, [state.creatures, state.buildings]);

  // Gentle creature wandering
  useEffect(() => {
    const timer = window.setInterval(() => {
      const dirs: { dx: number; dy: number; dir: Direction4 }[] = [
        { dx: 1, dy: 0, dir: 'right' },
        { dx: -1, dy: 0, dir: 'left' },
        { dx: 0, dy: 1, dir: 'down' },
        { dx: 0, dy: -1, dir: 'up' },
      ];
      roamingRef.current = roamingRef.current.map((r) => {
        if (Math.random() > 0.45) return r;
        const pick = dirs[Math.floor(Math.random() * dirs.length)];
        const nx = r.x + pick.dx;
        const ny = r.y + pick.dy;
        const islandBuildings = state.buildings.filter(
          (b) => b.islandId === r.islandId
        );
        if (
          nx >= 2 &&
          ny >= 2 &&
          nx < MAP_COLS - 2 &&
          ny < MAP_ROWS - 2 &&
          isTileWalkable(r.islandId, nx, ny, islandBuildings)
        ) {
          return { ...r, x: nx, y: ny, facing: pick.dir };
        }
        return { ...r, facing: pick.dir };
      });
    }, 1800);
    return () => clearInterval(timer);
  }, [state.buildings]);

  const currentRegionBuildings = useMemo(
    () => state.buildings.filter((b) => b.islandId === region.id),
    [state.buildings, region.id]
  );

  const attemptStep = useCallback(
    (dx: number, dy: number, dir: Direction4) => {
      const now = performance.now();
      if (now - lastStepTimeRef.current < 95) return;
      lastStepTimeRef.current = now;

      const nx = state.player.x + dx;
      const ny = state.player.y + dy;

      const portal = region.portals.find((p) => p.x === nx && p.y === ny);
      if (portal) {
        const target = getRegionConfig(portal.targetIslandId);
        if (state.totalFocusMinutes < target.unlockFocusMinutes) {
          const remain = target.unlockFocusMinutes - state.totalFocusMinutes;
          onNotify(
            `${target.name} đang khóa! Cần thêm ${remain} phút Focus (${target.unlockFocusMinutes}p).`,
            'error'
          );
          onMovePlayer(state.player.x, state.player.y, dir);
          return;
        }
        onMovePlayer(portal.targetX, portal.targetY, dir, target.id);
        onNotify(`Đã qua cầu tới ${target.name}!`, 'success');
        return;
      }

      if (isTileWalkable(region.id, nx, ny, currentRegionBuildings)) {
        lastWalkAnimRef.current = now;
        onMovePlayer(nx, ny, dir);
      } else {
        onMovePlayer(state.player.x, state.player.y, dir);
      }
    },
    [
      state.player.x,
      state.player.y,
      state.totalFocusMinutes,
      region.id,
      region.portals,
      currentRegionBuildings,
      onMovePlayer,
      onNotify,
    ]
  );

  // Keyboard movement + E interact + R rotate + Esc cancel build mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape' && buildRequest) {
        onCancelBuildMode();
        return;
      }
      if ((e.key === 'r' || e.key === 'R') && buildRequest) {
        onRotateBuildMode();
        return;
      }

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        attemptStep(0, -1, 'up');
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        attemptStep(0, 1, 'down');
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        attemptStep(-1, 0, 'left');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        attemptStep(1, 0, 'right');
      } else if (e.key === 'e' || e.key === 'E' || e.key === ' ') {
        const px = state.player.x;
        const py = state.player.y;
        if (Math.abs(region.npc.x - px) + Math.abs(region.npc.y - py) <= 2) {
          setNpcDialogue({
            name: region.npc.name,
            role: region.npc.role,
            text: region.npc.dialogue,
          });
          return;
        }
        const nearNode = region.resourceNodes.find(
          (n) => Math.abs(n.x - px) + Math.abs(n.y - py) <= 2
        );
        if (nearNode) onGatherResource(nearNode.id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    attemptStep,
    buildRequest,
    onCancelBuildMode,
    onRotateBuildMode,
    onGatherResource,
    region.npc,
    region.resourceNodes,
    state.player.x,
    state.player.y,
  ]);

  // ==========================================================================
  // Main 2D Isometric Floating Islands Pixel Art Renderer
  // ==========================================================================
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const renderFrame = (nowMs: number) => {
      const tick = Math.floor(nowMs / 250);
      const W = viewportSize.w;
      const H = viewportSize.h;
      ctx.imageSmoothingEnabled = false;

      // 1. Pixel Fantasy Sky Gradient + Stars + Drifting Pixel Clouds
      const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
      skyGrad.addColorStop(0, '#16252F');
      skyGrad.addColorStop(0.45, '#203843');
      skyGrad.addColorStop(1, '#1A2D28');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, H);

      // Subtle twinkling pixel stars
      for (let i = 0; i < 42; i++) {
        const sx = (i * 197 + 41) % W;
        const sy = (i * 113 + 29) % Math.max(120, Math.floor(H * 0.65));
        const twinkle = (tick + i) % 7 === 0 ? 3 : 2;
        ctx.fillStyle =
          i % 3 === 0 ? 'rgba(231,199,122,0.5)' : 'rgba(220,245,255,0.35)';
        ctx.fillRect(sx, sy, twinkle, twinkle);
      }

      // Drifting pixel clouds
      for (let c = 0; c < 6; c++) {
        const speed = 0.008 + (c % 2) * 0.005;
        const drift = ((nowMs * speed + c * 260) % (W + 260)) - 130;
        const cy = 52 + (c % 3) * 145;
        const cloud = getPixelCloudSprite(c);
        const cw = 96 + (c % 2) * 32;
        const ch = 36 + (c % 2) * 12;
        ctx.drawImage(cloud, Math.round(drift), cy, cw, ch);
      }

      ctx.save();
      ctx.translate(Math.round(W / 2), Math.round(H / 2));
      ctx.scale(zoom, zoom);
      ctx.translate(Math.round(-cameraCenter.x), Math.round(-cameraCenter.y));

      // 2. Pixel Timber-and-Rope Bridges Connecting Floating Islands
      for (const link of BRIDGE_LINKS) {
        const aCenter = getIslandCenterWorld(link.from);
        const bCenter = getIslandCenterWorld(link.to);
        const toReg = getRegionConfig(link.to);
        const fromReg = getRegionConfig(link.from);
        const bothUnlocked =
          state.totalFocusMinutes >= toReg.unlockFocusMinutes &&
          state.totalFocusMinutes >= fromReg.unlockFocusMinutes;

        const steps = 20;
        for (let s = 3; s < steps - 2; s++) {
          const t = s / steps;
          const bx = Math.round(aCenter.x + (bCenter.x - aCenter.x) * t);
          const by = Math.round(
            aCenter.y +
              (bCenter.y - aCenter.y) * t +
              Math.sin(t * Math.PI) * -22
          );

          if (!bothUnlocked) {
            ctx.fillStyle = 'rgba(110, 130, 125, 0.25)';
            ctx.fillRect(bx - 9, by - 4, 18, 8);
            continue;
          }

          // Dark outline & underside beam
          ctx.fillStyle = '#1E1A24';
          ctx.fillRect(bx - 11, by - 6, 22, 15);
          ctx.fillStyle = '#52331E';
          ctx.fillRect(bx - 10, by + 4, 20, 4);
          // Alternating timber planks
          ctx.fillStyle = s % 2 === 0 ? '#9E6B43' : '#B88054';
          ctx.fillRect(bx - 10, by - 5, 20, 9);
          ctx.fillStyle = '#754C2C';
          ctx.fillRect(bx - 10, by - 1, 20, 1);
          // Rope posts every 3 planks
          if (s % 3 === 0) {
            ctx.fillStyle = '#4A2E1A';
            ctx.fillRect(bx - 10, by - 9, 3, 5);
            ctx.fillRect(bx + 7, by - 9, 3, 5);
            ctx.fillStyle = '#D9B87A';
            ctx.fillRect(bx - 9, by - 9, 2, 2);
            ctx.fillRect(bx + 8, by - 9, 2, 2);
          }
        }
      }

      // 3. Render Each Floating Isometric Pixel Island
      for (const isl of ISLAND_REGIONS) {
        const unlocked = state.totalFocusMinutes >= isl.unlockFocusMinutes;
        const isCurrent = isl.id === region.id;
        const grid = getRegionTileMap(isl.id);

        // Floating shadow underneath island
        const center = getIslandCenterWorld(isl.id);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
        ctx.fillRect(
          Math.round(center.x - 245),
          Math.round(center.y + 186),
          490,
          24
        );
        ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
        ctx.fillRect(
          Math.round(center.x - 210),
          Math.round(center.y + 206),
          420,
          12
        );

        // 3a. Isometric Pixel Art Terrain Tiles + Layered Cliff Strata
        for (let y = 0; y < MAP_ROWS; y++) {
          for (let x = 0; x < MAP_COLS; x++) {
            const tile = grid[y][x];
            const pos = isoToWorld(isl.id, x, y);
            const variant = (x * 3 + y * 5) % 4;
            const tileSprite = getIsoTileSprite(
              isl.id,
              tile,
              unlocked,
              variant,
              tick
            );
            ctx.drawImage(
              tileSprite,
              Math.round(pos.x - HALF_W),
              Math.round(pos.y),
              ISO_W,
              ISO_H
            );

            // Subtle isometric placement grid ONLY in active Build/Move mode
            if (buildRequest && isl.id === region.id) {
              drawIsoDiamond(
                ctx,
                pos.x,
                pos.y,
                'rgba(0,0,0,0)',
                'rgba(255,255,255,0.2)'
              );
            }

            // Ambient rune glow over unlocked portal shrines
            if (unlocked && tile === 'portal') {
              const pulse = tick % 2 === 0 ? 0.26 : 0.16;
              ctx.fillStyle = `rgba(116, 235, 213, ${pulse})`;
              ctx.fillRect(Math.round(pos.x - 8), Math.round(pos.y + 1), 16, 10);
            }

            // 3D Isometric Cliff Side on outer edges (y == MAP_ROWS-1 or x == MAP_COLS-1)
            const cliffDepth = unlocked ? 28 : 20;
            if (y === MAP_ROWS - 1) {
              // Left-facing bottom cliff edge with layered earth strata
              ctx.beginPath();
              ctx.moveTo(pos.x - HALF_W, pos.y + HALF_H);
              ctx.lineTo(pos.x, pos.y + ISO_H);
              ctx.lineTo(pos.x, pos.y + ISO_H + cliffDepth);
              ctx.lineTo(pos.x - HALF_W, pos.y + HALF_H + cliffDepth);
              ctx.closePath();
              ctx.fillStyle = unlocked ? '#5E4736' : '#2A3330';
              ctx.fill();

              if (unlocked) {
                // Grass overhang lip
                ctx.beginPath();
                ctx.moveTo(pos.x - HALF_W, pos.y + HALF_H);
                ctx.lineTo(pos.x, pos.y + ISO_H);
                ctx.lineTo(pos.x, pos.y + ISO_H + 5);
                ctx.lineTo(pos.x - HALF_W, pos.y + HALF_H + 5);
                ctx.closePath();
                ctx.fillStyle = isl.palette.grassB;
                ctx.fill();

                // Lower bedrock shadow stratum
                ctx.beginPath();
                ctx.moveTo(pos.x - HALF_W, pos.y + HALF_H + 17);
                ctx.lineTo(pos.x, pos.y + ISO_H + 17);
                ctx.lineTo(pos.x, pos.y + ISO_H + cliffDepth);
                ctx.lineTo(pos.x - HALF_W, pos.y + HALF_H + cliffDepth);
                ctx.closePath();
                ctx.fillStyle = '#3E2F24';
                ctx.fill();

                // Deterministic stone chunks & hanging vines
                if ((x + y) % 3 === 0) {
                  ctx.fillStyle = '#7A6B5D';
                  ctx.fillRect(Math.round(pos.x - 10), Math.round(pos.y + 15), 5, 4);
                }
                if (x % 4 === 1 && isl.id !== 'fire_forest') {
                  ctx.fillStyle = '#4A8E4D';
                  ctx.fillRect(Math.round(pos.x - 7), Math.round(pos.y + 11), 2, 10);
                  ctx.fillStyle = '#6AC26B';
                  ctx.fillRect(Math.round(pos.x - 7), Math.round(pos.y + 11), 1, 5);
                }
              }
            }
            if (x === MAP_COLS - 1) {
              // Right-facing bottom cliff edge with layered earth strata
              ctx.beginPath();
              ctx.moveTo(pos.x + HALF_W, pos.y + HALF_H);
              ctx.lineTo(pos.x, pos.y + ISO_H);
              ctx.lineTo(pos.x, pos.y + ISO_H + cliffDepth);
              ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H + cliffDepth);
              ctx.closePath();
              ctx.fillStyle = unlocked ? '#47362A' : '#212826';
              ctx.fill();

              if (unlocked) {
                ctx.beginPath();
                ctx.moveTo(pos.x + HALF_W, pos.y + HALF_H);
                ctx.lineTo(pos.x, pos.y + ISO_H);
                ctx.lineTo(pos.x, pos.y + ISO_H + 5);
                ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H + 5);
                ctx.closePath();
                ctx.fillStyle = isl.palette.grassA;
                ctx.fill();

                ctx.beginPath();
                ctx.moveTo(pos.x + HALF_W, pos.y + HALF_H + 17);
                ctx.lineTo(pos.x, pos.y + ISO_H + 17);
                ctx.lineTo(pos.x, pos.y + ISO_H + cliffDepth);
                ctx.lineTo(pos.x + HALF_W, pos.y + HALF_H + cliffDepth);
                ctx.closePath();
                ctx.fillStyle = '#2E221A';
                ctx.fill();

                if ((x + y) % 3 === 1) {
                  ctx.fillStyle = '#5E5348';
                  ctx.fillRect(Math.round(pos.x + 5), Math.round(pos.y + 16), 4, 4);
                }
              }
            }
          }
        }

        // Animated pixel waterfall / lava-fall spilling off starter / fire_forest / marsh
        if (
          unlocked &&
          (isl.id === 'starter' ||
            isl.id === 'aquatic_marsh' ||
            isl.id === 'fire_forest')
        ) {
          const wfPos = isoToWorld(isl.id, 23, MAP_ROWS - 1);
          const isLava = isl.id === 'fire_forest';
          const fallEdge = isLava ? '#B8360D' : '#327CA6';
          const fallColor = isLava ? '#FF7B29' : '#58B6E3';
          const foamColor = isLava ? '#FFD43B' : '#E7F5FF';
          const wx = Math.round(wfPos.x - 7);
          const wy = Math.round(wfPos.y + 11);

          ctx.fillStyle = fallEdge;
          ctx.fillRect(wx, wy, 14, 54);
          ctx.fillStyle = fallColor;
          ctx.fillRect(wx + 2, wy, 10, 54);
          // Animated falling streaks & crest foam
          const dropY = (tick * 7) % 42;
          const dropY2 = (tick * 7 + 21) % 42;
          ctx.fillStyle = foamColor;
          ctx.fillRect(wx + 2, wy, 10, 3);
          ctx.fillRect(wx + 3, wy + 4 + dropY, 3, 9);
          ctx.fillRect(wx + 8, wy + 4 + dropY2, 3, 8);
          // Mist / ember puff at bottom
          const mistShift = tick % 2 === 0 ? -1 : 1;
          ctx.fillStyle = isLava
            ? 'rgba(255, 212, 59, 0.55)'
            : 'rgba(231, 245, 255, 0.65)';
          ctx.fillRect(wx - 4 + mistShift, wy + 51, 22, 6);
          ctx.fillRect(wx - 1 - mistShift, wy + 47, 16, 5);
        }

        // Highlight active island border glow
        if (isCurrent) {
          const topPt = isoToWorld(isl.id, 0, 0);
          const rightPt = isoToWorld(isl.id, MAP_COLS, 0);
          const botPt = isoToWorld(isl.id, MAP_COLS, MAP_ROWS);
          const leftPt = isoToWorld(isl.id, 0, MAP_ROWS);
          ctx.beginPath();
          ctx.moveTo(topPt.x, topPt.y);
          ctx.lineTo(rightPt.x, rightPt.y);
          ctx.lineTo(botPt.x, botPt.y);
          ctx.lineTo(leftPt.x, leftPt.y);
          ctx.closePath();
          ctx.strokeStyle = 'rgba(231, 199, 122, 0.75)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // If locked: show Pixel Lock Badge in center of island
        if (!unlocked) {
          ctx.fillStyle = 'rgba(18, 26, 22, 0.88)';
          ctx.fillRect(center.x - 105, center.y - 26, 210, 56);
          ctx.strokeStyle = '#E7C77A';
          ctx.lineWidth = 2;
          ctx.strokeRect(center.x - 105, center.y - 26, 210, 56);
          ctx.fillStyle = '#FFE8A3';
          ctx.font = 'bold 13px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`🔒 ${isl.name}`, center.x, center.y - 4);
          ctx.fillStyle = '#FFA8A8';
          ctx.font = 'bold 11px monospace';
          ctx.fillText(
            `Cần ${isl.unlockFocusMinutes} phút Focus (thiếu ${
              isl.unlockFocusMinutes - state.totalFocusMinutes
            }p)`,
            center.x,
            center.y + 16
          );
          ctx.textAlign = 'left';
          continue;
        }

        // 3b. Build depth-sorted drawables on this unlocked island
        type Drawable = { depth: number; draw: () => void };
        const drawables: Drawable[] = [];

        // Trees & Rocks (detailed Pixel Art sprites from worldTileset)
        for (let y = 0; y < MAP_ROWS; y++) {
          for (let x = 0; x < MAP_COLS; x++) {
            const tile = grid[y][x];
            if (tile !== 'tree' && tile !== 'rock') continue;
            const pos = isoToWorld(isl.id, x, y);
            drawables.push({
              depth: x + y,
              draw: () => {
                if (tile === 'tree') {
                  const tSprite = getTreeSprite(isl.id, tick + (x % 2));
                  ctx.drawImage(
                    tSprite,
                    Math.round(pos.x - 13),
                    Math.round(pos.y - 21),
                    26,
                    30
                  );
                } else {
                  const rSprite = getRockSprite(isl.id);
                  ctx.drawImage(
                    rSprite,
                    Math.round(pos.x - 11),
                    Math.round(pos.y - 8),
                    22,
                    18
                  );
                }
              },
            });
          }
        }

        // Resource Nodes
        for (const node of isl.resourceNodes) {
          const pos = isoToWorld(isl.id, node.x, node.y);
          const readyAt = state.resourceCooldowns[node.id] ?? 0;
          const isReady = Date.now() >= readyAt;
          drawables.push({
            depth: node.x + node.y + 0.1,
            draw: () => {
              drawIsoDiamond(
                ctx,
                pos.x,
                pos.y,
                isReady ? 'rgba(231, 199, 122, 0.35)' : 'rgba(0,0,0,0.3)',
                isReady ? '#E7C77A' : '#64736B'
              );
              const itemSprite = getItemSprite(node.itemId);
              ctx.globalAlpha = isReady ? 1 : 0.45;
              ctx.drawImage(itemSprite, pos.x - 10, pos.y - 8, 20, 20);
              ctx.globalAlpha = 1;
            },
          });
        }

        // Placed Buildings on this island
        const islBuildings = state.buildings.filter((b) => b.islandId === isl.id);
        for (const b of islBuildings) {
          const botPt = isoToWorld(isl.id, b.gridX + b.width, b.gridY + b.height);
          const topPt = isoToWorld(isl.id, b.gridX, b.gridY);
          const rightPt = isoToWorld(isl.id, b.gridX + b.width, b.gridY);
          const leftPt = isoToWorld(isl.id, b.gridX, b.gridY + b.height);
          const centerPt = {
            x: (topPt.x + botPt.x) / 2,
            y: (topPt.y + botPt.y) / 2,
          };

          let cropStage: 'empty' | 'sprout' | 'ready' | undefined;
          if (b.type === 'farm_plot') {
            const farm = state.farms[b.id];
            if (!farm || !farm.cropType) cropStage = 'empty';
            else if (farm.readyAt && Date.now() >= farm.readyAt)
              cropStage = 'ready';
            else cropStage = 'sprout';
          }

          drawables.push({
            depth: b.gridX + b.gridY + b.width * 0.65 + b.height * 0.65,
            draw: () => {
              // Footprint isometric highlight base
              ctx.beginPath();
              ctx.moveTo(topPt.x, topPt.y);
              ctx.lineTo(rightPt.x, rightPt.y);
              ctx.lineTo(botPt.x, botPt.y);
              ctx.lineTo(leftPt.x, leftPt.y);
              ctx.closePath();
              ctx.fillStyle = 'rgba(0,0,0,0.22)';
              ctx.fill();
              ctx.strokeStyle = 'rgba(231, 199, 122, 0.35)';
              ctx.lineWidth = 1;
              ctx.stroke();

              // Warm ambient pixel glow for light-emitting buildings
              if (
                b.type === 'main_hall' ||
                b.type === 'decor_lantern' ||
                b.type === 'research_lab'
              ) {
                const glowRadius = b.type === 'main_hall' ? 40 : 28;
                const glowColor =
                  b.type === 'research_lab'
                    ? 'rgba(116, 235, 213, 0.22)'
                    : 'rgba(255, 214, 102, 0.24)';
                const grad = ctx.createRadialGradient(
                  centerPt.x,
                  centerPt.y - 6,
                  4,
                  centerPt.x,
                  centerPt.y - 6,
                  glowRadius
                );
                grad.addColorStop(0, glowColor);
                grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = grad;
                ctx.fillRect(
                  Math.round(centerPt.x - glowRadius),
                  Math.round(centerPt.y - 6 - glowRadius),
                  glowRadius * 2,
                  glowRadius * 2
                );
              }

              const bSprite = getBuildingSprite(
                b.type,
                b.level,
                b.rotation,
                cropStage
              );
              const sizePx = b.width === 1 ? 30 : 48;
              ctx.drawImage(
                bSprite,
                Math.round(centerPt.x - sizePx / 2),
                Math.round(centerPt.y - sizePx * 0.68),
                sizePx,
                sizePx
              );

              if (cropStage === 'ready') {
                const bounce = tick % 2 === 0 ? -3 : 0;
                ctx.fillStyle = '#1E1A24';
                ctx.fillRect(
                  Math.round(centerPt.x - 7),
                  Math.round(centerPt.y - sizePx * 0.8 + bounce - 1),
                  14,
                  14
                );
                ctx.fillStyle = '#FFE066';
                ctx.fillRect(
                  Math.round(centerPt.x - 6),
                  Math.round(centerPt.y - sizePx * 0.8 + bounce),
                  12,
                  12
                );
                ctx.fillStyle = '#1A251F';
                ctx.font = 'bold 10px monospace';
                ctx.fillText(
                  '!',
                  Math.round(centerPt.x - 2),
                  Math.round(centerPt.y - sizePx * 0.8 + 9 + bounce)
                );
              }
            },
          });
        }

        // NPC on this island (custom villager/sage sprite)
        {
          const pos = isoToWorld(isl.id, isl.npc.x, isl.npc.y);
          drawables.push({
            depth: isl.npc.x + isl.npc.y + 0.3,
            draw: () => {
              const npcSprite = getNpcSprite(isl.npc.id, tick);
              ctx.drawImage(
                npcSprite,
                Math.round(pos.x - 12),
                Math.round(pos.y - 21),
                24,
                30
              );
              const bobQ = tick % 2;
              ctx.fillStyle = '#1E1A24';
              ctx.fillRect(Math.round(pos.x - 5), Math.round(pos.y - 32 + bobQ), 10, 10);
              ctx.fillStyle = '#FFE8A3';
              ctx.fillRect(Math.round(pos.x - 4), Math.round(pos.y - 31 + bobQ), 8, 8);
              ctx.fillStyle = '#1A251F';
              ctx.font = 'bold 8px monospace';
              ctx.fillText('?', Math.round(pos.x - 2), Math.round(pos.y - 24 + bobQ));
            },
          });
        }

        // Roaming Creatures on this island
        for (const r of roamingRef.current) {
          if (r.islandId !== isl.id) continue;
          const creature = state.creatures.find((c) => c.id === r.id);
          if (!creature) continue;
          const pos = isoToWorld(isl.id, r.x, r.y);
          drawables.push({
            depth: r.x + r.y + 0.4,
            draw: () => {
              const sprite = getCreatureSpriteFrame(
                creature.speciesId,
                Date.now() - creature.moodUpdatedAt < 3000
                  ? creature.moodState
                  : 'idle',
                tick,
                r.facing
              );
              ctx.drawImage(sprite, Math.round(pos.x - 22), Math.round(pos.y - 30), 44, 44);
            },
          });
        }

        // Player Avatar (only on current island)
        if (isCurrent) {
          const pos = isoToWorld(isl.id, state.player.x, state.player.y);
          const isWalking = performance.now() - lastWalkAnimRef.current < 260;
          drawables.push({
            depth: state.player.x + state.player.y + 0.5,
            draw: () => {
              const pSprite = getPlayerSpriteFrame(
                state.player.direction,
                tick,
                isWalking
              );
              ctx.drawImage(
                pSprite,
                Math.round(pos.x - 14),
                Math.round(pos.y - 23),
                28,
                32
              );
            },
          });
        }

        drawables.sort((a, b) => a.depth - b.depth);
        for (const item of drawables) item.draw();

        // Ambient biome pixel particles (fireflies / golden pollen / embers / mist / crystal motes)
        const particleColor =
          isl.id === 'fire_forest'
            ? '#FF922B'
            : isl.id === 'spirit_mountain'
            ? '#E599F7'
            : isl.id === 'aquatic_marsh'
            ? '#99E9F2'
            : isl.id === 'rice_fields'
            ? '#FFE066'
            : '#C5F7A3';
        for (let m = 0; m < 10; m++) {
          const phase = nowMs * 0.0012 + m * 1.9;
          const gx = 4 + ((m * 7 + 3) % (MAP_COLS - 8));
          const gy = 3 + ((m * 5 + 2) % (MAP_ROWS - 6));
          const base = isoToWorld(isl.id, gx, gy);
          const mx = Math.round(base.x + Math.sin(phase) * 8);
          const my = Math.round(
            base.y - 12 - ((nowMs * 0.015 + m * 19) % 24)
          );
          const alpha = 0.35 + 0.35 * Math.sin(phase * 1.7);
          ctx.save();
          ctx.globalAlpha = Math.max(0.1, alpha);
          ctx.fillStyle = particleColor;
          ctx.fillRect(mx, my, 2, 2);
          ctx.restore();
        }

        // Island Floating Label at Top Corner
        const labelPt = isoToWorld(isl.id, 0, 0);
        ctx.fillStyle = 'rgba(18, 26, 22, 0.88)';
        ctx.fillRect(labelPt.x - 75, labelPt.y - 32, 150, 22);
        ctx.strokeStyle = isCurrent ? '#E7C77A' : '#496A56';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(labelPt.x - 75, labelPt.y - 32, 150, 22);
        ctx.fillStyle = isCurrent ? '#FFE8A3' : '#D7E9D2';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(isl.name, labelPt.x, labelPt.y - 17);
        ctx.textAlign = 'left';
      }

      // 4. Build / Move Mode Isometric Ghost Footprint (Green Valid / Red Invalid)
      if (buildRequest && hoverTile) {
        const cat = getBuildingCatalogItem(buildRequest.buildingType);
        const targetIsl = hoverTile.islandId;
        const check = validateBuildingPlacement(
          targetIsl,
          hoverTile.x,
          hoverTile.y,
          cat.width,
          cat.height,
          state.buildings,
          state.totalFocusMinutes,
          buildRequest.movingBuildingId
        );

        const topPt = isoToWorld(targetIsl, hoverTile.x, hoverTile.y);
        const rightPt = isoToWorld(
          targetIsl,
          hoverTile.x + cat.width,
          hoverTile.y
        );
        const botPt = isoToWorld(
          targetIsl,
          hoverTile.x + cat.width,
          hoverTile.y + cat.height
        );
        const leftPt = isoToWorld(
          targetIsl,
          hoverTile.x,
          hoverTile.y + cat.height
        );
        const centerPt = {
          x: (topPt.x + botPt.x) / 2,
          y: (topPt.y + botPt.y) / 2,
        };

        ctx.beginPath();
        ctx.moveTo(topPt.x, topPt.y);
        ctx.lineTo(rightPt.x, rightPt.y);
        ctx.lineTo(botPt.x, botPt.y);
        ctx.lineTo(leftPt.x, leftPt.y);
        ctx.closePath();
        ctx.fillStyle = check.valid
          ? 'rgba(72, 224, 114, 0.42)'
          : 'rgba(240, 74, 74, 0.45)';
        ctx.fill();
        ctx.strokeStyle = check.valid ? '#4CE878' : '#FF5C5C';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.save();
        ctx.globalAlpha = 0.78;
        const ghost = getBuildingSprite(
          buildRequest.buildingType,
          1,
          buildRequest.rotation
        );
        const sizePx = cat.width === 1 ? 30 : 48;
        ctx.drawImage(
          ghost,
          Math.round(centerPt.x - sizePx / 2),
          Math.round(centerPt.y - sizePx * 0.68),
          sizePx,
          sizePx
        );
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [
    viewportSize,
    zoom,
    cameraCenter,
    region,
    state.buildings,
    state.creatures,
    state.farms,
    state.player.direction,
    state.player.x,
    state.player.y,
    state.resourceCooldowns,
    state.totalFocusMinutes,
    buildRequest,
    hoverTile,
  ]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const wx = (sx - viewportSize.w / 2) / zoom + cameraCenter.x;
    const wy = (sy - viewportSize.h / 2) / zoom + cameraCenter.y;
    return { wx, wy };
  };

  const findHoveredIsoTile = (
    clientX: number,
    clientY: number
  ): { islandId: IslandId; x: number; y: number } | null => {
    const wpt = screenToWorld(clientX, clientY);
    if (!wpt) return null;
    // Check current island first, then all islands
    const ordered = [
      region,
      ...ISLAND_REGIONS.filter((r) => r.id !== region.id),
    ];
    for (const isl of ordered) {
      const t = worldToIsoTile(isl.id, wpt.wx, wpt.wy);
      if (t.x >= 0 && t.y >= 0 && t.x < MAP_COLS && t.y < MAP_ROWS) {
        return { islandId: isl.id, x: t.x, y: t.y };
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origCamX: cameraCenter.x,
      origCamY: cameraCenter.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        dragRef.current.moved = true;
        setCameraCenter({
          x: dragRef.current.origCamX - dx / zoom,
          y: dragRef.current.origCamY - dy / zoom,
        });
      }
    }
    const tile = findHoveredIsoTile(e.clientX, e.clientY);
    setHoverTile(tile);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved) return;

    const hit = findHoveredIsoTile(e.clientX, e.clientY);
    if (!hit) return;

    if (buildRequest) {
      onAttemptPlaceBuilding(hit.x, hit.y, hit.islandId);
      return;
    }

    if (movePickMode) {
      const anyClickedBuilding = state.buildings.find(
        (b) =>
          b.islandId === hit.islandId &&
          hit.x >= b.gridX &&
          hit.x < b.gridX + b.width &&
          hit.y >= b.gridY &&
          hit.y < b.gridY + b.height
      );
      if (anyClickedBuilding) {
        setMovePickMode(false);
        onStartMoveBuilding(anyClickedBuilding);
        return;
      }
      onNotify('Hãy bấm vào công trình muốn di chuyển (hoặc bấm Hủy).', 'info');
      return;
    }

    // Clicked another island
    if (hit.islandId !== region.id) {
      const clickedReg = getRegionConfig(hit.islandId);
      if (state.totalFocusMinutes < clickedReg.unlockFocusMinutes) {
        const missing = clickedReg.unlockFocusMinutes - state.totalFocusMinutes;
        onNotify(
          `${clickedReg.name} đang khóa! Cần thêm ${missing} phút Focus.`,
          'error'
        );
        return;
      }
      onMovePlayer(15, 11, 'down', clickedReg.id);
      onNotify(`Đã chuyển tới ${clickedReg.name}!`, 'success');
      return;
    }

    // Check Building click
    const clickedBuilding = currentRegionBuildings.find(
      (b) =>
        hit.x >= b.gridX &&
        hit.x < b.gridX + b.width &&
        hit.y >= b.gridY &&
        hit.y < b.gridY + b.height
    );
    if (clickedBuilding) {
      onSelectBuilding(clickedBuilding);
      return;
    }

    // Check Creature click
    const clickedCreature = roamingRef.current.find(
      (r) =>
        r.islandId === region.id &&
        Math.abs(r.x - hit.x) <= 1 &&
        Math.abs(r.y - hit.y) <= 1
    );
    if (clickedCreature) {
      onSelectCreature(clickedCreature.id);
      return;
    }

    // Check NPC click
    if (
      Math.abs(region.npc.x - hit.x) <= 1 &&
      Math.abs(region.npc.y - hit.y) <= 1
    ) {
      setNpcDialogue({
        name: region.npc.name,
        role: region.npc.role,
        text: region.npc.dialogue,
      });
      return;
    }

    // Check Resource Node click
    const clickedNode = region.resourceNodes.find(
      (n) => n.x === hit.x && n.y === hit.y
    );
    if (clickedNode) {
      onGatherResource(clickedNode.id);
      return;
    }

    // Otherwise step 1 tile toward clicked isometric tile
    const dx = hit.x - state.player.x;
    const dy = hit.y - state.player.y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx > 0) attemptStep(1, 0, 'right');
      else if (dx < 0) attemptStep(-1, 0, 'left');
    } else {
      if (dy > 0) attemptStep(0, 1, 'down');
      else if (dy < 0) attemptStep(0, -1, 'up');
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) =>
        Math.max(0.55, Math.min(2.1, Number((z - e.deltaY * 0.001).toFixed(2))))
      );
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full bg-[#131E26] overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        width={viewportSize.w}
        height={viewportSize.h}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onContextMenu={(e) => {
          e.preventDefault();
          if (buildRequest) {
            onCancelBuildMode();
            return;
          }
          const hit = findHoveredIsoTile(e.clientX, e.clientY);
          if (!hit) return;
          const b = state.buildings.find(
            (item) =>
              item.islandId === hit.islandId &&
              hit.x >= item.gridX &&
              hit.x < item.gridX + item.width &&
              hit.y >= item.gridY &&
              hit.y < item.gridY + item.height
          );
          if (b) {
            setMovePickMode(false);
            onStartMoveBuilding(b);
          }
        }}
        onPointerLeave={() => {
          dragRef.current.active = false;
          setHoverTile(null);
        }}
        className="w-full h-full block pixelated touch-none cursor-grab active:cursor-grabbing"
        style={{ imageRendering: 'pixelated' }}
      />

      {/* Top-Left: Quick Floating Island Pills (Isometric Archipelago Switcher) */}
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5 max-w-[75%]">
        {ISLAND_REGIONS.map((isl) => {
          const unlocked = state.totalFocusMinutes >= isl.unlockFocusMinutes;
          const active = isl.id === region.id;
          return (
            <button
              key={isl.id}
              type="button"
              onClick={() => {
                if (!unlocked) {
                  setCameraCenter(getIslandCenterWorld(isl.id));
                  onNotify(
                    `${isl.name} cần ${isl.unlockFocusMinutes} phút Focus (thiếu ${
                      isl.unlockFocusMinutes - state.totalFocusMinutes
                    }p).`,
                    'info'
                  );
                  return;
                }
                if (!active) {
                  onMovePlayer(15, 11, 'down', isl.id);
                } else {
                  setCameraCenter(getIslandCenterWorld(isl.id));
                }
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap shadow-md transition ${
                active
                  ? 'bg-[#355540]/95 border-[#E7C77A] text-[#FFE8A3]'
                  : unlocked
                  ? 'bg-[#15201A]/90 border-[#435E4D] text-[#D7E9D2] hover:border-[#E7C77A]'
                  : 'bg-[#141A1D]/85 border-[#3A4046] text-[#9AA6AD]'
              }`}
            >
              {unlocked ? (
                <Compass className="w-3 h-3 text-[#E7C77A]" />
              ) : (
                <Lock className="w-3 h-3 text-[#FFA8A8]" />
              )}
              <span>{isl.name}</span>
              {!unlocked && (
                <span className="font-mono text-[10px] text-[#FFA8A8]">
                  ({isl.unlockFocusMinutes}p)
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Transition Banner */}
      {regionBanner && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 px-5 py-2 rounded-xl bg-[#131C17]/95 border-2 border-[#E7C77A] text-center shadow-2xl">
          <div className="font-pixel text-sm text-[#FFE8A3]">{regionBanner}</div>
        </div>
      )}

      {/* Build Mode / Quick Move Toggle */}
      {!buildRequest && (
        <div className="absolute top-3 right-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMovePickMode((v) => {
                const next = !v;
                if (next) {
                  onNotify(
                    'Chạm vào bất kỳ công trình nào trên bản đồ để di chuyển!',
                    'info'
                  );
                }
                return next;
              });
            }}
            title="Chọn công trình bất kỳ trên bản đồ để di chuyển vị trí"
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 text-xs font-bold shadow-xl transition ${
              movePickMode
                ? 'bg-[#355540] border-[#FFE066] text-[#FFE8A3]'
                : 'bg-[#15201A]/90 border-[#435E4D] text-[#D7E9D2] hover:border-[#E7C77A]'
            }`}
          >
            <Move className="w-3.5 h-3.5 text-[#74C0FC]" />
            <span>{movePickMode ? 'Đang chọn công trình... (Hủy)' : 'Di chuyển CT'}</span>
          </button>
        </div>
      )}

      {/* Build Mode Floating Bar */}
      {buildRequest && (
        <div className="absolute top-3 right-3 flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-[#15201A]/95 border-2 border-[#E7C77A] text-xs shadow-xl">
          <span className="font-semibold text-[#FFE8A3]">
            {buildRequest.mode === 'place' ? 'Đặt công trình:' : 'Di chuyển:'}{' '}
            {getBuildingCatalogItem(buildRequest.buildingType).name}
            {buildRequest.mode === 'place' &&
              (() => {
                const c = getBuildingCatalogItem(buildRequest.buildingType);
                return ` (${c.costCoins}c · ${c.costWood} Gỗ · ${c.costStone} Đá)`;
              })()}
          </span>
          <span className="text-[#9EB7A6] hidden md:inline">
            (Ô Xanh = Hợp lệ • Ô Đỏ = Cấm/Trùng)
          </span>
          <button
            type="button"
            onClick={onRotateBuildMode}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#273930] hover:bg-[#334A3E] border border-[#496956] text-white"
          >
            <RotateCw className="w-3.5 h-3.5" />
            Xoay ({buildRequest.rotation}°)
          </button>
          <button
            type="button"
            onClick={onCancelBuildMode}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#4A2525] hover:bg-[#623131] border border-[#8A4444] text-white"
          >
            <X className="w-3.5 h-3.5" />
            Hủy
          </button>
        </div>
      )}

      {/* Bottom-Right Zoom & Recenter Controls */}
      <div className="absolute bottom-20 right-3 flex flex-col gap-1.5 bg-[#131C17]/90 p-1.5 rounded-xl border border-[#3B5444]">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.1, Number((z + 0.15).toFixed(2))))}
          title="Phóng to"
          className="w-8 h-8 flex items-center justify-center rounded-lg bg-[#23332A] hover:bg-[#344C3E] text-[#E6F2EA]"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
          title="Thu nhỏ (nhìn toàn bộ quần đảo)"
          className="w-8 h-8 flex items-center justify-center rounded-lg bg-[#23332A] hover:bg-[#344C3E] text-[#E6F2EA]"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setCameraCenter(getIslandCenterWorld(region.id));
            setZoom(1.1);
          }}
          title="Căn giữa đảo hiện tại"
          className="w-8 h-8 flex items-center justify-center rounded-lg bg-[#355240] hover:bg-[#446A52] text-[#FFE8A3]"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom-Left D-pad */}
      <div className="absolute bottom-20 left-3 flex items-end gap-2">
        <div className="grid grid-cols-3 gap-1 bg-[#131C17]/85 p-1.5 rounded-xl border border-[#3B5444]">
          <div />
          <button
            type="button"
            onClick={() => attemptStep(0, -1, 'up')}
            aria-label="Đi lên"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#23332A] active:bg-[#3A5645] text-[#E6F2EA]"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <div />
          <button
            type="button"
            onClick={() => attemptStep(-1, 0, 'left')}
            aria-label="Sang trái"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#23332A] active:bg-[#3A5645] text-[#E6F2EA]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const px = state.player.x;
              const py = state.player.y;
              const nearNode = region.resourceNodes.find(
                (n) => Math.abs(n.x - px) + Math.abs(n.y - py) <= 2
              );
              if (nearNode) onGatherResource(nearNode.id);
              else if (
                Math.abs(region.npc.x - px) + Math.abs(region.npc.y - py) <= 2
              ) {
                setNpcDialogue({
                  name: region.npc.name,
                  role: region.npc.role,
                  text: region.npc.dialogue,
                });
              }
            }}
            title="Tương tác / Thu thập (E)"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#355240] active:bg-[#497058] text-[#FFE8A3]"
          >
            <Hand className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => attemptStep(1, 0, 'right')}
            aria-label="Sang phải"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#23332A] active:bg-[#3A5645] text-[#E6F2EA]"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <div />
          <button
            type="button"
            onClick={() => attemptStep(0, 1, 'down')}
            aria-label="Đi xuống"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#23332A] active:bg-[#3A5645] text-[#E6F2EA]"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
          <div />
        </div>
      </div>

      {/* NPC Dialogue Box */}
      {npcDialogue && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 w-[92%] max-w-lg bg-[#15201A]/95 border-2 border-[#E7C77A] rounded-xl p-4 shadow-2xl z-30">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#E7C77A]" />
              <div>
                <div className="font-pixel text-sm text-[#FFE8A3]">
                  {npcDialogue.name}
                </div>
                <div className="text-[11px] text-[#9EB7A6]">
                  {npcDialogue.role}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setNpcDialogue(null)}
              className="p-1 rounded hover:bg-[#283B30] text-[#B7CBBF]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="mt-2.5 text-xs sm:text-sm text-[#F4F2E8] leading-relaxed">
            “{npcDialogue.text}”
          </p>
        </div>
      )}
    </div>
  );
};
