// Whoever looks at the shared land hangs over it in a balloon, so that everybody can see where the others are.
import { Vector3 } from 'three';
import type { Herd } from '../gfx/props';
import type { Picture } from '../gfx/render';
import { copies } from '../gfx/shapes';
import { ground, wx, wz } from '../paper';
import type { View } from '../view';
import { pad } from './furnish';
import type { Link } from './link';
import type { Others } from './others';

/** Their colours, and how many hang there at most. */
const SILK = ['#e0503f', '#2f9f94', '#f0b545', '#d9648a'], MOST = 24;
/** How wide the silk is, and where it ends above the basket, in the measure of the model. The name does not sway along: it hangs where the silk is at its highest. At least so many pixels wide it is drawn. */
const WIDE = 1.36, TALL = 2.22, LEAST = 34;

export class Balloons {
  private herd: Herd; private at = new Map<number, { x: number; y: number }>(); private last = 0; private right = new Vector3();
  constructor(private pic: Picture, private view: View, private link: Link, private crowd: Others, private calm: boolean) { this.herd = pic.props.tools.herd('balloon', pad(copies(SILK.map((w) => ({ w }))), MOST), pic.paints.balloon); }
  /** t: seconds on the page's clock, d: how far away the eye is. */
  draw(t: number, d: number): void {
    const { pic: { U, paints }, view: { cam, at: spot }, link: { eyes, me }, crowd, at, right } = this, eye = cam.position, vy = U.uVy.value, big = paints.plain.uHouse.value.x, dot = (2 * Math.tan((cam.fov * Math.PI) / 360) * LEAST) / innerHeight / WIDE, keep = d * Math.min(0.2, 0.15 * cam.aspect), k = this.calm ? 1 : 1 - Math.exp(-Math.min(0.2, Math.max(0, t - this.last)) * 1.6); this.last = t; right.setFromMatrixColumn(cam.matrixWorld, 0); const side = [0, 0]; let n = 0;
    for (const id of Array.from(at.keys())) if (!eyes.has(id)) { at.delete(id); crowd.bags.delete(id); }
    for (const [id, e] of eyes) {
      if (id === me || n >= MOST || !crowd.known(id)) continue; let q = at.get(id); const dx = e.x - spot.x, dy = e.y - spot.y, far = Math.hypot(dx, dy), across = dx * right.x + dy * right.z; let off = 0;
      if (far < keep) { const i = Math.abs(across) > keep * 0.3 && side[across > 0 ? 0 : 1] < 2 ? (across > 0 ? 0 : 1) : side[1] < side[0] ? 1 : 0; off = (i ? -1 : 1) * keep * (1 + side[i]++ * 0.5) - across; } // whoever looks at the same place hangs beside it, or nobody could see it
      const gx = e.x + right.x * off, gy = e.y + right.z * off; if (!q) at.set(id, (q = { x: gx, y: gy })); q.x += (gx - q.x) * k; q.y += (gy - q.y) * k; const X = wx(q.x), Z = wz(q.y), high = Math.max(0, ground(q.x, q.y)) * vy, s = Math.max(1.3, Math.hypot(eye.x - X, eye.y - high, eye.z - Z) * dot) / big, one = s * big, lift = (0.9 + Math.sin(t * 0.5 + id) * 0.06) * one; n++;
      this.herd.put(id % SILK.length, X, high + lift, Z, t * 0.05 + id, s); const up = (0.96 + TALL) * one; crowd.bags.set(id, { x: q.x, y: q.y, up }); crowd.panels?.glide(`eye${id}`, q.x, q.y, up);
    }
    this.herd.done();
  }
}
