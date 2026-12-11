import { getCreatureSpecies } from '../data/gameData';
import {
  BuildingType,
  CreatureAnimState,
  Direction4,
  ItemId,
} from '../types/game';

export const HD_SIZE = 80;
export const STAGE_WIDTH = 256;
export const STAGE_HEIGHT = 144;

export class PixelGrid80 {
  private buf: string[][];
  private layerId: number[][];
  private currentLayer: number;

  constructor() {
    this.buf = Array.from({ length: HD_SIZE }, () =>
      Array(HD_SIZE).fill('.')
    );
    this.layerId = Array.from({ length: HD_SIZE }, () =>
      Array(HD_SIZE).fill(0)
    );
    this.currentLayer = 1;
  }

  nextLayer(): void {
    this.currentLayer++;
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && x < HD_SIZE && y >= 0 && y < HD_SIZE;
  }

  set(x: number, y: number, key: string, force = false): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy) || (!force && key === '.')) return;
    this.buf[iy][ix] = key;
    this.layerId[iy][ix] = this.currentLayer;
  }

  ellipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    mid: string,
    hi?: string,
    sh?: string,
    angleDeg = 0
  ): void {
    this.nextLayer();
    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const maxR = Math.ceil(Math.max(rx, ry)) + 1;
    for (let dy = -maxR; dy <= maxR; dy++) {
      for (let dx = -maxR; dx <= maxR; dx++) {
        const u = dx * cos + dy * sin;
        const v = -dx * sin + dy * cos;
        const d = (u * u) / (rx * rx) + (v * v) / (ry * ry);
        if (d <= 1) {
          const light =
            -0.62 * (dx / Math.max(1, rx)) - 0.78 * (dy / Math.max(1, ry));
          let col = mid;
          if (hi && light > 0.36 && d < 0.85) col = hi;
          else if (sh && (light < -0.34 || d > 0.84)) col = sh;
          this.set(cx + dx, cy + dy, col);
        }
      }
    }
  }

  taperedCurve(
    x0: number,
    y0: number,
    cx: number,
    cy: number,
    x1: number,
    y1: number,
    r0: number,
    r1: number,
    mid: string,
    hi?: string,
    sh?: string,
    steps = 44
  ): void {
    this.nextLayer();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const omt = 1 - t;
      const px = omt * omt * x0 + 2 * omt * t * cx + t * t * x1;
      const py = omt * omt * y0 + 2 * omt * t * cy + t * t * y1;
      const r = r0 + (r1 - r0) * t;
      const ir = Math.ceil(r);
      for (let dy = -ir; dy <= ir; dy++) {
        for (let dx = -ir; dx <= ir; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 <= r * r + 0.25) {
            const light =
              -0.6 * (dx / Math.max(1, r)) - 0.8 * (dy / Math.max(1, r));
            let col = mid;
            if (hi && light > 0.32 && d2 < r * r * 0.72) col = hi;
            else if (sh && (light < -0.35 || d2 > r * r * 0.76)) col = sh;
            this.set(px + dx, py + dy, col);
          }
        }
      }
    }
  }

  leaf(
    x0: number,
    y0: number,
    cx: number,
    cy: number,
    x1: number,
    y1: number,
    maxW: number,
    mid: string,
    hi: string,
    sh: string,
    sameLayer = false
  ): void {
    if (!sameLayer) this.nextLayer();
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const omt = 1 - t;
      const px = omt * omt * x0 + 2 * omt * t * cx + t * t * x1;
      const py = omt * omt * y0 + 2 * omt * t * cy + t * t * y1;
      const r = Math.max(0.7, maxW * Math.sin(Math.pow(t, 0.72) * Math.PI));
      const ir = Math.ceil(r);
      for (let dy = -ir; dy <= ir; dy++) {
        for (let dx = -ir; dx <= ir; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 <= r * r + 0.15) {
            let col = mid;
            if (d2 <= Math.max(0.6, r * 0.35) ** 2 || dy < -r * 0.3) col = hi;
            else if (dy > r * 0.35 || t > 0.85) col = sh;
            this.set(px + dx, py + dy, col);
          }
        }
      }
    }
  }

  flameWisp(
    bx: number,
    by: number,
    tx: number,
    ty: number,
    baseR: number,
    outerCol: string,
    innerCol: string
  ): void {
    this.taperedCurve(
      bx,
      by,
      (bx + tx) / 2 - 2,
      (by + ty) / 2,
      tx,
      ty,
      baseR,
      0.7,
      outerCol
    );
    this.taperedCurve(
      bx,
      by,
      (bx + tx) / 2 - 1,
      (by + ty) / 2 + 1,
      (bx + tx * 2) / 3,
      (by + ty * 2) / 3,
      Math.max(1, baseR * 0.55),
      0.5,
      innerCol
    );
  }

  animeEye(
    cx: number,
    cy: number,
    w: number,
    h: number,
    irisCol = 'd',
    gazeX = -0.3
  ): void {
    const rx = w / 2;
    const ry = h / 2;
    for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
      for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
        if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1) {
          this.set(cx + dx, cy + dy, 'k', true);
        }
      }
    }
    this.set(
      cx + Math.round(gazeX),
      cy + Math.max(1, Math.floor(ry * 0.4)),
      irisCol,
      true
    );
    this.set(
      cx - Math.max(0, Math.floor(rx * 0.35)),
      cy - Math.max(0, Math.floor(ry * 0.4)),
      'w',
      true
    );
    if (w >= 4 && h >= 5) {
      this.set(
        cx - Math.max(0, Math.floor(rx * 0.35)) + 1,
        cy - Math.max(0, Math.floor(ry * 0.4)),
        'w',
        true
      );
    }
  }

  flower(
    cx: number,
    cy: number,
    radius: number,
    petalCol = 'w',
    centerCol = 'y'
  ): void {
    this.nextLayer();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      this.ellipse(
        cx + Math.cos(a) * radius * 0.65,
        cy + Math.sin(a) * radius * 0.65,
        radius * 0.46,
        radius * 0.46,
        petalCol
      );
    }
    this.ellipse(
      cx,
      cy,
      Math.max(1.4, radius * 0.34),
      Math.max(1.4, radius * 0.34),
      centerCol
    );
  }

  ricePanicle(
    x0: number,
    y0: number,
    cx: number,
    cy: number,
    x1: number,
    y1: number,
    mid: string,
    hi: string,
    sh: string
  ): void {
    for (let i = 0; i <= 13; i++) {
      const t = i / 13;
      const omt = 1 - t;
      const px = omt * omt * x0 + 2 * omt * t * cx + t * t * x1;
      const py = omt * omt * y0 + 2 * omt * t * cy + t * t * y1;
      const s = 0.65 + Math.sin(t * Math.PI) * 0.55;
      const off = (i % 2 === 0 ? -1 : 1) * 2.4 * s;
      const ang = (i % 2 === 0 ? -28 : 28) + (x1 > x0 ? 25 : -25);
      this.ellipse(px + off, py, 3.1 * s, 1.9 * s, mid, hi, sh, ang);
      this.ellipse(
        px - off * 0.6,
        py + 1.2,
        2.7 * s,
        1.7 * s,
        mid,
        hi,
        sh,
        -ang * 0.5
      );
    }
  }

  swirl(cx: number, cy: number, r: number, col: string): void {
    for (let a = 0; a < Math.PI * 2.4; a += 0.25) {
      const cr = (a / (Math.PI * 2.4)) * r;
      const ix = Math.round(cx + Math.cos(a) * cr);
      const iy = Math.round(cy + Math.sin(a) * cr);
      if (
        this.inBounds(ix, iy) &&
        this.buf[iy][ix] !== '.' &&
        this.buf[iy][ix] !== 'k'
      ) {
        this.buf[iy][ix] = col;
      }
    }
  }

  poly(
    pts: Array<[number, number]>,
    mid: string,
    hi?: string,
    sh?: string,
    sameLayer = false
  ): void {
    if (pts.length < 3) return;
    if (!sameLayer) this.nextLayer();
    let minX = HD_SIZE;
    let maxX = -1;
    let minY = HD_SIZE;
    let maxY = -1;
    let sumX = 0;
    let sumY = 0;
    for (const [px, py] of pts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      sumX += px;
      sumY += py;
    }
    const cx = sumX / pts.length;
    const cy = sumY / pts.length;
    const spanX = Math.max(1, (maxX - minX) / 2);
    const spanY = Math.max(1, (maxY - minY) / 2);
    const xStart = Math.max(0, Math.floor(minX));
    const xEnd = Math.min(HD_SIZE - 1, Math.ceil(maxX));
    const yStart = Math.max(0, Math.floor(minY));
    const yEnd = Math.min(HD_SIZE - 1, Math.ceil(maxY));

    const pointInPoly = (x: number, y: number): boolean => {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const xi = pts[i][0];
        const yi = pts[i][1];
        const xj = pts[j][0];
        const yj = pts[j][1];
        const intersect =
          yi > y !== yj > y &&
          x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
        if (intersect) inside = !inside;
      }
      return inside;
    };

    for (let y = yStart; y <= yEnd; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        if (!pointInPoly(x + 0.01, y + 0.01)) continue;
        const light =
          -0.6 * ((x - cx) / spanX) - 0.8 * ((y - cy) / spanY);
        let col = mid;
        if (hi && light > 0.34) col = hi;
        else if (sh && light < -0.32) col = sh;
        this.set(x, y, col);
      }
    }
  }

  clipPoly(pts: Array<[number, number]>, col: string): void {
    if (pts.length < 3) return;
    let minX = HD_SIZE;
    let maxX = -1;
    let minY = HD_SIZE;
    let maxY = -1;
    for (const [px, py] of pts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const xStart = Math.max(0, Math.floor(minX));
    const xEnd = Math.min(HD_SIZE - 1, Math.ceil(maxX));
    const yStart = Math.max(0, Math.floor(minY));
    const yEnd = Math.min(HD_SIZE - 1, Math.ceil(maxY));
    for (let y = yStart; y <= yEnd; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const xi = pts[i][0];
          const yi = pts[i][1];
          const xj = pts[j][0];
          const yj = pts[j][1];
          const intersect =
            yi > y !== yj > y &&
            x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
          if (intersect) inside = !inside;
        }
        if (
          inside &&
          this.buf[y][x] !== '.' &&
          this.buf[y][x] !== 'k'
        ) {
          this.buf[y][x] = col;
        }
      }
    }
  }

  ring(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    thickness: number,
    mid: string,
    hi?: string,
    sh?: string
  ): void {
    this.nextLayer();
    const maxR = Math.ceil(Math.max(rx, ry) + thickness) + 1;
    const innerRx = Math.max(0.5, rx - thickness);
    const innerRy = Math.max(0.5, ry - thickness);
    for (let dy = -maxR; dy <= maxR; dy++) {
      for (let dx = -maxR; dx <= maxR; dx++) {
        const dOuter = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
        const dInner =
          (dx * dx) / (innerRx * innerRx) + (dy * dy) / (innerRy * innerRy);
        if (dOuter <= 1 && dInner >= 1) {
          const light =
            -0.6 * (dx / Math.max(1, rx)) - 0.8 * (dy / Math.max(1, ry));
          let col = mid;
          if (hi && light > 0.34) col = hi;
          else if (sh && light < -0.34) col = sh;
          this.set(cx + dx, cy + dy, col);
        }
      }
    }
  }

  build(): string[] {
    const out = this.buf.map((r) => [...r]);
    for (let y = 1; y < HD_SIZE - 1; y++) {
      for (let x = 1; x < HD_SIZE - 1; x++) {
        const cur = this.buf[y][x];
        const lid = this.layerId[y][x];
        if (cur === '.' || cur === 'k' || cur === 'w') continue;
        const rL = this.layerId[y][x + 1];
        const dL = this.layerId[y + 1][x];
        if (
          ((rL > 0 && rL < lid - 1) || (dL > 0 && dL < lid - 1)) &&
          cur !== 'Y' &&
          cur !== 'G' &&
          cur !== 'U'
        ) {
          out[y][x] = 'k';
        }
      }
    }
    for (let y = 0; y < HD_SIZE; y++) {
      for (let x = 0; x < HD_SIZE; x++) {
        if (
          this.buf[y][x] === '.' &&
          ((y > 0 && this.buf[y - 1][x] !== '.') ||
            (y < HD_SIZE - 1 && this.buf[y + 1][x] !== '.') ||
            (x > 0 && this.buf[y][x - 1] !== '.') ||
            (x < HD_SIZE - 1 && this.buf[y][x + 1] !== '.'))
        ) {
          out[y][x] = 'k';
        }
      }
    }
    return out.map((r) => r.join(''));
  }
}

export function drawGrid80(
  ctx: CanvasRenderingContext2D,
  grid: string[],
  palette: Record<string, string>,
  scale = 1,
  offsetX = 0,
  offsetY = 0
): void {
  ctx.imageSmoothingEnabled = false;
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = palette[row[x]];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(offsetX + x * scale, offsetY + y * scale, scale, scale);
    }
  });
}

// ============================================================================
// 9 Original Vietnamese-Nature Creatures (80x80 PixelGrid80 Art)
// ============================================================================

interface CreatureArtBundle {
  grid: string[];
  palette: Record<string, string>;
  eyeCoords: Array<{ x: number; y: number }>;
  lidColor?: string;
}

const PALETTE_001: Record<string, string> = {
  k: '#1e1c1a',
  g: '#64a63a',
  G: '#a3d95b',
  d: '#3b6e24',
  y: '#e6bc5a',
  Y: '#fae39c',
  h: '#bd8c34',
  c: '#fff9ef',
  C: '#efe1c4',
  p: '#f48fb1',
  r: '#9f3548',
  w: '#ffffff',
};

function create001_HatLua(): string[] {
  const g = new PixelGrid80();
  g.leaf(30, 56, 17, 56, 14, 49, 4.2, 'g', 'G', 'd');
  g.leaf(50, 56, 63, 56, 66, 49, 4.2, 'g', 'G', 'd');
  g.ellipse(32, 65, 3.8, 3.2, 'g', 'G', 'd');
  g.ellipse(47, 65, 3.8, 3.2, 'g', 'G', 'd');
  g.leaf(40, 24, 34, 13, 39, 5, 4.5, 'g', 'G', 'd');
  g.leaf(41, 24, 51, 14, 60, 18, 4.6, 'g', 'G', 'd');
  g.ellipse(40, 44, 15, 18, 'c', 'w', 'C');
  g.taperedCurve(27, 54, 20, 42, 24, 24, 7.5, 1.5, 'y', 'Y', 'h');
  g.taperedCurve(53, 54, 60, 42, 56, 24, 7.5, 1.5, 'y', 'Y', 'h');
  g.leaf(40, 62, 29, 58, 25, 44, 5.2, 'g', 'G', 'd');
  g.leaf(40, 62, 51, 58, 55, 44, 5.2, 'g', 'G', 'd');
  g.ellipse(40, 58, 8.5, 6.5, 'y', 'Y', 'h');
  g.animeEye(33, 42, 4.4, 5.6, 'd', -0.4);
  g.animeEye(45, 42, 4.2, 5.4, 'd', -0.4);
  g.ellipse(29, 46, 2.2, 1.4, 'p');
  g.ellipse(49, 46, 2.2, 1.4, 'p');
  g.ellipse(39, 48, 2.6, 2.2, 'r', 'p');
  return g.build();
}

const PALETTE_002: Record<string, string> = {
  k: '#1c2317',
  g: '#67a83c',
  G: '#a9df5f',
  d: '#3d6d22',
  c: '#fffaf0',
  C: '#efe1c4',
  w: '#ffffff',
  y: '#facc15',
  p: '#f48fb1',
};

function create002_BongLua(): string[] {
  const g = new PixelGrid80();
  g.leaf(44, 42, 59, 32, 74, 38, 4.4, 'g', 'G', 'd');
  g.leaf(44, 46, 61, 41, 75, 49, 4.2, 'g', 'G', 'd');
  g.leaf(43, 50, 58, 48, 70, 57, 3.8, 'g', 'G', 'd');
  g.taperedCurve(36, 54, 33, 62, 28, 70, 3.0, 1.6, 'g', 'G', 'd');
  g.taperedCurve(42, 54, 44, 62, 48, 70, 3.0, 1.6, 'g', 'G', 'd');
  g.leaf(33, 42, 24, 42, 17, 36, 2.8, 'g', 'G', 'd');
  g.leaf(43, 42, 49, 46, 53, 52, 2.6, 'g', 'G', 'd');
  g.leaf(38, 40, 33, 50, 30, 58, 4.4, 'g', 'G', 'd');
  g.leaf(38, 40, 43, 50, 46, 58, 4.4, 'g', 'G', 'd');
  g.leaf(38, 40, 38, 52, 38, 61, 4.8, 'G', 'G', 'g');
  g.ellipse(37, 29, 10.5, 9.5, 'c', 'w', 'C');
  g.leaf(38, 19, 36, 12, 41, 6, 4.0, 'g', 'G', 'd');
  g.leaf(38, 19, 29, 20, 24, 27, 4.6, 'g', 'G', 'd');
  g.leaf(38, 19, 46, 20, 51, 27, 4.6, 'g', 'G', 'd');
  g.flower(27, 21, 5.2, 'w', 'y');
  g.flower(47, 21, 5.2, 'w', 'y');
  g.animeEye(32, 30, 3.8, 4.8, 'd', -0.4);
  g.animeEye(42, 30, 3.6, 4.6, 'd', -0.4);
  g.set(36, 34, 'p', true);
  g.set(37, 34, 'p', true);
  return g.build();
}

const PALETTE_003: Record<string, string> = {
  k: '#1e1c14',
  y: '#ebb948',
  Y: '#fce38a',
  o: '#bd8524',
  g: '#63a338',
  G: '#a3dc58',
  d: '#386820',
  c: '#fffaf0',
  w: '#ffffff',
};

function create003_LuaChinCuiDau(): string[] {
  const g = new PixelGrid80();
  g.leaf(36, 38, 20, 35, 9, 48, 5.2, 'g', 'G', 'd');
  g.leaf(44, 38, 60, 35, 71, 48, 5.2, 'g', 'G', 'd');
  g.leaf(34, 42, 18, 44, 11, 57, 4.6, 'g', 'G', 'd');
  g.leaf(46, 42, 62, 44, 69, 57, 4.6, 'g', 'G', 'd');
  g.taperedCurve(36, 52, 30, 62, 24, 72, 3.8, 2.2, 'g', 'G', 'd');
  g.taperedCurve(44, 52, 50, 62, 56, 72, 3.8, 2.2, 'g', 'G', 'd');
  g.ellipse(40, 42, 6.5, 10, 'g', 'G', 'd');
  g.leaf(40, 43, 27, 49, 20, 62, 5.2, 'y', 'Y', 'o');
  g.leaf(40, 43, 53, 49, 60, 62, 5.2, 'y', 'Y', 'o');
  g.leaf(40, 44, 34, 54, 32, 66, 4.8, 'y', 'Y', 'o');
  g.leaf(40, 44, 46, 54, 48, 66, 4.8, 'y', 'Y', 'o');
  g.leaf(40, 43, 40, 54, 40, 64, 4.5, 'Y', 'Y', 'y');
  g.ricePanicle(38, 17, 20, 8, 11, 33, 'y', 'Y', 'o');
  g.ricePanicle(42, 17, 60, 8, 69, 33, 'y', 'Y', 'o');
  g.leaf(40, 18, 38, 11, 40, 5, 3.8, 'y', 'Y', 'o');
  g.leaf(40, 19, 31, 16, 27, 20, 3.6, 'y', 'Y', 'o');
  g.leaf(40, 19, 49, 16, 53, 20, 3.6, 'y', 'Y', 'o');
  g.ellipse(40, 27, 8.5, 7.5, 'c', 'w');
  g.leaf(40, 35, 34, 34, 30, 30, 3.2, 'y', 'Y', 'o');
  g.leaf(40, 35, 46, 34, 50, 30, 3.2, 'y', 'Y', 'o');
  g.animeEye(36, 27, 3.6, 4.0, 'g', -0.4);
  g.animeEye(44, 27, 3.6, 4.0, 'g', -0.4);
  return g.build();
}

const PALETTE_004: Record<string, string> = {
  k: '#1c1413',
  r: '#dc2626',
  R: '#f87171',
  d: '#7f1d1d',
  o: '#f97316',
  y: '#facc15',
  b: '#292524',
  w: '#ffffff',
};

function create004_KienLua(): string[] {
  const g = new PixelGrid80();
  [
    [34, 46, 26, 56, 22, 65],
    [40, 47, 36, 58, 33, 66],
    [52, 48, 52, 58, 50, 66],
    [31, 47, 20, 54, 16, 63],
    [43, 47, 43, 58, 41, 67],
    [57, 47, 64, 56, 66, 64],
  ].forEach(([x0, y0, cx, cy, x1, y1], i) => {
    g.taperedCurve(x0, y0, cx, cy, x1, y1, 2.3, 1.1, i % 2 ? 'r' : 'b', 'R', 'd');
  });
  g.ellipse(54, 40, 13, 11, 'b', 'd', 'k', -15);
  g.flameWisp(46, 38, 58, 30, 4.5, 'o', 'y');
  g.flameWisp(50, 45, 65, 38, 4.0, 'o', 'y');
  g.ellipse(39, 43, 7.5, 6.2, 'r', 'R', 'd');
  g.taperedCurve(23, 30, 15, 19, 9, 22, 1.9, 1.0, 'o', 'y', 'r');
  g.taperedCurve(28, 29, 26, 17, 32, 14, 1.9, 1.0, 'o', 'y', 'r');
  g.ellipse(26, 38, 10.5, 9.5, 'r', 'R', 'd');
  g.flameWisp(26, 31, 31, 22, 3.8, 'o', 'y');
  g.animeEye(21, 39, 3.8, 4.6, 'y', -0.4);
  g.animeEye(29, 39, 3.4, 4.4, 'y', -0.4);
  g.taperedCurve(19, 44, 15, 47, 17, 49, 2.2, 0.8, 'o', 'y', 'd');
  return g.build();
}

const PALETTE_005: Record<string, string> = {
  k: '#1c1413',
  r: '#dc2626',
  R: '#ef4444',
  d: '#7f1d1d',
  o: '#f97316',
  y: '#fde047',
  b: '#292524',
  w: '#fff7ed',
  p: '#fed7aa',
};

function create005_KienCanh(): string[] {
  const g = new PixelGrid80();
  g.ellipse(49, 22, 19, 7.5, 'w', 'w', 'p', -24);
  g.ellipse(52, 30, 15, 6.0, 'p', 'w', 'p', -12);
  g.taperedCurve(35, 29, 48, 22, 64, 16, 0.8, 0.5, 'o');
  g.taperedCurve(37, 32, 51, 29, 64, 28, 0.8, 0.5, 'o');
  [
    [29, 47, 20, 56, 15, 66],
    [39, 48, 34, 59, 30, 68],
    [52, 48, 51, 59, 48, 67],
    [34, 49, 26, 60, 22, 70],
    [44, 49, 44, 60, 43, 69],
    [57, 49, 64, 59, 67, 67],
  ].forEach(([x0, y0, cx, cy, x1, y1], i) => {
    g.taperedCurve(x0, y0, cx, cy, x1, y1, 2.4, 0.9, i % 2 ? 'r' : 'b', 'R', 'd');
  });
  g.ellipse(56, 43, 14, 10.5, 'b', 'd', 'k', -10);
  g.flameWisp(48, 41, 61, 34, 4.5, 'o', 'y');
  g.flameWisp(53, 47, 68, 42, 4.2, 'o', 'y');
  g.ellipse(39, 43, 8, 6.5, 'r', 'R', 'b');
  g.taperedCurve(22, 31, 14, 17, 7, 20, 1.8, 0.9, 'o', 'y', 'r');
  g.taperedCurve(26, 30, 22, 16, 18, 12, 1.8, 0.9, 'o', 'y', 'r');
  g.flameWisp(28, 30, 35, 19, 3.6, 'o', 'y');
  g.ellipse(24, 38, 10, 8.8, 'r', 'R', 'd');
  g.animeEye(19, 39, 4.0, 4.2, 'y', -0.4);
  g.animeEye(27, 39, 3.5, 4.0, 'y', -0.4);
  return g.build();
}

const PALETTE_006: Record<string, string> = {
  k: '#181111',
  r: '#dc2626',
  R: '#f87171',
  d: '#7f1d1d',
  o: '#f97316',
  y: '#fde047',
  b: '#262626',
  w: '#ffffff',
  p: '#fed7aa',
  c: '#f1f5f9',
  s: '#94a3b8',
};

function create006_KienBaKhoang(): string[] {
  const g = new PixelGrid80();
  g.ellipse(50, 21, 18, 7.2, 'w', 'w', 'p', -22);
  g.ellipse(53, 28, 14, 5.5, 'p', 'w', 'p', -10);
  g.taperedCurve(36, 26, 50, 20, 65, 16, 0.7, 0.5, 'o');
  g.taperedCurve(46, 47, 44, 59, 41, 68, 2.5, 0.9, 'r', 'R', 'b');
  g.taperedCurve(54, 47, 56, 59, 55, 68, 2.5, 0.9, 'b', 'r', 'k');
  g.taperedCurve(60, 46, 66, 56, 69, 65, 2.5, 0.9, 'r', 'R', 'b');
  g.ellipse(57, 41, 14.5, 10, 'b', 'r', 'k', -8);
  g.flameWisp(48, 39, 64, 33, 4.2, 'o', 'y');
  g.flameWisp(52, 45, 68, 41, 3.8, 'o', 'y');
  g.ellipse(41, 39, 8.5, 7, 'r', 'R', 'b');
  g.taperedCurve(28, 42, 20, 51, 11, 64, 5.4, 1.0, 'c', 'w', 's');
  g.taperedCurve(36, 45, 31, 55, 24, 68, 5.4, 1.0, 'c', 'w', 's');
  for (const [dx, dy] of [
    [18, 54],
    [15, 58],
    [30, 56],
    [27, 61],
  ]) {
    g.taperedCurve(dx - 3, dy - 1, dx, dy, dx + 3, dy + 1, 0.8, 0.8, 'b');
  }
  g.flameWisp(26, 29, 17, 13, 4.2, 'o', 'y');
  g.flameWisp(31, 28, 36, 12, 4.2, 'o', 'y');
  g.ellipse(27, 35, 10, 8, 'r', 'R', 'd');
  g.animeEye(22, 35, 3.8, 3.6, 'y', -0.4);
  g.animeEye(30, 35, 3.5, 3.5, 'y', -0.4);
  return g.build();
}

const PALETTE_007: Record<string, string> = {
  k: '#221916',
  b: '#745643',
  B: '#9a765d',
  d: '#4a3428',
  c: '#efe1ce',
  C: '#d6ab7e',
  u: '#2ba4db',
  U: '#9ae2ff',
  w: '#ffffff',
  t: '#d6ab7e',
  p: '#e87a90',
};

function create007_Nghe(): string[] {
  const g = new PixelGrid80();
  g.taperedCurve(54, 48, 63, 49, 68, 38, 2.2, 1.6, 'b', 'B', 'd');
  g.flameWisp(68, 39, 73, 29, 4.4, 'u', 'U');
  g.ellipse(69, 35, 3.0, 2.5, 'U', 'w', 'u');
  [
    [33, 52, 31, 64],
    [54, 51, 56, 63],
    [24, 52, 22, 65],
    [46, 52, 47, 65],
  ].forEach(([lx, ly, bx, by]) => {
    g.taperedCurve(lx, ly, (lx + bx) / 2, (ly + by) / 2, bx, by, 4.2, 3.2, 'b', 'B', 'd');
    g.ellipse(bx, by - 1, 3.4, 2.4, 't', 'c');
    g.ellipse(bx, by + 1.5, 3.2, 1.8, 'd');
  });
  g.ellipse(43, 46, 16, 11, 'b', 'B', 'd');
  g.taperedCurve(36, 36, 46, 33, 56, 38, 4.2, 2.8, 'u', 'U', 'u');
  g.ellipse(42, 34, 4.5, 2.8, 'U', 'w', 'u');
  g.ellipse(50, 35, 3.5, 2.4, 'u', 'U');
  g.set(40, 30, 'U', true);
  g.set(46, 29, 'w', true);
  g.swirl(31, 51, 3.8, 't');
  g.swirl(51, 49, 4.2, 't');
  g.taperedCurve(18, 26, 13, 21, 14, 17, 2.6, 1.0, 'c', 'w', 'C');
  g.taperedCurve(31, 25, 35, 19, 34, 15, 2.6, 1.0, 'c', 'w', 'C');
  g.ellipse(14, 30, 4.8, 2.8, 'b', 't', 'd', -25);
  g.ellipse(34, 29, 4.8, 2.8, 'b', 't', 'd', 25);
  g.ellipse(23, 33, 11.5, 10.5, 'b', 'B', 'd');
  g.ellipse(19, 38, 7.2, 5.2, 't', 'c', 'C');
  g.ellipse(18, 40, 2.6, 2.2, 'p');
  g.animeEye(17, 31, 3.8, 4.8, 'd', -0.4);
  g.animeEye(27, 31, 4.2, 5.0, 'd', -0.4);
  return g.build();
}

const PALETTE_008: Record<string, string> = {
  k: '#221916',
  b: '#745643',
  B: '#9a765d',
  d: '#4a3428',
  c: '#efe1ce',
  u: '#2ba4db',
  U: '#9ae2ff',
  w: '#ffffff',
  t: '#d6ab7e',
};

function create008_SuuNhi(): string[] {
  const g = new PixelGrid80();
  g.taperedCurve(48, 52, 60, 50, 67, 36, 3.4, 2.2, 'b', 'B', 'd');
  g.flameWisp(66, 38, 72, 22, 6.2, 'u', 'U');
  g.ellipse(67, 31, 4.5, 3.8, 'U', 'w', 'u');
  g.set(71, 20, 'U', true);
  g.taperedCurve(34, 52, 30, 61, 27, 69, 4.8, 3.2, 'b', 'B', 'd');
  g.taperedCurve(46, 52, 51, 61, 55, 69, 4.8, 3.2, 'b', 'B', 'd');
  g.ellipse(27, 67, 3.8, 3.2, 'c', 'w', 't');
  g.ellipse(55, 67, 3.8, 3.2, 'c', 'w', 't');
  g.ellipse(27, 70, 3.6, 1.8, 'd');
  g.ellipse(55, 70, 3.6, 1.8, 'd');
  g.ellipse(40, 44, 11, 13, 'b', 'B', 'd');
  g.ellipse(38, 41, 6.8, 6.2, 't', 'c');
  g.swirl(32, 56, 4.2, 't');
  g.swirl(49, 56, 4.2, 't');
  g.ellipse(29, 34, 6.5, 4.2, 'u', 'U');
  g.ellipse(50, 34, 6.5, 4.2, 'u', 'U');
  g.ellipse(27, 32, 3.2, 2.0, 'w');
  g.ellipse(52, 32, 3.2, 2.0, 'w');
  g.taperedCurve(49, 37, 56, 43, 59, 47, 4.2, 4.6, 'b', 'B', 'd');
  g.taperedCurve(28, 37, 21, 44, 17, 37, 4.4, 5.2, 'b', 'B', 'd');
  g.ellipse(16, 36, 4.8, 4.8, 'b', 'B', 'd');
  g.swirl(20, 41, 3.2, 't');
  g.taperedCurve(28, 17, 20, 15, 22, 8, 3.4, 1.1, 'c', 'w', 't');
  g.taperedCurve(48, 17, 56, 15, 54, 8, 3.4, 1.1, 'c', 'w', 't');
  g.ellipse(24, 24, 5.2, 3.0, 'b', 't', 'd', -22);
  g.ellipse(52, 24, 5.2, 3.0, 'b', 't', 'd', 22);
  g.ellipse(37, 24, 10.5, 9.8, 'b', 'B', 'd');
  g.ellipse(34, 29, 6.5, 4.6, 't', 'c');
  g.animeEye(31, 23, 3.8, 4.4, 'd', -0.4);
  g.animeEye(41, 23, 3.8, 4.4, 'd', -0.4);
  return g.build();
}

const PALETTE_009: Record<string, string> = {
  k: '#201714',
  b: '#6d4e3b',
  B: '#916e57',
  d: '#422c20',
  c: '#efe1ce',
  u: '#269ed6',
  U: '#94e0ff',
  w: '#ffffff',
  t: '#d49456',
  T: '#f2b872',
  r: '#e03131',
};

function create009_TrauNuoc(): string[] {
  const g = new PixelGrid80();
  g.taperedCurve(52, 50, 65, 47, 71, 29, 4.4, 2.6, 'b', 'B', 'd');
  g.flameWisp(68, 32, 74, 13, 8.0, 'u', 'U');
  g.ellipse(68, 25, 6.0, 5.0, 'U', 'w', 'u');
  g.set(74, 12, 'U', true);
  g.set(64, 18, 'w', true);
  g.taperedCurve(32, 52, 26, 61, 22, 70, 6.2, 4.0, 'b', 'B', 'd');
  g.taperedCurve(50, 52, 56, 61, 60, 70, 6.2, 4.0, 'b', 'B', 'd');
  g.ellipse(22, 68, 4.8, 3.6, 'c', 'w', 't');
  g.ellipse(60, 68, 4.8, 3.6, 'c', 'w', 't');
  g.ellipse(22, 71, 4.8, 2.2, 'd');
  g.ellipse(60, 71, 4.8, 2.2, 'd');
  g.ellipse(41, 43, 15, 15, 'b', 'B', 'd');
  g.ellipse(38, 41, 9.5, 8.0, 't', 'T');
  g.swirl(28, 57, 5.2, 'T');
  g.swirl(54, 57, 5.2, 'T');
  g.ellipse(25, 31, 8.5, 5.4, 'u', 'U');
  g.ellipse(55, 31, 8.5, 5.4, 'u', 'U');
  g.ellipse(23, 28, 4.0, 2.4, 'w');
  g.ellipse(57, 28, 4.0, 2.4, 'w');
  g.taperedCurve(54, 34, 62, 42, 66, 48, 5.5, 6.2, 'b', 'B', 'd');
  g.ellipse(66, 49, 5.8, 5.4, 'b', 'B', 'd');
  g.taperedCurve(23, 35, 14, 42, 11, 35, 5.6, 6.4, 'b', 'B', 'd');
  g.ellipse(11, 34, 6.4, 6.0, 'b', 'B', 'd');
  g.swirl(17, 40, 4.2, 'T');
  g.swirl(60, 42, 4.2, 'T');
  g.taperedCurve(26, 15, 12, 16, 10, 6, 4.2, 1.2, 'c', 'w', 't');
  g.taperedCurve(48, 15, 62, 16, 64, 6, 4.2, 1.2, 'c', 'w', 't');
  g.ellipse(21, 22, 5.8, 3.2, 'b', 't', 'd', -20);
  g.ellipse(53, 22, 5.8, 3.2, 'b', 't', 'd', 20);
  g.ellipse(37, 22, 11.5, 10, 'b', 'B', 'd');
  g.ellipse(34, 27, 7.6, 4.8, 't', 'c');
  g.animeEye(31, 20, 4.0, 4.2, 'r', -0.4);
  g.animeEye(42, 20, 4.0, 4.2, 'r', -0.4);
  return g.build();
}

const PALETTE_055: Record<string, string> = {
  k: '#1c1824',
  w: '#ffffff',
  G: '#84cc16',
  g: '#4d9b42',
  d: '#2d6a27',
  l: '#ecfccb',
  c: '#fefce8',
  C: '#fde68a',
  p: '#fb7185',
  m: '#6b21a8',
  M: '#9333ea',
};

const SPRITE_MATRIX_055: string[] = [
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '..............................kkkk.............kkkk.............................',
  '.............................kGGGGk...........kGGGGk............................',
  '............................kGGGdGGkk.......kkGGdGGGk...........................',
  '............................kdddddGGGk.....kGGGdddddk...........................',
  '............................kdddddggGGkkkkkGGggdddddk...........................',
  '...........................kgdddddgggGGlllGGgggdddddgk..........................',
  '...........................kgddddddggglglglgggddddddgk..........................',
  '...........................kgdddddddglGgggGlgdddddddgk..........................',
  '.....................kkkkkkkgdddddddlGgggggGldddddddgkkkkkkk....................',
  '...................kkGGGGGGGgdddddddGGgggggGGdddddddkGGGGGGGkk..................',
  '..................kGGGGGGGGGkdddddddGGgggggGGdddddddkGGGGGGGGGk.................',
  '.................kGGdGGGGGGGGddddddGGgggggggGGdddddkGGGGGGGGdGGk................',
  '.................kddGddgggggggdddddGgggggggggGdddddkggggggddGddk................',
  '..................kdddddgggggkdddddGgggggggggGdddddkgggggdddddk.................',
  '..................kgdddddgggggdddddGgggggggggGddddkgggggdddddgk.................',
  '...................kdddddddddgkddddgggggggggggddddkgdddddddddk..................',
  '...................kdddddddddddddddgggggggggggdddkdddddddddddk..................',
  '....................kddddddddddddddGgggggggggGdddkddddddddddk...................',
  '.....................kdddddddddkdddGgggggggggGdddkdddddddddk....................',
  '......................kdddddddddkddkggggggggggddkddddddddddk....................',
  '.......................kdddddddddkddgggggggggddkddddddddddk.....................',
  '........................kdddddddddkdkggggggggdkddddddddddk......................',
  '.........................kdddddddddkkgggggggkkdddddddddkk.......................',
  '..........................kddddddddddkgggggkddddddddddk.........................',
  '...........................kkdddddddddkkkkkdddddddddkk..........................',
  '.............................kdddddddddddddddddddddk............................',
  '..............................kkkkddddddkddddddkkkk.............................',
  '..................................kkkkkkmkkkkkk.................................',
  '................................kkkmmmmmmmmmmmkkk...............................',
  '...............................kmmmMMMMMMMMMMMmmmk..............................',
  '.............................kkmmMMMMMMMMMMMMMMmmmkk............................',
  '..................kkkkkk....kmmMMMMMMMMMMMMMMMmmmmmmk....kkkkkk.................',
  '................kkMMMMMMkk.kmmMMMMMMMMMMMMMMmmmmmmmmmk.kkMMMMMMkk...............',
  '..............kkMMMMMMMMMMkmmMMMMMMCCCCCCCMmmmmmmmmmmmkMMMMMMMMMMkk.............',
  '.............kMMMMMMMMMMMMMmMMMMCCwwwwwwwwwCCmmmmmmmmmMMMMMMMMMMMMMk............',
  '............kMMMMMMMMMMMMMmMMMCCwwwwwwwwwwwccCCmmmmmmmmMMMMMMMMMMMMMk...........',
  '...........kMMMMMMMMMMMMMMmMMCwwwwwwwwwwwwcccccCmmmmmmmMMMMMMMMMMMMMMk..........',
  '..........kMMMMMMMMMMMMMMmMMCwwwwwwwwwwwccccccccCmmmmmmmMMMMMMMMMMMMMMk.........',
  '.........kMMMMMMMMMMMMMMmmMCwwwkkkwwwwwccccckkkccCmmmmmmmMMMMMMMMMMMMMMk........',
  '.........kMMMMMMMMMMMMmmmmCCwwkkwwkwwcccccckkwwkcCCmmmmmmmmMMMMMMMMMMMMk........',
  '........kMMMMMMMMMMMmmmmmmCwwwkkkkkwccccccckkkkkccCmmmmmmmmmmMMMMMMMMMMMk.......',
  '........kMMMMMMMMMmmmmmmkmCwwwkkMkkcccccccckkMkkcCCmmmmmmmmmmmmMMMMMMMMMk.......',
  '.......kmMMMMMMmmmmmmmmmdmCwwwwkkkcccccccccckkkCCCCmmmmmdmmmmmmmmmMMMMMMmk......',
  '.......kmMMMMMMMmmmmdmddkCCwwwwcccccccccccccccCCCCCCmmmmkddmdmmmmMMMMMMMmk......',
  '.......kmMMMMmmmmmdddddkkmCwwccccccccppkccccCCCCCCCmmmmmkkdddddmmmmmMMMMmk......',
  '........kdMdddmmddddddk.kmCwccccccccppppkccCCCCCCCCmmmmmk.kddddddmmdddMdk.......',
  '........kMddddddddddkk...kCcccccccccppppkCCCCCCCCCCmmmmk...kkddddddddddMk.......',
  '.........kkdddddddkk.....kCCcccccccckpppkCCCCCCCCCCmmmmk.....kkdddddddkk........',
  '...........kkkkkkk........kCccccccccckkkCCCCCCCCCCmmmmk........kkkkkkk..........',
  '..........................kmCcccccccCCCCCCCCCCCCCmmmmmk.........................',
  '...........................kmCcccccCCCCCCCCCCCCCmmmmmk..........................' ,
  '............................kmCCcCCCCCCCCCCCCCCmmmmmk...........................',
  '............................kkkkCCCCCCCCCCCCCmmmmkkkk...........................',
  '...........................kwwwwkkmCCCCCCCmmmmmkkwwwck..........................',
  '..........................kwwwcccckmmmmmmmmmmmkwwwcccck.........................',
  '.........................kCwcccccCCkkkkkmkkkkkCwcccccCCk........................',
  '..........................kccccCCCk.....k.....kccccCCCk.........................',
  '...........................kcCCCCk.............kcCCCCk..........................',
  '............................kkkkk...............kkkkk...........................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
];

const PALETTE_056: Record<string, string> = {
  k: '#1b2e1e',
  g: '#5cb342',
  G: '#bef264',
  d: '#286422',
  c: '#f7f8ea',
  C: '#cfd7af',
  b: '#8c5a32',
  B: '#c58b52',
  w: '#ffffff',
};

function create056_Sa(): string[] {
  const g = new PixelGrid80();
  // Tall cut lemongrass ponytail stalks bound at crown
  g.poly([[39, 20], [34, 6], [39, 4], [43, 19]], 'g', 'G', 'd');
  g.poly([[41, 20], [43, 4], [49, 5], [45, 20]], 'G', 'w', 'g');
  g.poly([[44, 21], [52, 7], [56, 10], [47, 21]], 'g', 'G', 'd');
  g.ellipse(42, 20, 4.4, 1.8, 'b', 'B', 'k');
  // Twin diagonal lemongrass batons (song côn) held outward in hands
  g.poly([[27, 47], [17, 37], [21, 33], [30, 44]], 'c', 'w', 'C');
  g.poly([[17, 37], [21, 33], [23, 35], [19, 39]], 'g', 'G', 'd', true);
  g.poly([[53, 47], [63, 37], [59, 33], [50, 44]], 'c', 'w', 'C');
  g.poly([[63, 37], [59, 33], [57, 35], [61, 39]], 'g', 'G', 'd', true);
  // Slim agile legs & two-tone pointed feet
  g.poly([[34, 52], [38, 52], [33, 69], [28, 69]], 'c', 'w', 'C');
  g.poly([[42, 52], [46, 52], [52, 69], [47, 69]], 'c', 'w', 'C');
  g.poly([[28, 66], [33, 67], [31, 71], [22, 70]], 'g', 'G', 'd');
  g.poly([[47, 67], [52, 66], [58, 70], [49, 71]], 'g', 'G', 'd');
  // Slender stem waist & flared green leaf shorts
  g.poly([[35, 38], [45, 38], [48, 52], [32, 52]], 'g', 'G', 'd');
  g.poly([[37, 45], [43, 45], [45, 53], [35, 53]], 'c', 'w', 'C', true);
  g.taperedCurve(36, 40, 31, 44, 28, 46, 2.2, 1.6, 'c', 'w', 'C');
  g.taperedCurve(44, 40, 49, 44, 52, 46, 2.2, 1.6, 'c', 'w', 'C');
  // Onion-bulb head with tiny cheek fluff & parted dark-green visor bangs
  g.ellipse(40, 29, 8.8, 8.2, 'c', 'w', 'C');
  g.poly([[30, 29], [27, 27], [31, 25]], 'c', 'w', undefined, true);
  g.poly([[50, 29], [53, 27], [49, 25]], 'c', 'w', undefined, true);
  g.poly([[31, 26], [36, 20], [44, 20], [49, 26], [44, 25], [40, 28], [36, 25]], 'g', 'G', 'd');
  g.animeEye(35, 30, 3.6, 4.2, 'g', -0.4);
  g.animeEye(43, 30, 3.6, 4.2, 'g', -0.4);
  return g.build();
}

const PALETTE_057: Record<string, string> = {
  k: '#18291a',
  g: '#4e9f3d',
  G: '#bef264',
  d: '#245920',
  c: '#f5f7e4',
  C: '#cfd6ae',
  b: '#8c5a32',
  B: '#c58b52',
  w: '#ffffff',
};

function create057_HuongMao(): string[] {
  const g = new PixelGrid80();
  // Long flowing emerald ribbon-leaves billowing down-left
  g.leaf(43, 13, 25, 4, 12, 22, 4.6, 'g', 'G', 'd');
  g.leaf(41, 15, 23, 14, 10, 34, 4.2, 'g', 'G', 'd');
  g.ellipse(43, 14, 3.6, 1.8, 'b', 'B', 'k');
  // Tall slim martial legs & high emerald leaf boots
  g.poly([[36, 45], [41, 45], [31, 70], [26, 70]], 'c', 'w', 'C');
  g.poly([[43, 45], [48, 45], [57, 70], [52, 70]], 'c', 'w', 'C');
  g.poly([[29, 57], [34, 57], [31, 71], [23, 71]], 'g', 'G', 'd');
  g.poly([[50, 57], [55, 57], [59, 71], [51, 71]], 'g', 'G', 'd');
  // Flared white lotus-petal martial tunic & green waist sash
  g.poly([[37, 36], [47, 36], [56, 54], [47, 50], [42, 55], [36, 50], [28, 54]], 'c', 'w', 'C');
  g.poly([[38, 29], [46, 29], [47, 40], [37, 40]], 'g', 'G', 'd');
  // Head, curved green visor bangs & gentle fierce eyes
  g.ellipse(43, 21, 7.6, 7.2, 'c', 'w', 'C');
  g.poly([[36, 18], [41, 13], [49, 14], [51, 19], [44, 18], [39, 21]], 'g', 'G', 'd');
  g.animeEye(39, 21, 3.4, 3.8, 'g', -0.4);
  g.animeEye(47, 21, 3.2, 3.8, 'g', -0.4);
  // Long diagonal lemongrass bo staff (thick cream root left -> slender green tip right)
  g.taperedCurve(14, 56, 40, 40, 67, 22, 3.1, 1.5, 'c', 'w', 'C');
  g.poly([[51, 33], [67, 22], [68, 24], [52, 35]], 'g', 'G', 'd', true);
  g.ellipse(48, 35, 2.4, 2.4, 'c', 'w', 'C');
  g.ellipse(34, 43, 2.4, 2.4, 'c', 'w', 'C');
  return g.build();
}

const PALETTE_058: Record<string, string> = {
  k: '#24182b',
  m: '#9333ea',
  M: '#c084fc',
  d: '#581c87',
  c: '#f5efe0',
  C: '#d6cbb0',
  u: '#2563eb',
  U: '#93c5fd',
  p: '#fb7185',
  w: '#ffffff',
};

function create058_MamTom(): string[] {
  const g = new PixelGrid80();
  // Floating purple bubbles on left
  g.ellipse(21, 35, 2.6, 2.6, 'm', 'M', 'd');
  g.ellipse(24, 26, 1.8, 1.8, 'M', 'w', 'm');
  g.ellipse(54, 34, 1.6, 1.6, 'M', 'w', 'm');
  // Squishy glossy purple shrimp-paste creature emerging out of bowl
  g.ellipse(39, 39, 13.5, 10.5, 'm', 'M', 'd');
  g.animeEye(34, 37, 3.6, 4.2, 'd', -0.3);
  g.animeEye(43, 37, 3.6, 4.2, 'd', -0.3);
  g.ellipse(38.5, 41, 2.8, 2.0, 'p');
  // Saucer/lid resting tilted right directly on top of head!
  g.ellipse(44, 26, 13.5, 5.2, 'C', 'c', 'u', 20);
  g.ellipse(45, 24, 13.5, 4.6, 'c', 'w', 'C', 20);
  g.clipPoly([[32, 23], [56, 30], [54, 33], [31, 26]], 'u');
  g.ellipse(47, 19, 3.4, 2.2, 'c', 'w', 'C', 20);
  // Wide white porcelain rice bowl with blue wave motifs
  g.ellipse(40, 56, 18.5, 11.5, 'c', 'w', 'C');
  g.ellipse(40, 48, 19.0, 4.0, 'c', 'w', 'C');
  g.clipPoly([[22, 54], [28, 52], [35, 55], [43, 52], [51, 55], [58, 53], [57, 58], [23, 58]], 'u');
  g.clipPoly([[26, 61], [54, 61], [53, 64], [27, 64]], 'U');
  g.ellipse(40, 67, 9.8, 2.6, 'C', 'c', 'k');
  // Purple gooey hands draping RIGHT OVER front lip of the rice bowl!
  g.taperedCurve(27, 42, 26, 48, 28, 53, 3.2, 2.4, 'm', 'M', 'd');
  g.taperedCurve(49, 42, 50, 48, 48, 53, 3.2, 2.4, 'm', 'M', 'd');
  return g.build();
}

const PALETTE_059: Record<string, string> = {
  k: '#1f131e',
  b: '#8b4513',
  B: '#c27438',
  d: '#4f2408',
  m: '#7e22ce',
  M: '#a855f7',
  v: '#e9d5ff',
  s: '#e9c46a',
  S: '#fef08a',
  o: '#b58338',
  w: '#ffffff',
};

function create059_UMam(): string[] {
  const g = new PixelGrid80();
  // Coiled purple tentacles wrapping jar base & upper sides
  g.taperedCurve(22, 56, 12, 65, 22, 70, 3.8, 1.5, 'm', 'M', 'k');
  g.taperedCurve(58, 56, 68, 65, 58, 70, 3.8, 1.5, 'm', 'M', 'k');
  // Ribbed terracotta earthenware jar (Chum sành)
  g.ellipse(40, 54, 18.0, 14.5, 'b', 'B', 'd');
  g.ellipse(40, 40, 14.2, 3.6, 'b', 'B', 'd');
  g.clipPoly([[24, 52], [56, 52], [56, 54], [24, 54]], 'd');
  // Braided straw rope & knot tied around neck
  g.ring(40, 42, 14.8, 3.2, 2.0, 's', 'S', 'o');
  g.poly([[42, 43], [49, 46], [47, 50], [41, 46]], 's', 'S', 'o');
  // Dark shadow ooze & spilling sucker tentacles from under the hat
  g.ellipse(40, 32, 15.0, 8.8, 'm', 'M', 'k');
  g.taperedCurve(28, 31, 16, 33, 12, 43, 3.4, 1.4, 'm', 'M', 'k');
  g.taperedCurve(52, 31, 64, 33, 68, 43, 3.4, 1.4, 'm', 'M', 'k');
  g.taperedCurve(31, 35, 23, 45, 25, 54, 2.8, 1.3, 'M', 'v', 'm');
  g.taperedCurve(49, 35, 57, 45, 55, 54, 2.8, 1.3, 'M', 'v', 'm');
  // Glowing golden eyes peeking out beneath hat shadow
  g.animeEye(34, 32, 4.0, 4.2, 'S', -0.3);
  g.animeEye(45, 32, 4.0, 4.2, 'S', -0.3);
  // Conical woven straw hat (Nón rơm)
  g.poly([[40, 10], [17, 27], [63, 27]], 's', 'S', 'o');
  g.ellipse(40, 27, 23.0, 3.6, 'o', 's', 'd');
  g.clipPoly([[32, 17], [34, 17], [28, 27], [26, 27]], 'o');
  g.clipPoly([[48, 17], [50, 17], [54, 27], [52, 27]], 'o');
  return g.build();
}

const PALETTE_060: Record<string, string> = {
  k: '#211610',
  b: '#6e472b',
  B: '#b07b4f',
  t: '#d8b07a',
  d: '#3d2415',
  c: '#f5e6c8',
  w: '#ffffff',
};

function create060_ChoPhuQuoc(): string[] {
  const g = new PixelGrid80();
  // Smooth sickle-curled ridgeback tail
  g.taperedCurve(55, 39, 68, 33, 62, 19, 3.2, 1.6, 'b', 't', 'd');
  // Four tall agile hound legs (upper tan-brindle, lower cream)
  [
    [29, 47, 25, 69],
    [36, 49, 35, 69],
    [48, 48, 46, 69],
    [55, 47, 58, 69],
  ].forEach(([lx, ly, bx, by]) => {
    g.taperedCurve(lx, ly, lx - 1, (ly + by) / 2, bx, by, 3.2, 1.8, 't', 'c', 'b');
    g.ellipse(bx, by, 2.5, 1.6, 'c', 'w');
  });
  // Lean deep-chested hound torso
  g.poly([[27, 36], [56, 36], [58, 47], [46, 49], [34, 52], [25, 46]], 'b', 'B', 'd');
  // Pale cream chest & underbelly
  g.clipPoly([[25, 43], [35, 43], [37, 52], [26, 50]], 'c');
  // Tan tiger-brindle stripes across dark brown coat
  g.clipPoly([[34, 37], [38, 37], [36, 49], [32, 47]], 't');
  g.clipPoly([[42, 37], [46, 37], [44, 48], [40, 48]], 't');
  g.clipPoly([[50, 37], [54, 37], [52, 47], [48, 47]], 't');
  // Signature smooth Phú Quốc dorsal spine ridge (xoáy lưng)
  g.taperedCurve(36, 36, 45, 35, 53, 36, 1.8, 1.2, 'd', 'b');
  // Tall muscular neck, sharp upright ears & clean cream muzzle
  g.poly([[25, 42], [24, 24], [32, 24], [35, 40]], 'b', 'B', 'd');
  g.poly([[23, 20], [21, 7], [27, 17]], 'd', 'b', 'k');
  g.poly([[29, 20], [32, 8], [35, 18]], 'b', 't', 'd');
  g.ellipse(27, 22, 7.6, 6.2, 'b', 'B', 'd');
  g.poly([[16, 23], [24, 21], [27, 26], [18, 27]], 'c', 'w', 't');
  g.set(16, 23, 'k', true);
  g.animeEye(23, 21, 3.2, 3.6, 't', -0.4);
  g.animeEye(30, 21, 2.8, 3.4, 't', -0.4);
  return g.build();
}

const PALETTE_061: Record<string, string> = {
  k: '#291d1b',
  c: '#f2e4c9',
  w: '#ffffff',
  C: '#d1b78e',
  p: '#d9536f',
  P: '#f499ad',
  d: '#8c283e',
  g: '#5da642',
  G: '#a3e635',
  D: '#2d6622',
};

function create061_Rieng1(): string[] {
  const g = new PixelGrid80();
  // Curled striped rhizome tail
  g.taperedCurve(48, 52, 60, 49, 59, 36, 4.6, 2.8, 'c', 'w', 'C');
  g.clipPoly([[52, 42], [62, 40], [62, 44], [52, 45]], 'p');
  // Four short cute quadruped legs!
  [
    [25, 55, 24, 65],
    [34, 56, 34, 66],
    [44, 56, 45, 65],
    [52, 54, 53, 64],
  ].forEach(([lx, ly, bx, by]) => {
    g.taperedCurve(lx, ly, lx, (ly + by) / 2, bx, by, 3.8, 2.8, 'c', 'w', 'C');
    g.ellipse(bx, by, 3.2, 2.0, 'c', 'w', 'C');
  });
  // Plump cream rhizome puppy body & red bands
  g.ellipse(37, 48, 15.5, 12.0, 'c', 'w', 'C');
  g.clipPoly([[22, 39], [28, 38], [26, 45], [21, 44]], 'p');
  g.clipPoly([[41, 39], [50, 40], [49, 46], [40, 45]], 'p');
  g.clipPoly([[33, 52], [44, 52], [43, 56], [33, 56]], 'p');
  // Crimson crown stem & two broad fresh green galangal leaves
  g.poly([[35, 36], [34, 24], [41, 24], [41, 36]], 'p', 'P', 'd');
  g.leaf(37, 25, 24, 15, 16, 18, 4.4, 'g', 'G', 'D');
  g.leaf(39, 25, 51, 13, 61, 16, 4.8, 'g', 'G', 'D');
  // Cheerful eyes & open pink mouth
  g.animeEye(27, 45, 3.8, 4.4, 'd', -0.4);
  g.animeEye(36, 45, 3.8, 4.4, 'd', -0.4);
  g.ellipse(31, 50, 2.3, 1.8, 'p');
  return g.build();
}

const PALETTE_062: Record<string, string> = {
  k: '#241817',
  c: '#ead6b7',
  w: '#ffffff',
  C: '#bfa078',
  p: '#c9445e',
  P: '#eb869b',
  d: '#822035',
  g: '#4d9b42',
  G: '#84cc16',
  D: '#255c1d',
};

function create062_Rieng2(): string[] {
  const g = new PixelGrid80();
  // Broad arching green leaves from thick crimson crown stem
  g.poly([[34, 34], [34, 16], [42, 16], [42, 34]], 'p', 'P', 'd');
  g.leaf(37, 17, 22, 6, 12, 12, 5.4, 'g', 'G', 'D');
  g.leaf(39, 17, 52, 7, 64, 13, 5.6, 'g', 'G', 'D');
  g.leaf(49, 37, 61, 32, 70, 36, 4.6, 'g', 'G', 'D');
  // Four sturdy crimson-banded quadruped legs
  [
    [24, 50, 21, 67],
    [35, 52, 34, 68],
    [47, 52, 47, 68],
    [57, 49, 60, 67],
  ].forEach(([lx, ly, bx, by]) => {
    g.taperedCurve(lx, ly, lx, (ly + by) / 2, bx, by, 4.4, 3.2, 'c', 'w', 'C');
    g.clipPoly([[bx - 4, by - 6], [bx + 4, by - 6], [bx + 4, by - 2], [bx - 4, by - 2]], 'p');
  });
  // Armored quadruped torso with bold crimson stripes
  g.ellipse(42, 46, 16.5, 11.2, 'c', 'w', 'C');
  g.clipPoly([[35, 36], [42, 36], [40, 50], [34, 49]], 'p');
  g.clipPoly([[48, 37], [55, 38], [54, 49], [47, 49]], 'p');
  // Angular horned beast head
  g.poly([[23, 30], [27, 18], [32, 30]], 'p', 'P', 'd');
  g.poly([[15, 34], [25, 29], [34, 33], [33, 44], [21, 45], [14, 40]], 'c', 'w', 'C');
  g.clipPoly([[16, 37], [26, 39], [25, 43], [15, 41]], 'p');
  g.animeEye(21, 35, 3.6, 3.8, 'd', -0.4);
  g.animeEye(29, 35, 3.4, 3.6, 'd', -0.4);
  return g.build();
}

const PALETTE_063: Record<string, string> = {
  k: '#1f1414',
  c: '#e0c8a4',
  w: '#ffffff',
  C: '#ab8b62',
  p: '#b83c54',
  P: '#e0758b',
  d: '#731b2d',
  g: '#3f8e37',
  G: '#84cc16',
  D: '#1d4f18',
};

function create063_Rieng3(): string[] {
  const g = new PixelGrid80();
  // Massive crimson stem & grand 4-leaf jungle canopy sweeping right
  g.poly([[30, 31], [32, 11], [41, 11], [38, 31]], 'p', 'P', 'd');
  g.leaf(35, 12, 22, 4, 11, 10, 5.4, 'g', 'G', 'D');
  g.leaf(37, 12, 54, 4, 68, 12, 5.8, 'g', 'G', 'D');
  g.leaf(42, 19, 60, 14, 71, 26, 5.4, 'g', 'G', 'D');
  g.leaf(47, 30, 62, 31, 69, 44, 4.8, 'g', 'G', 'D');
  // Four massive armored limbs with thick crimson armor bands
  [
    [21, 46, 14, 69],
    [33, 50, 31, 70],
    [49, 50, 49, 70],
    [60, 47, 65, 69],
  ].forEach(([lx, ly, bx, by]) => {
    g.taperedCurve(lx, ly, lx, (ly + by) / 2, bx, by, 5.6, 3.8, 'c', 'w', 'C');
    g.clipPoly([[bx - 5, by - 9], [bx + 5, by - 9], [bx + 5, by - 3], [bx - 5, by - 3]], 'p');
  });
  // Towering plated quadruped chest & back
  g.poly([[21, 33], [56, 33], [63, 48], [52, 56], [28, 56], [19, 44]], 'c', 'w', 'C');
  g.clipPoly([[26, 34], [35, 34], [33, 52], [24, 49]], 'p');
  g.clipPoly([[43, 34], [52, 34], [50, 52], [41, 51]], 'p');
  // Fierce horned dragon-rhizome head
  g.poly([[22, 20], [28, 10], [32, 22]], 'p', 'P', 'd');
  g.poly([[12, 22], [24, 18], [32, 23], [30, 34], [17, 34], [11, 28]], 'c', 'w', 'C');
  g.clipPoly([[13, 27], [25, 29], [24, 33], [13, 30]], 'p');
  g.animeEye(19, 24, 3.6, 3.8, 'd', -0.4);
  g.animeEye(26, 24, 3.2, 3.6, 'd', -0.4);
  return g.build();
}

const PALETTE_192: Record<string, string> = {
  k: '#242b1d',
  c: '#fffbeb',
  w: '#ffffff',
  C: '#fde68a',
  y: '#facc15',
  g: '#65a30d',
  G: '#bef264',
  d: '#365314',
};

function create192_CoLau(): string[] {
  const g = new PixelGrid80();
  // Slender green stem rising up to huge fluffy sweeping reed plume
  g.taperedCurve(41, 39, 41, 29, 39, 21, 2.0, 1.4, 'g', 'G', 'd');
  g.leaf(39, 23, 27, 11, 14, 12, 6.4, 'c', 'w', 'C');
  g.leaf(33, 18, 22, 8, 12, 18, 5.2, 'w', 'w', 'C', true);
  g.poly([[17, 13], [11, 11], [15, 17], [10, 19], [16, 21]], 'w', 'w', 'C', true);
  // Tiny green bird-like feet & green leaf skirt
  g.taperedCurve(38, 58, 37, 63, 36, 68, 1.5, 1.0, 'g', 'G', 'd');
  g.taperedCurve(48, 58, 49, 63, 50, 68, 1.5, 1.0, 'g', 'G', 'd');
  g.leaf(43, 56, 30, 57, 23, 63, 4.4, 'g', 'G', 'd');
  g.leaf(43, 56, 54, 57, 60, 62, 4.4, 'g', 'G', 'd');
  // Cute cream-puff head & floppy pale-yellow cheek tufts
  g.ellipse(30, 47, 6.0, 4.2, 'C', 'c', 'y', -28);
  g.ellipse(56, 47, 5.6, 4.0, 'C', 'c', 'y', 28);
  g.ellipse(43, 48, 12.5, 10.5, 'c', 'w', 'C');
  g.animeEye(38, 49, 3.8, 4.4, 'd', -0.4);
  g.animeEye(48, 49, 3.8, 4.4, 'd', -0.4);
  return g.build();
}

const PALETTE_193: Record<string, string> = {
  k: '#1f291a',
  c: '#fef9e7',
  w: '#ffffff',
  C: '#fde68a',
  y: '#eab308',
  g: '#4d9b42',
  G: '#a3e635',
  d: '#285e23',
};

function create193_MiaLau(): string[] {
  const g = new PixelGrid80();
  // Long flowing cream reed locks sweeping left + big upper fluffy plume
  g.leaf(37, 16, 22, 13, 13, 31, 5.4, 'c', 'w', 'C');
  g.leaf(40, 14, 49, 5, 61, 10, 6.0, 'w', 'w', 'C');
  // Jointed sugarcane healer staff with fluffy reed head!
  g.taperedCurve(34, 58, 47, 39, 60, 21, 2.2, 1.8, 'y', 'C', 'g');
  g.leaf(56, 26, 62, 31, 64, 37, 2.6, 'y', 'G', 'g');
  g.leaf(59, 22, 66, 11, 74, 14, 6.2, 'w', 'w', 'C');
  // Slim legs & pointed emerald leaf boots
  g.poly([[35, 50], [39, 50], [34, 70], [29, 70]], 'c', 'w', 'C');
  g.poly([[42, 50], [46, 50], [52, 70], [47, 70]], 'c', 'w', 'C');
  g.poly([[32, 60], [37, 60], [34, 71], [27, 71]], 'g', 'G', 'd');
  g.poly([[45, 60], [50, 60], [53, 71], [46, 71]], 'g', 'G', 'd');
  // White dress base + jagged layered emerald leaf skirt
  g.poly([[35, 34], [44, 34], [52, 57], [43, 52], [38, 56], [30, 54]], 'c', 'w', 'C');
  g.poly([[35, 38], [44, 38], [58, 55], [47, 49], [40, 54], [32, 49], [20, 56]], 'g', 'G', 'd');
  // Floppy pale-gold ear tufts + gentle healer face
  g.ellipse(30, 27, 3.2, 5.2, 'C', 'c', 'y', 22);
  g.ellipse(48, 27, 3.2, 5.2, 'C', 'c', 'y', -22);
  g.ellipse(39, 24, 8.2, 7.6, 'c', 'w', 'C');
  g.animeEye(35, 24, 3.4, 4.0, 'd', -0.3);
  g.animeEye(42, 24, 3.4, 4.0, 'd', -0.3);
  return g.build();
}

const PALETTE_194: Record<string, string> = {
  k: '#111827',
  b: '#374151',
  B: '#6b7280',
  d: '#1f2937',
  w: '#ffffff',
  c: '#e5e7eb',
  o: '#f59e0b',
  p: '#fb7185',
};

function create194_VoocMongTrang(): string[] {
  const g = new PixelGrid80();
  // Thick curved dark-grey tail with fluffy white tip!
  g.taperedCurve(54, 44, 69, 34, 62, 15, 3.6, 3.2, 'b', 'B', 'd');
  g.ellipse(59, 16, 4.8, 3.6, 'w', 'w', 'c');
  // Crisp black forelegs & rear legs
  [
    [25, 49, 22, 66],
    [34, 51, 34, 67],
    [47, 50, 45, 66],
    [55, 49, 57, 66],
  ].forEach(([lx, ly, bx, by]) => {
    g.taperedCurve(lx, ly, lx, (ly + by) / 2, bx, by, 3.6, 2.6, 'b', 'B', 'd');
  });
  // Sleek black front torso + ICONIC WHITE RUMP PATCH (Mông Trắng)
  g.ellipse(41, 45, 16, 10.5, 'b', 'B', 'd');
  g.clipPoly([[41, 36], [58, 36], [58, 56], [44, 56], [39, 47]], 'w');
  // Fluffy white wide cheek halo + black crown hair crest + small grey face
  g.ellipse(24, 29, 12.5, 7.6, 'w', 'w', 'c');
  g.poly([[14, 24], [21, 14], [32, 16], [36, 24], [25, 22]], 'b', 'B', 'd');
  g.ellipse(24, 27, 7.4, 5.4, 'b', 'B', 'd');
  g.animeEye(20, 27, 3.8, 4.4, 'o', -0.4);
  g.animeEye(28, 27, 3.8, 4.4, 'o', -0.4);
  g.ellipse(24, 31, 2.4, 1.8, 'p');
  return g.build();
}

const PALETTE_195: Record<string, string> = {
  k: '#2d3250',
  w: '#ffffff',
  c: '#f1f5f9',
  C: '#cbd5e1',
  u: '#a5b4fc',
  d: '#4f46e5',
  p: '#f472b6',
};

function create195_Muoi(): string[] {
  const g = new PixelGrid80();
  // Angular faceted salt crystal stub feet
  g.poly([[23, 56], [33, 56], [31, 64], [21, 63]], 'c', 'w', 'u');
  g.poly([[47, 56], [57, 56], [59, 63], [49, 64]], 'u', 'c', 'C');
  // Sharp jagged angular pyramidal salt crystal silhouette (NO ovals!)
  g.poly(
    [
      [40, 14], [48, 23], [56, 28], [59, 37], [67, 45], [61, 56],
      [48, 59], [40, 61], [32, 59], [19, 56], [13, 45], [21, 37],
      [24, 28], [32, 23],
    ],
    'c',
    'w',
    'u'
  );
  // Crisp flat crystal facet planes inside without dark breaks
  g.poly([[40, 15], [40, 38], [24, 29], [32, 24]], 'w', undefined, undefined, true);
  g.poly([[40, 15], [55, 29], [48, 39], [40, 38]], 'C', undefined, undefined, true);
  g.poly([[55, 30], [66, 45], [59, 55], [48, 50]], 'u', undefined, undefined, true);
  g.poly([[14, 45], [24, 32], [30, 44], [20, 55]], 'w', undefined, undefined, true);
  g.animeEye(35, 45, 3.8, 4.6, 'd', -0.3);
  g.animeEye(45, 45, 3.8, 4.6, 'd', -0.3);
  g.ellipse(40, 50, 2.2, 1.5, 'p');
  return g.build();
}

const PALETTE_196: Record<string, string> = {
  k: '#25294a',
  w: '#ffffff',
  c: '#e2e8f0',
  C: '#cbd5e1',
  u: '#818cf8',
  d: '#4338ca',
};

function create196_Ket(): string[] {
  const g = new PixelGrid80();
  // Wide flared angular crystal legs & boots
  g.poly([[31, 47], [38, 47], [34, 70], [22, 70]], 'c', 'w', 'u');
  g.poly([[42, 47], [49, 47], [58, 70], [46, 70]], 'u', 'c', 'C');
  // Angular crystalline torso & heavy faceted fist arms
  g.poly([[26, 33], [33, 39], [25, 49], [16, 45], [19, 36]], 'c', 'w', 'u');
  g.poly([[54, 33], [61, 36], [64, 45], [55, 49], [47, 39]], 'u', 'c', 'C');
  g.poly([[30, 31], [50, 31], [52, 42], [46, 51], [34, 51], [28, 42]], 'c', 'w', 'u');
  // Spiky crystal chest collar
  g.poly([[27, 29], [40, 34], [53, 29], [46, 38], [40, 42], [34, 38]], 'w', 'w', 'u');
  // Jagged multi-horned salt crystal fighter head
  g.poly(
    [
      [39, 8], [47, 13], [56, 15], [51, 22], [50, 30], [39, 32],
      [29, 30], [27, 21], [31, 14],
    ],
    'c',
    'w',
    'u'
  );
  g.poly([[39, 9], [47, 14], [42, 23], [34, 15]], 'w', undefined, undefined, true);
  g.poly([[55, 16], [50, 22], [44, 28], [49, 17]], 'u', undefined, undefined, true);
  g.animeEye(35, 22, 3.6, 4.0, 'd', -0.3);
  g.animeEye(43, 22, 3.6, 4.0, 'd', -0.3);
  return g.build();
}

const PALETTE_197: Record<string, string> = {
  k: '#1e1b4b',
  w: '#ffffff',
  c: '#f8fafc',
  C: '#cbd5e1',
  u: '#818cf8',
  d: '#3730a3',
};

function create197_Tinh(): string[] {
  const g = new PixelGrid80();
  // Massive heavy angular golem legs
  g.poly([[27, 46], [38, 46], [34, 71], [19, 71]], 'c', 'w', 'u');
  g.poly([[43, 46], [54, 46], [62, 71], [47, 71]], 'u', 'c', 'C');
  // Colossal towering faceted crystal torso & broad shoulders
  g.poly(
    [
      [28, 22], [53, 22], [63, 33], [57, 51], [41, 55],
      [24, 51], [18, 33],
    ],
    'c',
    'w',
    'u'
  );
  g.poly([[29, 23], [40, 36], [24, 44], [19, 33]], 'w', undefined, undefined, true);
  g.poly([[52, 23], [62, 33], [56, 48], [44, 38]], 'u', undefined, undefined, true);
  // Giant heavy rock-crystal arms hanging low
  g.poly([[19, 30], [27, 36], [23, 62], [11, 60], [10, 44]], 'c', 'w', 'u');
  g.poly([[61, 30], [70, 44], [69, 62], [57, 60], [54, 36]], 'u', 'c', 'C');
  // Jagged towering crystal spire head & fierce eyes
  g.poly([[40, 5], [47, 11], [52, 16], [47, 23], [34, 23], [31, 14]], 'w', 'w', 'u');
  g.poly([[46, 12], [51, 16], [46, 22], [42, 18]], 'u', undefined, undefined, true);
  g.animeEye(38, 17, 3.0, 3.2, 'd', -0.3);
  g.animeEye(44, 17, 3.0, 3.2, 'd', -0.3);
  return g.build();
}

const PALETTE_198: Record<string, string> = {
  k: '#14261e',
  g: '#2f6b48',
  G: '#5fa873',
  d: '#193d28',
  s: '#e0f2fe',
  w: '#ffffff',
  b: '#b45309',
  B: '#f59e0b',
  c: '#ecfdf5',
  r: '#dc2626',
};

function create198_SaMoc(): string[] {
  const g = new PixelGrid80();
  // Snow-dusted jagged alpine fir tail
  g.poly([[47, 46], [62, 37], [71, 36], [67, 45], [70, 50], [54, 52]], 'g', 'G', 'd');
  g.clipPoly([[56, 37], [71, 36], [68, 41], [54, 41]], 's');
  // Four frost-ivory lynx legs with spiky evergreen cuffs
  [
    [25, 49, 22, 69],
    [35, 51, 35, 69],
    [47, 50, 46, 69],
    [55, 49, 59, 69],
  ].forEach(([lx, ly, bx, by]) => {
    g.taperedCurve(lx, ly, lx, (ly + by) / 2, bx, by, 3.4, 2.2, 'c', 'w', 's');
    g.poly([[bx - 4, by - 8], [bx + 4, by - 8], [bx + 3, by - 3], [bx - 3, by - 3]], 'g', 'G', 'd');
  });
  // Torso + jagged pine cloak shoulders + TWO prominent hanging pinecones!
  g.ellipse(40, 47, 14, 9.0, 'c', 'w', 's');
  g.poly([[24, 32], [44, 32], [53, 46], [42, 48], [31, 49], [17, 45]], 'g', 'G', 'd');
  g.ellipse(24, 42, 3.6, 4.4, 'b', 'B', 'd');
  g.ellipse(37, 42, 3.6, 4.4, 'b', 'B', 'd');
  // Face + 3 stacked triangular snow-capped fir-tree boughs on head!
  g.ellipse(31, 28, 9.2, 7.6, 'c', 'w', 's');
  g.poly([[32, 16], [14, 32], [50, 32]], 'g', 'G', 'd');
  g.poly([[32, 10], [18, 24], [46, 24]], 'g', 'G', 'd');
  g.poly([[32, 5], [22, 16], [42, 16]], 'g', 'G', 'd');
  g.clipPoly([[22, 12], [42, 12], [43, 16], [21, 16]], 's');
  g.clipPoly([[18, 21], [46, 21], [47, 25], [17, 25]], 's');
  g.clipPoly([[14, 29], [50, 29], [51, 33], [13, 33]], 's');
  g.ellipse(31, 28, 7.5, 5.4, 'c', 'w', 's');
  g.animeEye(26, 28, 3.4, 3.6, 'r', -0.4);
  g.animeEye(35, 28, 3.4, 3.6, 'r', -0.4);
  return g.build();
}

const PALETTE_199: Record<string, string> = {
  k: '#241814',
  b: '#c89d66',
  B: '#edd2a4',
  d: '#8a6236',
  g: '#4d7c0f',
  G: '#84cc16',
  r: '#dc2626',
  R: '#f87171',
  w: '#ffffff',
};

function create199_Nhan(): string[] {
  const g = new PixelGrid80();
  // Two tiny pointed tan feet
  g.poly([[32, 60], [37, 60], [35, 68], [32, 67]], 'b', 'B', 'd');
  g.poly([[43, 60], [48, 60], [48, 67], [45, 68]], 'b', 'B', 'd');
  // Gnarled woody stem & crimson-tipped leaf
  g.taperedCurve(40, 29, 41, 20, 45, 14, 2.3, 1.8, 'd', 'b', 'k');
  g.leaf(42, 22, 55, 19, 65, 32, 5.4, 'g', 'G', 'd');
  g.clipPoly([[56, 24], [66, 24], [66, 35], [56, 35]], 'r');
  // Round golden-brown longan shell split horizontally to expose giant eye!
  g.ellipse(40, 46, 15.8, 16.0, 'b', 'B', 'd');
  // Wide cracked shell rim + HUGE bright white eyeball & vertical crimson pupil!
  g.ellipse(40, 46, 12.6, 9.2, 'w', 'w', 'B');
  g.ellipse(40, 46, 5.2, 8.2, 'r', 'R', 'd');
  g.ellipse(40, 46, 1.8, 6.0, 'k');
  g.set(37, 42, 'w', true);
  // Jagged cracked top/bottom shell teeth overlapping eye rim
  g.poly([[24, 38], [31, 41], [39, 38], [47, 41], [55, 38], [53, 33], [27, 33]], 'B', 'B', 'b', true);
  return g.build();
}

const PALETTE_200: Record<string, string> = {
  k: '#1a110e',
  b: '#8c5d35',
  B: '#c89d66',
  d: '#4d3018',
  g: '#3f6212',
  G: '#84cc16',
  r: '#dc2626',
  R: '#f87171',
  w: '#ffffff',
};

function create200_NhanLong(): string[] {
  const g = new PixelGrid80();
  // Six sharp spider-like dark wooden cage legs
  [
    [25, 49, 13, 56, 11, 71],
    [31, 52, 22, 60, 21, 71],
    [37, 54, 34, 62, 34, 71],
    [43, 54, 46, 62, 46, 71],
    [49, 52, 58, 60, 59, 71],
    [55, 49, 67, 56, 69, 71],
  ].forEach(([x0, y0, cx, cy, x1, y1]) => {
    g.taperedCurve(x0, y0, cx, cy, x1, y1, 2.5, 0.9, 'd', 'b', 'k');
  });
  // Coiled top vine & twin symmetrical dark-green crimson-tipped leaves
  g.taperedCurve(40, 23, 45, 13, 39, 7, 2.5, 1.5, 'd', 'b', 'k');
  g.leaf(40, 21, 22, 16, 11, 33, 5.6, 'g', 'G', 'd');
  g.leaf(40, 21, 58, 16, 69, 33, 5.6, 'g', 'G', 'd');
  g.clipPoly([[10, 25], [20, 25], [20, 36], [10, 36]], 'r');
  g.clipPoly([[60, 25], [70, 25], [70, 36], [60, 36]], 'r');
  // Wooden cage ribs & crossbeam frame (Lồng nhãn)
  g.ring(40, 37, 21, 14, 2.2, 'd', 'b', 'k');
  g.taperedCurve(31, 24, 27, 36, 29, 48, 1.5, 1.5, 'b', 'B');
  g.taperedCurve(40, 23, 40, 35, 40, 48, 1.5, 1.5, 'b', 'B');
  g.taperedCurve(49, 24, 53, 36, 51, 48, 1.5, 1.5, 'b', 'B');
  // Three clustered glowing red-eyed longan pods inside cage
  for (const [lx, ly, rad] of [
    [24, 44, 7.6],
    [56, 44, 7.6],
    [40, 46, 8.8],
  ]) {
    g.ellipse(lx, ly, rad, rad + 0.4, 'b', 'B', 'd');
    g.ellipse(lx, ly, rad * 0.72, rad * 0.56, 'w', 'w');
    g.ellipse(lx, ly, rad * 0.36, rad * 0.5, 'r', 'R', 'k');
    g.ellipse(lx, ly, 1.1, rad * 0.36, 'k');
  }
  return g.build();
}

const PALETTE_010: Record<string, string> = {
  k: '#1b2e1e',
  g: '#55a648',
  G: '#9be066',
  d: '#2f6b2c',
  c: '#f6ebd2',
  C: '#d6be86',
  p: '#f48fb1',
  w: '#ffffff',
};

function create010_MangNon(): string[] {
  const g = new PixelGrid80();
  // Sturdy little sprout legs
  g.poly([[29, 60], [35, 60], [34, 67], [27, 67]], 'g', 'G', 'd');
  g.poly([[45, 60], [51, 60], [53, 67], [46, 67]], 'g', 'G', 'd');
  // Twin sprout leaves at the top
  g.leaf(40, 17, 29, 8, 21, 13, 4.0, 'g', 'G', 'd');
  g.leaf(40, 17, 51, 8, 59, 13, 4.0, 'g', 'G', 'd');
  // Sharp conical bamboo shoot silhouette
  g.poly([[40, 15], [52, 40], [56, 61], [24, 61], [28, 40]], 'g', 'G', 'd');
  // Overlapping crisp cream bamboo sheath husks
  g.poly([[24, 59], [28, 41], [40, 50], [36, 61]], 'c', 'w', 'C');
  g.poly([[56, 59], [52, 41], [40, 50], [44, 61]], 'c', 'w', 'C');
  g.clipPoly([[31, 38], [49, 38], [48, 41], [32, 41]], 'G');
  g.animeEye(34, 44, 4.2, 5.2, 'd', -0.4);
  g.animeEye(46, 44, 4.2, 5.2, 'd', -0.4);
  g.ellipse(29, 49, 2.2, 1.4, 'p');
  g.ellipse(51, 49, 2.2, 1.4, 'p');
  return g.build();
}

const PALETTE_011: Record<string, string> = {
  k: '#14291a',
  g: '#3c9e4f',
  G: '#8bd468',
  d: '#205e2d',
  c: '#f5eccd',
  C: '#cdb47b',
  y: '#e9f5a3',
  w: '#ffffff',
};

function create011_TreXanh(): string[] {
  const g = new PixelGrid80();
  // Razor bamboo leaf-blade arms & flowing scarf
  g.leaf(32, 39, 18, 35, 9, 25, 4.8, 'g', 'G', 'd');
  g.leaf(48, 39, 62, 35, 71, 25, 4.8, 'g', 'G', 'd');
  g.leaf(30, 44, 18, 50, 14, 59, 4.0, 'G', 'y', 'g');
  // Agile martial legs
  g.poly([[32, 53], [37, 53], [31, 70], [26, 70]], 'g', 'G', 'd');
  g.poly([[43, 53], [48, 53], [54, 70], [49, 70]], 'g', 'G', 'd');
  // Segmented upright emerald bamboo torso
  g.poly([[32, 38], [48, 38], [50, 56], [30, 56]], 'g', 'G', 'd');
  g.clipPoly([[31, 46], [49, 46], [49, 49], [31, 49]], 'y');
  // Cream straw collar & conical bamboo warrior helm
  g.poly([[29, 36], [51, 36], [48, 41], [32, 41]], 'c', 'w', 'C');
  g.leaf(40, 16, 30, 7, 22, 12, 4.2, 'g', 'G', 'd');
  g.leaf(40, 16, 50, 7, 58, 12, 4.2, 'g', 'G', 'd');
  g.poly([[31, 18], [49, 18], [51, 35], [29, 35]], 'g', 'G', 'd');
  g.ellipse(40, 28, 8.2, 6.2, 'c', 'w', 'C');
  g.animeEye(36, 27, 3.8, 4.4, 'd', -0.3);
  g.animeEye(44, 27, 3.8, 4.4, 'd', -0.3);
  return g.build();
}

const PALETTE_012: Record<string, string> = {
  k: '#122419',
  g: '#2e8b57',
  G: '#6ee7b7',
  d: '#14532d',
  y: '#f2c94c',
  Y: '#fef08a',
  o: '#b7791f',
  c: '#ecfdf5',
  w: '#ffffff',
};

function create012_ThanTruc(): string[] {
  const g = new PixelGrid80();
  // Floating jade bamboo spears behind guardian
  g.poly([[13, 60], [16, 60], [16, 15], [13, 15]], 'g', 'G', 'd');
  g.poly([[64, 60], [67, 60], [67, 15], [64, 15]], 'g', 'G', 'd');
  g.poly([[14.5, 9], [18, 17], [11, 17]], 'y', 'Y', 'o');
  g.poly([[65.5, 9], [69, 17], [62, 17]], 'y', 'Y', 'o');
  // Flowing leaf cloak & armored legs
  g.leaf(34, 42, 18, 44, 15, 62, 5.8, 'g', 'G', 'd');
  g.leaf(46, 42, 62, 44, 65, 62, 5.8, 'g', 'G', 'd');
  g.poly([[31, 52], [38, 52], [31, 71], [25, 71]], 'g', 'G', 'd');
  g.poly([[42, 52], [49, 52], [55, 71], [49, 71]], 'g', 'G', 'd');
  // Jade armor torso + golden bamboo node belt
  g.poly([[29, 36], [51, 36], [53, 56], [27, 56]], 'g', 'G', 'd');
  g.ring(40, 46, 13, 3.2, 2.2, 'y', 'Y', 'o');
  // Crowned dragon-bamboo head
  g.leaf(40, 16, 28, 7, 18, 10, 4.5, 'g', 'G', 'd');
  g.leaf(40, 16, 52, 7, 62, 10, 4.5, 'g', 'G', 'd');
  g.poly([[35, 16], [40, 10], [45, 16]], 'y', 'Y', 'o');
  g.poly([[30, 18], [50, 18], [51, 35], [29, 35]], 'g', 'G', 'd');
  g.ellipse(40, 29, 8.6, 6.4, 'c', 'w', 'G');
  g.animeEye(35, 28, 3.8, 4.4, 'y', -0.3);
  g.animeEye(45, 28, 3.8, 4.4, 'y', -0.3);
  return g.build();
}

const PALETTE_013: Record<string, string> = {
  k: '#261414',
  r: '#ef4444',
  R: '#fca5a5',
  d: '#991b1b',
  o: '#f97316',
  y: '#fde047',
  c: '#fff7ed',
  b: '#292524',
  w: '#ffffff',
};

function create013_CaoThan(): string[] {
  const g = new PixelGrid80();
  // Big fluffy flame-tipped fox tail
  g.taperedCurve(46, 49, 67, 45, 68, 24, 7.2, 3.4, 'r', 'R', 'd');
  g.flameWisp(66, 26, 72, 13, 5.2, 'o', 'y');
  // Charcoal paws & agile legs
  [
    [29, 51, 27, 66],
    [39, 52, 39, 67],
    [49, 51, 52, 66],
  ].forEach(([lx, ly, bx, by]) => {
    g.taperedCurve(lx, ly, lx, (ly + by) / 2, bx, by, 3.5, 2.2, 'r', 'R', 'd');
    g.ellipse(bx, by, 3.2, 2.0, 'b', 'd');
  });
  // Sleek fox torso & cream chest ruff
  g.ellipse(40, 47, 13, 9.2, 'r', 'R', 'd');
  g.ellipse(30, 46, 6.4, 6.0, 'c', 'w', 'R');
  // Crisp angular fox ears + dark inner ear + snout
  g.poly([[20, 26], [13, 8], [27, 20]], 'r', 'R', 'd');
  g.poly([[16, 12], [24, 21], [20, 24]], 'b', undefined, undefined, true);
  g.poly([[32, 21], [44, 7], [39, 26]], 'r', 'R', 'd');
  g.poly([[41, 11], [35, 21], [38, 24]], 'b', undefined, undefined, true);
  g.ellipse(28, 31, 11, 9.2, 'r', 'R', 'd');
  g.poly([[19, 31], [27, 30], [34, 34], [25, 39], [16, 35]], 'c', 'w');
  g.set(17, 34, 'k', true);
  g.animeEye(23, 30, 3.6, 4.4, 'y', -0.4);
  g.animeEye(32, 30, 3.6, 4.4, 'y', -0.4);
  return g.build();
}

const PALETTE_014: Record<string, string> = {
  k: '#241114',
  r: '#ea580c',
  R: '#fdba74',
  d: '#9a3412',
  o: '#f97316',
  y: '#fef08a',
  c: '#fff7ed',
  w: '#ffffff',
};

function create014_HoLyLua(): string[] {
  const g = new PixelGrid80();
  // Triple swirling flame tails
  g.taperedCurve(44, 49, 64, 34, 67, 16, 6.2, 2.4, 'r', 'R', 'd');
  g.taperedCurve(46, 51, 68, 46, 72, 31, 6.0, 2.4, 'o', 'y', 'r');
  g.taperedCurve(46, 54, 66, 58, 70, 49, 5.6, 2.2, 'r', 'R', 'd');
  g.flameWisp(66, 17, 70, 9, 4.0, 'o', 'y');
  g.flameWisp(71, 32, 75, 24, 3.8, 'o', 'y');
  // Legs
  g.poly([[29, 51], [34, 51], [27, 69], [23, 69]], 'r', 'R', 'd');
  g.poly([[41, 51], [46, 51], [49, 69], [44, 69]], 'r', 'R', 'd');
  // Torso & thick cream ruff
  g.ellipse(38, 47, 11.5, 11, 'r', 'R', 'd');
  g.poly([[23, 38], [45, 38], [41, 46], [28, 46]], 'c', 'w', 'y');
  // Sharp pointed ears & poised fox face
  g.poly([[21, 24], [13, 6], [28, 17]], 'r', 'R', 'd');
  g.poly([[35, 17], [47, 6], [41, 24]], 'r', 'R', 'd');
  g.flameWisp(31, 18, 31, 8, 3.6, 'o', 'y');
  g.ellipse(30, 27, 10.5, 8.8, 'r', 'R', 'd');
  g.poly([[21, 28], [30, 27], [37, 31], [28, 35], [19, 32]], 'c', 'w');
  g.animeEye(25, 26, 3.6, 4.2, 'y', -0.4);
  g.animeEye(34, 26, 3.6, 4.2, 'y', -0.4);
  return g.build();
}

const PALETTE_015: Record<string, string> = {
  k: '#1f0f12',
  r: '#dc2626',
  R: '#f87171',
  d: '#7f1d1d',
  o: '#f97316',
  y: '#facc15',
  Y: '#fef9c3',
  c: '#fffbeb',
  w: '#ffffff',
};

function create015_CuuViHoaVuong(): string[] {
  const g = new PixelGrid80();
  // Fan of radiant nine-tail fire plumes
  const tailAngles: Array<[number, number, number, number]> = [
    [16, 24, 10, 13],
    [22, 16, 17, 7],
    [32, 12, 30, 5],
    [48, 12, 50, 5],
    [58, 16, 63, 7],
    [64, 24, 70, 13],
    [65, 36, 73, 28],
    [15, 36, 8, 28],
  ];
  tailAngles.forEach(([cx, cy, tx, ty], idx) => {
    g.taperedCurve(40, 48, cx, cy, tx, ty, 5.5, 2.0, idx % 2 === 0 ? 'r' : 'o', 'y', 'd');
    g.flameWisp(tx, ty, tx + (tx < 40 ? -3 : 3), ty - 5, 3.2, 'o', 'Y');
  });
  // Celestial legs
  g.poly([[32, 53], [37, 53], [29, 70], [24, 70]], 'r', 'R', 'd');
  g.poly([[43, 53], [48, 53], [56, 70], [51, 70]], 'r', 'R', 'd');
  // Regal body & golden collar
  g.ellipse(40, 48, 12, 12, 'r', 'R', 'd');
  g.poly([[27, 38], [53, 38], [46, 47], [34, 47]], 'c', 'w', 'Y');
  // Sharp crowned nine-tail head
  g.poly([[29, 23], [17, 7], [34, 18]], 'r', 'R', 'd');
  g.poly([[51, 23], [63, 7], [46, 18]], 'r', 'R', 'd');
  g.poly([[35, 19], [40, 12], [45, 19]], 'y', 'Y', 'o');
  g.ellipse(40, 29, 10.5, 9.0, 'r', 'R', 'd');
  g.ellipse(40, 33, 6.8, 4.4, 'c', 'w');
  g.animeEye(35, 28, 3.8, 4.2, 'Y', -0.3);
  g.animeEye(45, 28, 3.8, 4.2, 'Y', -0.3);
  return g.build();
}

const PALETTE_022: Record<string, string> = {
  k: '#1e1512',
  b: '#5c2d16',
  B: '#854d27',
  d: '#38190b',
  y: '#f59e0b',
  Y: '#fef08a',
  o: '#ea580c',
  u: '#bae6fd',
  w: '#ffffff',
};

function create022_DomDomLua(): string[] {
  const g = new PixelGrid80();
  // Translucent angled fluttering wings
  g.poly([[35, 31], [17, 18], [13, 27], [28, 34]], 'u', 'w', 'Y');
  g.poly([[45, 31], [63, 18], [67, 27], [52, 34]], 'u', 'w', 'Y');
  // Tiny insect legs
  g.taperedCurve(34, 52, 30, 61, 26, 67, 2.0, 1.0, 'b', 'B', 'd');
  g.taperedCurve(46, 52, 50, 61, 54, 67, 2.0, 1.0, 'b', 'B', 'd');
  // Glowing sun-lantern abdomen
  g.ellipse(40, 50, 13, 13, 'y', 'Y', 'o');
  g.ellipse(40, 52, 8.5, 8.5, 'Y', 'w', 'y');
  // Antennae & chubby head
  g.taperedCurve(35, 25, 28, 14, 22, 16, 1.6, 1.0, 'o', 'Y', 'b');
  g.taperedCurve(45, 25, 52, 14, 58, 16, 1.6, 1.0, 'o', 'Y', 'b');
  g.ellipse(40, 34, 11.5, 9.5, 'b', 'B', 'd');
  g.animeEye(35, 34, 4.2, 4.8, 'Y', -0.3);
  g.animeEye(45, 34, 4.2, 4.8, 'Y', -0.3);
  return g.build();
}

const PALETTE_023: Record<string, string> = {
  k: '#211312',
  r: '#dc2626',
  o: '#f97316',
  y: '#fde047',
  Y: '#fef9c3',
  b: '#3b1c17',
  B: '#6e3429',
  w: '#ffffff',
};

function create023_BuomHoaDiem(): string[] {
  const g = new PixelGrid80();
  // Sharp sunburst butterfly upper & lower wings
  g.poly([[36, 36], [10, 16], [7, 32], [18, 41], [35, 42]], 'o', 'y', 'r');
  g.poly([[44, 36], [70, 16], [73, 32], [62, 41], [45, 42]], 'o', 'y', 'r');
  g.poly([[36, 44], [14, 46], [16, 61], [30, 59], [37, 49]], 'r', 'o', 'b');
  g.poly([[44, 44], [66, 46], [64, 61], [50, 59], [43, 49]], 'r', 'o', 'b');
  g.ellipse(19, 28, 4.8, 4.8, 'Y', 'w', 'y');
  g.ellipse(61, 28, 4.8, 4.8, 'Y', 'w', 'y');
  g.ellipse(23, 53, 3.2, 3.2, 'y', 'Y');
  g.ellipse(57, 53, 3.2, 3.2, 'y', 'Y');
  // Body & slender antennae
  g.taperedCurve(36, 22, 30, 11, 24, 10, 1.5, 1.0, 'y', 'Y', 'r');
  g.taperedCurve(44, 22, 50, 11, 56, 10, 1.5, 1.0, 'y', 'Y', 'r');
  g.ellipse(40, 45, 6.4, 14.5, 'b', 'B', 'k');
  g.ellipse(40, 29, 8.6, 8.0, 'b', 'B', 'k');
  g.animeEye(36, 29, 3.6, 4.2, 'y', -0.3);
  g.animeEye(44, 29, 3.6, 4.2, 'y', -0.3);
  return g.build();
}

const PALETTE_024: Record<string, string> = {
  k: '#1f1111',
  r: '#dc2626',
  R: '#f87171',
  o: '#ea580c',
  y: '#facc15',
  Y: '#fef9c3',
  d: '#7f1d1d',
  w: '#ffffff',
};

function create024_HoaPhungHoang(): string[] {
  const g = new PixelGrid80();
  // Sweeping jagged phoenix wings & long tail plumes
  g.poly([[32, 37], [13, 18], [5, 29], [14, 39], [28, 45]], 'o', 'y', 'r');
  g.poly([[48, 37], [67, 18], [75, 29], [66, 39], [52, 45]], 'o', 'y', 'r');
  g.leaf(31, 44, 17, 36, 10, 52, 4.8, 'y', 'Y', 'o');
  g.leaf(49, 44, 63, 36, 70, 52, 4.8, 'y', 'Y', 'o');
  g.flameWisp(40, 56, 28, 71, 5.0, 'r', 'y');
  g.flameWisp(40, 56, 52, 71, 5.0, 'r', 'y');
  g.flameWisp(40, 58, 40, 73, 4.5, 'o', 'Y');
  // Talons
  g.taperedCurve(35, 55, 33, 62, 31, 68, 2.4, 1.4, 'y', 'Y', 'o');
  g.taperedCurve(45, 55, 47, 62, 49, 68, 2.4, 1.4, 'y', 'Y', 'o');
  // Torso & golden plumage
  g.ellipse(40, 46, 10.5, 13, 'r', 'R', 'd');
  g.poly([[35, 37], [45, 37], [43, 52], [40, 56], [37, 52]], 'y', 'Y', 'o');
  // Crown crest & pointed golden beak
  g.flameWisp(40, 18, 34, 6, 3.8, 'y', 'Y');
  g.flameWisp(40, 18, 46, 6, 3.8, 'o', 'y');
  g.ellipse(40, 26, 9.2, 8.2, 'r', 'R', 'd');
  g.poly([[37, 28], [43, 28], [40, 35]], 'y', 'Y', 'o');
  g.animeEye(35, 25, 3.6, 4.0, 'Y', -0.3);
  g.animeEye(45, 25, 3.6, 4.0, 'Y', -0.3);
  return g.build();
}

const PALETTE_016: Record<string, string> = {
  k: '#172329',
  u: '#2e9ca6',
  U: '#7dd3fc',
  d: '#155e75',
  g: '#65a30d',
  G: '#a3e635',
  y: '#fde047',
  c: '#ecfeff',
  w: '#ffffff',
};

function create016_RuaConNgoc(): string[] {
  const g = new PixelGrid80();
  g.ellipse(27, 59, 4.6, 3.8, 'u', 'U', 'd');
  g.ellipse(48, 59, 4.6, 3.8, 'u', 'U', 'd');
  g.ellipse(57, 52, 4.2, 2.6, 'u', 'U', 'd', -18);
  // Mossy jade turtle shell with hexagonal scute
  g.ellipse(42, 46, 17, 13, 'g', 'G', 'd');
  g.poly([[35, 38], [49, 38], [53, 44], [49, 50], [35, 50], [31, 44]], 'G', 'y', 'g', true);
  g.ellipse(42, 55, 16, 4.5, 'y', 'c', 'd');
  g.ellipse(62, 46, 4.0, 4.0, 'U', 'w', 'u');
  g.ellipse(22, 41, 10.2, 9.2, 'u', 'U', 'd');
  g.ellipse(20, 45, 5.5, 3.5, 'c', 'w');
  g.animeEye(18, 39, 3.8, 4.6, 'd', -0.4);
  g.animeEye(26, 39, 3.8, 4.6, 'd', -0.4);
  return g.build();
}

const PALETTE_017: Record<string, string> = {
  k: '#1b1d24',
  y: '#d49a2a',
  Y: '#fef08a',
  o: '#854d0e',
  u: '#1e7a8c',
  U: '#67e8f9',
  d: '#134e4a',
  c: '#ecfeff',
  w: '#ffffff',
};

function create017_KimQuyGiap(): string[] {
  const g = new PixelGrid80();
  g.taperedCurve(54, 48, 65, 42, 70, 32, 4.5, 2.2, 'u', 'U', 'd');
  g.ellipse(28, 61, 5.2, 4.2, 'u', 'U', 'd');
  g.ellipse(52, 61, 5.2, 4.2, 'u', 'U', 'd');
  // Ancient bronze-gold carved dome carapace
  g.ellipse(42, 45, 19, 14, 'y', 'Y', 'o');
  g.poly([[34, 36], [50, 36], [55, 44], [50, 50], [34, 50], [29, 44]], 'Y', 'w', 'y', true);
  g.ellipse(34, 46, 3.2, 2.8, 'u', 'U');
  g.ellipse(50, 46, 3.2, 2.8, 'u', 'U');
  g.ellipse(42, 56, 18, 4.8, 'u', 'U', 'd');
  // Armored turtle head & crest
  g.ellipse(21, 38, 10.5, 9.5, 'u', 'U', 'd');
  g.poly([[16, 32], [23, 27], [28, 33]], 'y', 'Y', 'o');
  g.animeEye(17, 37, 3.8, 4.4, 'y', -0.4);
  g.animeEye(26, 37, 3.8, 4.4, 'y', -0.4);
  return g.build();
}

const PALETTE_018: Record<string, string> = {
  k: '#121a21',
  y: '#eab308',
  Y: '#fef9c3',
  o: '#a16207',
  u: '#0f766e',
  U: '#5eead4',
  d: '#134e4a',
  c: '#99f6e4',
  w: '#ffffff',
};

function create018_ThanQuyHoGuom(): string[] {
  const g = new PixelGrid80();
  // Razor Sacred Lake Spirit Sword rising from carapace!
  g.poly([[45, 36], [48, 37], [59, 8], [55, 7]], 'c', 'w', 'U');
  g.poly([[40, 32], [51, 36], [49, 39], [39, 35]], 'y', 'Y', 'o');
  // Guardian legs & aqua mane
  g.ellipse(27, 62, 5.8, 4.6, 'u', 'U', 'd');
  g.ellipse(54, 62, 5.8, 4.6, 'u', 'U', 'd');
  g.flameWisp(58, 48, 72, 34, 5.5, 'u', 'c');
  // Grand golden-emerald dome shell
  g.ellipse(43, 46, 20, 15, 'y', 'Y', 'o');
  g.poly([[35, 36], [51, 36], [56, 44], [51, 51], [35, 51], [30, 44]], 'u', 'c', 'd', true);
  g.ellipse(43, 57, 19, 5.0, 'u', 'U', 'd');
  // Wise bearded dragon-turtle head
  g.ellipse(20, 37, 11.2, 10.2, 'u', 'U', 'd');
  g.taperedCurve(14, 44, 11, 51, 14, 56, 2.6, 1.0, 'c', 'w', 'U');
  g.poly([[14, 31], [22, 24], [28, 31]], 'y', 'Y', 'o');
  g.animeEye(16, 36, 4.0, 4.2, 'Y', -0.4);
  g.animeEye(25, 36, 4.0, 4.2, 'Y', -0.4);
  return g.build();
}

const PALETTE_019: Record<string, string> = {
  k: '#241b16',
  y: '#f59e0b',
  Y: '#fef08a',
  o: '#b45309',
  u: '#38bdf8',
  U: '#e0f2fe',
  p: '#fb7185',
  w: '#ffffff',
};

function create019_CaChepVang(): string[] {
  const g = new PixelGrid80();
  g.ellipse(40, 62, 20, 5.5, 'u', 'U', 'y');
  // Crisp twin fan tail & dorsal fin
  g.poly([[49, 44], [65, 22], [72, 29], [58, 45]], 'u', 'U', 'y');
  g.poly([[49, 46], [58, 45], [70, 61], [62, 64]], 'u', 'U', 'y');
  g.poly([[30, 34], [43, 16], [51, 21], [44, 35]], 'y', 'Y', 'o');
  // Plump golden carp body
  g.ellipse(36, 44, 17, 12.2, 'y', 'Y', 'o');
  g.ellipse(35, 50, 11, 5.5, 'U', 'w', 'u');
  // Whiskers & bright eyes
  g.taperedCurve(21, 46, 14, 50, 11, 56, 1.5, 0.8, 'Y', 'w', 'o');
  g.animeEye(24, 41, 4.2, 4.8, 'u', -0.4);
  g.animeEye(32, 41, 3.8, 4.6, 'u', -0.4);
  g.ellipse(22, 46, 2.2, 1.4, 'p');
  return g.build();
}

const PALETTE_020: Record<string, string> = {
  k: '#16202c',
  u: '#0ea5e9',
  U: '#bae6fd',
  d: '#0369a1',
  y: '#fbbf24',
  Y: '#fef9c3',
  o: '#b45309',
  w: '#ffffff',
};

function create020_LyNguVuMon(): string[] {
  const g = new PixelGrid80();
  g.ellipse(40, 63, 22, 6.0, 'u', 'U', 'd');
  // Sail-like dragon carp fins
  g.poly([[47, 40], [66, 12], [74, 18], [56, 44]], 'y', 'Y', 'o');
  g.poly([[49, 45], [58, 44], [74, 58], [62, 61]], 'u', 'U', 'd');
  g.poly([[29, 28], [45, 10], [55, 14], [44, 32]], 'y', 'Y', 'o');
  // Leaping azure-gold body
  g.taperedCurve(24, 34, 40, 44, 55, 43, 11.5, 6.5, 'u', 'U', 'd');
  g.ellipse(37, 46, 10, 6.0, 'y', 'Y', 'o');
  // Whiskers & proud eye
  g.taperedCurve(16, 36, 10, 43, 8, 52, 1.6, 0.8, 'y', 'Y', 'o');
  g.animeEye(21, 32, 4.0, 4.6, 'y', -0.4);
  g.animeEye(29, 32, 3.8, 4.4, 'y', -0.4);
  return g.build();
}

const PALETTE_021: Record<string, string> = {
  k: '#0f1a26',
  u: '#0284c7',
  U: '#a5f3fc',
  d: '#0c4a6e',
  y: '#facc15',
  Y: '#fef9c3',
  o: '#b45309',
  c: '#ecfeff',
  w: '#ffffff',
};

function create021_LongNguThan(): string[] {
  const g = new PixelGrid80();
  g.ellipse(40, 64, 23, 6.0, 'u', 'U', 'd');
  g.taperedCurve(24, 52, 54, 58, 63, 35, 8.2, 5.2, 'u', 'U', 'd');
  g.taperedCurve(63, 35, 56, 20, 43, 27, 6.0, 6.5, 'u', 'U', 'd');
  // Dorsal golden spines & tail plume
  g.flameWisp(63, 36, 73, 18, 5.2, 'y', 'Y');
  g.poly([[51, 23], [62, 10], [67, 15], [57, 27]], 'y', 'Y', 'o');
  // Glowing water pearl held in front
  g.ellipse(20, 47, 6.0, 6.0, 'U', 'w', 'u');
  // Sharp dragon horns, whiskers & majestic head
  g.poly([[28, 21], [17, 6], [24, 21]], 'y', 'Y', 'o');
  g.poly([[38, 20], [49, 6], [42, 20]], 'y', 'Y', 'o');
  g.ellipse(33, 27, 11, 9.5, 'u', 'U', 'd');
  g.taperedCurve(23, 30, 14, 34, 10, 41, 1.6, 0.8, 'y', 'Y', 'o');
  g.animeEye(28, 25, 4.0, 4.2, 'Y', -0.4);
  g.animeEye(37, 25, 4.0, 4.2, 'Y', -0.4);
  return g.build();
}

// === POKÉVINADEX GEN 1 MỞ RỘNG (#010 - #018 & #118 - #126) ===
const PALETTE_V010: Record<string, string> = {
  k: '#18202c',
  s: '#94a3b8',
  S: '#e2e8f0',
  d: '#475569',
  e: '#10b981',
  E: '#6ee7b7',
  u: '#7dd3fc',
  U: '#e0f2fe',
  w: '#ffffff',
};

function createV010_ChuonChuonKim(): string[] {
  const g = new PixelGrid80();
  // Four translucent iridescent dragonfly wings
  g.ellipse(27, 22, 16, 4.6, 'u', 'U', 's', -154);
  g.ellipse(47, 20, 17, 4.8, 'u', 'U', 's', -28);
  g.ellipse(24, 31, 14, 4.0, 'U', 'w', 'u', 170);
  g.ellipse(45, 31, 15, 4.2, 'U', 'w', 'u', 8);
  // Six slender metallic legs under thorax
  [
    [25, 33, 21, 41, 18, 48],
    [28, 35, 25, 44, 23, 52],
    [31, 36, 29, 46, 28, 55],
    [35, 36, 36, 46, 36, 54],
    [38, 35, 40, 44, 41, 51],
    [41, 34, 44, 42, 46, 49],
  ].forEach(([x0, y0, cx, cy, x1, y1]) => {
    g.taperedCurve(x0, y0, cx, cy, x1, y1, 1.0, 0.6, 'd', 's', 'k');
  });
  // Long slender segmented steel needle abdomen extending diagonally down-right
  g.taperedCurve(31, 33, 50, 47, 71, 63, 2.8, 0.9, 's', 'S', 'd');
  for (let i = 1; i <= 5; i++) {
    const t = i / 6;
    const rx = 31 + t * 40;
    const ry = 33 + t * 30;
    g.ellipse(rx, ry, 2.1 - t * 0.8, 1.6 - t * 0.6, 'd', 'S', 'k', 38);
  }
  // Metallic thorax, twin crest antennae & large teal compound eyes
  g.ellipse(28, 30, 5.5, 4.5, 's', 'S', 'd', 20);
  g.poly([[23, 22], [19, 12], [23, 18]], 'S', 'w', 'd');
  g.poly([[27, 21], [32, 12], [29, 19]], 'S', 'w', 'd');
  g.ellipse(22, 26, 4.6, 4.2, 's', 'S', 'd');
  g.ellipse(19, 26, 2.4, 2.6, 'e', 'E', 'k');
  g.ellipse(25, 26, 2.6, 2.8, 'e', 'E', 'k');
  g.set(18, 25, 'w', true);
  g.set(24, 25, 'w', true);
  return g.build();
}

const PALETTE_V011: Record<string, string> = {
  k: '#291a10',
  o: '#f59e0b',
  O: '#fde68a',
  d: '#b45309',
  c: '#fef3c7',
  p: '#fb7185',
  r: '#be123c',
  w: '#ffffff',
};

function createV011_CaVienChien(): string[] {
  const g = new PixelGrid80();
  // Cute cream-yellow tail & side fins
  g.poly([[55, 39], [68, 31], [70, 41], [67, 50], [55, 44]], 'c', 'O', 'o');
  g.ellipse(21, 44, 4.2, 3.0, 'c', 'O', 'o', 20);
  // Chubby round crispy golden fried fish ball body
  g.ellipse(40, 41, 18.5, 17.5, 'o', 'O', 'd');
  // Crispy fried crust speckles
  [
    [32, 29],
    [45, 28],
    [52, 37],
    [49, 49],
    [34, 52],
    [27, 47],
  ].forEach(([sx, sy]) => {
    g.ellipse(sx, sy, 1.8, 1.3, 'd');
  });
  g.ellipse(49, 43, 4.2, 3.0, 'c', 'O', 'o', -18);
  // Wide innocent anime eyes & surprised pink open mouth
  g.animeEye(31, 40, 4.4, 5.0, 'w', -0.4);
  g.animeEye(42, 40, 4.2, 4.8, 'w', -0.4);
  g.ellipse(36, 47, 2.8, 3.2, 'r', 'p', 'k');
  return g.build();
}

const PALETTE_V012: Record<string, string> = {
  k: '#1f120d',
  b: '#9a3412',
  B: '#c2410c',
  d: '#5c1d0c',
  o: '#f97316',
  O: '#fdba74',
  c: '#fef3c7',
  y: '#facc15',
  w: '#ffffff',
};

function createV012_CaKhoTo(): string[] {
  const g = new PixelGrid80();
  // Rising savory steam curl from behind pot lid
  g.taperedCurve(52, 22, 64, 15, 58, 7, 3.2, 1.8, 'c', 'w', 'O');
  // Orange tail fin & little legs poking out of the clay pot
  g.poly([[54, 49], [66, 45], [68, 55], [62, 61], [53, 55]], 'o', 'O', 'd');
  g.taperedCurve(31, 61, 30, 67, 28, 71, 2.6, 1.4, 'o', 'O', 'd');
  g.taperedCurve(51, 61, 53, 67, 56, 71, 2.6, 1.4, 'o', 'O', 'd');
  // Round clay pot (tộ) base & rim
  g.ellipse(41, 50, 17, 14, 'b', 'B', 'd');
  g.ellipse(41, 41, 18.5, 4.8, 'B', 'O', 'd');
  // Orange fish face peeking out of the clay pot
  g.ellipse(39, 36, 13.5, 10.5, 'o', 'O', 'd');
  g.ellipse(27, 40, 4.2, 2.8, 'o', 'O', 'd', 25);
  // Thick cream fish whiskers/lips & fierce orange eyes
  g.taperedCurve(28, 41, 33, 44, 37, 42, 2.0, 1.5, 'c', 'w', 'O');
  g.taperedCurve(39, 42, 43, 44, 47, 40, 1.6, 1.9, 'c', 'w', 'O');
  g.ellipse(31, 36, 3.6, 3.8, 'w', 'w', 'c');
  g.ellipse(41, 36, 3.6, 3.8, 'w', 'w', 'c');
  g.set(31, 36, 'y', true);
  g.set(41, 36, 'y', true);
  g.set(31, 37, 'k', true);
  g.set(41, 37, 'k', true);
  // Tilted clay pot lid worn as a hat
  g.poly([[21, 28], [40, 15], [60, 27], [56, 32], [24, 32]], 'b', 'B', 'd');
  g.ellipse(39, 14, 3.5, 2.8, 'B', 'O', 'd');
  return g.build();
}

const PALETTE_V013: Record<string, string> = {
  k: '#241429',
  c: '#fff1f2',
  w: '#ffffff',
  p: '#fbcfe8',
  P: '#f472b6',
  g: '#65a30d',
  G: '#bef264',
  m: '#7e22ce',
  d: '#4c1d95',
};

function createV013_VuSua(): string[] {
  const g = new PixelGrid80();
  // Two tiny cream feet
  g.ellipse(31, 64, 4.5, 2.5, 'c', 'w', 'p');
  g.ellipse(49, 64, 4.5, 2.5, 'c', 'w', 'p');
  // Milky pinkish-white fruit head with top nub
  g.ellipse(40, 21, 4.5, 4.2, 'c', 'w', 'p');
  g.ellipse(40, 35, 16.5, 13.5, 'c', 'w', 'p');
  // Green-to-deep-plum lower star-apple cup rind
  g.ellipse(40, 48, 18.5, 14.5, 'm', 'P', 'd');
  g.clipPoly([[20, 39], [60, 39], [60, 45], [20, 45]], 'g');
  g.clipPoly([[20, 38], [60, 38], [60, 41], [20, 41]], 'G');
  // Re-draw lower face cheek overlap inside rind curve
  g.poly([[23, 41], [28, 36], [36, 40], [44, 40], [52, 36], [57, 41], [52, 46], [28, 46]], 'c', 'w', 'p', true);
  // Big sparkling purple eyes & rosy cheeks + open smile
  g.animeEye(33, 35, 4.2, 4.8, 'm', -0.4);
  g.animeEye(47, 35, 4.2, 4.8, 'm', -0.4);
  g.ellipse(27, 40, 2.2, 1.3, 'P');
  g.ellipse(53, 40, 2.2, 1.3, 'P');
  g.ellipse(40, 41, 2.2, 2.4, 'm', 'P', 'k');
  return g.build();
}

const PALETTE_V014: Record<string, string> = {
  k: '#1d1226',
  g: '#65a30d',
  G: '#bef264',
  d: '#365314',
  m: '#9333ea',
  M: '#c084fc',
  c: '#fefce8',
  C: '#fde68a',
  p: '#fb7185',
  w: '#ffffff',
};

function createV014_MaVuDai(): string[] {
  const g = new PixelGrid80();
  // Wide sweeping outer green leaf-cloak tentacles with purple inner trim & curled tips
  g.taperedCurve(36, 26, 20, 46, 12, 65, 5.2, 8.2, 'g', 'G', 'd');
  g.taperedCurve(44, 26, 60, 46, 68, 65, 5.2, 8.2, 'g', 'G', 'd');
  g.ellipse(15, 64, 7.5, 4.8, 'm', 'M', 'k', -16);
  g.ellipse(65, 64, 7.5, 4.8, 'm', 'M', 'k', 16);
  // Flowing milky-cream inner ghost drapery
  g.poly([[32, 33], [48, 33], [54, 60], [45, 66], [35, 66], [26, 60]], 'c', 'w', 'C');
  g.taperedCurve(36, 36, 31, 52, 33, 65, 3.8, 2.8, 'C', 'w', 'c');
  g.taperedCurve(44, 36, 49, 52, 47, 65, 3.8, 2.8, 'C', 'w', 'c');
  // Face under leaf hood
  g.ellipse(40, 29, 7.5, 6.2, 'c', 'w', 'M');
  g.animeEye(36, 29, 3.4, 3.8, 'p', -0.4);
  g.animeEye(44, 29, 3.4, 3.8, 'p', -0.4);
  // Leafy star-apple umbrella hat + 5-petal star flower emblem on forehead
  g.ellipse(40, 22, 16.5, 7.2, 'm', 'M', 'k');
  g.poly([[21, 22], [30, 12], [40, 9], [50, 12], [59, 22], [48, 26], [32, 26]], 'g', 'G', 'd');
  g.ellipse(40, 11, 2.5, 3.2, 'd', 'G', 'k');
  g.flower(40, 19, 4.2, 'c', 'p');
  return g.build();
}

const PALETTE_V015: Record<string, string> = {
  k: '#0f172a',
  b: '#1d4ed8',
  B: '#60a5fa',
  d: '#1e3a8a',
  y: '#facc15',
  Y: '#fef08a',
  r: '#dc2626',
  w: '#ffffff',
  s: '#cbd5e1',
};

function createV015_Vovinam(): string[] {
  const g = new PixelGrid80();
  // Fluffy white tail tuft on left
  g.ellipse(27, 49, 4.5, 4.5, 'w', 'w', 's');
  // Tall iconic V-shaped Vovinam ears lined in electric yellow
  g.poly([[34, 24], [22, 5], [32, 5], [39, 23]], 'b', 'B', 'd');
  g.poly([[41, 23], [48, 5], [58, 5], [46, 24]], 'b', 'B', 'd');
  g.clipPoly([[26, 8], [32, 8], [37, 23], [34, 23]], 'y');
  g.clipPoly([[48, 8], [54, 8], [46, 23], [43, 23]], 'y');
  // Athletic stance legs & white martial boots
  g.taperedCurve(36, 51, 31, 60, 26, 68, 4.8, 3.5, 'b', 'B', 'd');
  g.taperedCurve(44, 51, 50, 60, 55, 68, 4.8, 3.5, 'b', 'B', 'd');
  g.ellipse(25, 68, 5.0, 2.8, 'w', 'w', 's');
  g.ellipse(56, 68, 5.0, 2.8, 'w', 'w', 's');
  // Blue Vovinam martial torso + crisp white V-chest & belt sash
  g.ellipse(40, 44, 9.5, 11.5, 'b', 'B', 'd');
  g.poly([[34, 37], [46, 37], [43, 52], [37, 52]], 'w', 'w', 's', true);
  // Punching left fist & raised guard right fist
  g.taperedCurve(33, 39, 25, 40, 17, 40, 3.2, 3.0, 'b', 'B', 'd');
  g.ellipse(16, 40, 4.0, 3.5, 'w', 'w', 's');
  g.taperedCurve(47, 39, 53, 41, 56, 45, 3.2, 3.0, 'b', 'B', 'd');
  g.ellipse(56, 46, 3.8, 3.5, 'w', 'w', 's');
  // Confident hero face with white lower muzzle & fierce red eyes
  g.ellipse(40, 29, 10.5, 9.2, 'b', 'B', 'd');
  g.ellipse(40, 32, 8.2, 5.2, 'w', 'w', 's', 0);
  g.animeEye(36, 29, 3.8, 4.2, 'r', -0.4);
  g.animeEye(45, 29, 3.8, 4.2, 'r', -0.4);
  return g.build();
}

const PALETTE_V016: Record<string, string> = {
  k: '#291d12',
  o: '#ea580c',
  O: '#fb923c',
  c: '#fffbeb',
  C: '#fed7aa',
  g: '#65a30d',
  G: '#a3e635',
  d: '#365314',
  b: '#92400e',
  w: '#ffffff',
};

function createV016_HongTreoGio(): string[] {
  const g = new PixelGrid80();
  // Swirling orange scarf ribbons & three hanging wind-chime parchment tags
  g.taperedCurve(39, 43, 25, 49, 18, 43, 3.0, 1.5, 'O', 'c', 'o');
  g.taperedCurve(41, 44, 53, 53, 42, 60, 2.8, 1.4, 'O', 'c', 'o');
  // Three tanzaku wind-chime strips dangling from ring
  g.poly([[23, 50], [28, 51], [26, 65], [20, 64]], 'c', 'w', 'C');
  g.poly([[36, 56], [42, 56], [41, 70], [35, 70]], 'c', 'w', 'C');
  g.poly([[51, 52], [57, 51], [59, 65], [53, 66]], 'c', 'w', 'C');
  g.set(24, 58, 'O', true);
  g.set(38, 63, 'O', true);
  g.set(55, 59, 'O', true);
  // Circular bent bamboo/vine chime ring
  g.ring(40, 33, 24, 21, 2.4, 'g', 'G', 'd');
  // Green leaves sprouting from top knot & sides
  g.ellipse(40, 12, 3.4, 3.0, 'b', 'O', 'k');
  g.leaf(37, 13, 23, 19, 12, 31, 3.8, 'g', 'G', 'd');
  g.leaf(43, 13, 58, 19, 68, 30, 3.8, 'g', 'G', 'd');
  // Plump suspended persimmon body with green calyx cap & serene closed happy eyes
  g.ellipse(40, 31, 13.5, 11.5, 'o', 'O', 'b');
  g.poly([[29, 23], [40, 17], [51, 23], [46, 26], [40, 23], [34, 26]], 'g', 'G', 'd');
  // Closed peaceful sleeping eyes + rosy blush
  g.taperedCurve(31, 31, 34, 33, 37, 31, 0.8, 0.8, 'k');
  g.taperedCurve(43, 31, 46, 33, 49, 31, 0.8, 0.8, 'k');
  g.ellipse(30, 34, 2.0, 1.1, 'C');
  g.ellipse(50, 34, 2.0, 1.1, 'C');
  return g.build();
}

const PALETTE_V017: Record<string, string> = {
  k: '#1f1612',
  b: '#5c4033',
  B: '#8c6248',
  d: '#3b271e',
  c: '#fef3c7',
  y: '#facc15',
  Y: '#fef08a',
  o: '#d97706',
  w: '#ffffff',
};

function createV017_Huyt(): string[] {
  const g = new PixelGrid80();
  // Yellow bird feet
  g.taperedCurve(35, 57, 34, 63, 31, 67, 1.6, 1.0, 'y', 'Y', 'o');
  g.taperedCurve(44, 57, 45, 63, 48, 67, 1.6, 1.0, 'y', 'Y', 'o');
  // Tail feathers pointing up-left
  g.poly([[24, 44], [14, 37], [17, 47], [26, 51]], 'b', 'B', 'd');
  // Plump round brown myna chick body with cream belly scallop & white shoulder swirl
  g.ellipse(39, 44, 15, 14, 'b', 'B', 'd');
  g.ellipse(42, 51, 10, 6.5, 'c', 'w', 'B');
  g.ellipse(36, 45, 6.5, 8.0, 'B', 'b', 'd', -25);
  g.taperedCurve(36, 38, 40, 41, 37, 44, 0.9, 0.7, 'c');
  // Swept-back brown crest feathers & round head
  g.leaf(37, 24, 27, 15, 19, 19, 4.0, 'b', 'B', 'd');
  g.leaf(40, 23, 34, 12, 27, 13, 3.6, 'b', 'B', 'd');
  g.ellipse(41, 30, 10.5, 9.5, 'b', 'B', 'd');
  // Cylindrical golden bamboo flute beak with finger holes!
  g.poly([[49, 27], [63, 25], [64, 30], [49, 32]], 'y', 'Y', 'o');
  g.set(54, 28, 'k', true);
  g.set(58, 28, 'k', true);
  g.animeEye(45, 29, 3.8, 4.0, 'Y', -0.4);
  return g.build();
}

const PALETTE_V018: Record<string, string> = {
  k: '#1a120e',
  b: '#4a3222',
  B: '#855c42',
  d: '#2c1c13',
  c: '#fde68a',
  y: '#f59e0b',
  Y: '#fef08a',
  o: '#b45309',
  w: '#ffffff',
};

function createV018_Sao(): string[] {
  const g = new PixelGrid80();
  // Fanned brown & gold tail feathers
  g.poly([[29, 49], [11, 56], [14, 64], [25, 62], [35, 54]], 'b', 'y', 'd');
  g.poly([[27, 54], [17, 67], [24, 69], [34, 57]], 'c', 'Y', 'y');
  // Strong yellow talon legs
  g.taperedCurve(39, 55, 37, 64, 34, 70, 2.2, 1.3, 'y', 'Y', 'o');
  g.taperedCurve(48, 55, 50, 64, 54, 70, 2.2, 1.3, 'y', 'Y', 'o');
  // Spread wings lined with dramatic cream-gold feathers
  g.poly([[36, 36], [10, 28], [13, 45], [27, 49], [38, 44]], 'b', 'B', 'd');
  g.poly([[14, 37], [25, 40], [28, 48], [16, 45]], 'c', 'Y', 'y', true);
  g.poly([[46, 34], [69, 31], [70, 52], [58, 58], [46, 46]], 'b', 'B', 'd');
  g.poly([[54, 41], [67, 43], [65, 54], [52, 51]], 'c', 'Y', 'y', true);
  // Proud torso with white swirl emblem
  g.ellipse(42, 43, 10.5, 13.5, 'b', 'B', 'd');
  g.taperedCurve(41, 35, 47, 40, 42, 46, 1.2, 0.9, 'c');
  // Swept-back majestic plume crest & long golden bamboo-flute beak
  g.leaf(37, 20, 25, 8, 13, 12, 4.4, 'b', 'B', 'd');
  g.leaf(41, 18, 30, 5, 20, 7, 3.8, 'b', 'B', 'd');
  g.ellipse(42, 24, 9.2, 8.2, 'b', 'B', 'd');
  g.poly([[49, 21], [67, 19], [68, 24], [49, 26]], 'y', 'Y', 'o');
  g.set(55, 22, 'k', true);
  g.set(59, 22, 'k', true);
  g.set(63, 22, 'k', true);
  g.animeEye(45, 23, 3.6, 3.8, 'Y', -0.4);
  return g.build();
}

const PALETTE_V118: Record<string, string> = {
  k: '#1e293b',
  r: '#f43f5e',
  R: '#fda4af',
  y: '#fde047',
  Y: '#fef9c3',
  g: '#4ade80',
  G: '#bbf7d0',
  u: '#3b82f6',
  U: '#bfdbfe',
  b: '#b45309',
  B: '#e6ccb2',
  c: '#f8fafc',
  w: '#ffffff',
};

function createV118_SiroDaBao(): string[] {
  const g = new PixelGrid80();
  // Diagonal wooden popsicle stick on top-right
  g.poly([[48, 32], [65, 15], [69, 19], [52, 36]], 'b', 'B', 'k');
  // Little white bowl feet
  g.ellipse(32, 66, 4.2, 2.5, 'c', 'w', 'U');
  g.ellipse(48, 66, 4.2, 2.5, 'c', 'w', 'U');
  // Blue-and-white patterned dessert bowl
  g.ellipse(40, 53, 17, 12.5, 'c', 'w', 'U');
  g.clipPoly([[22, 50], [58, 50], [56, 61], [24, 61]], 'u');
  g.clipPoly([[24, 53], [56, 53], [54, 56], [26, 56]], 'w');
  // Rainbow shaved ice dome: green base, yellow middle, magenta-pink crown!
  g.ellipse(40, 39, 18.5, 14.5, 'g', 'G', 'u');
  g.clipPoly([[20, 24], [60, 24], [60, 41], [20, 41]], 'y');
  g.clipPoly([[22, 24], [58, 24], [58, 33], [22, 33]], 'r');
  g.clipPoly([[27, 24], [52, 24], [48, 28], [31, 28]], 'R');
  // Clear ice cube perched on the summit
  g.poly([[36, 17], [43, 15], [46, 21], [39, 23]], 'U', 'w', 'u');
  // Cheerful eyes, rosy cheeks & happy mouth
  g.animeEye(33, 39, 3.6, 4.0, 'Y', -0.3);
  g.animeEye(47, 39, 3.6, 4.0, 'Y', -0.3);
  g.ellipse(27, 42, 2.0, 1.2, 'R');
  g.ellipse(53, 42, 2.0, 1.2, 'R');
  g.ellipse(40, 44, 2.8, 3.0, 'r', 'R', 'k');
  return g.build();
}

const PALETTE_V119: Record<string, string> = {
  k: '#241010',
  r: '#dc2626',
  R: '#f87171',
  d: '#7f1d1d',
  g: '#65a30d',
  G: '#bef264',
  s: '#365314',
  y: '#facc15',
  w: '#ffffff',
};

function createV119_OtHiem(): string[] {
  const g = new PixelGrid80();
  // Plump tapered crimson chili body curving neatly into bottom tail tip
  g.taperedCurve(40, 29, 44, 49, 29, 64, 13.5, 2.8, 'r', 'R', 'd');
  // Green leaf calyx collar & arched twin pepper leaves
  g.poly([[27, 29], [40, 24], [53, 29], [47, 34], [40, 31], [33, 34]], 'g', 'G', 's');
  g.leaf(40, 25, 24, 18, 14, 30, 4.4, 'g', 'G', 's');
  g.leaf(40, 25, 53, 15, 62, 24, 4.4, 'g', 'G', 's');
  // White 5-petal chili blossom on top
  g.flower(40, 18, 6.2, 'w', 'y');
  // Fierce little chili eyes & smirk
  g.animeEye(36, 40, 3.8, 4.2, 'y', -0.4);
  g.animeEye(46, 40, 3.8, 4.2, 'y', -0.4);
  g.set(41, 46, 'k', true);
  g.set(42, 46, 'k', true);
  return g.build();
}

const PALETTE_V120: Record<string, string> = {
  k: '#1f0d0d',
  r: '#b91c1c',
  R: '#ef4444',
  d: '#7f1d1d',
  g: '#4d7c0f',
  G: '#a3e635',
  s: '#365314',
  y: '#fde047',
  w: '#ffffff',
};

function createV120_OtChiThien(): string[] {
  const g = new PixelGrid80();
  // Slender crimson chili legs
  g.taperedCurve(39, 49, 38, 60, 40, 72, 4.2, 1.2, 'r', 'R', 'd');
  g.taperedCurve(44, 49, 46, 59, 47, 68, 3.6, 1.1, 'r', 'R', 'd');
  // Leafy green skirt & sleek crimson torso
  g.poly([[30, 42], [50, 42], [56, 55], [40, 51], [25, 55]], 'g', 'G', 's');
  g.ellipse(40, 38, 7.2, 10, 'r', 'R', 'd');
  // Green leafy shoulders & crimson arms
  g.leaf(34, 34, 25, 36, 18, 44, 3.5, 'g', 'G', 's');
  g.taperedCurve(34, 36, 28, 41, 24, 46, 2.4, 1.4, 'r', 'R', 'd');
  g.leaf(46, 34, 56, 36, 63, 42, 3.5, 'g', 'G', 's');
  g.taperedCurve(46, 36, 52, 40, 56, 43, 2.4, 1.4, 'r', 'R', 'd');
  // Upright crimson chili sword blade pointing skyward across right side!
  g.taperedCurve(46, 47, 52, 37, 57, 24, 3.6, 1.1, 'R', 'w', 'r');
  // Crimson face, twin lush green canopy leaves & twin white chili blossoms
  g.ellipse(40, 27, 7.5, 7.0, 'r', 'R', 'd');
  g.leaf(38, 20, 22, 14, 13, 26, 5.2, 'g', 'G', 's');
  g.leaf(42, 20, 57, 14, 66, 25, 5.2, 'g', 'G', 's');
  g.flower(36, 14, 5.5, 'w', 'y');
  g.flower(33, 21, 3.8, 'w', 'y');
  g.animeEye(37, 27, 3.4, 3.6, 'y', -0.4);
  g.animeEye(44, 27, 3.4, 3.6, 'y', -0.4);
  return g.build();
}

const PALETTE_V121: Record<string, string> = {
  k: '#17202e',
  b: '#a16207',
  B: '#eab308',
  d: '#78350f',
  u: '#2563eb',
  U: '#93c5fd',
  c: '#f8fafc',
  r: '#ef4444',
  w: '#ffffff',
};

function createV121_ThuyenThung(): string[] {
  const g = new PixelGrid80();
  // Blue-and-white dorsal fin behind the coracle + left/right paddle fins
  g.poly([[45, 29], [52, 16], [58, 22], [53, 33]], 'u', 'U', 'k');
  g.ellipse(22, 47, 7.5, 3.6, 'u', 'U', 'k', 28);
  g.ellipse(39, 58, 7.0, 4.2, 'c', 'U', 'u', 45);
  // Woven round bamboo coracle (thúng chai)
  g.ellipse(40, 46, 20, 14, 'b', 'B', 'd');
  g.ellipse(40, 39, 19.5, 8.5, 'B', 'c', 'b');
  g.ellipse(40, 39, 14.5, 5.8, 'd', 'b', 'k');
  // Cute sea creature head peeking happily inside the basket
  g.ellipse(38, 39, 11.5, 6.2, 'u', 'U', 'k');
  g.ellipse(38, 41, 9.5, 4.2, 'c', 'w', 'U');
  // Trailing cream whiskers over the basket rim & small red buoy
  g.taperedCurve(31, 41, 25, 45, 22, 52, 1.3, 0.7, 'c', 'w', 'B');
  g.taperedCurve(43, 41, 46, 46, 45, 53, 1.3, 0.7, 'c', 'w', 'B');
  g.ellipse(57, 49, 4.0, 4.0, 'r', 'w', 'd');
  g.animeEye(33, 38, 3.2, 3.4, 'w', -0.4);
  g.animeEye(42, 38, 3.2, 3.4, 'w', -0.4);
  return g.build();
}

const PALETTE_V122: Record<string, string> = {
  k: '#131c2b',
  u: '#1d4ed8',
  U: '#60a5fa',
  c: '#e0f2fe',
  b: '#92400e',
  B: '#d97706',
  y: '#fde047',
  r: '#dc2626',
  w: '#ffffff',
};

function createV122_Ghe(): string[] {
  const g = new PixelGrid80();
  // Split blue-and-white fish tail surging at the stern (right)
  g.poly([[54, 41], [70, 21], [72, 34], [61, 45]], 'c', 'w', 'U');
  g.poly([[56, 44], [75, 42], [73, 51], [59, 49]], 'u', 'U', 'c');
  // Hanging cream prow whiskers
  g.taperedCurve(17, 52, 20, 61, 25, 67, 1.4, 0.7, 'c', 'w', 'U');
  g.taperedCurve(22, 54, 27, 62, 34, 67, 1.4, 0.7, 'c', 'w', 'U');
  // Sleek blue-and-white riverboat hull with sharp curved prow
  g.poly([[8, 43], [27, 46], [59, 41], [63, 49], [46, 57], [20, 56], [10, 47]], 'u', 'U', 'k');
  g.clipPoly([[11, 46], [30, 50], [56, 45], [52, 53], [22, 54]], 'c');
  // Woven bamboo boat cabin roof + glowing warm hanging lantern
  g.poly([[27, 36], [42, 29], [56, 33], [52, 43], [29, 44]], 'b', 'B', 'k');
  g.ellipse(49, 40, 2.5, 2.8, 'y', 'w', 'B');
  // Traditional painted boat eyes on bow!
  g.ellipse(19, 48, 3.6, 2.6, 'w', 'w', 'c');
  g.set(19, 48, 'r', true);
  g.set(18, 48, 'k', true);
  g.ellipse(27, 49, 3.2, 2.4, 'w', 'w', 'c');
  g.set(27, 49, 'r', true);
  g.set(26, 49, 'k', true);
  return g.build();
}

const PALETTE_V123: Record<string, string> = {
  k: '#141724',
  r: '#dc2626',
  R: '#f87171',
  u: '#2563eb',
  U: '#93c5fd',
  y: '#facc15',
  Y: '#fef08a',
  b: '#78350f',
  c: '#f8fafc',
  w: '#ffffff',
};

function createV123_ThuyenRong(): string[] {
  const g = new PixelGrid80();
  // Blue star/wave flag mast at top
  g.taperedCurve(43, 12, 43, 19, 43, 27, 1.3, 1.3, 'b', 'y', 'k');
  g.poly([[44, 12], [58, 11], [56, 18], [44, 18]], 'u', 'U', 'k');
  g.set(50, 15, 'w', true);
  // Royal crimson-roofed pavilion (đình) mid-deck
  g.poly([[28, 30], [43, 21], [58, 30], [54, 34], [32, 34]], 'r', 'R', 'y');
  g.poly([[31, 34], [55, 34], [54, 46], [32, 46]], 'b', 'y', 'k');
  g.ellipse(34, 39, 2.2, 2.4, 'y', 'w', 'r');
  g.ellipse(43, 39, 2.2, 2.4, 'y', 'w', 'r');
  g.ellipse(52, 39, 2.2, 2.4, 'y', 'w', 'r');
  // Swirling blue-and-gold tail fin at stern
  g.poly([[59, 45], [73, 27], [75, 42], [65, 51]], 'u', 'U', 'y');
  // Blue wave-patterned imperial hull + small oars underneath
  [26, 34, 42, 50, 58].forEach((ox) => {
    g.taperedCurve(ox, 56, ox + 1, 61, ox + 2, 64, 1.3, 0.9, 'b', 'y', 'k');
  });
  g.poly([[18, 43], [63, 44], [61, 56], [42, 59], [21, 56]], 'u', 'U', 'k');
  g.clipPoly([[21, 49], [60, 49], [57, 55], [24, 55]], 'c');
  g.clipPoly([[22, 46], [59, 46], [58, 49], [23, 49]], 'r');
  // Majestic dragon head at bow with antlers, mane & golden crest!
  g.poly([[17, 25], [22, 13], [26, 23]], 'y', 'Y', 'r');
  g.ellipse(16, 33, 8.5, 6.8, 'r', 'R', 'b');
  g.poly([[10, 35], [21, 35], [23, 43], [11, 41]], 'c', 'w', 'U', true);
  g.taperedCurve(11, 37, 6, 42, 8, 49, 1.4, 0.7, 'y', 'Y', 'r');
  g.animeEye(16, 31, 3.2, 3.4, 'y', -0.4);
  return g.build();
}

const PALETTE_V124: Record<string, string> = {
  k: '#141110',
  d: '#292524',
  D: '#57534e',
  s: '#78716c',
  o: '#f97316',
  y: '#fde047',
  b: '#a16207',
  B: '#eab308',
  w: '#ffffff',
};

function createV124_ThanBanh(): string[] {
  const g = new PixelGrid80();
  // Thin gray smoke puff rising from top chimney pore
  g.taperedCurve(52, 23, 60, 15, 57, 7, 2.0, 1.0, 's', 'w', 'd');
  // Chunky dark charcoal legs
  g.ellipse(27, 58, 4.2, 5.2, 'd', 'D', 'k');
  g.ellipse(39, 60, 4.2, 5.2, 'd', 'D', 'k');
  g.ellipse(53, 57, 4.2, 5.0, 'd', 'D', 'k');
  // Dried golden-tan banana leaf tuck on left shoulder
  g.leaf(23, 41, 14, 39, 12, 49, 4.2, 'b', 'B', 'd');
  // Hexagonal stacked charcoal honeycomb briquette dome
  g.poly([[21, 38], [30, 22], [49, 20], [59, 32], [58, 52], [42, 58], [22, 53]], 'd', 'D', 'k');
  // Glowing molten orange-gold honeycomb furnace pores
  g.ellipse(38, 30, 4.0, 3.2, 'o', 'y', 'k');
  g.ellipse(49, 29, 3.4, 2.8, 'o', 'y', 'k');
  g.ellipse(43, 41, 4.5, 3.6, 'o', 'y', 'k');
  // Glowing fierce fiery yellow eyes on lower front brow
  g.animeEye(31, 51, 3.8, 4.0, 'y', -0.4);
  g.animeEye(42, 51, 3.8, 4.0, 'y', -0.4);
  return g.build();
}

const PALETTE_V125: Record<string, string> = {
  k: '#0f0d0c',
  d: '#1c1917',
  D: '#44403c',
  s: '#9ca3af',
  o: '#ea580c',
  y: '#eab308',
  Y: '#fde047',
  w: '#ffffff',
};

function createV125_ThanToOng(): string[] {
  const g = new PixelGrid80();
  // Smoke curling from honeycomb shoulder cannon
  g.taperedCurve(54, 26, 63, 18, 61, 8, 2.5, 1.2, 's', 'w', 'D');
  // Headband ribbon tails fluttering left
  g.leaf(32, 16, 20, 14, 13, 21, 3.6, 'y', 'Y', 'o');
  g.leaf(32, 18, 22, 23, 16, 29, 3.2, 'y', 'Y', 'o');
  // Strong armored legs & boots
  g.taperedCurve(36, 47, 32, 58, 28, 69, 4.2, 3.4, 'd', 'D', 'k');
  g.taperedCurve(44, 47, 48, 58, 52, 69, 4.2, 3.4, 'd', 'D', 'k');
  g.ellipse(27, 70, 5.5, 3.0, 'D', 's', 'k');
  g.ellipse(53, 70, 5.5, 3.0, 'D', 's', 'k');
  // Armored torso + golden belt sash + molten chest vents
  g.ellipse(40, 38, 8.2, 11, 'd', 'D', 'k');
  g.poly([[32, 43], [48, 43], [45, 51], [35, 51]], 'y', 'Y', 'o', true);
  g.set(38, 35, 'o', true);
  g.set(42, 35, 'o', true);
  // Honeycomb coal shoulder cannon
  g.ellipse(51, 31, 6.2, 5.2, 'd', 'D', 'k');
  g.ellipse(52, 30, 3.2, 2.6, 'o', 'Y', 'k');
  // Massive twin honeycomb coal cannon gauntlets on left & right arms
  g.ellipse(21, 45, 8.2, 6.8, 'd', 'D', 'k', -20);
  g.ellipse(18, 46, 4.0, 3.4, 'o', 'Y', 'k');
  g.ellipse(58, 47, 8.2, 6.8, 'd', 'D', 'k', 20);
  g.ellipse(60, 48, 4.0, 3.4, 'o', 'Y', 'k');
  // Head with golden headband & glowing magma eyes
  g.ellipse(40, 21, 8.0, 7.2, 'd', 'D', 'k');
  g.poly([[32, 17], [48, 17], [48, 20], [32, 20]], 'y', 'Y', 'o', true);
  g.animeEye(37, 22, 3.4, 3.4, 'Y', -0.4);
  g.animeEye(43, 22, 3.4, 3.4, 'Y', -0.4);
  return g.build();
}

const PALETTE_V126: Record<string, string> = {
  k: '#181414',
  d: '#44403c',
  D: '#78716c',
  s: '#292524',
  c: '#fde8e8',
  r: '#dc2626',
  p: '#fb7185',
  w: '#ffffff',
};

function createV126_Au(): string[] {
  const g = new PixelGrid80();
  // Tiny dark feet & tail point
  g.ellipse(34, 57, 2.8, 2.2, 'd', 'D', 's');
  g.ellipse(46, 57, 2.8, 2.2, 'd', 'D', 's');
  // Symmetrical arched water-caltrop (củ ấu) buffalo-horn wings left & right!
  g.taperedCurve(31, 41, 14, 44, 11, 24, 9.5, 3.2, 'd', 'D', 's');
  g.taperedCurve(49, 41, 66, 44, 69, 24, 9.5, 3.2, 'd', 'D', 's');
  // Round dark head with pale cream eye mask, fierce red eyes & cute pink fang mouth
  g.ellipse(40, 42, 13.5, 12.5, 'd', 'D', 's');
  g.ellipse(34, 43, 5.2, 4.5, 'c', 'w', 'D');
  g.ellipse(46, 43, 5.2, 4.5, 'c', 'w', 'D');
  g.animeEye(35, 43, 3.8, 4.0, 'r', -0.3);
  g.animeEye(45, 43, 3.8, 4.0, 'r', -0.3);
  g.ellipse(40, 49, 2.5, 2.2, 'p', 'w', 'r');
  return g.build();
}

const PALETTE_V046: Record<string, string> = {
  k: '#161b22',
  w: '#ffffff',
  p: '#e5e7eb',
  P: '#f8fafc',
  s: '#cbd5e1',
  c: '#94a3b8',
  r: '#991b1b',
  R: '#dc2626',
  d: '#7f1d1d',
  b: '#78350f',
  B: '#a16207',
};

function createV046_ChoDoiNonMe(): string[] {
  const g = new PixelGrid80();
  // Mystical curling mist tail on right
  g.taperedCurve(44, 58, 62, 56, 56, 36, 5.2, 2.4, 's', 'P', 'c');
  g.ellipse(54, 49, 6.0, 5.5, 'p', 'P', 's');
  // Sitting white spirit dog body & hind leg
  g.ellipse(39, 51, 8.5, 11.0, 'p', 'P', 's');
  g.ellipse(44, 58, 5.2, 4.2, 'p', 'P', 's');
  g.ellipse(33, 60, 4.2, 2.6, 'p', 'P', 's');
  // Wooden bamboo walking cane on left
  g.taperedCurve(25, 44, 24, 54, 24, 63, 1.5, 1.3, 'b', 'B', 'k');
  g.ellipse(27, 45, 2.5, 2.5, 'p', 'P', 's');
  // Tattered crimson cloak/scarf with pale mist trim
  g.poly(
    [
      [30, 39],
      [45, 39],
      [49, 55],
      [40, 52],
      [35, 55],
      [28, 49],
    ],
    'r',
    'R',
    'd'
  );
  g.swirl(41, 47, 4.2, 'p');
  // Dog snout/head under hat
  g.ellipse(36, 35, 7.2, 6.2, 'p', 'P', 's');
  g.animeEye(34, 35, 2.6, 2.8, 'r', -0.2);
  // Tattered ghostly conical hat (Nón Mê) trailing into mist peak
  g.poly(
    [
      [18, 31],
      [38, 19],
      [56, 32],
      [43, 35],
      [25, 34],
    ],
    's',
    'P',
    'c'
  );
  g.taperedCurve(39, 21, 42, 13, 52, 10, 4.0, 1.0, 's', 'P', 'c');
  return g.build();
}

const PALETTE_V047: Record<string, string> = {
  k: '#1f2937',
  w: '#ffffff',
  g: '#9ca3af',
  G: '#d1d5db',
  s: '#6b7280',
  m: '#65a30d',
  M: '#a3e635',
  d: '#3f6212',
  b: '#38bdf8',
  B: '#e0f2fe',
  u: '#0284c7',
};

function createV047_Vinh(): string[] {
  const g = new PixelGrid80();
  // Shallow bay water ripple base
  g.ellipse(40, 58, 22, 5.5, 'b', 'B', 'u');
  g.ellipse(40, 56, 17, 3.6, 'B', 'w', 'b');
  // Four chunky grey stone legs
  g.ellipse(27, 52, 4.6, 5.8, 'g', 'G', 's');
  g.ellipse(39, 53, 4.6, 5.8, 'g', 'G', 's');
  g.ellipse(49, 52, 4.2, 5.2, 's', 'g', 'k');
  // Rocky limestone dome body & lush green island moss cap
  g.ellipse(38, 42, 14.5, 10.5, 'g', 'G', 's');
  g.ellipse(38, 34, 12.2, 5.0, 'm', 'M', 'd');
  g.ellipse(31, 33, 5.5, 3.2, 'M', 'M', 'm');
  // Rounded rocky head on right
  g.ellipse(54, 43, 7.6, 6.2, 'g', 'G', 's');
  g.animeEye(52, 42, 3.0, 3.4, 's', -0.2);
  g.animeEye(58, 42, 2.8, 3.2, 's', -0.2);
  return g.build();
}

const PALETTE_V048: Record<string, string> = {
  k: '#111827',
  w: '#ffffff',
  g: '#6b7280',
  G: '#9ca3af',
  s: '#4b5563',
  m: '#65a30d',
  M: '#84cc16',
  d: '#365314',
  b: '#38bdf8',
  B: '#e0f2fe',
  u: '#0369a1',
  r: '#dc2626',
};

function createV048_HaLong(): string[] {
  const g = new PixelGrid80();
  // Blue bay ripple water ring at base
  g.ellipse(40, 62, 29, 5.8, 'b', 'B', 'u');
  g.ellipse(40, 60, 23, 3.8, 'B', 'w', 'b');
  // Floating sea cloud behind shoulder
  g.ellipse(21, 24, 7.5, 4.5, 'B', 'w', 'b');
  g.ellipse(15, 25, 4.5, 3.2, 'B', 'w', 'b');
  // Four limestone karst pillar legs
  g.poly([[19, 44], [27, 44], [25, 60], [16, 60]], 'g', 'G', 's');
  g.poly([[31, 46], [40, 46], [39, 62], [30, 62]], 'g', 'G', 's');
  g.poly([[44, 46], [52, 46], [52, 60], [43, 60]], 's', 'g', 'k');
  g.poly([[54, 42], [63, 42], [65, 59], [56, 59]], 'g', 'G', 's');
  // Towering karst spine & mossy terraces
  g.poly([[21, 34], [38, 18], [55, 22], [58, 44], [22, 44]], 'g', 'G', 's');
  g.ellipse(41, 18, 12.5, 4.5, 'm', 'M', 'd');
  g.ellipse(27, 34, 8.2, 3.6, 'm', 'M', 'd');
  g.ellipse(53, 36, 7.2, 3.4, 'm', 'M', 'd');
  // Fierce limestone dragon head roaring right
  g.poly([[50, 14], [64, 15], [66, 22], [53, 25]], 'G', 'w', 'g');
  g.poly([[54, 24], [65, 24], [62, 29], [52, 28]], 'g', 'G', 's');
  g.ellipse(60, 23, 3.2, 1.5, 'r', 'w', 'k');
  g.animeEye(57, 19, 3.0, 2.8, 'G', 0.2);
  return g.build();
}

const PALETTE_V049: Record<string, string> = {
  k: '#3f2d1c',
  w: '#ffffff',
  h: '#fde68a',
  H: '#fef9c3',
  s: '#d97706',
  o: '#f97316',
  O: '#fdba74',
  r: '#ea580c',
  g: '#65a30d',
  G: '#84cc16',
};

function createV049_TamBop(): string[] {
  const g = new PixelGrid80();
  // Curved stem on top
  g.taperedCurve(40, 24, 38, 16, 44, 12, 2.2, 1.2, 'g', 'G', 's');
  // Translucent papery lantern husk pod
  g.poly(
    [
      [40, 22],
      [56, 33],
      [58, 48],
      [40, 66],
      [22, 48],
      [24, 33],
    ],
    'h',
    'H',
    's'
  );
  // Glowing orange groundcherry berry visible inside
  g.ellipse(40, 42, 10.5, 10.0, 'o', 'O', 'r');
  g.animeEye(36, 41, 3.2, 3.6, 'r', -0.2);
  g.animeEye(44, 41, 3.2, 3.6, 'r', -0.2);
  // Cute smile + husk rib accent
  g.set(39, 45, 'k');
  g.set(40, 46, 'k');
  g.set(41, 45, 'k');
  g.taperedCurve(40, 23, 27, 42, 40, 64, 0.7, 0.7, 's');
  g.taperedCurve(40, 23, 53, 42, 40, 64, 0.7, 0.7, 's');
  return g.build();
}

const PALETTE_V050: Record<string, string> = {
  k: '#2e1f14',
  w: '#ffffff',
  h: '#fdba74',
  H: '#ffedd5',
  s: '#c2410c',
  o: '#ea580c',
  O: '#fde047',
  r: '#9a3412',
  b: '#78350f',
  B: '#a16207',
};

function createV050_ThuLu(): string[] {
  const g = new PixelGrid80();
  // Curled vine stem & flared side sepals on top
  g.taperedCurve(40, 25, 36, 13, 47, 11, 2.2, 1.1, 'b', 'B', 'k');
  g.leaf(40, 22, 54, 18, 66, 29, 4.2, 'h', 'H', 's');
  // Wide papery husk petals hanging like a ghostly cloak
  g.poly([[39, 24], [22, 36], [16, 56], [28, 52], [35, 36]], 'h', 'H', 's');
  g.poly([[41, 24], [58, 36], [62, 56], [51, 52], [45, 36]], 'h', 'H', 's');
  g.poly([[39, 25], [30, 44], [26, 65], [39, 54], [48, 60], [49, 38]], 'h', 'H', 's');
  // Glowing orange berry nestled under open husk
  g.ellipse(44, 43, 8.8, 8.5, 'o', 'O', 'r');
  g.animeEye(41, 42, 3.0, 3.4, 'O', -0.2);
  g.animeEye(48, 42, 3.0, 3.4, 'O', -0.2);
  return g.build();
}

const PALETTE_V051: Record<string, string> = {
  k: '#3b2818',
  w: '#ffffff',
  t: '#eab37e',
  T: '#fde68a',
  s: '#b45309',
  d: '#291c12',
  y: '#facc15',
  g: '#65a30d',
  G: '#a3e635',
};

function createV051_ConCat(): string[] {
  const g = new PixelGrid80();
  // Dune grass tufts on summit
  g.leaf(42, 22, 38, 15, 35, 12, 2.2, 'g', 'G', 's');
  g.leaf(43, 22, 45, 14, 49, 11, 2.2, 'g', 'G', 's');
  g.leaf(45, 22, 50, 16, 54, 15, 2.0, 'g', 'G', 's');
  // Layered sand dune body
  g.poly([[42, 20], [56, 33], [67, 56], [59, 63], [14, 62], [23, 38]], 't', 'T', 's');
  // Overhanging upper sand ridge casting dark cave slit
  g.poly([[23, 36], [42, 20], [55, 32], [40, 38], [26, 39]], 'T', 'w', 't');
  g.ellipse(40, 41, 9.5, 4.2, 'd', 'd', 'k');
  // Glowing golden eyes inside shadow
  g.ellipse(36, 41, 2.2, 2.0, 'y', 'w', 's');
  g.ellipse(44, 41, 2.2, 2.0, 'y', 'w', 's');
  // Swirling wind-blown sand wisps at edges
  g.taperedCurve(18, 56, 11, 52, 16, 46, 2.2, 0.8, 't', 'T', 's');
  g.taperedCurve(60, 56, 69, 53, 64, 47, 2.2, 0.8, 't', 'T', 's');
  return g.build();
}

const PALETTE_V052: Record<string, string> = {
  k: '#2d2118',
  w: '#ffffff',
  c: '#fde09c',
  C: '#fef9c3',
  s: '#d97706',
  r: '#dc2626',
  R: '#f97316',
  d: '#991b1b',
  g: '#65a30d',
  G: '#84cc16',
  n: '#78350f',
};

function createV052_Dieu(): string[] {
  const g = new PixelGrid80();
  // Fluffy curled squirrel tail on left
  g.taperedCurve(30, 51, 14, 46, 20, 34, 6.2, 4.6, 'c', 'C', 's');
  // Four sturdy cream legs & brown paws
  g.ellipse(29, 58, 3.6, 5.2, 'c', 'C', 'n');
  g.ellipse(46, 58, 3.6, 5.2, 'c', 'C', 'n');
  g.ellipse(54, 57, 3.4, 5.0, 's', 'c', 'n');
  // Torso & green leafy neck ruff
  g.ellipse(40, 50, 11.5, 7.5, 'c', 'C', 's');
  g.leaf(38, 45, 33, 47, 29, 44, 3.2, 'g', 'G', 'k', true);
  g.leaf(42, 45, 48, 48, 53, 45, 3.2, 'g', 'G', 'k', true);
  // Head & cute cashew hat
  g.ellipse(49, 40, 8.0, 6.8, 'c', 'C', 's');
  g.animeEye(47, 39, 2.8, 3.2, 'n', -0.2);
  g.animeEye(54, 39, 2.8, 3.2, 'n', -0.2);
  // Plump red-orange cashew apple cap tilted over head + big cashew leaves
  g.ellipse(49, 25, 10.0, 8.8, 'r', 'R', 'd', -15);
  g.taperedCurve(45, 17, 37, 13, 30, 18, 2.2, 1.4, 'g', 'G', 'n');
  g.leaf(33, 18, 24, 21, 20, 30, 4.8, 'g', 'G', 'k');
  g.leaf(35, 18, 31, 26, 33, 35, 4.2, 'g', 'G', 'k');
  return g.build();
}

const PALETTE_V053: Record<string, string> = {
  k: '#2b1514',
  w: '#ffffff',
  r: '#ef4444',
  R: '#f87171',
  d: '#991b1b',
  y: '#facc15',
  Y: '#fef08a',
  o: '#f97316',
  p: '#fde68a',
  b: '#fb7185',
};

function createV053_DenOngSao(): string[] {
  const g = new PixelGrid80();
  // Flames flickering behind star points
  g.flameWisp(40, 18, 42, 8, 3.8, 'o', 'Y');
  g.flameWisp(22, 31, 13, 24, 3.4, 'o', 'Y');
  g.flameWisp(58, 31, 67, 25, 3.4, 'o', 'Y');
  // Bottom decorative tassel fins
  g.poly([[40, 50], [31, 66], [40, 63], [49, 66]], 'r', 'y', 'd');
  // 5-pointed Mid-Autumn Star Lantern!
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rad = i % 2 === 0 ? 22 : 10.5;
    pts.push([40 + Math.cos(a) * rad, 38 + Math.sin(a) * rad]);
  }
  g.poly(pts, 'r', 'R', 'd');
  // Gold bamboo outline bars & warm glowing face in center
  g.ellipse(40, 38, 8.6, 8.2, 'p', 'Y', 'y');
  g.ring(40, 38, 9.8, 9.8, 1.4, 'y', 'Y', 'o');
  g.animeEye(36, 37, 2.8, 3.2, 'd', -0.2);
  g.animeEye(44, 37, 2.8, 3.2, 'd', -0.2);
  g.ellipse(34, 40, 1.6, 1.0, 'b');
  g.ellipse(46, 40, 1.6, 1.0, 'b');
  return g.build();
}

const PALETTE_V054: Record<string, string> = {
  k: '#232028',
  w: '#ffffff',
  y: '#facc15',
  Y: '#fef9c3',
  o: '#d97706',
  c: '#e0f2fe',
  C: '#ffffff',
  b: '#60a5fa',
  B: '#2563eb',
  z: '#fde047',
};

function createV054_DenOngTrang(): string[] {
  const g = new PixelGrid80();
  // Electric lightning sparks on sides
  g.poly([[17, 26], [10, 33], [15, 35], [11, 43], [19, 34], [14, 32]], 'z', 'w', 'o');
  g.poly([[63, 26], [70, 33], [65, 35], [69, 43], [61, 34], [66, 32]], 'z', 'w', 'o');
  // Fluttering blue-white ribbon tails & gold tassel below
  g.poly([[36, 52], [24, 62], [32, 63], [39, 55]], 'c', 'C', 'b');
  g.poly([[44, 52], [56, 62], [48, 63], [41, 55]], 'c', 'C', 'b');
  g.poly([[38, 53], [36, 66], [44, 66], [42, 53]], 'y', 'Y', 'o');
  // Top gold ring handle
  g.ring(40, 15, 3.8, 3.8, 1.4, 'y', 'Y', 'o');
  // Glowing golden moon lantern sphere
  g.ellipse(40, 37, 13.8, 13.5, 'y', 'Y', 'o');
  g.ellipse(40, 23, 7.5, 2.6, 'o', 'y', 'k');
  g.ellipse(40, 51, 7.5, 2.6, 'o', 'y', 'k');
  // Cute fluffy cloud wings left & right
  g.ellipse(24, 37, 6.2, 5.4, 'c', 'C', 'b');
  g.ellipse(21, 41, 4.4, 3.6, 'c', 'C', 'b');
  g.ellipse(56, 37, 6.2, 5.4, 'c', 'C', 'b');
  g.ellipse(59, 41, 4.4, 3.6, 'c', 'C', 'b');
  // Happy moon lantern eyes & smile
  g.animeEye(36, 36, 2.8, 3.2, 'o', -0.2);
  g.animeEye(44, 36, 2.8, 3.2, 'o', -0.2);
  g.set(39, 40, 'k');
  g.set(40, 41, 'k');
  g.set(41, 40, 'k');
  return g.build();
}

const PALETTE_V091: Record<string, string> = {
  k: '#1b2e22',
  w: '#ffffff',
  p: '#f8fafc',
  s: '#cbd5e1',
  g: '#22c55e',
  G: '#86efac',
  d: '#15803d',
};

function createV091_CauLong(): string[] {
  const g = new PixelGrid80();
  // Fan of 5 shuttlecock feather petals with green tips
  g.leaf(36, 44, 24, 32, 20, 21, 5.0, 'p', 'w', 's', true);
  g.leaf(38, 43, 30, 27, 29, 17, 5.0, 'p', 'w', 's', true);
  g.leaf(40, 43, 40, 25, 40, 15, 5.2, 'p', 'w', 's', true);
  g.leaf(42, 43, 50, 27, 51, 17, 5.0, 'p', 'w', 's', true);
  g.leaf(44, 44, 56, 32, 60, 21, 5.0, 'p', 'w', 's', true);
  // Green feather tips
  for (const [tx, ty] of [[20, 21], [29, 17], [40, 15], [51, 17], [60, 21]]) {
    g.ellipse(tx, ty, 3.0, 2.6, 'g', 'G', 'd');
  }
  // Round cork/head base with green headband
  g.ellipse(40, 50, 10.5, 9.2, 'p', 'w', 's');
  g.ellipse(40, 44, 9.5, 2.6, 'g', 'G', 'd');
  g.ellipse(40, 60, 3.2, 2.4, 'g', 'G', 'd');
  g.animeEye(36, 51, 3.0, 3.4, 'g', -0.2);
  g.animeEye(44, 51, 3.0, 3.4, 'g', -0.2);
  return g.build();
}

const PALETTE_V092: Record<string, string> = {
  k: '#16281c',
  w: '#ffffff',
  p: '#ffffff',
  s: '#cbd5e1',
  g: '#16a34a',
  G: '#a3e635',
  d: '#14532d',
};

function createV092_CauDa(): string[] {
  const g = new PixelGrid80();
  // Giant sweeping martial-artist feather crest curving up & right
  g.taperedCurve(36, 28, 42, 9, 68, 22, 5.5, 11.5, 'p', 'w', 's');
  g.taperedCurve(54, 15, 64, 19, 68, 25, 4.5, 2.4, 'g', 'G', 'd');
  // Dynamic kicking body & legs
  g.taperedCurve(39, 42, 41, 54, 34, 66, 4.2, 2.8, 'p', 'w', 's');
  g.taperedCurve(41, 44, 51, 44, 57, 39, 4.2, 3.0, 'g', 'G', 'd');
  g.ellipse(40, 43, 6.2, 6.8, 'p', 'w', 's');
  // Martial sash wings on left
  g.leaf(35, 39, 27, 36, 22, 33, 3.4, 'p', 'w', 's', true);
  g.leaf(35, 41, 28, 43, 24, 43, 2.8, 'g', 'G', 'd', true);
  // Head + green bandana + fierce eyes
  g.ellipse(38, 32, 7.0, 6.5, 'p', 'w', 's');
  g.ellipse(38, 27, 7.0, 2.2, 'g', 'G', 'd');
  g.animeEye(34, 33, 2.8, 3.2, 'g', -0.2);
  g.animeEye(41, 33, 2.8, 3.2, 'g', -0.2);
  return g.build();
}

const PALETTE_V093: Record<string, string> = {
  k: '#09090b',
  w: '#ffffff',
  c: '#27272a',
  C: '#52525b',
  s: '#18181b',
  y: '#facc15',
  Y: '#fef08a',
  o: '#ca8a04',
};

function createV093_DayDien(): string[] {
  const g = new PixelGrid80();
  // Electric sparks popping outside cable tangle
  g.poly([[14, 34], [8, 40], [13, 41], [9, 49], [16, 40], [12, 39]], 'y', 'Y', 'o');
  g.poly([[65, 20], [71, 25], [66, 27], [70, 34], [63, 26], [67, 24]], 'y', 'Y', 'o');
  // Dark shadowed cable core
  g.ellipse(40, 41, 14, 14, 's', 'c', 'k');
  // Overlapping tangled black insulated power cables
  g.taperedCurve(28, 26, 38, 9, 55, 22, 3.4, 3.2, 'c', 'C', 's');
  g.taperedCurve(22, 46, 12, 26, 34, 21, 3.4, 3.0, 'c', 'C', 's');
  g.taperedCurve(58, 48, 70, 32, 52, 20, 3.4, 3.0, 'c', 'C', 's');
  g.taperedCurve(18, 56, 36, 67, 62, 56, 3.5, 3.3, 'c', 'C', 's');
  g.taperedCurve(24, 36, 40, 54, 58, 36, 3.2, 3.2, 'c', 'C', 's');
  g.taperedCurve(48, 28, 34, 48, 20, 59, 3.0, 2.8, 'c', 'C', 's');
  // Exposed glowing copper-yellow cable tips
  g.ellipse(27, 25, 2.4, 2.0, 'y', 'Y', 'o');
  g.ellipse(61, 46, 2.4, 2.0, 'y', 'Y', 'o');
  // Glowing yellow eyes inside core
  g.ellipse(36, 39, 2.4, 2.6, 'y', 'Y', 'o');
  g.ellipse(44, 39, 2.4, 2.6, 'y', 'Y', 'o');
  return g.build();
}

const PALETTE_V094: Record<string, string> = {
  k: '#2d1e12',
  w: '#ffffff',
  t: '#e6ba7a',
  T: '#fde68a',
  s: '#b45309',
  d: '#451a03',
  y: '#facc15',
};

function createV094_DaTrangSeCat(): string[] {
  const g = new PixelGrid80();
  // Sand castle turret cone shell on top
  g.poly([[40, 19], [52, 31], [59, 44], [24, 44], [29, 31]], 't', 'T', 's');
  g.ellipse(40, 24, 5.2, 4.2, 'T', 'w', 't');
  // Rounded sandball wheels & claw on left
  g.ellipse(32, 56, 5.2, 5.2, 't', 'T', 's');
  g.ellipse(43, 57, 5.2, 5.2, 't', 'T', 's');
  g.ellipse(54, 56, 5.0, 5.0, 't', 'T', 's');
  g.ellipse(19, 45, 7.5, 5.6, 'T', 'w', 't');
  // Dark shadowed face slit & amber eyes
  g.ellipse(40, 48, 12.0, 4.2, 'd', 'd', 'k');
  g.ellipse(35, 48, 2.2, 2.0, 'y', 'w', 's');
  g.ellipse(43, 48, 2.2, 2.0, 'y', 'w', 's');
  return g.build();
}

const PALETTE_V095: Record<string, string> = {
  k: '#1c1917',
  w: '#ffffff',
  t: '#d9a760',
  T: '#fde68a',
  s: '#92400e',
  m: '#57534e',
  M: '#a8a29e',
  d: '#292524',
  r: '#ef4444',
};

function createV095_CuaXeTang(): string[] {
  const g = new PixelGrid80();
  // Heavy tank treads on left & right
  g.poly([[14, 38], [24, 38], [22, 56], [11, 56]], 'm', 'M', 'd');
  g.poly([[54, 38], [66, 38], [67, 56], [55, 56]], 'm', 'M', 'd');
  // Cannon barrel & sandcastle fortress battlements on back
  g.taperedCurve(36, 28, 30, 24, 24, 21, 2.8, 2.5, 'm', 'M', 'd');
  g.poly([[23, 26], [56, 26], [58, 41], [21, 41]], 't', 'T', 's');
  g.ellipse(40, 22, 6.8, 4.5, 't', 'T', 's');
  g.ellipse(27, 27, 4.4, 3.6, 't', 'T', 's');
  g.ellipse(53, 27, 4.4, 3.6, 't', 'T', 's');
  // Armored sand-tank chassis + angry crab brow
  g.poly([[21, 41], [58, 41], [54, 55], [25, 55]], 's', 't', 'd');
  g.ellipse(40, 48, 11.5, 3.6, 'd', 'd', 'k');
  g.ellipse(35, 48, 2.4, 2.0, 'r', 'w', 'k');
  g.ellipse(45, 48, 2.4, 2.0, 'r', 'w', 'k');
  // Twin huge tan crab pincers in front
  g.ellipse(25, 57, 8.2, 5.2, 'T', 'w', 't', -15);
  g.ellipse(54, 57, 8.2, 5.2, 'T', 'w', 't', 15);
  return g.build();
}

const PALETTE_V096: Record<string, string> = {
  k: '#1e1133',
  w: '#ffffff',
  v: '#a855f7',
  V: '#e9d5ff',
  s: '#6b21a8',
  d: '#3b0764',
  p: '#c084fc',
  y: '#fef08a',
};

function createV096_OcMuonHon(): string[] {
  const g = new PixelGrid80();
  // Dark purple crab legs & pincers beneath shell
  g.ellipse(26, 56, 6.8, 4.8, 'd', 'p', 'k');
  g.taperedCurve(37, 52, 34, 60, 31, 65, 2.4, 1.4, 's', 'p', 'd');
  g.taperedCurve(44, 52, 46, 60, 45, 65, 2.4, 1.4, 's', 'p', 'd');
  g.taperedCurve(51, 50, 55, 58, 56, 62, 2.4, 1.4, 's', 'p', 'd');
  // Dark crab face & glowing spirit eyes
  g.ellipse(36, 46, 8.2, 6.0, 'd', 's', 'k');
  g.ellipse(32, 46, 2.2, 2.4, 'y', 'w', 'v');
  g.ellipse(39, 46, 2.2, 2.4, 'y', 'w', 'v');
  // Translucent glowing violet ghost spiral shell swirling into smoke wisp
  g.ellipse(38, 35, 16.5, 11.0, 'v', 'V', 's');
  g.ellipse(45, 26, 12.0, 8.5, 'v', 'V', 's');
  g.taperedCurve(48, 24, 56, 17, 65, 13, 6.2, 1.6, 'V', 'w', 'v');
  return g.build();
}

const PALETTE_V097: Record<string, string> = {
  k: '#36131d',
  w: '#ffffff',
  p: '#fb7185',
  P: '#fecdd3',
  s: '#be123c',
  d: '#881337',
  b: '#94a3b8',
};

function createV097_TrunChi(): string[] {
  const g = new PixelGrid80();
  // Tangled pink tubifex thread base
  g.taperedCurve(26, 54, 40, 66, 58, 56, 3.2, 2.4, 'p', 'P', 's');
  g.taperedCurve(22, 59, 44, 48, 60, 62, 2.8, 2.0, 's', 'p', 'd');
  g.taperedCurve(34, 46, 22, 62, 46, 64, 3.0, 2.0, 'p', 'P', 's');
  // Slender S-curved worm torso rising up
  g.taperedCurve(42, 54, 54, 39, 32, 27, 4.6, 5.4, 'p', 'P', 's');
  // Feathery axolotl-like gill plumes on head & tail
  g.leaf(37, 23, 41, 16, 44, 14, 2.4, 's', 'p', 'b', true);
  g.leaf(33, 21, 29, 15, 27, 13, 2.2, 's', 'p', 'b', true);
  g.leaf(47, 36, 54, 31, 58, 28, 2.6, 's', 'p', 'b', true);
  // Head & expressive eyes
  g.ellipse(32, 26, 6.5, 5.5, 'p', 'P', 's');
  g.animeEye(29, 25, 2.8, 3.0, 'd', -0.2);
  g.animeEye(35, 25, 2.6, 2.8, 'd', -0.2);
  return g.build();
}

const PALETTE_V098: Record<string, string> = {
  k: '#3b230a',
  w: '#ffffff',
  g: '#fbbf24',
  G: '#fef08a',
  s: '#d97706',
  d: '#451a03',
  y: '#fde047',
};

function createV098_MachNha(): string[] {
  const g = new PixelGrid80();
  // Soft melting caramel syrup body & stubby arms
  g.ellipse(40, 51, 12.0, 10.5, 'g', 'G', 's');
  g.ellipse(24, 56, 5.2, 4.2, 'g', 'G', 's');
  g.ellipse(54, 54, 4.4, 4.0, 'g', 'G', 's');
  // Dark caramel face shadow + glowing amber eyes
  g.ellipse(38, 40, 8.8, 7.2, 'd', 'd', 'k');
  g.ellipse(35, 40, 2.4, 2.8, 'y', 'w', 'g');
  g.ellipse(42, 40, 2.4, 2.8, 'y', 'w', 'g');
  // Glossy golden dome cap with dripping malt tendrils
  g.ellipse(39, 30, 12.8, 7.6, 'g', 'G', 's');
  g.taperedCurve(48, 28, 56, 30, 52, 36, 3.2, 1.5, 'g', 'G', 's');
  g.taperedCurve(28, 34, 26, 42, 26, 47, 2.0, 1.2, 'g', 'G', 's');
  return g.build();
}

const PALETTE_V099: Record<string, string> = {
  k: '#2d1a06',
  w: '#ffffff',
  g: '#f59e0b',
  G: '#fef08a',
  s: '#b45309',
  d: '#451a03',
  y: '#fde047',
};

function createV099_MatOng(): string[] {
  const g = new PixelGrid80();
  // Flowing golden honey gown skirt & twin dripping ribbon sleeves
  g.poly([[39, 38], [52, 62], [40, 65], [27, 62]], 'g', 'G', 's');
  g.taperedCurve(32, 40, 18, 46, 23, 56, 3.2, 2.2, 'g', 'G', 's');
  g.taperedCurve(48, 40, 62, 46, 57, 56, 3.2, 2.2, 'g', 'G', 's');
  // Dark shadowed princess face & glowing amber eyes
  g.ellipse(40, 34, 6.2, 5.8, 'd', 'd', 'k');
  g.ellipse(37, 34, 2.0, 2.4, 'y', 'w', 'g');
  g.ellipse(43, 34, 2.0, 2.4, 'y', 'w', 'g');
  // Wide honey-bell hat & tall looping golden antennae ribbons
  g.ellipse(40, 25, 11.8, 5.4, 'g', 'G', 's');
  g.taperedCurve(38, 21, 25, 10, 26, 27, 2.6, 1.6, 'g', 'G', 's');
  g.taperedCurve(42, 21, 55, 10, 54, 27, 2.6, 1.6, 'g', 'G', 's');
  return g.build();
}

function computeGridMaxY(grid: string[]): number {
  let maxY = 66;
  for (let y = grid.length - 1; y >= 0; y--) {
    if (grid[y].split('').some((ch) => ch !== '.')) {
      maxY = y;
      break;
    }
  }
  return maxY;
}

const creatureGrid80Cache = new Map<string, CreatureArtBundle>();

export function buildCreatureArt80(speciesId: string): CreatureArtBundle {
  const cached = creatureGrid80Cache.get(speciesId);
  if (cached) return cached;

  let bundle: CreatureArtBundle;
  if (speciesId === 'hat_lua') {
    bundle = {
      grid: create001_HatLua(),
      palette: PALETTE_001,
      eyeCoords: [
        { x: 33, y: 42 },
        { x: 45, y: 42 },
      ],
      lidColor: '#fff9ef',
    };
  } else if (speciesId === 'bong_lua') {
    bundle = {
      grid: create002_BongLua(),
      palette: PALETTE_002,
      eyeCoords: [
        { x: 32, y: 30 },
        { x: 42, y: 30 },
      ],
      lidColor: '#fffaf0',
    };
  } else if (speciesId === 'lua_chin_cui_dau') {
    bundle = {
      grid: create003_LuaChinCuiDau(),
      palette: PALETTE_003,
      eyeCoords: [
        { x: 36, y: 27 },
        { x: 44, y: 27 },
      ],
      lidColor: '#fffaf0',
    };
  } else if (speciesId === 'kien_lua') {
    bundle = {
      grid: create004_KienLua(),
      palette: PALETTE_004,
      eyeCoords: [
        { x: 21, y: 39 },
        { x: 29, y: 39 },
      ],
      lidColor: '#dc2626',
    };
  } else if (speciesId === 'kien_canh') {
    bundle = {
      grid: create005_KienCanh(),
      palette: PALETTE_005,
      eyeCoords: [
        { x: 19, y: 39 },
        { x: 27, y: 39 },
      ],
      lidColor: '#dc2626',
    };
  } else if (speciesId === 'kien_ba_khoang') {
    bundle = {
      grid: create006_KienBaKhoang(),
      palette: PALETTE_006,
      eyeCoords: [
        { x: 22, y: 35 },
        { x: 30, y: 35 },
      ],
      lidColor: '#dc2626',
    };
  } else if (speciesId === 'nghe') {
    bundle = {
      grid: create007_Nghe(),
      palette: PALETTE_007,
      eyeCoords: [
        { x: 17, y: 31 },
        { x: 27, y: 31 },
      ],
      lidColor: '#745643',
    };
  } else if (speciesId === 'suu_nhi') {
    bundle = {
      grid: create008_SuuNhi(),
      palette: PALETTE_008,
      eyeCoords: [
        { x: 31, y: 23 },
        { x: 41, y: 23 },
      ],
      lidColor: '#745643',
    };
  } else if (speciesId === 'thui_dich') {
    bundle = {
      grid: SPRITE_MATRIX_055,
      palette: PALETTE_055,
      eyeCoords: [
        { x: 32, y: 47 },
        { x: 45, y: 47 },
      ],
      lidColor: '#fefce8',
    };
  } else if (speciesId === 'sa') {
    bundle = {
      grid: create056_Sa(),
      palette: PALETTE_056,
      eyeCoords: [
        { x: 35, y: 30 },
        { x: 43, y: 30 },
      ],
      lidColor: '#f7f8ea',
    };
  } else if (speciesId === 'huong_mao') {
    bundle = {
      grid: create057_HuongMao(),
      palette: PALETTE_057,
      eyeCoords: [
        { x: 39, y: 21 },
        { x: 47, y: 21 },
      ],
      lidColor: '#f5f7e4',
    };
  } else if (speciesId === 'mam_tom') {
    bundle = {
      grid: create058_MamTom(),
      palette: PALETTE_058,
      eyeCoords: [
        { x: 34, y: 37 },
        { x: 43, y: 37 },
      ],
      lidColor: '#9333ea',
    };
  } else if (speciesId === 'u_mam') {
    bundle = {
      grid: create059_UMam(),
      palette: PALETTE_059,
      eyeCoords: [
        { x: 34, y: 32 },
        { x: 45, y: 32 },
      ],
      lidColor: '#7e22ce',
    };
  } else if (speciesId === 'cho_phu_quoc') {
    bundle = {
      grid: create060_ChoPhuQuoc(),
      palette: PALETTE_060,
      eyeCoords: [
        { x: 23, y: 21 },
        { x: 30, y: 21 },
      ],
      lidColor: '#6e472b',
    };
  } else if (speciesId === 'rieng_1') {
    bundle = {
      grid: create061_Rieng1(),
      palette: PALETTE_061,
      eyeCoords: [
        { x: 27, y: 45 },
        { x: 36, y: 45 },
      ],
      lidColor: '#f2e4c9',
    };
  } else if (speciesId === 'rieng_2') {
    bundle = {
      grid: create062_Rieng2(),
      palette: PALETTE_062,
      eyeCoords: [
        { x: 21, y: 35 },
        { x: 29, y: 35 },
      ],
      lidColor: '#ead6b7',
    };
  } else if (speciesId === 'rieng_3') {
    bundle = {
      grid: create063_Rieng3(),
      palette: PALETTE_063,
      eyeCoords: [
        { x: 19, y: 24 },
        { x: 26, y: 24 },
      ],
      lidColor: '#e0c8a4',
    };
  } else if (speciesId === 'co_lau') {
    bundle = {
      grid: create192_CoLau(),
      palette: PALETTE_192,
      eyeCoords: [
        { x: 38, y: 49 },
        { x: 48, y: 49 },
      ],
      lidColor: '#fffbeb',
    };
  } else if (speciesId === 'mia_lau') {
    bundle = {
      grid: create193_MiaLau(),
      palette: PALETTE_193,
      eyeCoords: [
        { x: 35, y: 24 },
        { x: 42, y: 24 },
      ],
      lidColor: '#fef9e7',
    };
  } else if (speciesId === 'vooc_mong_trang') {
    bundle = {
      grid: create194_VoocMongTrang(),
      palette: PALETTE_194,
      eyeCoords: [
        { x: 20, y: 27 },
        { x: 28, y: 27 },
      ],
      lidColor: '#374151',
    };
  } else if (speciesId === 'muoi') {
    bundle = {
      grid: create195_Muoi(),
      palette: PALETTE_195,
      eyeCoords: [
        { x: 35, y: 45 },
        { x: 45, y: 45 },
      ],
      lidColor: '#f1f5f9',
    };
  } else if (speciesId === 'ket') {
    bundle = {
      grid: create196_Ket(),
      palette: PALETTE_196,
      eyeCoords: [
        { x: 35, y: 22 },
        { x: 43, y: 22 },
      ],
      lidColor: '#e2e8f0',
    };
  } else if (speciesId === 'tinh') {
    bundle = {
      grid: create197_Tinh(),
      palette: PALETTE_197,
      eyeCoords: [
        { x: 38, y: 17 },
        { x: 44, y: 17 },
      ],
      lidColor: '#f8fafc',
    };
  } else if (speciesId === 'sa_moc') {
    bundle = {
      grid: create198_SaMoc(),
      palette: PALETTE_198,
      eyeCoords: [
        { x: 26, y: 28 },
        { x: 35, y: 28 },
      ],
      lidColor: '#ecfdf5',
    };
  } else if (speciesId === 'nhan') {
    bundle = {
      grid: create199_Nhan(),
      palette: PALETTE_199,
      eyeCoords: [{ x: 40, y: 46 }],
      lidColor: '#c89d66',
    };
  } else if (speciesId === 'nhan_long') {
    bundle = {
      grid: create200_NhanLong(),
      palette: PALETTE_200,
      eyeCoords: [
        { x: 24, y: 44 },
        { x: 40, y: 46 },
        { x: 56, y: 44 },
      ],
      lidColor: '#8c5d35',
    };
  } else if (speciesId === 'mang_non') {
    bundle = {
      grid: create010_MangNon(),
      palette: PALETTE_010,
      eyeCoords: [
        { x: 34, y: 44 },
        { x: 46, y: 44 },
      ],
      lidColor: '#55a648',
    };
  } else if (speciesId === 'tre_xanh') {
    bundle = {
      grid: create011_TreXanh(),
      palette: PALETTE_011,
      eyeCoords: [
        { x: 36, y: 27 },
        { x: 44, y: 27 },
      ],
      lidColor: '#f5eccd',
    };
  } else if (speciesId === 'than_truc') {
    bundle = {
      grid: create012_ThanTruc(),
      palette: PALETTE_012,
      eyeCoords: [
        { x: 35, y: 28 },
        { x: 45, y: 28 },
      ],
      lidColor: '#ecfdf5',
    };
  } else if (speciesId === 'cao_than') {
    bundle = {
      grid: create013_CaoThan(),
      palette: PALETTE_013,
      eyeCoords: [
        { x: 23, y: 30 },
        { x: 32, y: 30 },
      ],
      lidColor: '#ef4444',
    };
  } else if (speciesId === 'ho_ly_lua') {
    bundle = {
      grid: create014_HoLyLua(),
      palette: PALETTE_014,
      eyeCoords: [
        { x: 25, y: 26 },
        { x: 34, y: 26 },
      ],
      lidColor: '#ea580c',
    };
  } else if (speciesId === 'cuu_vi_hoa_vuong') {
    bundle = {
      grid: create015_CuuViHoaVuong(),
      palette: PALETTE_015,
      eyeCoords: [
        { x: 35, y: 28 },
        { x: 45, y: 28 },
      ],
      lidColor: '#dc2626',
    };
  } else if (speciesId === 'dom_dom_lua') {
    bundle = {
      grid: create022_DomDomLua(),
      palette: PALETTE_022,
      eyeCoords: [
        { x: 35, y: 34 },
        { x: 45, y: 34 },
      ],
      lidColor: '#5c2d16',
    };
  } else if (speciesId === 'buom_hoa_diem') {
    bundle = {
      grid: create023_BuomHoaDiem(),
      palette: PALETTE_023,
      eyeCoords: [
        { x: 36, y: 29 },
        { x: 44, y: 29 },
      ],
      lidColor: '#3b1c17',
    };
  } else if (speciesId === 'hoa_phung_hoang') {
    bundle = {
      grid: create024_HoaPhungHoang(),
      palette: PALETTE_024,
      eyeCoords: [
        { x: 35, y: 25 },
        { x: 45, y: 25 },
      ],
      lidColor: '#dc2626',
    };
  } else if (speciesId === 'rua_con_ngoc') {
    bundle = {
      grid: create016_RuaConNgoc(),
      palette: PALETTE_016,
      eyeCoords: [
        { x: 18, y: 39 },
        { x: 26, y: 39 },
      ],
      lidColor: '#2e9ca6',
    };
  } else if (speciesId === 'kim_quy_giap') {
    bundle = {
      grid: create017_KimQuyGiap(),
      palette: PALETTE_017,
      eyeCoords: [
        { x: 17, y: 37 },
        { x: 26, y: 37 },
      ],
      lidColor: '#1e7a8c',
    };
  } else if (speciesId === 'than_quy_ho_guom') {
    bundle = {
      grid: create018_ThanQuyHoGuom(),
      palette: PALETTE_018,
      eyeCoords: [
        { x: 16, y: 36 },
        { x: 25, y: 36 },
      ],
      lidColor: '#0f766e',
    };
  } else if (speciesId === 'ca_chep_vang') {
    bundle = {
      grid: create019_CaChepVang(),
      palette: PALETTE_019,
      eyeCoords: [
        { x: 24, y: 41 },
        { x: 32, y: 41 },
      ],
      lidColor: '#f59e0b',
    };
  } else if (speciesId === 'ly_ngu_vu_mon') {
    bundle = {
      grid: create020_LyNguVuMon(),
      palette: PALETTE_020,
      eyeCoords: [
        { x: 21, y: 32 },
        { x: 29, y: 32 },
      ],
      lidColor: '#0ea5e9',
    };
  } else if (speciesId === 'long_ngu_than') {
    bundle = {
      grid: create021_LongNguThan(),
      palette: PALETTE_021,
      eyeCoords: [
        { x: 28, y: 25 },
        { x: 37, y: 25 },
      ],
      lidColor: '#0284c7',
    };
  } else if (speciesId === 'chuon_chuon_kim') {
    bundle = {
      grid: createV010_ChuonChuonKim(),
      palette: PALETTE_V010,
      eyeCoords: [
        { x: 19, y: 26 },
        { x: 25, y: 26 },
      ],
      lidColor: '#94a3b8',
    };
  } else if (speciesId === 'ca_vien_chien') {
    bundle = {
      grid: createV011_CaVienChien(),
      palette: PALETTE_V011,
      eyeCoords: [
        { x: 31, y: 40 },
        { x: 42, y: 40 },
      ],
      lidColor: '#f59e0b',
    };
  } else if (speciesId === 'ca_kho_to') {
    bundle = {
      grid: createV012_CaKhoTo(),
      palette: PALETTE_V012,
      eyeCoords: [
        { x: 31, y: 36 },
        { x: 41, y: 36 },
      ],
      lidColor: '#f97316',
    };
  } else if (speciesId === 'vu_sua') {
    bundle = {
      grid: createV013_VuSua(),
      palette: PALETTE_V013,
      eyeCoords: [
        { x: 33, y: 35 },
        { x: 47, y: 35 },
      ],
      lidColor: '#fff1f2',
    };
  } else if (speciesId === 'ma_vu_dai') {
    bundle = {
      grid: createV014_MaVuDai(),
      palette: PALETTE_V014,
      eyeCoords: [
        { x: 36, y: 29 },
        { x: 44, y: 29 },
      ],
      lidColor: '#fefce8',
    };
  } else if (speciesId === 'vovinam') {
    bundle = {
      grid: createV015_Vovinam(),
      palette: PALETTE_V015,
      eyeCoords: [
        { x: 36, y: 29 },
        { x: 45, y: 29 },
      ],
      lidColor: '#1d4ed8',
    };
  } else if (speciesId === 'hong_treo_gio') {
    bundle = {
      grid: createV016_HongTreoGio(),
      palette: PALETTE_V016,
      eyeCoords: [
        { x: 34, y: 31 },
        { x: 46, y: 31 },
      ],
      lidColor: '#ea580c',
    };
  } else if (speciesId === 'huyt') {
    bundle = {
      grid: createV017_Huyt(),
      palette: PALETTE_V017,
      eyeCoords: [
        { x: 45, y: 29 },
      ],
      lidColor: '#5c4033',
    };
  } else if (speciesId === 'sao') {
    bundle = {
      grid: createV018_Sao(),
      palette: PALETTE_V018,
      eyeCoords: [
        { x: 45, y: 23 },
      ],
      lidColor: '#4a3222',
    };
  } else if (speciesId === 'siro_da_bao') {
    bundle = {
      grid: createV118_SiroDaBao(),
      palette: PALETTE_V118,
      eyeCoords: [
        { x: 33, y: 39 },
        { x: 47, y: 39 },
      ],
      lidColor: '#fde047',
    };
  } else if (speciesId === 'ot_hiem') {
    bundle = {
      grid: createV119_OtHiem(),
      palette: PALETTE_V119,
      eyeCoords: [
        { x: 36, y: 40 },
        { x: 46, y: 40 },
      ],
      lidColor: '#dc2626',
    };
  } else if (speciesId === 'ot_chi_thien') {
    bundle = {
      grid: createV120_OtChiThien(),
      palette: PALETTE_V120,
      eyeCoords: [
        { x: 37, y: 27 },
        { x: 44, y: 27 },
      ],
      lidColor: '#b91c1c',
    };
  } else if (speciesId === 'thuyen_thung') {
    bundle = {
      grid: createV121_ThuyenThung(),
      palette: PALETTE_V121,
      eyeCoords: [
        { x: 33, y: 38 },
        { x: 42, y: 38 },
      ],
      lidColor: '#2563eb',
    };
  } else if (speciesId === 'ghe') {
    bundle = {
      grid: createV122_Ghe(),
      palette: PALETTE_V122,
      eyeCoords: [
        { x: 19, y: 48 },
        { x: 27, y: 49 },
      ],
      lidColor: '#1d4ed8',
    };
  } else if (speciesId === 'thuyen_rong') {
    bundle = {
      grid: createV123_ThuyenRong(),
      palette: PALETTE_V123,
      eyeCoords: [
        { x: 16, y: 31 },
      ],
      lidColor: '#dc2626',
    };
  } else if (speciesId === 'than_banh') {
    bundle = {
      grid: createV124_ThanBanh(),
      palette: PALETTE_V124,
      eyeCoords: [
        { x: 31, y: 51 },
        { x: 42, y: 51 },
      ],
      lidColor: '#292524',
    };
  } else if (speciesId === 'than_to_ong') {
    bundle = {
      grid: createV125_ThanToOng(),
      palette: PALETTE_V125,
      eyeCoords: [
        { x: 37, y: 22 },
        { x: 43, y: 22 },
      ],
      lidColor: '#1c1917',
    };
  } else if (speciesId === 'au') {
    bundle = {
      grid: createV126_Au(),
      palette: PALETTE_V126,
      eyeCoords: [
        { x: 35, y: 43 },
        { x: 45, y: 43 },
      ],
      lidColor: '#44403c',
    };
  } else if (speciesId === 'cho_doi_non_me') {
    bundle = {
      grid: createV046_ChoDoiNonMe(),
      palette: PALETTE_V046,
      eyeCoords: [{ x: 34, y: 35 }],
      lidColor: '#e5e7eb',
    };
  } else if (speciesId === 'vinh') {
    bundle = {
      grid: createV047_Vinh(),
      palette: PALETTE_V047,
      eyeCoords: [
        { x: 52, y: 42 },
        { x: 58, y: 42 },
      ],
      lidColor: '#9ca3af',
    };
  } else if (speciesId === 'ha_long') {
    bundle = {
      grid: createV048_HaLong(),
      palette: PALETTE_V048,
      eyeCoords: [{ x: 57, y: 19 }],
      lidColor: '#6b7280',
    };
  } else if (speciesId === 'tam_bop') {
    bundle = {
      grid: createV049_TamBop(),
      palette: PALETTE_V049,
      eyeCoords: [
        { x: 36, y: 41 },
        { x: 44, y: 41 },
      ],
      lidColor: '#f97316',
    };
  } else if (speciesId === 'thu_lu') {
    bundle = {
      grid: createV050_ThuLu(),
      palette: PALETTE_V050,
      eyeCoords: [
        { x: 41, y: 42 },
        { x: 48, y: 42 },
      ],
      lidColor: '#ea580c',
    };
  } else if (speciesId === 'con_cat') {
    bundle = {
      grid: createV051_ConCat(),
      palette: PALETTE_V051,
      eyeCoords: [
        { x: 36, y: 41 },
        { x: 44, y: 41 },
      ],
      lidColor: '#291c12',
    };
  } else if (speciesId === 'dieu') {
    bundle = {
      grid: createV052_Dieu(),
      palette: PALETTE_V052,
      eyeCoords: [
        { x: 47, y: 39 },
        { x: 54, y: 39 },
      ],
      lidColor: '#fde09c',
    };
  } else if (speciesId === 'den_ong_sao') {
    bundle = {
      grid: createV053_DenOngSao(),
      palette: PALETTE_V053,
      eyeCoords: [
        { x: 36, y: 37 },
        { x: 44, y: 37 },
      ],
      lidColor: '#fde68a',
    };
  } else if (speciesId === 'den_ong_trang') {
    bundle = {
      grid: createV054_DenOngTrang(),
      palette: PALETTE_V054,
      eyeCoords: [
        { x: 36, y: 36 },
        { x: 44, y: 36 },
      ],
      lidColor: '#facc15',
    };
  } else if (speciesId === 'cau_long') {
    bundle = {
      grid: createV091_CauLong(),
      palette: PALETTE_V091,
      eyeCoords: [
        { x: 36, y: 51 },
        { x: 44, y: 51 },
      ],
      lidColor: '#f8fafc',
    };
  } else if (speciesId === 'cau_da') {
    bundle = {
      grid: createV092_CauDa(),
      palette: PALETTE_V092,
      eyeCoords: [
        { x: 34, y: 33 },
        { x: 41, y: 33 },
      ],
      lidColor: '#ffffff',
    };
  } else if (speciesId === 'day_dien') {
    bundle = {
      grid: createV093_DayDien(),
      palette: PALETTE_V093,
      eyeCoords: [
        { x: 36, y: 39 },
        { x: 44, y: 39 },
      ],
      lidColor: '#18181b',
    };
  } else if (speciesId === 'da_trang_se_cat') {
    bundle = {
      grid: createV094_DaTrangSeCat(),
      palette: PALETTE_V094,
      eyeCoords: [
        { x: 35, y: 48 },
        { x: 43, y: 48 },
      ],
      lidColor: '#451a03',
    };
  } else if (speciesId === 'cua_xe_tang') {
    bundle = {
      grid: createV095_CuaXeTang(),
      palette: PALETTE_V095,
      eyeCoords: [
        { x: 35, y: 48 },
        { x: 45, y: 48 },
      ],
      lidColor: '#451a03',
    };
  } else if (speciesId === 'oc_muon_hon') {
    bundle = {
      grid: createV096_OcMuonHon(),
      palette: PALETTE_V096,
      eyeCoords: [
        { x: 32, y: 46 },
        { x: 39, y: 46 },
      ],
      lidColor: '#3b0764',
    };
  } else if (speciesId === 'trun_chi') {
    bundle = {
      grid: createV097_TrunChi(),
      palette: PALETTE_V097,
      eyeCoords: [
        { x: 29, y: 25 },
        { x: 35, y: 25 },
      ],
      lidColor: '#fb7185',
    };
  } else if (speciesId === 'mach_nha') {
    bundle = {
      grid: createV098_MachNha(),
      palette: PALETTE_V098,
      eyeCoords: [
        { x: 35, y: 40 },
        { x: 42, y: 40 },
      ],
      lidColor: '#451a03',
    };
  } else if (speciesId === 'mat_ong') {
    bundle = {
      grid: createV099_MatOng(),
      palette: PALETTE_V099,
      eyeCoords: [
        { x: 37, y: 34 },
        { x: 43, y: 34 },
      ],
      lidColor: '#451a03',
    };
  } else {
    bundle = {
      grid: create009_TrauNuoc(),
      palette: PALETTE_009,
      eyeCoords: [
        { x: 31, y: 20 },
        { x: 42, y: 20 },
      ],
      lidColor: '#6d4e3b',
    };
  }

  creatureGrid80Cache.set(speciesId, bundle);
  return bundle;
}

const creatureFrameCache = new Map<string, HTMLCanvasElement>();

export function getCreatureSpriteFrame(
  speciesId: string,
  anim: CreatureAnimState,
  frameIndex: number,
  facing: Direction4 = 'down'
): HTMLCanvasElement {
  const f = frameIndex % 4;
  const key = `hd80:${speciesId}:${anim}:${f}:${facing}`;
  const cached = creatureFrameCache.get(key);
  if (cached) return cached;

  const sp = getCreatureSpecies(speciesId);
  const art = buildCreatureArt80(speciesId);
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const isHurtFlash = anim === 'hurt' && f % 2 === 1;
  const activePalette = isHurtFlash
    ? Object.fromEntries(
        Object.entries(art.palette).map(([k, v]) => [
          k,
          k === 'k' ? '#5A1616' : '#FFD6D6',
        ])
      )
    : art.palette;

  // Frame motion offset around (8, 8)
  let dx = 8;
  let dy = 8;
  if (anim === 'idle') {
    dy += f === 1 || f === 2 ? -2 : 0;
  } else if (anim === 'walk') {
    dy += f % 2 === 1 ? -3 : 0;
    dx += f === 1 ? 2 : f === 3 ? -2 : 0;
  } else if (anim === 'run') {
    dy += f % 2 === 1 ? -5 : 0;
    dx += f === 1 ? 4 : f === 3 ? -2 : 2;
  } else if (anim === 'eat') {
    dy += f % 2 === 1 ? 3 : 0;
  } else if (anim === 'sleep') {
    dy += 4;
  } else if (anim === 'happy') {
    dy -= f === 1 ? 7 : f === 2 ? 5 : 0;
  } else if (anim === 'attack') {
    dx += f === 1 || f === 2 ? 6 : 0;
    dy -= f === 1 ? 3 : 0;
  } else if (anim === 'hurt') {
    dx -= f % 2 === 1 ? 5 : 0;
  } else if (anim === 'level_up') {
    dy -= f === 1 || f === 2 ? 5 : 0;
  } else if (anim === 'evolution') {
    dy -= f % 2 === 1 ? 5 : 0;
  }

  // Soft elliptical pixel ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.fillRect(26, 82, 44, 6);
  ctx.fillRect(32, 80, 32, 2);

  ctx.save();
  if (facing === 'left') {
    ctx.translate(96, 0);
    ctx.scale(-1, 1);
  }

  drawGrid80(ctx, art.grid, activePalette, 1, dx, dy);

  // Eye blink / sleep closed-eye pixel arcs
  if ((anim === 'idle' && f === 3) || anim === 'sleep') {
    const lidCol = art.lidColor ?? sp.colors.primary;
    for (const eye of art.eyeCoords) {
      ctx.fillStyle = lidCol;
      ctx.fillRect(dx + eye.x - 3, dy + eye.y - 4, 7, 6);
      ctx.fillStyle = '#1E1A24';
      ctx.fillRect(dx + eye.x - 2, dy + eye.y, 5, 2);
    }
  }

  // Expressive pixel particles per animation state
  if (anim === 'eat') {
    ctx.fillStyle = '#F9DC5C';
    ctx.fillRect(dx + 58 + (f % 2) * 3, dy + 48, 5, 5);
    ctx.fillStyle = '#FFF5B8';
    ctx.fillRect(dx + 54, dy + 42 - (f % 2) * 2, 3, 3);
  } else if (anim === 'sleep') {
    const zOff = (f % 2) * 3;
    ctx.fillStyle = '#C7DDF9';
    ctx.fillRect(68, 14 - zOff, 9, 3);
    ctx.fillRect(72, 17 - zOff, 3, 3);
    ctx.fillRect(68, 20 - zOff, 9, 3);
  } else if (anim === 'happy') {
    const hy = 8 - (f % 2) * 3;
    ctx.fillStyle = '#FF6B9D';
    ctx.fillRect(42, hy, 4, 3);
    ctx.fillRect(50, hy, 4, 3);
    ctx.fillRect(40, hy + 3, 16, 4);
    ctx.fillRect(43, hy + 7, 10, 3);
    ctx.fillRect(46, hy + 10, 4, 3);
  } else if (anim === 'attack') {
    const fxColor =
      sp.element === 'fire'
        ? '#FF922B'
        : sp.element === 'water_earth'
        ? '#6BD4FF'
        : '#A9E34B';
    ctx.fillStyle = fxColor;
    ctx.fillRect(76, 30 + (f % 2) * 4, 12, 8);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(82, 24, 6, 6);
  } else if (anim === 'level_up') {
    ctx.fillStyle = '#FFE066';
    ctx.fillRect(14, 24 - f * 4, 6, 6);
    ctx.fillRect(74, 30 - f * 4, 6, 6);
    ctx.fillStyle = '#FFF3B0';
    ctx.fillRect(45, 6 - (f % 2) * 3, 6, 6);
  } else if (anim === 'evolution') {
    ctx.fillStyle = '#E599F7';
    ctx.fillRect(8, 38 - f * 4, 7, 7);
    ctx.fillStyle = '#74C0FC';
    ctx.fillRect(80, 32 - f * 4, 7, 7);
    ctx.fillStyle = '#FFE066';
    ctx.fillRect(44, 4, 8, 8);
  }

  ctx.restore();
  creatureFrameCache.set(key, canvas);
  return canvas;
}

const creatureStage256Cache = new Map<string, HTMLCanvasElement>();

export function getCreatureStage256Frame(
  speciesId: string,
  anim: CreatureAnimState,
  frameIndex: number,
  facing: Direction4 = 'down'
): HTMLCanvasElement {
  const f = frameIndex % 4;
  const key = `stage256:${speciesId}:${anim}:${f}:${facing}`;
  const cached = creatureStage256Cache.get(key);
  if (cached) return cached;

  const sp = getCreatureSpecies(speciesId);
  const art = buildCreatureArt80(speciesId);
  const canvas = document.createElement('canvas');
  canvas.width = STAGE_WIDTH;
  canvas.height = STAGE_HEIGHT;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const isPoisonGrass =
    speciesId === 'thui_dich' ||
    speciesId === 'mam_tom' ||
    speciesId === 'u_mam' ||
    speciesId === 'nhan' ||
    speciesId === 'nhan_long';
  const isFire = sp.element === 'fire';
  const isWater = sp.element === 'water_earth';

  // 1. 256x144 Pixel Art Layered Biome Sky & Hills
  const skyBands = isPoisonGrass
    ? ['#171324', '#211B36', '#2C2547', '#352E54']
    : isFire
    ? ['#221113', '#33191B', '#4A2420', '#5E2F24']
    : isWater
    ? ['#13232E', '#1B3442', '#234657', '#2B5969']
    : ['#15251D', '#1E3629', '#294B38', '#335E45'];

  skyBands.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, i * 24, STAGE_WIDTH, 24);
  });

  // Distant pixel stars / floating spores
  const starCol = isPoisonGrass
    ? '#D8B4FE'
    : isFire
    ? '#FDBA74'
    : isWater
    ? '#BAE6FD'
    : '#DCFCE7';
  const starPts = [
    [22, 16],
    [54, 28],
    [88, 12],
    [138, 18],
    [186, 10],
    [214, 26],
    [238, 14],
    [40, 44],
    [206, 42],
  ];
  starPts.forEach(([sx, sy], idx) => {
    const twinkle = (f + idx) % 4 === 0 ? 2 : 1;
    ctx.fillStyle = starCol;
    ctx.fillRect(sx, sy, twinkle, twinkle);
  });

  // Distant silhouette hills (pixel stepped)
  const hillCol = isPoisonGrass
    ? '#25283B'
    : isFire
    ? '#3D1E1B'
    : isWater
    ? '#1D3C4A'
    : '#213D2C';
  ctx.fillStyle = hillCol;
  for (let x = 0; x < STAGE_WIDTH; x += 2) {
    const h =
      Math.round(
        Math.sin(x * 0.032) * 8 + Math.cos(x * 0.065) * 5 + 16
      );
    ctx.fillRect(x, 96 - h, 2, h + 10);
  }

  // Ground meadow / terrain band (y: 96..144)
  const groundTop = isPoisonGrass
    ? '#2F5238'
    : isFire
    ? '#6E3325'
    : isWater
    ? '#2E6A75'
    : '#487E45';
  const groundMid = isPoisonGrass
    ? '#25422E'
    : isFire
    ? '#57261C'
    : isWater
    ? '#245661'
    : '#396938';
  const groundDeep = isPoisonGrass
    ? '#1B3123'
    : isFire
    ? '#3E1A14'
    : isWater
    ? '#1B404A'
    : '#2B502B';

  ctx.fillStyle = groundTop;
  ctx.fillRect(0, 96, STAGE_WIDTH, 16);
  ctx.fillStyle = groundMid;
  ctx.fillRect(0, 112, STAGE_WIDTH, 18);
  ctx.fillStyle = groundDeep;
  ctx.fillRect(0, 130, STAGE_WIDTH, 14);

  // Foreground grass tufts / pebbles / ripples
  const tuftCol = isPoisonGrass
    ? '#65A30D'
    : isFire
    ? '#F97316'
    : isWater
    ? '#7DD3FC'
    : '#8CE06C';
  for (let gx = 10; gx < STAGE_WIDTH - 10; gx += 28) {
    const gy = 102 + ((gx * 7) % 24);
    ctx.fillStyle = tuftCol;
    ctx.fillRect(gx, gy, 2, 4);
    ctx.fillRect(gx + 3, gy + 1, 2, 3);
  }

  // 2. Ground Shadow centered under creature
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.fillRect(88, 126, 80, 10);
  ctx.fillRect(98, 124, 60, 14);

  // 3. Draw Creature at crisp 2x integer pixel scale inside 256x144
  const isHurtFlash = anim === 'hurt' && f % 2 === 1;
  const activePalette = isHurtFlash
    ? Object.fromEntries(
        Object.entries(art.palette).map(([k]) => [
          k,
          k === 'k' ? '#5A1616' : '#FFD6D6',
        ])
      )
    : art.palette;

  const maxY = computeGridMaxY(art.grid);
  let mx = 0;
  let my = 0;
  if (anim === 'idle') {
    my = f === 1 || f === 2 ? -2 : 0;
  } else if (anim === 'walk') {
    my = f % 2 === 1 ? -4 : 0;
    mx = f === 1 ? 4 : f === 3 ? -4 : 0;
  } else if (anim === 'run') {
    my = f % 2 === 1 ? -6 : 0;
    mx = f === 1 ? 6 : f === 3 ? -4 : 2;
  } else if (anim === 'eat') {
    my = f % 2 === 1 ? 4 : 0;
  } else if (anim === 'sleep') {
    my = 4;
  } else if (anim === 'happy') {
    my = f === 1 ? -10 : f === 2 ? -6 : 0;
  } else if (anim === 'attack') {
    mx = f === 1 || f === 2 ? 12 : 0;
    my = f === 1 ? -4 : 0;
  } else if (anim === 'hurt') {
    mx = f % 2 === 1 ? -8 : 0;
  } else if (anim === 'level_up' || anim === 'evolution') {
    my = f === 1 || f === 2 ? -6 : 0;
  }

  const baseDx = (STAGE_WIDTH - HD_SIZE * 2) / 2 + mx; // 48 + mx
  const baseDy = Math.min(10, 132 - maxY * 2) + my;

  ctx.save();
  if (facing === 'left') {
    ctx.translate(STAGE_WIDTH, 0);
    ctx.scale(-1, 1);
  }

  drawGrid80(ctx, art.grid, activePalette, 2, baseDx, baseDy);

  // Blink / sleep eyelids scaled 2x cleanly
  if ((anim === 'idle' && f === 3) || anim === 'sleep') {
    const lidCol = art.lidColor ?? sp.colors.primary;
    for (const eye of art.eyeCoords) {
      ctx.fillStyle = lidCol;
      ctx.fillRect(baseDx + (eye.x - 3) * 2, baseDy + (eye.y - 4) * 2, 14, 12);
      ctx.fillStyle = '#1E1A24';
      ctx.fillRect(baseDx + (eye.x - 2) * 2, baseDy + eye.y * 2, 10, 4);
    }
  }

  // 4. Expressive 256x144 pixel FX
  if (isPoisonGrass && (anim === 'idle' || anim === 'happy' || anim === 'attack')) {
    const sporeDrift = (f * 6) % 18;
    ctx.fillStyle = '#C084FC';
    ctx.fillRect(58, 72 - sporeDrift, 4, 4);
    ctx.fillRect(194, 62 - ((sporeDrift + 8) % 18), 4, 4);
    ctx.fillStyle = '#A3E635';
    ctx.fillRect(68, 44 - ((sporeDrift + 4) % 14), 3, 3);
    ctx.fillRect(184, 48 - sporeDrift, 3, 3);
  }

  if (anim === 'eat') {
    ctx.fillStyle = '#F9DC5C';
    ctx.fillRect(baseDx + 116 + (f % 2) * 4, baseDy + 92, 8, 8);
    ctx.fillStyle = '#FFF5B8';
    ctx.fillRect(baseDx + 108, baseDy + 82 - (f % 2) * 4, 6, 6);
  } else if (anim === 'sleep') {
    const zOff = (f % 2) * 5;
    ctx.fillStyle = '#C7DDF9';
    ctx.fillRect(172, 24 - zOff, 14, 4);
    ctx.fillRect(180, 28 - zOff, 4, 4);
    ctx.fillRect(172, 32 - zOff, 14, 4);
  } else if (anim === 'happy') {
    const hy = 12 - (f % 2) * 4;
    ctx.fillStyle = '#FF6B9D';
    ctx.fillRect(118, hy, 6, 4);
    ctx.fillRect(130, hy, 6, 4);
    ctx.fillRect(115, hy + 4, 24, 6);
    ctx.fillRect(119, hy + 10, 16, 4);
    ctx.fillRect(124, hy + 14, 6, 4);
  } else if (anim === 'attack') {
    const fxCol = isPoisonGrass
      ? '#A855F7'
      : isFire
      ? '#FF922B'
      : isWater
      ? '#6BD4FF'
      : '#A9E34B';
    ctx.fillStyle = fxCol;
    ctx.fillRect(186, 52 + (f % 2) * 6, 28, 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(202, 42, 10, 10);
  } else if (anim === 'level_up') {
    ctx.fillStyle = '#FFE066';
    ctx.fillRect(42, 48 - f * 6, 8, 8);
    ctx.fillRect(206, 54 - f * 6, 8, 8);
    ctx.fillStyle = '#FFF3B0';
    ctx.fillRect(124, 10 - (f % 2) * 4, 8, 8);
  } else if (anim === 'evolution') {
    ctx.fillStyle = '#E599F7';
    ctx.fillRect(36, 62 - f * 6, 10, 10);
    ctx.fillStyle = '#74C0FC';
    ctx.fillRect(210, 56 - f * 6, 10, 10);
    ctx.fillStyle = '#FFE066';
    ctx.fillRect(122, 8, 12, 12);
  }

  ctx.restore();
  creatureStage256Cache.set(key, canvas);
  return canvas;
}

// ============================================================================
// Player Avatar (4-directional Vietnamese Explorer with Nón Lá / Adventurer Hat)
// ============================================================================

const playerFrameCache = new Map<string, HTMLCanvasElement>();

function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function drawPx(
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

export function getPlayerSpriteFrame(
  direction: Direction4,
  frameIndex: number,
  isMoving: boolean
): HTMLCanvasElement {
  const f = isMoving ? frameIndex % 4 : 0;
  const key = `player28:${direction}:${f}`;
  const cached = playerFrameCache.get(key);
  if (cached) return cached;

  const canvas = createCanvas(28, 32);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const bob = isMoving && f % 2 === 1 ? -1 : 0;
  const stepA = isMoving ? (f === 1 ? -1 : f === 3 ? 1 : 0) : 0;
  const stepB = isMoving ? (f === 3 ? -1 : f === 1 ? 1 : 0) : 0;
  const out = '#1E1A24';

  // Soft ground shadow
  drawPx(ctx, 7, 28, 'rgba(0,0,0,0.38)', 14, 3);
  drawPx(ctx, 9, 27, 'rgba(0,0,0,0.22)', 10, 1);

  // Legs & boots (behind tunic hem)
  const leftLegY = 23 + (stepA < 0 ? -1 : 0);
  const rightLegY = 23 + (stepB < 0 ? -1 : 0);
  drawPx(ctx, 9, leftLegY, out, 4, 6);
  drawPx(ctx, 15, rightLegY, out, 4, 6);
  drawPx(ctx, 10, leftLegY, '#384654', 2, 4);
  drawPx(ctx, 16, rightLegY, '#384654', 2, 4);
  drawPx(ctx, 10, leftLegY + 4, '#593A28', 2, 2);
  drawPx(ctx, 16, rightLegY + 4, '#593A28', 2, 2);

  // Satchel / backpack strap when facing up/side
  if (direction === 'up') {
    drawPx(ctx, 9, 15 + bob, out, 10, 8);
    drawPx(ctx, 10, 16 + bob, '#8B5A3C', 8, 6);
    drawPx(ctx, 11, 17 + bob, '#B37952', 6, 2);
  } else if (direction === 'left') {
    drawPx(ctx, 16, 16 + bob, out, 4, 6);
    drawPx(ctx, 17, 17 + bob, '#8B5A3C', 2, 4);
  } else if (direction === 'right') {
    drawPx(ctx, 8, 16 + bob, out, 4, 6);
    drawPx(ctx, 9, 17 + bob, '#8B5A3C', 2, 4);
  }

  // Tunic silhouette & shaded forest explorer cloak
  drawPx(ctx, 7, 15 + bob, out, 14, 9);
  drawPx(ctx, 8, 16 + bob, '#3B7547', 12, 7);
  drawPx(ctx, 10, 16 + bob, '#559E62', 8, 6);
  drawPx(ctx, 12, 17 + bob, '#74C27F', 4, 4);
  // Cream scarf / collar
  drawPx(ctx, 10, 15 + bob, '#F2E3B8', 8, 2);
  drawPx(ctx, 12, 17 + bob, '#D9C28C', 4, 1);
  // Leather belt + golden buckle
  drawPx(ctx, 8, 20 + bob, '#5E3B24', 12, 2);
  drawPx(ctx, 13, 20 + bob, '#F2C94C', 2, 2);

  // Arms swinging gently
  const leftArmY = 16 + bob + stepB;
  const rightArmY = 16 + bob + stepA;
  drawPx(ctx, 6, leftArmY, out, 3, 6);
  drawPx(ctx, 7, leftArmY + 1, '#4E8F5B', 1, 3);
  drawPx(ctx, 7, leftArmY + 4, '#F4C7A1', 1, 1);

  drawPx(ctx, 19, rightArmY, out, 3, 6);
  drawPx(ctx, 20, rightArmY + 1, '#4E8F5B', 1, 3);
  drawPx(ctx, 20, rightArmY + 4, '#F4C7A1', 1, 1);

  // Head outline & face
  drawPx(ctx, 8, 8 + bob, out, 12, 8);
  drawPx(ctx, 9, 9 + bob, '#F4C7A1', 10, 6);
  drawPx(ctx, 9, 14 + bob, '#DFAC84', 10, 1); // chin shading

  if (direction === 'down') {
    // Rosy cheeks + crisp eyes
    drawPx(ctx, 10, 11 + bob, '#232026', 2, 2);
    drawPx(ctx, 16, 11 + bob, '#232026', 2, 2);
    drawPx(ctx, 10, 11 + bob, '#FFFFFF', 1, 1);
    drawPx(ctx, 16, 11 + bob, '#FFFFFF', 1, 1);
    drawPx(ctx, 9, 13 + bob, '#F0988C', 2, 1);
    drawPx(ctx, 17, 13 + bob, '#F0988C', 2, 1);
  } else if (direction === 'left') {
    drawPx(ctx, 10, 11 + bob, '#232026', 2, 2);
    drawPx(ctx, 10, 11 + bob, '#FFFFFF', 1, 1);
    drawPx(ctx, 14, 9 + bob, '#3E2B24', 5, 6);
  } else if (direction === 'right') {
    drawPx(ctx, 16, 11 + bob, '#232026', 2, 2);
    drawPx(ctx, 17, 11 + bob, '#FFFFFF', 1, 1);
    drawPx(ctx, 9, 9 + bob, '#3E2B24', 5, 6);
  } else {
    drawPx(ctx, 9, 9 + bob, '#3E2B24', 10, 6);
    drawPx(ctx, 10, 10 + bob, '#594036', 8, 2);
  }

  // Traditional Vietnamese Nón Lá (conical palm-leaf hat with dark outline)
  drawPx(ctx, 12, 1 + bob, out, 4, 2);
  drawPx(ctx, 10, 2 + bob, out, 8, 2);
  drawPx(ctx, 7, 4 + bob, out, 14, 3);
  drawPx(ctx, 4, 6 + bob, out, 20, 4);

  drawPx(ctx, 13, 2 + bob, '#E8C574', 2, 1);
  drawPx(ctx, 11, 3 + bob, '#F4D88A', 6, 2);
  drawPx(ctx, 8, 5 + bob, '#F4D88A', 12, 2);
  drawPx(ctx, 5, 7 + bob, '#E3B962', 18, 2);
  drawPx(ctx, 5, 8 + bob, '#B27C3A', 18, 1);
  // Subtle bamboo rib highlights on hat
  drawPx(ctx, 12, 4 + bob, '#FFF0B8', 2, 3);
  drawPx(ctx, 9, 6 + bob, '#C89B54', 1, 2);
  drawPx(ctx, 18, 6 + bob, '#C89B54', 1, 2);

  playerFrameCache.set(key, canvas);
  return canvas;
}

// ============================================================================
// 9 Building Pixel Art Sprites (48x48 Detailed RPG Fantasy)
// ============================================================================

const buildingCache = new Map<string, HTMLCanvasElement>();

export function getBuildingSprite(
  type: BuildingType,
  level: number = 1,
  rotation: 0 | 90 | 180 | 270 = 0,
  cropStage?: 'empty' | 'sprout' | 'ready'
): HTMLCanvasElement {
  const key = `b48:${type}:lv${level}:r${rotation}:${cropStage ?? 'none'}`;
  const cached = buildingCache.get(key);
  if (cached) return cached;

  const canvas = createCanvas(48, 48);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const out = '#1E1A24';

  // Soft isometric ground shadow pad
  drawPx(ctx, 5, 36, 'rgba(0,0,0,0.28)', 38, 8);
  drawPx(ctx, 9, 43, 'rgba(0,0,0,0.18)', 30, 3);

  if (type === 'main_hall') {
    // Stone stepped foundation
    drawPx(ctx, 4, 38, out, 40, 7);
    drawPx(ctx, 5, 39, '#7A7672', 38, 5);
    drawPx(ctx, 7, 38, '#9A968F', 34, 2);
    drawPx(ctx, 18, 41, '#B8B3AA', 12, 3);

    // Timber-framed cream plaster walls
    drawPx(ctx, 7, 22, out, 34, 17);
    drawPx(ctx, 8, 23, '#E2CFA8', 32, 15);
    drawPx(ctx, 8, 23, '#C7B088', 32, 3); // eave shadow
    // Red-lacquer pillars
    drawPx(ctx, 9, 23, '#7D3025', 3, 15);
    drawPx(ctx, 36, 23, '#7D3025', 3, 15);
    drawPx(ctx, 15, 24, '#5E351F', 2, 14);
    drawPx(ctx, 31, 24, '#5E351F', 2, 14);

    // Arched glowing main entrance
    drawPx(ctx, 19, 26, out, 10, 12);
    drawPx(ctx, 20, 27, '#5C351C', 8, 11);
    drawPx(ctx, 21, 28, '#F9C74F', 6, 9);
    drawPx(ctx, 22, 29, '#FFF3B0', 4, 5);
    // Hanging warm paper lanterns
    drawPx(ctx, 12, 26, '#FF6B4A', 3, 4);
    drawPx(ctx, 13, 27, '#FFE066', 1, 2);
    drawPx(ctx, 33, 26, '#FF6B4A', 3, 4);
    drawPx(ctx, 34, 27, '#FFE066', 1, 2);

    // Lower curved terracotta roof tier
    drawPx(ctx, 2, 16, out, 44, 8);
    drawPx(ctx, 3, 17, '#8E3B2E', 42, 6);
    drawPx(ctx, 5, 17, '#A64637', 38, 4);
    drawPx(ctx, 2, 15, '#F2C94C', 2, 3); // upturned roof tips
    drawPx(ctx, 44, 15, '#F2C94C', 2, 3);

    // Upper pagoda roof tier + ridge crest
    drawPx(ctx, 8, 9, out, 32, 8);
    drawPx(ctx, 9, 10, '#A64637', 30, 6);
    drawPx(ctx, 12, 10, '#C75845', 24, 3);
    drawPx(ctx, 15, 5, out, 18, 5);
    drawPx(ctx, 16, 6, '#C75845', 16, 4);
    // Tile ribs
    for (let rx = 7; rx <= 39; rx += 4) {
      drawPx(ctx, rx, 18, '#6B281E', 1, 4);
    }
    for (let rx = 12; rx <= 35; rx += 4) {
      drawPx(ctx, rx, 11, '#7D3025', 1, 4);
    }
    // Golden ridge ornament
    drawPx(ctx, 17, 3, '#D49A2A', 14, 2);
    drawPx(ctx, 22, 1, '#FFE066', 4, 3);
  } else if (type === 'creature_house') {
    // Cozy stone base + wooden porch fence
    drawPx(ctx, 5, 36, out, 38, 7);
    drawPx(ctx, 6, 37, '#758272', 36, 5);
    // Walls
    drawPx(ctx, 8, 21, out, 32, 16);
    drawPx(ctx, 9, 22, '#CFA574', 30, 14);
    drawPx(ctx, 9, 22, '#A88055', 30, 3);
    // Horizontal timber planks
    drawPx(ctx, 9, 27, '#B5895A', 30, 1);
    drawPx(ctx, 9, 32, '#B5895A', 30, 1);
    // Doorway & cozy straw nest inside
    drawPx(ctx, 19, 26, out, 10, 11);
    drawPx(ctx, 20, 27, '#4F3424', 8, 10);
    drawPx(ctx, 21, 33, '#E8C574', 6, 3);
    // Warm lit windows
    drawPx(ctx, 11, 25, out, 6, 6);
    drawPx(ctx, 12, 26, '#FFE885', 4, 4);
    drawPx(ctx, 14, 26, '#5C3B24', 1, 4);
    drawPx(ctx, 31, 25, out, 6, 6);
    drawPx(ctx, 32, 26, '#FFE885', 4, 4);
    drawPx(ctx, 34, 26, '#5C3B24', 1, 4);
    // Leaf-thatched pitched roof with moss & vines
    drawPx(ctx, 4, 14, out, 40, 9);
    drawPx(ctx, 7, 9, out, 34, 7);
    drawPx(ctx, 12, 6, out, 24, 5);
    drawPx(ctx, 5, 15, '#4B7D48', 38, 7);
    drawPx(ctx, 8, 10, '#629E5B', 32, 6);
    drawPx(ctx, 13, 7, '#7BC06E', 22, 4);
    // Hanging vines & blossom
    drawPx(ctx, 8, 20, '#5AA153', 2, 4);
    drawPx(ctx, 38, 20, '#5AA153', 2, 5);
    drawPx(ctx, 28, 11, '#FF9EBB', 3, 2);
    // Front wooden fence posts
    drawPx(ctx, 6, 34, '#8A5A36', 36, 2);
    drawPx(ctx, 8, 32, '#A87148', 3, 6);
    drawPx(ctx, 37, 32, '#A87148', 3, 6);
  } else if (type === 'farm_plot') {
    // Wooden raised bed frame with corner posts
    drawPx(ctx, 4, 10, out, 40, 32);
    drawPx(ctx, 5, 11, '#8F623B', 38, 30);
    drawPx(ctx, 7, 13, '#A8774B', 34, 26);
    drawPx(ctx, 8, 14, '#593A22', 32, 24);
    // Corner wooden stakes
    drawPx(ctx, 4, 9, '#B88454', 4, 5);
    drawPx(ctx, 40, 9, '#B88454', 4, 5);
    drawPx(ctx, 4, 37, '#B88454', 4, 5);
    drawPx(ctx, 40, 37, '#B88454', 4, 5);

    // Rich tilled furrows + crop stages
    for (let row = 0; row < 4; row++) {
      const fy = 16 + row * 6;
      drawPx(ctx, 10, fy, '#422916', 28, 4);
      drawPx(ctx, 10, fy, '#6E4A2E', 28, 1);

      if (cropStage === 'sprout') {
        for (let cx = 12; cx <= 34; cx += 6) {
          drawPx(ctx, cx, fy - 2, '#5DBB53', 2, 3);
          drawPx(ctx, cx - 1, fy - 3, '#8CE073', 4, 2);
        }
      } else if (cropStage === 'ready') {
        for (let cx = 11; cx <= 35; cx += 5) {
          drawPx(ctx, cx, fy - 4, '#3D8C40', 3, 5);
          drawPx(ctx, cx + 1, fy - 5, '#74C95B', 2, 3);
          drawPx(ctx, cx, fy - 6, row % 2 === 0 ? '#FFD43B' : '#FF758F', 3, 3);
          drawPx(ctx, cx + 1, fy - 6, '#FFF9DB', 1, 1);
        }
      }
    }
    // Small stone watering basin at corner
    drawPx(ctx, 35, 34, '#7E8A94', 7, 6);
    drawPx(ctx, 36, 35, '#4EA8DE', 5, 4);
  } else if (type === 'food_storage') {
    // Stone plinth
    drawPx(ctx, 6, 36, out, 36, 7);
    drawPx(ctx, 7, 37, '#878177', 34, 5);
    // Warm cream granary walls + timber framing
    drawPx(ctx, 8, 18, out, 32, 19);
    drawPx(ctx, 9, 19, '#E6D3AA', 30, 17);
    drawPx(ctx, 9, 19, '#CBB486', 30, 3);
    drawPx(ctx, 10, 19, '#7D5132', 2, 17);
    drawPx(ctx, 36, 19, '#7D5132', 2, 17);
    // Barn double doors with crossbeam
    drawPx(ctx, 18, 24, out, 12, 13);
    drawPx(ctx, 19, 25, '#8A5634', 10, 12);
    drawPx(ctx, 23, 25, '#59361F', 2, 12);
    drawPx(ctx, 19, 30, '#A86E46', 10, 1);
    // Terracotta pitched granary roof
    drawPx(ctx, 4, 12, out, 40, 8);
    drawPx(ctx, 8, 7, out, 32, 6);
    drawPx(ctx, 14, 4, out, 20, 4);
    drawPx(ctx, 5, 13, '#C4643D', 38, 6);
    drawPx(ctx, 9, 8, '#DF7F53', 30, 5);
    drawPx(ctx, 15, 5, '#F09A6E', 18, 3);
    // Golden grain sacks outside
    drawPx(ctx, 6, 32, out, 8, 7);
    drawPx(ctx, 7, 33, '#E0BC77', 6, 5);
    drawPx(ctx, 8, 32, '#C29B54', 4, 1);
    drawPx(ctx, 34, 32, out, 8, 7);
    drawPx(ctx, 35, 33, '#E0BC77', 6, 5);
  } else if (type === 'material_storage') {
    // Mason stone walls with slate roof
    drawPx(ctx, 6, 36, out, 36, 7);
    drawPx(ctx, 7, 37, '#646E78', 34, 5);
    drawPx(ctx, 7, 19, out, 34, 18);
    drawPx(ctx, 8, 20, '#85909C', 32, 16);
    // Stone brick texture
    for (let sy = 22; sy <= 33; sy += 4) {
      drawPx(ctx, 8, sy, '#67717D', 32, 1);
    }
    // Iron-banded warehouse door
    drawPx(ctx, 18, 23, out, 12, 14);
    drawPx(ctx, 19, 24, '#593D2B', 10, 13);
    drawPx(ctx, 19, 27, '#434C57', 10, 2);
    drawPx(ctx, 19, 32, '#434C57', 10, 2);
    // Slate gable roof
    drawPx(ctx, 4, 12, out, 40, 9);
    drawPx(ctx, 9, 7, out, 30, 6);
    drawPx(ctx, 5, 13, '#4E5B6B', 38, 7);
    drawPx(ctx, 10, 8, '#6B7B8F', 28, 5);
    // Stacked timber logs & stone blocks
    drawPx(ctx, 6, 31, out, 9, 8);
    drawPx(ctx, 7, 32, '#8F5834', 7, 6);
    drawPx(ctx, 12, 32, '#E2BE8E', 2, 2);
    drawPx(ctx, 12, 35, '#E2BE8E', 2, 2);
    drawPx(ctx, 33, 31, out, 9, 8);
    drawPx(ctx, 34, 32, '#A5B2C0', 7, 6);
    drawPx(ctx, 35, 33, '#CBD5E0', 4, 2);
  } else if (type === 'water_pond') {
    // Mossy stone rim
    drawPx(ctx, 4, 12, out, 40, 28);
    drawPx(ctx, 5, 13, '#738087', 38, 26);
    drawPx(ctx, 7, 11, '#8E9CA3', 34, 26);
    // Layered cool water depth
    drawPx(ctx, 8, 15, '#2E7EA6', 32, 21);
    drawPx(ctx, 10, 17, '#429FC9', 28, 17);
    drawPx(ctx, 13, 20, '#62BEE3', 20, 11);
    // Crisp white water ripples
    drawPx(ctx, 15, 19, '#E7F5FF', 7, 1);
    drawPx(ctx, 26, 29, '#E7F5FF', 6, 1);
    // Lily pads & pink lotus flower
    drawPx(ctx, 12, 23, '#4E9E54', 7, 5);
    drawPx(ctx, 14, 25, '#68BD6E', 4, 2);
    drawPx(ctx, 27, 21, '#4E9E54', 8, 5);
    drawPx(ctx, 29, 19, '#FF87B2', 5, 4);
    drawPx(ctx, 30, 18, '#FFD6E7', 3, 2);
    // Mossy corner boulders
    drawPx(ctx, 6, 13, '#5CA852', 5, 3);
    drawPx(ctx, 36, 33, '#5CA852', 6, 3);
  } else if (type === 'tree_garden') {
    // Stone terrace planter ring
    drawPx(ctx, 6, 30, out, 36, 12);
    drawPx(ctx, 7, 31, '#79858C', 34, 10);
    drawPx(ctx, 9, 32, '#559648', 30, 7);
    drawPx(ctx, 11, 33, '#72B85E', 26, 4);
    // Gnarled ancient tree trunk + roots
    drawPx(ctx, 19, 20, out, 10, 16);
    drawPx(ctx, 20, 21, '#6B4429', 8, 14);
    drawPx(ctx, 22, 22, '#8F5E3B', 3, 12);
    drawPx(ctx, 17, 33, '#593720', 4, 3);
    drawPx(ctx, 27, 33, '#593720', 4, 3);
    // Layered lush canopy with dark outline
    drawPx(ctx, 8, 11, out, 32, 15);
    drawPx(ctx, 12, 6, out, 24, 17);
    drawPx(ctx, 16, 3, out, 16, 6);
    drawPx(ctx, 9, 12, '#2D6B37', 30, 13);
    drawPx(ctx, 13, 7, '#438F4D', 22, 14);
    drawPx(ctx, 17, 4, '#5FB863', 14, 9);
    drawPx(ctx, 11, 13, '#5FB863', 8, 6);
    // Blossoms & warm garden lantern
    drawPx(ctx, 14, 11, '#FF9EBB', 3, 3);
    drawPx(ctx, 28, 9, '#FFE066', 3, 3);
    drawPx(ctx, 22, 16, '#FF9EBB', 3, 3);
    drawPx(ctx, 31, 17, '#FFE066', 3, 2);
  } else if (type === 'research_lab') {
    // Cut stone observatory base
    drawPx(ctx, 7, 36, out, 34, 7);
    drawPx(ctx, 8, 37, '#586675', 32, 5);
    drawPx(ctx, 9, 20, out, 30, 17);
    drawPx(ctx, 10, 21, '#5D6E80', 28, 15);
    drawPx(ctx, 10, 21, '#485666', 28, 3);
    // Rune arched door
    drawPx(ctx, 19, 26, out, 10, 11);
    drawPx(ctx, 20, 27, '#34414F', 8, 10);
    drawPx(ctx, 23, 29, '#74EBD5', 2, 4);
    // Cyan glowing lab windows
    drawPx(ctx, 12, 24, out, 5, 6);
    drawPx(ctx, 13, 25, '#74EBD5', 3, 4);
    drawPx(ctx, 31, 24, out, 5, 6);
    drawPx(ctx, 32, 25, '#74EBD5', 3, 4);
    // Copper-trimmed azure glass observatory dome
    drawPx(ctx, 8, 11, out, 32, 11);
    drawPx(ctx, 12, 7, out, 24, 6);
    drawPx(ctx, 9, 12, '#4E82A8', 30, 9);
    drawPx(ctx, 13, 8, '#72ABD4', 22, 9);
    drawPx(ctx, 15, 9, '#A5D8FF', 8, 4);
    drawPx(ctx, 9, 19, '#D49A42', 30, 2); // copper ring
    // Glowing amethyst crystal spire
    drawPx(ctx, 22, 1, out, 4, 8);
    drawPx(ctx, 23, 2, '#E599F7', 2, 6);
    drawPx(ctx, 23, 2, '#FFFFFF', 1, 2);
  } else if (type === 'decor_lantern') {
    // Stepped stone plinth
    drawPx(ctx, 13, 35, out, 22, 8);
    drawPx(ctx, 14, 36, '#6E7A7C', 20, 6);
    drawPx(ctx, 16, 34, '#8A9699', 16, 3);
    // Carved stone pillar + moss
    drawPx(ctx, 19, 22, out, 10, 13);
    drawPx(ctx, 20, 23, '#7E8A8C', 8, 11);
    drawPx(ctx, 22, 23, '#9BA7A9', 3, 10);
    drawPx(ctx, 15, 36, '#5CA852', 4, 2);
    // Lantern chamber + radiant flame
    drawPx(ctx, 16, 13, out, 16, 10);
    drawPx(ctx, 17, 14, '#566163', 14, 8);
    drawPx(ctx, 19, 15, '#FF922B', 10, 6);
    drawPx(ctx, 20, 16, '#FFE066', 8, 4);
    drawPx(ctx, 22, 17, '#FFF9DB', 4, 2);
    // Stone pagoda cap
    drawPx(ctx, 12, 8, out, 24, 6);
    drawPx(ctx, 17, 5, out, 14, 4);
    drawPx(ctx, 13, 9, '#6E7A7C', 22, 4);
    drawPx(ctx, 18, 6, '#8A9699', 12, 3);
    drawPx(ctx, 22, 3, '#A7B4B8', 4, 3);
  }

  if (rotation !== 0) {
    drawPx(ctx, 40, 3, out, 6, 6);
    drawPx(ctx, 41, 4, '#E7C77A', 4, 4);
  }

  for (let i = 0; i < Math.min(5, level); i++) {
    drawPx(ctx, 3 + i * 5, 3, out, 4, 4);
    drawPx(ctx, 4 + i * 5, 4, '#FFD43B', 2, 2);
  }

  buildingCache.set(key, canvas);
  return canvas;
}

// ============================================================================
// 8 Inventory Item Pixel Icons (16x16)
// ============================================================================

const itemCache = new Map<string, HTMLCanvasElement>();

export function getItemSprite(itemId: ItemId): HTMLCanvasElement {
  const cached = itemCache.get(itemId);
  if (cached) return cached;

  const canvas = createCanvas(16, 16);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  if (itemId === 'seed') {
    drawPx(ctx, 7, 2, '#62B356', 2, 4);
    drawPx(ctx, 9, 3, '#8CE073', 2, 2);
    drawPx(ctx, 5, 6, '#C89B4B', 6, 7);
    drawPx(ctx, 6, 7, '#F0CE74', 4, 5);
  } else if (itemId === 'rice') {
    drawPx(ctx, 4, 4, '#F2C94C', 3, 7);
    drawPx(ctx, 8, 3, '#FFE066', 3, 8);
    drawPx(ctx, 6, 9, '#5CA852', 4, 4);
  } else if (itemId === 'vegetable') {
    drawPx(ctx, 4, 4, '#47A459', 8, 8);
    drawPx(ctx, 6, 5, '#8CE073', 4, 5);
    drawPx(ctx, 7, 11, '#DDF7C8', 2, 2);
  } else if (itemId === 'fruit') {
    drawPx(ctx, 7, 2, '#5BA84E', 3, 2);
    drawPx(ctx, 4, 4, '#E8536B', 8, 8);
    drawPx(ctx, 5, 5, '#FF8FA3', 3, 3);
  } else if (itemId === 'creature_food') {
    drawPx(ctx, 3, 7, '#C9895B', 10, 6);
    drawPx(ctx, 5, 4, '#FFE066', 6, 4);
    drawPx(ctx, 7, 5, '#FF6B9D', 2, 2);
  } else if (itemId === 'wood') {
    drawPx(ctx, 2, 6, '#8F5834', 12, 5);
    drawPx(ctx, 4, 7, '#B57449', 8, 3);
    drawPx(ctx, 12, 6, '#E2BE8E', 2, 5);
  } else if (itemId === 'stone') {
    drawPx(ctx, 3, 5, '#737D8C', 10, 7);
    drawPx(ctx, 5, 6, '#A3AEBC', 6, 4);
  } else if (itemId === 'magic_crystal') {
    drawPx(ctx, 6, 2, '#C77DFF', 4, 11);
    drawPx(ctx, 4, 5, '#9D4EDD', 8, 6);
    drawPx(ctx, 7, 4, '#F3D9FA', 2, 5);
  }

  itemCache.set(itemId, canvas);
  return canvas;
}
