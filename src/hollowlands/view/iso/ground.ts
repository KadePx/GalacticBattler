// The ground of the isometric view: flat diamonds painted pixel by pixel into one canvas per
// 16x16 tiles, repainted only when that patch changes (terrain, streets worn in, fields sown and
// growing, the season). Streets are where feet have worn the grass, as in the prototype.

import { CanvasSource, Container, Sprite, Texture } from 'pixi.js';
import { B, F, T, type Colony } from '../../sim/types';
import { HH, HW, canvas, hash } from './art';

const CS = 16;
const CW = CS * 2 * HW;
const CHT = CS * 2 * HH;

interface Chunk { cx: number; cy: number; cv: HTMLCanvasElement; g: CanvasRenderingContext2D; spr: Sprite; sig: number }

//                     spring    summer    autumn    winter
const GRASS = [[0x86bd8e, 0x80b78a, 0x8cc095], [0x80b48d, 0x7ab689, 0x84b891], [0xa9ad7a, 0xa2a774, 0xb0b282], [0xdde4e4, 0xd6dfe0, 0xe5ebeb]];
const ROAD = [0xe4e1c4, 0xdcd9bb];

export class Ground {
  layer = new Container();
  private chunks: Chunk[] = [];
  private c!: Colony;
  /** tiles worn into streets */
  road = new Uint8Array(0);

  setColony(c: Colony): void {
    this.c = c;
    for (const ch of this.chunks) { ch.spr.destroy(); ch.spr.texture.destroy(true); }
    this.chunks = [];
    this.layer.removeChildren();
    for (let cy = 0; cy < c.h; cy += CS) for (let cx = 0; cx < c.w; cx += CS) {
      const [cv, g] = canvas(CW, CHT);
      const spr = new Sprite(new Texture({ source: new CanvasSource({ resource: cv, scaleMode: 'nearest' }) }));
      spr.position.set((cx - cy) * HW - CS * HW, (cx + cy) * HH);
      this.layer.addChild(spr);
      this.chunks.push({ cx, cy, cv, g, spr, sig: -1 });
    }
    this.road = new Uint8Array(c.w * c.h);
  }

  /** Streets: tiles worn by feet or paved, smoothed so they read as lanes, never under a building. */
  private roads(covered: Uint8Array): void {
    const c = this.c;
    const W = c.w, H = c.h;
    let m = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) m[i] = !covered[i] && (c.wear[i] > 150 || c.st[i] === B.PAVING || c.ter[i] === T.PATH) && c.ter[i] !== T.SHALLOW && c.ter[i] !== T.DEEP ? 1 : 0;
    for (let pass = 0; pass < 2; pass++) {
      const n = new Uint8Array(W * H);
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (covered[i]) continue;
        let k = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) k += m[i + dy * W + dx];
        const line = (m[i - 1] && m[i + 1]) || (m[i - W] && m[i + W]);
        n[i] = k >= 5 || (m[i] && line && k >= 3) ? 1 : 0;
      }
      m = n;
    }
    this.road = m;
  }

  /** Repaint the patches that changed. `season` 0..3. Returns how many were repainted. */
  refresh(covered: Uint8Array, season: number, force: boolean): number {
    const c = this.c;
    this.roads(covered);
    let n = 0;
    for (const ch of this.chunks) {
      let s = 2166136261 ^ season;
      for (let y = Math.max(0, ch.cy - 1); y < Math.min(c.h, ch.cy + CS + 1); y++) {
        for (let x = Math.max(0, ch.cx - 1); x < Math.min(c.w, ch.cx + CS + 1); x++) {
          const i = y * c.w + x;
          const st = c.st[i];
          const ground = st === B.TILLED || st === B.PAVING || st === B.GARDEN ? st : 0;
          const f = c.feat[i];
          const small = f === F.FLOWERS || f === F.HERB || f === F.REEDS || f === F.MUSHROOM ? f : 0;
          s = Math.imul(s ^ (c.ter[i] | (ground << 4) | (covered[i] << 12) | (this.road[i] << 13) | (small << 14) | ((c.crop[i] >> 5) << 18)), 16777619);
        }
      }
      if (!force && s === ch.sig) continue;
      ch.sig = s;
      this.paint(ch, covered, season);
      ch.spr.texture.source.update();
      n++;
    }
    return n;
  }

  /** Which chunks are on screen (world pixel bounds). */
  cull(x0: number, y0: number, x1: number, y1: number): void {
    for (const ch of this.chunks) {
      const sx = ch.spr.x;
      const sy = ch.spr.y;
      ch.spr.visible = sx + CW > x0 && sx < x1 && sy + CHT > y0 && sy < y1;
    }
  }

  private paint(ch: Chunk, covered: Uint8Array, season: number): void {
    const c = this.c;
    const W = c.w;
    const im = ch.g.createImageData(CW, CHT);
    const d = im.data;
    const road = this.road;
    const grass = GRASS[season] ?? GRASS[1];
    const wet = (t: number): boolean => t === T.SHALLOW || t === T.DEEP;
    const terAt = (x: number, y: number): number => (x < 0 || y < 0 || x >= c.w || y >= c.h ? -1 : c.ter[y * W + x]);
    const roadAt = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < c.w && y < c.h && road[y * W + x] === 1;
    for (let py = 0; py < CHT; py++) {
      const v = (py + 0.5) / HH;
      for (let px = 0; px < CW; px++) {
        const u = (px + 0.5 - CS * HW) / HW;
        const X = ch.cx + (u + v) / 2;
        const Y = ch.cy + (v - u) / 2;
        const x = Math.floor(X);
        const y = Math.floor(Y);
        if (x < 0 || y < 0 || x >= c.w || y >= c.h) continue;
        const fx = X - x;
        const fy = Y - y;
        const i = y * W + x;
        const t = c.ter[i];
        const st = c.st[i];
        let col: number;
        if (covered[i]) col = 0xb79f7a;
        else if (road[i]) {
          col = ROAD[hash(i, 4) < 0.5 ? 0 : 1];
          // a darker kerb where the street meets the grass, and a few cobbles
          if ((fy < 0.09 && !roadAt(x, y - 1)) || (fx < 0.09 && !roadAt(x - 1, y))) col = 0xb9ad8f;
          else if (hash(i, 6) < 0.35 && Math.abs(fx - 0.3 - hash(i, 7) * 0.4) < 0.12 && Math.abs(fy - 0.5) < 0.05) col = 0xcfcaa9;
          if (st === B.PAVING && ((fx * 3) % 1 < 0.08 || (fy * 3) % 1 < 0.08)) col = 0xbdb595;
        } else if (st === B.TILLED || st === B.GARDEN) {
          const furrow = (fx * 4) % 1 < 0.25;
          col = st === B.GARDEN ? (furrow ? 0x6f8a52 : 0x7d9a5c) : furrow ? 0x9d6f52 : 0xa9795a;
        } else if (t === T.SHALLOW) col = season === 3 ? 0xa8d0dc : 0x6fb3c4;
        else if (t === T.DEEP) col = season === 3 ? 0x7fb2c6 : 0x4c93ad;
        else if (t === T.ROCK) col = hash(i, 4) < 0.5 ? 0x9e919a : 0x958790;
        else if (t === T.SAND) col = 0xe0d3a4;
        else if (t === T.MARSH) col = season === 3 ? 0xc4d0cc : 0x6fa07a;
        else if (t === T.STONE) col = 0xaaa39a;
        else if (t === T.DIRT) col = season === 3 ? 0xd2d0c8 : 0xa8b07e;
        else col = grass[Math.floor(hash(i, 2) * 3)];
        if (wet(t)) {
          // foam where the water meets the land
          if ((fy < 0.1 && terAt(x, y - 1) >= 0 && !wet(terAt(x, y - 1))) || (fx < 0.1 && terAt(x - 1, y) >= 0 && !wet(terAt(x - 1, y)))) col = 0xd8eef2;
          else if (hash(i, 5) < 0.18 && Math.abs(fy - 0.5) < 0.04 && Math.abs(fx - 0.4) < 0.18) col = 0xc8e8ee;
        } else if ((fy > 0.9 && wet(terAt(x, y + 1))) || (fx > 0.9 && wet(terAt(x + 1, y)))) col = 0x8f9c78;
        const o = (py * CW + px) * 4;
        d[o] = col >> 16;
        d[o + 1] = (col >> 8) & 255;
        d[o + 2] = col & 255;
        d[o + 3] = 255;
      }
    }
    const dot = (x: number, y: number, col: number): void => {
      if (x < 0 || y < 0 || x >= CW || y >= CHT) return;
      const o = (y * CW + x) * 4;
      if (!d[o + 3]) return;
      d[o] = col >> 16;
      d[o + 1] = (col >> 8) & 255;
      d[o + 2] = col & 255;
    };
    // small things painted onto the ground: crops, flowers, herbs, reeds, mushrooms, tufts
    for (let y = ch.cy; y < Math.min(c.h, ch.cy + CS); y++) for (let x = ch.cx; x < Math.min(c.w, ch.cx + CS); x++) {
      const i = y * W + x;
      if (covered[i] || road[i]) continue;
      const cx = (x - y - ch.cx + ch.cy) * HW + CS * HW;
      const cy = (x + y + 1 - ch.cx - ch.cy) * HH;
      const f = c.feat[i];
      const st = c.st[i];
      if (st === B.TILLED && c.crop[i] > 0) {
        const ripe = c.crop[i] > 180;
        const hgt = 1 + Math.floor((c.crop[i] / 255) * 4);
        for (const [ox, oy] of [[-6, 0], [-2, -2], [2, 1], [6, -1], [0, 3]] as const) for (let k = 0; k < hgt; k++) dot(cx + ox, cy + oy - k, ripe ? (k === hgt - 1 ? 0xf3d57a : 0xe9c45a) : k === hgt - 1 ? 0x6fb35a : 0x4f9a52);
      } else if (f === F.FLOWERS || (f === F.NONE && t0(c, i) && hash(i, 5) < 0.08)) {
        const col = [0x9a7fb0, 0xe9c45a, 0xf0f0e0, 0xd86a6a][Math.floor(hash(i, 8) * 4)];
        for (let k = 0; k < (f === F.FLOWERS ? 4 : 1); k++) dot(cx - 5 + Math.floor(hash(i, 10 + k) * 10), cy - 2 + Math.floor(hash(i, 20 + k) * 5), season === 3 ? 0xffffff : col);
      } else if (f === F.HERB) { dot(cx - 1, cy, 0x3f8a50); dot(cx, cy - 1, 0x3f8a50); dot(cx + 1, cy, 0x5fae64); dot(cx, cy - 2, 0xd8e070); }
      else if (f === F.REEDS) { for (const ox of [-3, -1, 1, 3]) for (let k = 0; k < 4; k++) dot(cx + ox, cy + 1 - k, k > 2 ? 0x8a6a3a : 0x5f8a4a); }
      else if (f === F.MUSHROOM) { dot(cx - 1, cy, 0xebe3cc); dot(cx - 1, cy - 1, 0xb5463c); dot(cx, cy - 1, 0xb5463c); dot(cx + 2, cy + 1, 0xebe3cc); dot(cx + 2, cy, 0xc95a45); }
      else if (f === F.NONE && t0(c, i) && hash(i, 9) < 0.12) { dot(cx - 3 + Math.floor(hash(i, 6) * 6), cy, 0x518960); dot(cx - 3 + Math.floor(hash(i, 6) * 6), cy - 1, 0x518960); }
    }
    ch.g.putImageData(im, 0, 0);
  }
}

const t0 = (c: Colony, i: number): boolean => c.ter[i] === T.GRASS && !c.st[i];
