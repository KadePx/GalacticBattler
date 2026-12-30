// The names of the towns, set over the picture. Where two would touch, the bigger town keeps its name, and none hides behind the controls.
import * as THREE from 'three';
import { ground, lerp, ss, wx, wz } from './paper';
import type { Town } from './types';
import { rooms } from './ui';
import type { View } from './view';

export class Names {
  private far = false; private p = new THREE.Vector3(); private tags: { t: Town; el: HTMLElement; x: number; y: number; z: number; size: number; half: number; shown: string }[];
  constructor(private box: HTMLElement, towns: Town[], names: string[]) { this.tags = towns.map((t, i) => this.tag(t, names[i] ?? '')).filter((t) => t.el.textContent).sort((a, b) => b.size - a.size); }
  private tag(t: Town, text: string): (typeof this.tags)[number] { const el = document.createElement('span'); el.textContent = text; this.box.append(el); return { t, el, x: wx(t.cx), y: Math.max(0, ground(t.cx, t.cy)), z: wz(t.cy), size: t.blocks.length, half: 0, shown: '' }; }
  /** One more village, founded while one plays. */
  add(t: Town, text: string): void { const q = this.tag(t, text); q.size = 0; q.half = q.el.offsetWidth / 2 + 5; this.tags.push(q); }
  /** How big a place has become, from a hamlet (0) to a city (4): the bigger one keeps its name where two would touch, and a city's is written larger. */
  rank(t: Town, now: number): void { const q = this.tags.find((x) => x.t === t), size = now * 100 + t.blocks.length; if (!q || q.size === size) return; q.size = size; q.el.classList.toggle('city', now > 3); q.half = q.el.offsetWidth / 2 + 5; this.tags.sort((a, b) => b.size - a.size); }
  /** People have found another name for a village. */
  rename(t: Town, text: string): void { const q = this.tags.find((x) => x.t === t); if (!q || q.el.textContent === text) return; q.el.textContent = text; q.half = q.el.offsetWidth / 2 + 5; }
  /** The letters may have changed width: the font has come, or the window has grown. */
  measure(): void { for (const t of this.tags) t.half = t.el.offsetWidth / 2 + 5; }
  /** also: more things to keep clear of, as left, top, right and bottom. */
  draw(v: View, show: number, also: number[][] = []): void {
    const { w, h, eye, cam } = v, { p } = this, used: number[][] = [], rise = lerp(3.2, 9, ss(60, 900, eye)); this.far = eye > (this.far ? 48 : 58); if (!this.far) show = 0; // down in the streets there are no names
    for (const t of this.tags) {
      let fits = false; if (show > 0) { p.set(t.x, t.y * v.vy + rise, t.z).project(cam); const x = ((p.x + 1) / 2) * w, y = ((1 - p.y) / 2) * h, r = t.half; fits = p.z < 1 && x > r && x < w - r && y > 20 && y < h - 20 && ![rooms, also].some((l) => l.some((o) => x + r > o[0] && x - r < o[2] && y > o[1] && y - 24 < o[3])) && !used.some((o) => Math.abs(o[0] - x) < o[2] + r && Math.abs(o[1] - y) < 22); if (fits) { used.push([x, y, r]); t.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; } }
      const o = fits ? show.toFixed(2) : '0'; if (o !== t.shown) t.el.style.opacity = t.shown = o;
    }
  }
}
