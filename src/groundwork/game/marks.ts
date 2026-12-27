// What is laid over the land while one plans and builds: the way a road would take, the ground a building would cover,
// the ways a good travels, and signs on posts. Nothing in here knows what they mean. Points on the ground are turned
// into points on the screen only when the view has moved, or when something new is to be shown.
import * as THREE from 'three';
import { ground, wx, wz } from '../paper';
import type { Pt } from '../types';
import type { View } from '../view';

/** A line on the ground. c: how it looks, see play.css. shut: it runs round a piece of ground. */
export interface Trace { pts: Pt[]; c: string; shut?: boolean; tint?: string; wide?: number }
/** A sign on a post. rank: where two have no room the higher one stays; from 100 on it always does. folds: before it
    goes for want of room it makes itself small. act: what happens when it is pressed. */
export interface Sign { id: string; x: number; y: number; html: string; cls?: string; rank: number; folds?: boolean; act?: () => void; label?: string; /** How high over the land it hangs. */ up?: number }
interface Post { el: HTMLElement; s: Sign; p: [number, number, number]; w: number; h: number; /** Its size when it is folded. */ sw: number; sh: number; on: boolean; wee: boolean; /** How far its board has slid along, to stay inside the window. */ dx: number }
interface Line { t: Trace; p: Float32Array; el: SVGPathElement[] }

const NS = 'http://www.w3.org/2000/svg';
/** How far a sheet that hangs from above, b high, leans out over its own edge at a height: the way `hang` in ui-paper.ts cuts it. */
const lean = (y: number, b: number): number => { const m = Math.min(b * 0.42, 90); return y < m ? 42 - (21 * Math.max(0, y)) / m : 21 - (35 * (y - m)) / Math.max(1, b - 5 - m); };
export class Marks {
  /** Where the sheets of the page lie: left, top, right, bottom. A board slides along its post to keep clear of those at the sides, and what stands behind a sheet stays down. */
  set walls(w: number[][]) { this.wall = w; this.stale = true; }
  private wall: number[][] = [];
  /** Where something else hangs over the land for a while: no board goes there. */
  set taken(b: number[] | null) { if (String(b) !== String(this.full)) { this.full = b; this.stale = true; } }
  private full: number[] | null = null;
  /** Where the signs are on the screen, so that names keep clear of them: left, top, right, bottom. */
  readonly boxes: number[][] = [];
  private svg = document.createElementNS(NS, 'svg'); private groups = new Map<string, { g: SVGGElement; l: Line[] }>(); private posts = new Map<string, Post>(); private m = new THREE.Matrix4(); private was = new Float64Array(16); private stale = true;
  constructor(private box: HTMLElement, /** What holds the lines: it lies under the names. */ lines: HTMLElement) { lines.append(this.svg); }

  /** Shows these lines under this name, instead of what was there before. */
  trace(name: string, l: Trace[]): void {
    let q = this.groups.get(name); if (!l.length && !q) return; if (!q) { const g = document.createElementNS(NS, 'g'); g.setAttribute('class', name); this.svg.append(g); this.groups.set(name, (q = { g, l: [] })); } q.g.replaceChildren(); this.stale = true;
    q.l = l.filter((t) => t.pts.length > 1).map((t) => { const p = new Float32Array(t.pts.length * 3); t.pts.forEach(([x, y], i) => { p[i * 3] = wx(x); p[i * 3 + 1] = Math.max(0, ground(x, y)) + 0.05; p[i * 3 + 2] = wz(y); }); const el = ['under', t.c].map((c) => { const e = document.createElementNS(NS, 'path'); e.setAttribute('class', c === 'under' ? `under ${t.shut ? 'shut' : ''}` : c); if (t.wide) e.style.strokeWidth = `${c === 'under' ? t.wide + 3.5 : t.wide}px`; if (t.tint && c !== 'under') e.style.stroke = t.tint; return e; }); q.g.append(...el); return { t, p, el }; });
  }
  /** Puts up exactly these signs. */
  signs(l: Sign[]): void {
    const keep = new Set(l.map((s) => s.id)); for (const [id, q] of this.posts) if (!keep.has(id)) { q.el.remove(); this.posts.delete(id); this.stale = true; }
    for (const s of l) {
      let q = this.posts.get(s.id); const cls = `post ${s.cls ?? ''}`; if (!q) { const el = document.createElement(s.act ? 'button' : 'div'); el.className = cls; el.innerHTML = s.html; if (s.act) el.addEventListener('click', () => this.posts.get(s.id)?.s.act?.()); this.box.append(el); q = { el, s, p: [NaN, 0, 0], w: 0, h: 0, sw: 0, sh: 0, on: true, wee: false, dx: 0 }; this.posts.set(s.id, q); this.size(q); this.stale = true; }
      else if (q.s.html !== s.html || q.s.cls !== s.cls) { q.el.className = `${cls}${q.on ? '' : ' no'}${q.wee ? ' wee' : ''}`; q.el.innerHTML = s.html; q.s = s; this.size(q); this.stale = true; }
      if (s.label && q.el.getAttribute('aria-label') !== s.label) q.el.setAttribute('aria-label', s.label); if (q.s.x !== s.x || q.s.y !== s.y || Number.isNaN(q.p[0])) { q.p = [wx(s.x), Math.max(0, ground(s.x, s.y)), wz(s.y)]; this.stale = true; } q.s = s;
    }
  }
  /** Moves a sign along that somebody is dragging. */
  move(id: string, x: number, y: number, up?: number): void { const q = this.posts.get(id); if (!q || (up !== undefined && Math.abs(q.s.x - x) + Math.abs(q.s.y - y) < 0.01 && Math.abs((q.s.up ?? 0) - up) < 0.03)) return; q.s = { ...q.s, x, y, ...(up === undefined ? {} : { up }) }; q.p = [wx(x), Math.max(0, ground(x, y)), wz(y)]; this.stale = true; }
  /** Where a point of the map is on the screen, or null if it lies behind the eye. */
  at(v: View, x: number, y: number, up = 0): Pt | null { return this.put(v, wx(x), Math.max(0, ground(x, y)) * v.vy + up, wz(y)); }
  private put(v: View, X: number, Y: number, Z: number): Pt | null { const e = this.m.elements, w = e[3] * X + e[7] * Y + e[11] * Z + e[15]; return w < 0.05 ? null : [((e[0] * X + e[4] * Y + e[8] * Z + e[12]) / w / 2 + 0.5) * v.w, (0.5 - (e[1] * X + e[5] * Y + e[9] * Z + e[13]) / w / 2) * v.h]; }
  /** Once a frame, after the view has moved. */
  draw(v: View): void {
    this.m.multiplyMatrices(v.cam.projectionMatrix, v.cam.matrixWorldInverse); const { elements: e } = this.m; let same = !this.stale; for (let i = 0; i < 16; i++) if (Math.abs(e[i] - this.was[i]) > 1e-7) { same = false; this.was[i] = e[i]; } if (same) return; this.stale = false;
    for (const { l } of this.groups.values()) for (const { t, p, el } of l) {
      let d = '', x0 = -1e9, y0 = -1e9, pen = false; const n = p.length / 3; for (let i = 0; i < n; i++) { const q = this.put(v, p[i * 3], p[i * 3 + 1] * v.vy, p[i * 3 + 2]); if (!q || Math.abs(q[0]) > 9000 || Math.abs(q[1]) > 9000) { pen = false; continue; } if (pen && i < n - 1 && !t.shut && Math.abs(q[0] - x0) + Math.abs(q[1] - y0) < 3) continue; [x0, y0] = q; d += `${pen ? 'L' : 'M'}${x0.toFixed(1)} ${y0.toFixed(1)}`; pen = true; } if (t.shut && d) d += 'z'; for (const q of el) q.setAttribute('d', d);
    }
    this.boxes.length = 0; if (this.full) this.boxes.push(this.full); for (const q of [...this.posts.values()].sort((a, b) => b.s.rank - a.s.rank)) {
      const o = this.put(v, q.p[0], q.p[1] * v.vy + (q.s.up ?? 0), q.p[2]); let on = !!o && o[0] > 8 && o[0] < v.w - 8 && o[1] > 10 && o[1] < v.h + 60, wee = false, dx = 0;
      if (o && on) { const fit = (w: number, h: number): boolean => {
        let lo = 6, hi = v.w - 6; for (const [l, t, r, b] of this.wall) { if (r - l > v.w * 0.7 || o[1] - 12 < t || o[1] - h > b) continue; const e = t < 3 ? lean(o[1] - h, b) : 0; if (l < 3) lo = Math.max(lo, r + 5 + e); else if (r > v.w - 3) hi = Math.min(hi, l - 5 - e); else if (o[1] > t + 8 && o[0] > l && o[0] < r) return false; } if ((lo > 6 && o[0] < lo) || (hi < v.w - 6 && o[0] > hi)) return false;
        const most = Math.max(0, w / 2 - 9); dx = Math.round(Math.max(-most, Math.min(most, Math.max(0, lo + w / 2 - o[0]) - Math.max(0, o[0] + w / 2 - hi)))); const b = [o[0] + dx - w / 2, o[1] - h, o[0] + dx + w / 2, o[1] - 12]; if (q.s.rank < 100 && this.boxes.some((c) => b[0] < c[2] - 3 && b[2] > c[0] + 3 && b[1] < c[3] - 3 && b[3] > c[1] + 3)) return false; this.boxes.push(b); return true; }; on = fit(q.w, q.h) || (!!q.s.folds && (wee = fit(q.sw, q.sh))); if (on) { q.el.style.transform = `translate(${o[0].toFixed(1)}px,${o[1].toFixed(1)}px)`; if (dx !== q.dx) { q.dx = dx; q.el.style.setProperty('--dx', `${dx}px`); } } }
      if (on && wee !== q.wee) { q.wee = wee; q.el.classList.toggle('wee', wee); } if (on !== q.on) { q.on = on; q.el.classList.toggle('no', !on); }
    }
  }
  /** The view, or the size of the letters, has changed: everything is measured again. */
  measure(): void { for (const q of this.posts.values()) this.size(q); this.stale = true; }
  private size(q: Post): void { const c = q.el.classList; if (q.s.folds) { c.add('wee'); q.sw = q.el.offsetWidth; q.sh = q.el.offsetHeight; } c.remove('wee'); q.w = q.el.offsetWidth; q.h = q.el.offsetHeight; if (q.wee) c.add('wee'); }
}
