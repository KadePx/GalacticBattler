// Scenes the isometric view has no art for yet: their ground (trodden earth, sand, the tilt's cloth)
// is drawn with the classic view's vector code and laid flat, and their upright parts (tents, fires,
// banners, posts, pavilions, ladders, the ram, the riders) are listed for the view to stand up as
// pixel placeholders. Copied from map.ts so the classic view stays untouched.

import type { Graphics } from 'pixi.js';
import type { Colony } from '../../sim/types';
import { TS } from '../tiles';

type Siege = NonNullable<Colony['siege']>;
type Tourney = NonNullable<NonNullable<Colony['nb']>['tn']>;

/** The camp's trodden ground (its tents, fires and gear stand up: see campParts). */
export function drawCamp(g: Graphics, sg: Siege): void {
  g.clear();
    const cx = (sg.x + 0.5) * TS;
    const cy = (sg.y + 0.5) * TS;
    // trodden ground under the camp
    g.ellipse(cx, cy, TS * 4.6, TS * 3.4).fill({ color: 0x5a4a32, alpha: 0.35 });
    const rnd = (n: number): number => { const v = Math.sin(sg.band * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
}

/** Something upright in a scene, in tile coordinates (tile centres at +0.5), drawn standing by the view. */
export interface Part { k: 'tent' | 'fire' | 'banner' | 'ladder' | 'ram' | 'pavilion' | 'post'; X: number; Y: number; hue: number; n: number }

/** The upright parts of a besieging host's camp: tents in a rough ring, two cook fires, the banner, ladders, the ram. */
export function campParts(sg: Siege): Part[] {
  const out: Part[] = [];
  const cx = sg.x + 0.5;
  const cy = sg.y + 0.5;
  const rnd = (n: number): number => { const v = Math.sin(sg.band * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
  for (let n = 0; n < 6; n++) {
    const a = (n / 6) * Math.PI * 2 + rnd(n) * 0.5;
    out.push({ k: 'tent', X: cx + Math.cos(a) * (2.6 + rnd(n + 10) * 0.8), Y: cy + Math.sin(a) * (1.9 + rnd(n + 20) * 0.6), hue: [0x8a6a4a, 0x7a5a3a, 0x9a7a52, 0x6a5038][n % 4], n });
  }
  out.push({ k: 'fire', X: cx - 0.9, Y: cy + 0.2, hue: 0, n: 0 }, { k: 'fire', X: cx + 1, Y: cy - 0.3, hue: 0, n: 1 });
  out.push({ k: 'banner', X: cx + 0.1, Y: cy + 0.1, hue: 0xa8323a, n: 2 });
  for (let n = 0; n < Math.min(4, sg.ladders); n++) out.push({ k: 'ladder', X: cx - 2.2 + n * 0.3, Y: cy + 1.2, hue: 0, n });
  if (sg.ram) out.push({ k: 'ram', X: cx + 1.7, Y: cy + 1.4, hue: 0, n: 0 });
  return out;
}

const HUES = [0xa8323a, 0x2f6fa8, 0x2f7a4a, 0xd4a030, 0x6a2a8a, 0xe9dcc0, 0xd4692a, 0x24808a];

export function drawLists(g: Graphics, on: Tourney): void {
  g.clear();
    const cx = (on.x + 0.5) * TS;
    const cy = (on.y + 0.5) * TS;
    const at = (a: number, b: number): [number, number] => (on.h ? [cx + a * TS, cy + b * TS] : [cx + b * TS, cy + a * TS]);
    // trodden turf, and sand down each side of the rail
    const [ew, eh] = on.h ? [TS * 7.6, TS * 2.2] : [TS * 2.2, TS * 7.6];
    g.ellipse(cx, cy, ew, eh).fill({ color: 0x6a5a3a, alpha: 0.3 });
    const [sw, sh] = on.h ? [TS * 12.4, TS * 1.9] : [TS * 1.9, TS * 12.4];
    g.roundRect(cx - sw / 2, cy - sh / 2, sw, sh, 8).fill({ color: 0xd9c69a, alpha: 0.55 });
    // the tilt: a rail on posts, hung with cloth in the colours of the day
    const [x0, y0] = at(-5.6, 0);
    const [x1, y1] = at(5.6, 0);
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 5, color: 0x2a1d12, alpha: 0.35 });
    for (let k = 0; k < 14; k++) {
      const [ax, ay] = at(-5.6 + k * 0.8, 0);
      const [bx, by] = at(-5.6 + (k + 1) * 0.8, 0);
      g.moveTo(ax, ay - 3).lineTo(bx, by - 3).stroke({ width: 4.4, color: k % 2 ? 0xf3ead6 : 0xa8323a });
    }
    g.moveTo(x0, y0 - 5.4).lineTo(x1, y1 - 5.4).stroke({ width: 1.6, color: 0x5a3d22 });
}

/** The lists' upright parts: posts along the tilt, pennons at the corners, a pavilion for each town. */
export function listParts(on: Tourney): Part[] {
  const out: Part[] = [];
  const at = (a: number, b: number): [number, number] => (on.h ? [on.x + 0.5 + a, on.y + 0.5 + b] : [on.x + 0.5 + b, on.y + 0.5 + a]);
  for (let k = 0; k <= 7; k++) { const [X, Y] = at(-5.6 + k * 1.6, 0); out.push({ k: 'post', X, Y, hue: 0, n: k }); }
  [[-6.6, -1.6], [6.6, -1.6], [-6.6, 1.6], [6.6, 1.6]].forEach(([a, b], n) => { const [X, Y] = at(a, b); out.push({ k: 'banner', X, Y, hue: HUES[n % HUES.length], n }); });
  const tents = Math.min(5, 1 + on.guests.length);
  for (let n = 0; n < tents; n++) { const [X, Y] = at((n - (tents - 1) / 2) * 2.6, -5); out.push({ k: 'pavilion', X, Y, hue: HUES[(n * 3 + on.day) % HUES.length], n }); }
  return out;
}

/** The two riders of the course being run: where each is (tile coords), which way, and whether unhorsed. */
export function joustRiders(on: Tourney, tf: number): { X: number; Y: number; hue: number; dir: number; down: boolean }[] {
  if (!on.b.length) return [];
  const b = on.b[on.b.length - 1];
  const u = (tf - b[2]) / 3;
  if (u < 0 || u > 1.25) return [];
  const out: { X: number; Y: number; hue: number; dir: number; down: boolean }[] = [];
  for (const [idx, dir, lost] of [[b[0], 1, false], [b[1], -1, true]] as [number, number, boolean][]) {
    const a = dir * (-6 + Math.min(1, u) * 12);
    const off = dir * 0.62;
    const past = dir * a > 0.2;
    if (lost && past) {
      // unhorsed by the rail where the lances met
      const X = on.h ? on.x + 0.5 + dir * 0.9 : on.x + 0.5 + off * 1.7;
      const Y = on.h ? on.y + 0.5 + off * 1.7 : on.y + 0.5 + dir * 0.9;
      out.push({ X, Y, hue: HUES[idx % HUES.length], dir, down: true });
      continue;
    }
    out.push({ X: on.h ? on.x + 0.5 + a : on.x + 0.5 + off, Y: on.h ? on.y + 0.5 + off : on.y + 0.5 + a, hue: HUES[idx % HUES.length], dir, down: false });
  }
  return out;
}

