// The ground of the isometric view: flat diamonds painted pixel by pixel into one canvas per
// 16x16 tiles, repainted only when that patch changes (terrain, streets worn in, fields sown and
// growing, the season). Streets are where feet have worn the grass, as in the prototype.

import { CanvasSource, Container, Sprite, Texture } from 'pixi.js';
import { B, F, T, type Colony } from '../../sim/types';
import { HH, HW, canvas, hash, type Art, type Pic } from './art';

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
  /** the ground tiles (manifest kind 'ground'); without them the ground is painted flat */
  art: Art | null = null;
  /** tiles worn into streets */
  road = new Uint8Array(0);

  setColony(c: Colony): void {
    this.c = c;
    for (const ch of this.chunks) { const t = ch.spr.texture; ch.spr.destroy(); t.destroy(true); }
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
    for (let i = 0; i < W * H; i++) if (c.ter[i] === T.PATH && !covered[i]) m[i] = 1;
    // a path that steps only corner to corner gets the tile between, so it reads as a path and not a row of beads
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!m[i]) continue;
      const dry = (j: number): boolean => !covered[j] && c.ter[j] !== T.SHALLOW && c.ter[j] !== T.DEEP;
      for (const s of [1, -1]) if (m[i + W + s] && !m[i + W] && !m[i + s]) { if (dry(i + W)) m[i + W] = 1; else if (dry(i + s)) m[i + s] = 1; }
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

  /** dev: treat a lone diagonal step as the corner's majority terrain (?smooth=1) */
  smooth = new URLSearchParams(location.search).get('smooth') === '1';

  /** A vertex with three corners of one terrain and one of another, where that one is a step in a diagonal edge
   * (two of its sides, not opposite, touch the majority terrain): draw it as the majority. */
  private smoothCorner(cl: string[], idx: number[], covered: Uint8Array): void {
    const c = this.c;
    for (let k = 0; k < 4; k++) {
      const other = cl.filter((q, j) => j !== k);
      if (other[0] === cl[k] || other.some((q) => q !== other[0])) continue;
      const maj = other[0];
      const i = idx[k];
      const x = i % c.w, y = (i - x) / c.w;
      const is = (xx: number, yy: number): boolean => xx >= 0 && yy >= 0 && xx < c.w && yy < c.h && this.cls(yy * c.w + xx, covered) === maj;
      const n = is(x, y - 1), sth = is(x, y + 1), w = is(x - 1, y), e = is(x + 1, y);
      if ((n || sth) && (w || e)) cl[k] = maj;
      return;
    }
  }

  /** What kind of ground a tile is, for the corner tiles. */
  private cls(i: number, covered: Uint8Array): string {
    const c = this.c;
    const st = c.st[i];
    const t = c.ter[i];
    if (t === T.DEEP) return 'D';
    if (t === T.SHALLOW) return 'S';
    if (covered[i]) return 'R';
    if (this.road[i]) return st === B.PAVING ? 'P' : 'R';
    if (st === B.TILLED || st === B.GARDEN) return 'L';
    if (t === T.SAND) return 'A';
    if (t === T.ROCK) return 'K';
    if (t === T.MARSH) return 'M';
    if (t === T.STONE) return 'P';
    if (t === T.PATH) return 'R';
    return 'G';
  }

  /** Lay the ground art: one corner tile centred on every grid vertex (a dual grid), picked from its four tiles. */
  private tiles(ch: Chunk, covered: Uint8Array, d: Uint8ClampedArray, season: number): void {
    const c = this.c;
    const art = this.art!;
    const W = c.w;
    const at = (x: number, y: number): number => Math.min(c.h - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x));
    const cl: string[] = ['', '', '', ''];
    const blit = (p: Pic, left: number, top: number): void => {
      for (let yy = 0; yy < p.h; yy++) {
        const ty = top + yy;
        if (ty < 0 || ty >= CHT) continue;
        for (let xx = 0; xx < p.w; xx++) {
          const tx = left + xx;
          if (tx < 0 || tx >= CW) continue;
          const so = ((p.fy + yy) * p.pw + p.fx + xx) * 4;
          if (!p.px[so + 3]) continue;
          const o = (ty * CW + tx) * 4;
          // (nothing past the edge of the land)
          const u = (tx + 0.5 - CS * HW) / HW, v = (ty + 0.5) / HH;
          const X = ch.cx + (u + v) / 2, Y = ch.cy + (v - u) / 2;
          if (X < 0 || Y < 0 || X >= c.w || Y >= c.h) continue;
          d[o] = p.px[so]; d[o + 1] = p.px[so + 1]; d[o + 2] = p.px[so + 2]; d[o + 3] = 255;
        }
      }
    };
    for (let vy = ch.cy; vy <= ch.cy + CS; vy++) for (let vx = ch.cx; vx <= ch.cx + CS; vx++) {
      if (vx > c.w || vy > c.h) continue;
      cl[0] = this.cls(at(vx - 1, vy - 1), covered);
      cl[1] = this.cls(at(vx, vy - 1), covered);
      cl[2] = this.cls(at(vx - 1, vy), covered);
      cl[3] = this.cls(at(vx, vy), covered);
      if (this.smooth) this.smoothCorner(cl, [at(vx - 1, vy - 1), at(vx, vy - 1), at(vx - 1, vy), at(vx, vy)], covered);
      const [set, mask] = cornerTile(cl);
      let p = art.key('ground', `${set}:${mask}`);
      // now and then a meadow corner with flowers or clover
      if (set === 'grass-shallow' && mask === 15) { const h = hash(vx * 977 + vy, 41); if (h < 0.05) p = art.key('ground', 'base:grass', Math.floor(h * 60)) ?? p; }
      if (!p) continue;
      const sx = (vx - vy - ch.cx + ch.cy) * HW + CS * HW;
      const sy = (vx + vy - ch.cx - ch.cy) * HH;
      blit(p, sx - (p.w >> 1), sy - (p.h >> 1));
    }
    if (season === 1) return;
    // the art is summer's: other seasons shift the greens (snow over them in winter)
    for (let o = 0; o < d.length; o += 4) {
      const r = d[o], g = d[o + 1], b = d[o + 2];
      if (!d[o + 3]) continue;
      const green = g > r + 8 && g > b - 4;
      const water = b > r + 30 && b > g - 10;
      if (season === 3) {
        if (water) { d[o] = (r + 210) >> 1; d[o + 1] = (g + 230) >> 1; d[o + 2] = (b + 238) >> 1; }
        else { d[o] = (r + 3 * 232) >> 2; d[o + 1] = (g + 3 * 238) >> 2; d[o + 2] = (b + 3 * 240) >> 2; }
      } else if (green && season === 2) { d[o] = Math.min(255, r + 38); d[o + 1] = g - 6; d[o + 2] = Math.max(0, b - 30); }
      else if (green && season === 0) { d[o + 1] = Math.min(255, g + 6); }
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
        // (the corners of the patch's box belong to its neighbours: painting them here would cover their art)
        if (x < ch.cx || y < ch.cy || x >= ch.cx + CS || y >= ch.cy + CS) continue;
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
    if (this.art) this.tiles(ch, covered, d, season);
    const dot = (x: number, y: number, col: number): void => {
      if (x < 0 || y < 0 || x >= CW || y >= CHT) return;
      const o = (y * CW + x) * 4;
      if (!d[o + 3]) return;
      d[o] = col >> 16;
      d[o + 1] = (col >> 8) & 255;
      d[o + 2] = col & 255;
    };
    // the ground darkens at the foot of a building's two front walls
    if (this.art) for (let py = 0; py < CHT; py++) for (let px = 0; px < CW; px++) {
      const o = (py * CW + px) * 4;
      if (!d[o + 3]) continue;
      const u = (px + 0.5 - CS * HW) / HW, v = (py + 0.5) / HH;
      const X = ch.cx + (u + v) / 2, Y = ch.cy + (v - u) / 2;
      const x = Math.floor(X), y = Math.floor(Y);
      if (x < 0 || y < 0 || x >= c.w || y >= c.h || covered[y * W + x]) continue;
      const fx = X - x, fy = Y - y;
      // (tapered at the back corners, so no streak sticks out past the wall)
      const west = x > 0 && covered[y * W + x - 1] && fx < 0.4 && (y === 0 || covered[(y - 1) * W + x - 1] || fy > fx * 2.2);
      const north = y > 0 && covered[(y - 1) * W + x] && fy < 0.26 && (x === 0 || covered[(y - 1) * W + x - 1] || fx > fy * 3);
      const k = west ? 0.82 : north ? 0.88 : (x > 0 && y > 0 && covered[(y - 1) * W + x - 1] && !covered[y * W + x - 1] && !covered[(y - 1) * W + x] && fx < 0.4 && fy < 0.26) ? 0.88 : 1;
      if (k < 1) { d[o] *= k; d[o + 1] *= k; d[o + 2] *= k + (1 - k) * 0.3; }
    }
    // the land's edge goes to dark, pixel by pixel
    const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    if (ch.cx === 0 || ch.cy === 0 || ch.cx + CS >= c.w || ch.cy + CS >= c.h) for (let py = 0; py < CHT; py++) for (let px = 0; px < CW; px++) {
      const o = (py * CW + px) * 4;
      if (!d[o + 3]) continue;
      const u = (px + 0.5 - CS * HW) / HW, v = (py + 0.5) / HH;
      const X = ch.cx + (u + v) / 2, Y = ch.cy + (v - u) / 2;
      const e = Math.min(X, Y, c.w - X, c.h - Y);
      if (e < 3.2 && (B4[((py + ch.cy * 12) % 4) * 4 + (px % 4)] + 0.5) / 16 > e / 3) { d[o] = 0x24; d[o + 1] = 0x3b; d[o + 2] = 0x3a; }
    }
    // light on the deep water
    if (this.art) for (let y = ch.cy; y < Math.min(c.h, ch.cy + CS); y++) for (let x = ch.cx; x < Math.min(c.w, ch.cx + CS); x++) {
      const i = y * W + x;
      if (c.ter[i] !== T.DEEP || hash(i, 36) > 0.16) continue;
      const cx = (x - y - ch.cx + ch.cy) * HW + CS * HW - 4 + Math.floor(hash(i, 37) * 6);
      const cy = (x + y + 1 - ch.cx - ch.cy) * HH - 1 + Math.floor(hash(i, 38) * 3);
      const n = 3 + Math.floor(hash(i, 39) * 4);
      for (let k = 0; k < n; k++) dot(cx + k, cy, season === 3 ? 0xd8e8f0 : 0x5a9ac8);
    }
    // a few pebbles in the streets
    if (this.art) for (let y = ch.cy; y < Math.min(c.h, ch.cy + CS); y++) for (let x = ch.cx; x < Math.min(c.w, ch.cx + CS); x++) {
      const i = y * W + x;
      if (!road[i] || covered[i] || hash(i, 31) > 0.3) continue;
      const cx = (x - y - ch.cx + ch.cy) * HW + CS * HW - 5 + Math.floor(hash(i, 32) * 10);
      const cy = (x + y + 1 - ch.cx - ch.cy) * HH - 2 + Math.floor(hash(i, 33) * 4);
      dot(cx, cy, season === 3 ? 0xc9ccd0 : 0xb7a582); dot(cx + 1, cy, season === 3 ? 0xd6d9dc : 0xb7a582);
      if (hash(i, 34) < 0.5) { dot(cx + 5, cy + 2, season === 3 ? 0xc9ccd0 : 0xc2b18c); dot(cx + 6, cy + 2, season === 3 ? 0xc9ccd0 : 0xc2b18c); }
    }
    // small things painted onto the ground: crops, flowers, herbs, reeds, mushrooms, tufts
    for (let y = ch.cy; y < Math.min(c.h, ch.cy + CS); y++) for (let x = ch.cx; x < Math.min(c.w, ch.cx + CS); x++) {
      const i = y * W + x;
      if (covered[i] || road[i]) continue;
      const cx = (x - y - ch.cx + ch.cy) * HW + CS * HW;
      const cy = (x + y + 1 - ch.cx - ch.cy) * HH;
      const f = c.feat[i];
      const st = c.st[i];
      if (st === B.TILLED && c.crop[i] > 0 && !this.art?.has('prop', 'crop:sprout')) {
        const ripe = c.crop[i] > 180;
        const hgt = 1 + Math.floor((c.crop[i] / 255) * 4);
        for (const [ox, oy] of [[-6, 0], [-2, -2], [2, 1], [6, -1], [0, 3]] as const) for (let k = 0; k < hgt; k++) dot(cx + ox, cy + oy - k, ripe ? (k === hgt - 1 ? 0xf3d57a : 0xe9c45a) : k === hgt - 1 ? 0x6fb35a : 0x4f9a52);
      } else if (f === F.FLOWERS || (f === F.NONE && !this.art && t0(c, i) && hash(i, 5) < 0.08)) {
        const col = [0x9a7fb0, 0xe9c45a, 0xf0f0e0, 0xd86a6a][Math.floor(hash(i, 8) * 4)];
        for (let k = 0; k < (f === F.FLOWERS ? 4 : 1); k++) dot(cx - 5 + Math.floor(hash(i, 10 + k) * 10), cy - 2 + Math.floor(hash(i, 20 + k) * 5), season === 3 ? 0xffffff : col);
      } else if (this.art?.ready && (f === F.HERB || f === F.MUSHROOM || f === F.REEDS)) { /* (these stand as pictures) */ }
      else if (f === F.HERB) { dot(cx - 1, cy, 0x3f8a50); dot(cx, cy - 1, 0x3f8a50); dot(cx + 1, cy, 0x5fae64); dot(cx, cy - 2, 0xd8e070); }
      else if (f === F.REEDS) { for (const ox of [-3, -1, 1, 3]) for (let k = 0; k < 4; k++) dot(cx + ox, cy + 1 - k, k > 2 ? 0x8a6a3a : 0x5f8a4a); }
      else if (f === F.MUSHROOM) { dot(cx - 1, cy, 0xebe3cc); dot(cx - 1, cy - 1, 0xb5463c); dot(cx, cy - 1, 0xb5463c); dot(cx + 2, cy + 1, 0xebe3cc); dot(cx + 2, cy, 0xc95a45); }
      else if (f === F.NONE && !this.art && t0(c, i) && hash(i, 9) < 0.12) { dot(cx - 3 + Math.floor(hash(i, 6) * 6), cy, 0x518960); dot(cx - 3 + Math.floor(hash(i, 6) * 6), cy - 1, 0x518960); }
    }
    ch.g.putImageData(im, 0, 0);
  }
}

/** Ground classes, low to high: deep, shallow, sand, grass, then the things laid on grass. */
const RANK: Record<string, number> = { D: 0, S: 1, A: 2, G: 3, R: 4, P: 4, L: 4, M: 4, K: 4 };
const OVER: Record<string, string> = { R: 'grass-street', P: 'grass-paving', L: 'grass-soil', M: 'grass-marsh', K: 'grass-rock' };
/** Which overlay wins where two meet at a corner (the other is drawn as it). */
const OVER_ORDER = 'PRLKM';

/** A corner tile for a grid vertex whose four tiles are of these classes (NW, NE, SW, SE): set name and mask. */
export function cornerTile(cl: string[]): [string, number] {
  const k = cl.slice();
  const low = k.some((q) => RANK[q] < 3);
  const ov = k.filter((q) => RANK[q] === 4);
  if (ov.length) {
    if (low) for (let i = 0; i < 4; i++) { if (RANK[k[i]] === 4) k[i] = 'G'; }
    else {
      // the overlay most corners have (ties to the one first in OVER_ORDER); the others are drawn as it
      let best = ov[0];
      let bn = 0;
      for (const o of OVER_ORDER) { const n = ov.filter((q) => q === o).length; if (n > bn) { bn = n; best = o; } }
      for (let i = 0; i < 4; i++) if (RANK[k[i]] === 4) k[i] = best;
    }
  }
  const top = k.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));
  const rest = k.filter((q) => q !== top);
  if (!rest.length) {
    if (top === 'G') return ['grass-shallow', 15];
    if (top === 'S') return ['grass-shallow', 0];
    if (top === 'D') return ['deep-shallow', 15];
    if (top === 'A') return ['sand-shallow', 15];
    return [OVER[top], 0];
  }
  const second = rest.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));
  const bits = (f: (q: string) => boolean): number => (f(k[0]) ? 8 : 0) | (f(k[1]) ? 4 : 0) | (f(k[2]) ? 2 : 0) | (f(k[3]) ? 1 : 0);
  if (RANK[top] === 4) return [OVER[top], bits((q) => q !== top)];
  if (top === 'G') return [second === 'A' ? 'grass-sand' : 'grass-shallow', bits((q) => q === 'G')];
  if (top === 'A') return ['sand-shallow', bits((q) => q === 'A')];
  return ['deep-shallow', bits((q) => q === 'D')];
}

const t0 = (c: Colony, i: number): boolean => c.ter[i] === T.GRASS && !c.st[i];
