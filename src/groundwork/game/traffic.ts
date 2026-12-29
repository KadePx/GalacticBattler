// What is on its way. Every cart and every boat is a load the world knows of, and every crew is where it is at work.
// What goes by rail is in the wagons of the trains.
import type { Herd } from '../gfx/props';
import type { Picture } from '../gfx/render';
import { copies } from '../gfx/shapes';
import { along, clamp, H, ss, W, wx, wz } from '../paper';
import type { Line } from '../types';
import type { More } from './early';
import { pad } from './furnish';
import { TINT } from './icons';
import { sail } from './lay';
import type { Stage } from './stage';
import { Trains } from './trains';
import { IDS, type Load, type World } from './world';

const COATS = ['#d9533f', '#e9b949', '#2f8f88', '#f3e6d2', '#8a4a6b', '#5c8f4f'], CARTS = 420, BOATS = 160, HANDS = 40;

export class Traffic {
  /** The trains. */ readonly trains: Trains; private carts: Herd; private boats: Herd; private crews: Herd; private lanes = new Map<number, Line | null>(); private asked = 0;
  /** Where each load is right now, for whoever points at one: on the map. */
  readonly seen: { l: Load; x: number; y: number }[] = [];
  constructor(private pic: Picture, private more: More, private world: World, private stage: Stage) {
    const { tools } = pic.props, tint = (r: string) => IDS.map((g) => ({ w: TINT[g] ?? '#f3e6d2', r })); this.carts = tools.herd('cart', pad(copies(tint('#7a4a3a')), CARTS), pic.paints.body); this.boats = tools.herd('sloop', pad(copies(tint('#8a5644')), BOATS), pic.paints.body); this.crews = tools.herd('folk', pad(copies(COATS.map((w, i) => ({ w, r: i % 2 ? '#2c2540' : '#7a4a3a' }))), HANDS), pic.paints.body); this.trains = new Trains(pic, world, stage);
  }
  /** The way a boat takes between two places, worked out when the first one sails. */
  lane(i: number): Line | null { let l = this.lanes.get(i); if (l !== undefined) return l; if (this.asked++ > 1) return null; const { a, b } = this.world.b.sea[i], p = this.more.lots.towns[a]?.bay, q = this.more.lots.towns[b]?.bay; l = p && q ? sail(p, q) : null; this.lanes.set(i, l); return l; }

  /** t: seconds on the page's clock, d: how far away the eye is, cx, cz: what it looks at. */
  draw(t: number, d: number): void {
    const { s } = this.world, { U, props, paints } = this.pic, { tools } = props, vy = U.uVy.value, big = paints.plain.uHouse.value.x, px = d * U.uPxA.value, fit = (len: number, pixels: number, near: number) => Math.max(near, (px * pixels) / len) / big; this.asked = 0; this.seen.length = 0;
    const cart = fit(0.46, 11, 1.05), boat = fit(0.9, 15, 0.95);
    for (const l of s.loads) {
      let k = l.leg, T = Math.max(0.02, this.world.hoursOn(l.via[k])), h = l.f * T + this.world.rest; if (this.world.many) { let all = 0; for (const [i, e] of l.via.entries()) { const q = Math.max(0.02, this.world.hoursOn(e)); if (i < l.leg) h += q; all += q; } h = (h + t / 12) % all; k = 0; T = Math.max(0.02, this.world.hoursOn(l.via[0])); } // an hour there is an hour here, and nobody would see it move: so every load goes its whole way again and again
      while (h > T && k + 1 < l.via.length) { h -= T; k++; T = Math.max(0.02, this.world.hoursOn(l.via[k])); } const f = clamp(h / T, 0, 1), e = l.via[k], from = l.at[k], full = 0.86 + 0.14 * Math.min(2, l.out / 3);
      if (e >= 0 && s.edges[e].kind === 'rail') continue; if (e >= 0) { const q = s.edges[e], r = this.stage.lines.roads[q.line]; if (!r || r.total < 0.5) continue; const ahead = q.a === from, at = ahead ? q.s0 + (q.s1 - q.s0) * f : q.s1 - (q.s1 - q.s0) * f, [x, y, z, a, tilt] = tools.seat(r, clamp(at, 0.2, r.total - 0.2), 0.16), side = 0.05 * (ahead ? 1 : -1) * cart * big; this.seen.push({ l, x: x + W / 2 - 0.5, y: z + H / 2 - 0.5 }); this.carts.put(l.g, x + Math.sin(a) * side, y + 0.035, z + Math.cos(a) * side, ahead ? a : a + Math.PI, cart * full, 1, tilt * (ahead ? 1 : -1)); }
      else { const i = -1 - e, r = this.lane(i); if (!r) continue; const ahead = this.world.b.sea[i].a === from, at = ahead ? r.total * f : r.total * (1 - f), [x, y, z, a] = along(r, at); this.seen.push({ l, x: x + W / 2 - 0.5, y: z + H / 2 - 0.5 }); this.boats.put(l.g, x, y * vy + 0.02 + Math.sin(t * 1.3 + l.g * 2 + i) * 0.025, z, ahead ? a : a + Math.PI, boat * full); }
    }
    this.trains.draw(this.world.many ? t : (s.hour + this.world.rest) * 12, d, this.seen);
    // crews: three to each, at the end of the road they lay, or round what they build
    const man = fit(0.24, 13, 1.12), gap = 0.17 * man * big; let c = 0; for (const j of s.jobs) {
      const f = this.stage.fronts.get(j.id); if (!f || !j.crews) continue; const X = wx(f.x), Z = wz(f.y), y = f.h * vy, line = !!(f.tx || f.ty); for (let i = 0; i < j.crews && c < HANDS / 3; i++, c++) for (let m = 0; m < 3; m++) {
        const u = (m - 1) * gap + (line ? 0 : (i - (j.crews - 1) / 2) * gap * 3.4), v = line ? (i + 0.6 + 0.25 * (m % 2)) * gap * -1.3 : 0.3 * gap * (m % 2), x = X + (line ? f.tx * v - f.ty * u : u), z = Z + (line ? f.ty * v + f.tx * u : v), hop = Math.abs(Math.sin(t * 6 + m * 1.9 + i * 2.7)); this.crews.put((c + m) % COATS.length, x, y + 0.03 + hop * 0.05 * man, z, (line ? Math.atan2(-f.ty, f.tx) : Math.PI / 2) + Math.sin(t * 2.2 + m * 3 + i) * 0.3, man, 1, hop * 0.16);
      }
      if (d < 420) for (let k = 0; k < 3; k++) { const g = (t * 0.55 + k / 3 + j.id * 0.31) % 1, w = 1 - ss(200, 420, d); tools.puff(X + Math.sin(k * 2.4 + j.id) * 0.3 * big + g * 0.25, y + (0.06 + g * 0.42) * big, Z + Math.cos(k * 2.1) * 0.22 * big, w * big * (0.06 + 0.2 * g) * (1 - ss(0.4, 1, g))); }
    }
    this.carts.done(); this.boats.done(); this.crews.done();
  }
}
