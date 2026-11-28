// Scenes the isometric view has no art for yet, drawn with the classic view's vector code and laid
// flat on the ground by the view's projection (placeholders): a besieging host's camp, and the
// tournament lists with a course being run. Copied from map.ts so the classic view stays untouched.

import type { Graphics } from 'pixi.js';
import type { Colony } from '../../sim/types';
import { TS } from '../tiles';

type Siege = NonNullable<Colony['siege']>;
type Tourney = NonNullable<NonNullable<Colony['nb']>['tn']>;

export function drawCamp(g: Graphics, sg: Siege): void {
  g.clear();
    const cx = (sg.x + 0.5) * TS;
    const cy = (sg.y + 0.5) * TS;
    // trodden ground under the camp
    g.ellipse(cx, cy, TS * 4.6, TS * 3.4).fill({ color: 0x5a4a32, alpha: 0.35 });
    const rnd = (n: number): number => { const v = Math.sin(sg.band * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
    // tents in a rough ring
    const tents = 6;
    for (let n = 0; n < tents; n++) {
      const a = (n / tents) * Math.PI * 2 + rnd(n) * 0.5;
      const tx = cx + Math.cos(a) * TS * (2.6 + rnd(n + 10) * 0.8);
      const ty = cy + Math.sin(a) * TS * (1.9 + rnd(n + 20) * 0.6);
      const w = TS * (0.9 + rnd(n + 30) * 0.3);
      const hue = [0x8a6a4a, 0x7a5a3a, 0x9a7a52, 0x6a5038][n % 4];
      g.ellipse(tx, ty + w * 0.55, w * 0.95, w * 0.28).fill({ color: 0x0b1220, alpha: 0.25 });
      g.poly([tx - w, ty + w * 0.5, tx, ty - w * 0.75, tx + w, ty + w * 0.5]).fill(hue).stroke({ width: 1.2, color: 0x2a1d12 });
      g.poly([tx - w * 0.25, ty + w * 0.5, tx, ty - w * 0.1, tx + w * 0.25, ty + w * 0.5]).fill(0x2a1d12);
      g.moveTo(tx, ty - w * 0.75).lineTo(tx, ty - w * 1.05).stroke({ width: 1.2, color: 0x2a1d12 });
    }
    // two cook fires: a ring of stones, logs and flame
    for (const [fx, fy] of [[cx - TS * 0.9, cy + TS * 0.2], [cx + TS * 1.0, cy - TS * 0.3]]) {
      for (let n = 0; n < 8; n++) g.circle(fx + Math.cos(n * 0.785) * 6, fy + Math.sin(n * 0.785) * 4.5, 1.8).fill(0x77777e);
      g.rect(fx - 6, fy - 1, 12, 2.4).fill(0x4a2e18);
      g.circle(fx, fy - 2, 9).fill({ color: 0xffa040, alpha: 0.18 });
      g.poly([fx - 4, fy, fx, fy - 9, fx + 4, fy]).fill(0xf0702a);
      g.poly([fx - 2, fy, fx, fy - 5.5, fx + 2, fy]).fill(0xffd25a);
    }
    // the warlord's banner
    g.moveTo(cx + 2, cy + 6).lineTo(cx + 2, cy - TS * 1.6).stroke({ width: 1.6, color: 0x3a2a1a });
    g.poly([cx + 2, cy - TS * 1.6, cx + 16, cy - TS * 1.45, cx + 2, cy - TS * 1.05]).fill(0xa8323a).stroke({ width: 0.8, color: 0x1a0a0a });
    // ladders, as many as they have made
    for (let n = 0; n < Math.min(4, sg.ladders); n++) {
      const lx = cx - TS * 2.2 + n * 7;
      const ly = cy + TS * 1.2;
      g.moveTo(lx, ly).lineTo(lx + 3, ly - TS * 1.4).moveTo(lx + 6, ly).lineTo(lx + 9, ly - TS * 1.4).stroke({ width: 1.3, color: 0x8a6440 });
      for (let k = 1; k < 5; k++) g.moveTo(lx + k * 0.6, ly - k * 6.5).lineTo(lx + 6 + k * 0.6, ly - k * 6.5).stroke({ width: 1, color: 0x8a6440 });
    }
    // the ram: a trunk slung under a hide roof, on wheels
    if (sg.ram) {
      const rx = cx + TS * 1.7;
      const ry = cy + TS * 1.4;
      g.circle(rx - 12, ry + 5, 3.4).circle(rx + 12, ry + 5, 3.4).fill(0x3a2a1a);
      g.roundRect(rx - 20, ry - 2, 40, 5, 2).fill(0x6a4426).stroke({ width: 1, color: 0x2a1d12 });
      g.circle(rx + 20, ry + 0.5, 3).fill(0x2c2f36);
      g.poly([rx - 16, ry - 2, rx - 10, ry - 12, rx + 10, ry - 12, rx + 16, ry - 2]).fill(0x7a5a3a).stroke({ width: 1, color: 0x2a1d12 });
    }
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
    for (let k = 0; k <= 7; k++) { const [px, py] = at(-5.6 + k * 1.6, 0); g.rect(px - 1.2, py - 7, 2.4, 9).fill(0x5a3d22); }
    // pennons at the four corners
    [[-6.6, -1.6], [6.6, -1.6], [-6.6, 1.6], [6.6, 1.6]].forEach(([a, b], n) => {
      const [px, py] = at(a, b);
      g.moveTo(px, py + 4).lineTo(px, py - 22).stroke({ width: 1.4, color: 0x3a2a1a });
      g.poly([px, py - 22, px + 11, py - 19.5, px, py - 16]).fill(HUES[n % HUES.length]).stroke({ width: 0.6, color: 0x1a0a0a });
    });
    // pavilions beyond the crowd on one side: one for the host, one for each town bidden
    const tents = Math.min(5, 1 + on.guests.length);
    for (let n = 0; n < tents; n++) {
      const [tx, ty] = at((n - (tents - 1) / 2) * 2.6, -5);
      const w = TS * 0.95;
      const hue = HUES[(n * 3 + on.day) % HUES.length];
      g.ellipse(tx, ty + w * 0.6, w, w * 0.3).fill({ color: 0x0b1220, alpha: 0.25 });
      g.poly([tx - w * 0.85, ty + w * 0.55, tx - w * 0.85, ty - w * 0.15, tx, ty - w * 1.05, tx + w * 0.85, ty - w * 0.15, tx + w * 0.85, ty + w * 0.55]).fill(0xf3ead6).stroke({ width: 1.1, color: 0x2a1d12 });
      for (let k = -1; k <= 1; k++) g.poly([tx + k * w * 0.56 - w * 0.14, ty + w * 0.55, tx + k * w * 0.56 - w * 0.14, ty - w * 0.15 - (1 - Math.abs(k)) * w * 0.5, tx + k * w * 0.56 + w * 0.14, ty - w * 0.15 - (1 - Math.abs(k)) * w * 0.5, tx + k * w * 0.56 + w * 0.14, ty + w * 0.55]).fill({ color: hue, alpha: 0.9 });
      g.poly([tx - w * 0.2, ty + w * 0.55, tx, ty + w * 0.05, tx + w * 0.2, ty + w * 0.55]).fill(0x2a1d12);
      g.moveTo(tx, ty - w * 1.05).lineTo(tx, ty - w * 1.5).stroke({ width: 1.1, color: 0x2a1d12 });
      g.poly([tx, ty - w * 1.5, tx + 8, ty - w * 1.38, tx, ty - w * 1.26]).fill(hue);
    }
}

export function drawJoust(j: Graphics, on: Tourney, tf: number, time: number): void {
  j.clear();
    if (!on || !on.b.length) return;
    const b = on.b[on.b.length - 1];
    const u = (tf - b[2]) / 3;
    if (u < 0 || u > 1.25) return;
    const cx = (on.x + 0.5) * TS;
    const cy = (on.y + 0.5) * TS;
    const rider = (idx: number, dir: number, lost: boolean): void => {
      // down their own side of the rail, from one end to the other
      const a = dir * (-6 + Math.min(1, u) * 12);
      const off = dir * 0.62;
      const past = dir * a > 0.2;
      const x = on.h ? cx + a * TS : cx + off * TS;
      const y = on.h ? cy + off * TS : cy + a * TS;
      const hue = HUES[idx % HUES.length];
      const fx = on.h ? dir : 0;
      const fy = on.h ? 0 : dir;
      const gallop = Math.sin(time * 0.03 + idx) * 1.6;
      const q = 1.7;
      const gy2 = gallop * 0.5;
      j.ellipse(x, y + 8 * q, 12 * q, 3.2 * q).fill({ color: 0x0b1220, alpha: 0.25 });
      // legs, the horse under its caparison, neck and head forward
      const [lw, lh] = on.h ? [11 * q, 6 * q] : [6 * q, 11 * q];
      for (const s2 of [-0.6, 0.6]) j.rect(x + (on.h ? s2 * lw : -lw * 0.5) - 1.4, y + (on.h ? lh * 0.5 : s2 * lh) + gy2, 2.8, 5 * q + (s2 > 0 ? gallop : -gallop)).fill(0x3a2a1a);
      j.ellipse(x, y + gy2, lw, lh).fill(hue).stroke({ width: 1.2, color: 0x1a0a0a });
      j.ellipse(x - fx * 3 * q, y - fy * 3 * q + gy2, lw * 0.5, lh * 0.5).fill({ color: 0xf3ead6, alpha: 0.5 });
      j.circle(x + fx * 12 * q, y + fy * 12 * q - 2 * q + gy2, 3.8 * q).fill(0x6a4a30).stroke({ width: 1, color: 0x1a0a0a });
      j.circle(x + fx * 15 * q, y + fy * 15 * q - 1.4 * q + gy2, 2.4 * q).fill(0x5a3d26).stroke({ width: 0.8, color: 0x1a0a0a });
      if (lost && past) {
        // unhorsed: left lying by the rail where the lances met, the horse running on
        const lx = on.h ? cx + dir * 0.9 * TS : cx + off * TS * 1.7;
        const ly = on.h ? cy + off * TS * 1.7 : cy + dir * 0.9 * TS;
        j.ellipse(lx, ly, 7.5 * q, 3.6 * q).fill(0xaab2bd).stroke({ width: 1, color: 0x3a3f48 });
        j.circle(lx + 6.5 * q, ly - 0.5, 3 * q).fill(0x8a929d).stroke({ width: 0.8, color: 0x3a3f48 });
        j.moveTo(lx - 9 * q, ly + 3 * q).lineTo(lx - 2 * q, ly + 5 * q).stroke({ width: 1.6, color: 0xe9dcc0, cap: 'round' });
        return;
      }
      // the rider: body, helm and plume, a shield, the lance couched across the rail
      const ry = y - 6 * q + gy2;
      j.ellipse(x - fx * 1 * q, ry + 3 * q, 3.6 * q, 4 * q).fill(0x8a929d).stroke({ width: 0.9, color: 0x3a3f48 });
      j.circle(x, ry - 1.5 * q, 3.4 * q).fill(0xaab2bd).stroke({ width: 0.9, color: 0x3a3f48 });
      j.rect(x - 2.2 * q + fx * 1.2 * q, ry - 2 * q, 4.4 * q, 0.9 * q).fill(0x1d2026);
      j.poly([x - fx * 2 * q, ry - 4 * q, x - fx * 8 * q, ry - 8.5 * q, x - fx * 3 * q, ry - 2.5 * q]).fill(hue);
      j.circle(x + fx * 3 * q - (on.h ? 0 : off * 3 * q), ry + 3 * q - (on.h ? off * 3 * q : 0), 2.8 * q).fill(hue).stroke({ width: 0.9, color: 0x1a0a0a });
      j.moveTo(x - fx * 5 * q, ry + 2 * q - fy * 5 * q).lineTo(x + fx * 22 * q - (on.h ? 0 : off * 12 * q), ry + 2 * q + fy * 22 * q - (on.h ? off * 12 * q : 0)).stroke({ width: 2, color: 0xe9dcc0, cap: 'round' });
    };
    rider(b[0], 1, false);
    rider(b[1], -1, true);
    // splinters where they met
    if (u > 0.45 && u < 0.7) {
      for (let k = 0; k < 6; k++) {
        const an = k * 1.05 + b[2];
        const d = (u - 0.45) * 60;
        j.moveTo(cx + Math.cos(an) * d * 0.5, cy - 6 + Math.sin(an) * d * 0.5).lineTo(cx + Math.cos(an) * d, cy - 6 + Math.sin(an) * d).stroke({ width: 1.2, color: 0xe9dcc0 });
      }
    }
}
