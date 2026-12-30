// Takes apart what somebody sent, and puts a clean order together from it, or says why that cannot be. Whether the
// order makes sense at this moment is for why() in commons.ts to say. This is about what only the land can tell: that
// a way begins and ends where it says and keeps out of the water, how long and how hard it is, and that a building
// stands on dry ground of its own. Nothing a browser has worked out is taken over, except the course of a way.
import { cleanByName, placeName } from '../../commonworld/shared/text';
import type { Commons, Order } from '../game/commons';
import { LANDS } from '../lands';
import { setWater, toll, wet } from '../game/terrain';
import { housed, IDEAS, MAKERS, type End, type Step } from '../game/world';
import { fieldAt, H, setField, W } from '../paper';
import type { Pt } from '../types';
import type { Ground } from './ground';

export const ODD = 'That does not fit the land. Reload the page and try again', LATE = 'The land has changed there. Try it once more';
/** How far an end may lie from where it says it is; the most points and stretches of one order; how much of a way may lie in a river, or in the sea, at a stretch; how far from its square a village builds; how close buildings may stand. In kilometres. */
const NEAR = 0.25, POINTS = 4000, STEPS = 80, RIVER = 3.2, SEA = 2.4, TOWN = 36, APART = 1.8;
type Raw = Record<string, unknown>;
const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x), int = (x: unknown, n: number): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < n, cut = (x: number, k: number): number => Math.round(x * k) / k, far = (a: Pt, b: Pt): number => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2), obj = (x: unknown): x is Raw => !!x && typeof x === 'object' && !Array.isArray(x);

export class Judge {
  /** Lines with their lengths, as far as they have been asked for. */
  private known = new Map<number, { p: Pt[]; len: number[] }>();
  constructor(private g: Ground, private w: Commons) {}
  /** The order somebody means, or what is wrong with it. */
  read(a: unknown): Order | string {
    setField(this.g.field); setWater(this.g.water); const { w } = this, { s, b, P } = w; if (!obj(a)) return ODD; const id = fin(a.id) && a.id >= 0 && Number.isInteger(a.id * 2) ? a.id : -1, n = int(a.n, P) ? a.n : -1;
    switch (a.do) {
      case 'here': return { do: 'here' };
      case 'join': { const name = cleanByName(a.name); return name && name.length > 1 ? { do: 'join', name } : 'Please take another name: two to twenty letters or numbers'; }
      case 'name': { const name = placeName(a.name); return n < 0 ? ODD : !name ? 'Please find another name: one to three words, letters only' : this.taken(name, n) ? 'Another village has that name' : { do: 'name', n, name }; }
      case 'pick': return id < 0 ? ODD : { do: 'pick', id };
      case 'yes': return id < 0 ? ODD : { do: 'yes', id };
      case 'no': return id < 0 ? ODD : { do: 'no', id };
      case 'undo': return id < 0 ? ODD : { do: 'undo', id };
      case 'stop': return id < 0 ? ODD : { do: 'stop', id };
      case 'close': return id < 0 ? ODD : { do: 'close', id };
      case 'shrink': return int(a.i, b.sites.length) ? { do: 'shrink', i: a.i } : ODD;
      case 'steam': return id < 0 ? ODD : { do: 'steam', id };
      case 'pump': return int(a.i, b.sites.length) ? { do: 'pump', i: a.i } : ODD;
      case 'well': case 'harbour': case 'cranes': case 'sewers': return n < 0 ? ODD : { do: a.do, n };
      case 'water': { if (a.hill === true) return n < 0 ? ODD : { do: 'water', n, hill: true }; const at = this.spot(n, a); return typeof at === 'string' ? at : { do: 'water', n, ...at }; }
      case 'invent': return n < 0 || !IDEAS.some((v) => v.id === a.id) ? ODD : { do: 'invent', id: a.id as string, n };
      case 'works': { const at = this.spot(n, a); return !MAKERS.some((v) => v.id === a.w) ? ODD : typeof at === 'string' ? at : { do: 'works', w: a.w as string, n, ...at }; }
      case 'store': case 'big': case 'gas': case 'school': { const at = this.spot(n, a); return typeof at === 'string' ? at : { do: a.do, n, ...at }; }
      case 'site': { if (!int(a.i, b.sites.length)) return ODD; if (s.door[a.i] >= 0 || s.level[a.i] + s.coming[a.i] > 0) return { do: 'site', i: a.i }; const steps = this.steps(a.steps); return !steps || !this.leads(steps, { site: a.i }) || !this.joined(steps) ? LATE : { do: 'site', i: a.i, steps }; }
      case 'found': {
        if (n < 0 || !Array.isArray(a.steps)) return ODD; const steps = a.steps.length ? this.steps(a.steps) : [], i = b.sites.findIndex((q) => q.node === n && q.good === a.good), then = i < 0 ? null : this.steps(a.then), name = placeName(a.name); if (!steps || (steps.length && (!this.leads(steps, { v: n }) || !this.joined(steps))) || (i >= 0 && (!then || !this.leads(then, { site: i }) || !this.joined(then, n)))) return LATE;
        return { do: 'found', n, ...(i < 0 ? {} : { good: b.sites[i].good }), steps, ...(then ? { then } : {}), ...(name && !this.taken(name, n) ? { name } : {}) };
      }
      case 'road': { const to = a.to === 'road' || a.to === 'track' || a.to === 'rail' ? a.to : null, steps = this.steps(a.steps, to === 'rail'); return !to ? ODD : !steps?.length ? LATE : { do: 'road', to, steps, ...(n >= 0 && s.size[n] ? { n } : {}), ...(a.wide === true && to === 'road' ? { wide: true } : {}) }; }
      default: return ODD;
    }
  }
  /** Whether another village is called that. */
  private taken(name: string, n: number): boolean { const { s: { names }, b } = this.w, k = name.toLowerCase(); if (LANDS.find((l) => l.n === b.land)?.towns.some((t) => t.toLowerCase() === k)) return true; for (const i in names) if (+i !== n && names[i].toLowerCase() === k) return true; return false; }
  /** Where a building goes. */
  private spot(n: number, a: Raw): { x: number; y: number; th: number } | string {
    if (n < 0 || !fin(a.x) || !fin(a.y) || !fin(a.th) || Math.abs(a.th) > 10) return ODD; const x = cut(a.x, 1000), y = cut(a.y, 1000), at: Pt = [x, y], { shops, stands, jobs } = this.w.s;
    if (!this.g.squares[n].some((q) => far(q, at) < TOWN) || wet(x, y) < 0.8 || fieldAt(x, y) < 0.5) return ODD; const near = (q: { x: number; y: number }) => far([q.x, q.y], at) < APART;
    return shops.some(near) || stands.some(near) || jobs.some((j) => housed(j) && near(j)) ? 'Somebody is building there already' : { x, y, th: cut(a.th, 1e4) };
  }

  // ---------- ways ----------
  private line(L: number): { p: Pt[]; len: number[] } | null {
    const k = this.known.get(L); if (k) return k; const { L0, s } = this.w, p = L < L0 ? this.g.roads[L] : s.lines[L - L0]?.pts; if (!p || p.length < 2) return null; let l = 0; const q = { p, len: p.map((v, i) => (i ? (l += far(v, p[i - 1])) : 0)) }; this.known.set(L, q); return q;
  }
  /** Where a point of a line lies on the map. */
  private at(L: number, s: number): Pt | null { const q = this.line(L); if (!q) return null; const { p, len } = q; let a = 0, b = len.length - 1; if (s < -0.5 || s > len[b] + 0.5) return null; while (b - a > 1) { const m = (a + b) >> 1; if (len[m] <= s) a = m; else b = m; } const f = Math.min(1, Math.max(0, (s - len[a]) / (len[b] - len[a] || 1))); return [p[a][0] + (p[b][0] - p[a][0]) * f, p[a][1] + (p[b][1] - p[a][1]) * f]; }
  /** A number along a line, short, but never off its end. */
  private along(L: number, s: unknown): number | null { if (!int(L, this.w.L0 + this.w.s.lines.length) || !fin(s)) return null; let a = 1e9, b = -1e9; for (const e of this.w.s.edges) if (e.line === L) { a = Math.min(a, e.s0); b = Math.max(b, e.s1); } return a > b || s < a - 0.01 || s > b + 0.01 ? null : Math.min(b, Math.max(a, cut(s, 1000))); }
  /** What a new way starts from or leads to, if it really lies where the way begins. rail: trains have halts of their own, and lines that no road joins. Only places and old crossings go by their number: all other ends get new ones when somebody's work is rolled back, so they are written down as what they lie on. */
  private end(e: unknown, p: Pt, rail: boolean): End | null {
    const { w } = this, { s, b, P } = w, near = (q: Pt | null) => !!q && far(q, p) < NEAR; if (!obj(e)) return null; if ('site' in e) return !rail && int(e.site, b.sites.length) && near([b.sites[e.site].x, b.sites[e.site].y]) ? { site: e.site } : null;
    if ('line' in e) { const m = this.along(e.line as number, e.s); return m !== null && w.railed(e.line as number) === rail && near(this.at(e.line as number, m)) ? { line: e.line as number, s: m } : null; } if (!int(e.v, s.ends.length)) return null; const v = e.v; if (v < P) { const h = b.places[v].halt; if (rail ? !!h && near([h.x, h.y]) : this.g.squares[v].some(near)) return { v }; }
    for (const q of s.edges) if ((q.a === v || q.b === v) && w.railed(q.line) === rail) { const m = q.a === v ? q.s0 : q.s1; if (near(this.at(q.line, m))) return v < P + b.cross.length ? { v } : { line: q.line, s: m }; } const i = s.door.indexOf(v); return !rail && i >= 0 && near([b.sites[i].x, b.sites[i].y]) ? { site: i } : null;
  }
  /** The course of a new way: point by point over land, rivers only where a bridge can cross. */
  private course(raw: unknown): { p: Pt[]; bridges: number } | null {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > POINTS) return null; const p: Pt[] = []; let river = 0, sea = 0, bridges = 0;
    for (const q of raw as unknown[]) {
      if (!Array.isArray(q) || !fin(q[0]) || !fin(q[1])) return null; const c: Pt = [cut(q[0], 100), cut(q[1], 100)], a = p[p.length - 1]; if (c[0] < 0 || c[1] < 0 || c[0] > W - 1 || c[1] > H - 1) return null; if (!a) { p.push(c); continue; } const l = far(a, c); if (l > 0.7) return null; if (l < 0.005) continue;
      const n = Math.ceil(l / 0.25); for (let k = 0; k < n; k++) { const f = (k + 0.5) / n, x = a[0] + (c[0] - a[0]) * f, y = a[1] + (c[1] - a[1]) * f; if (wet(x, y) < 0) { if (!river) bridges++; river += l / n; } else river = 0; sea = fieldAt(x, y) < 0 ? sea + l / n : 0; if (river > RIVER || sea > SEA) return null; } p.push(c);
    }
    return p.length < 2 ? null : { p, bridges };
  }
  private steps(raw: unknown, rail = false): Step[] | null {
    if (!Array.isArray(raw) || !raw.length || raw.length > STEPS) return null; const out: Step[] = []; let n = 0; for (const q of raw as unknown[]) {
      if (!obj(q)) return null; if ('line' in q) { const s0 = this.along(q.line as number, q.s0), s1 = this.along(q.line as number, q.s1); if (s0 === null || s1 === null || this.w.railed(q.line as number) !== rail) return null; out.push({ line: q.line as number, s0, s1 }); continue; }
      const c = this.course(q.pts); if (!c || (n += c.p.length) > POINTS) return null; const a = this.end(q.a, c.p[0], rail), b = this.end(q.b, c.p[c.p.length - 1], rail); if (!a || !b) return null; const t = toll(c.p); out.push({ a, b, km: cut(t.km, 1000), hard: cut(t.hard, 1e4), hills: cut(t.hills, 1e4), bridges: c.bridges, pts: c.p });
    } return out;
  }
  /** Where a stretch begins or ends: the number of the end there, if it is one, and the point on the map. */
  private tip(q: Step, last: boolean): { v: number; p: Pt } {
    const { s } = this.w; if (!('line' in q)) { const e = last ? q.b : q.a; return { v: 'v' in e ? e.v : 'site' in e ? s.door[e.site] : -1, p: q.pts![last ? q.pts!.length - 1 : 0] }; }
    const m = last ? q.s1 : q.s0; let v = -1; for (const e of s.edges) if (e.line === q.line) { if (Math.abs(e.s0 - m) < 0.7) v = e.a; else if (Math.abs(e.s1 - m) < 0.7) v = e.b; } return { v, p: this.at(q.line, m)! };
  }
  /** Whether a way hangs together, and begins at the place from, or else where somebody can get to. */
  private joined(l: Step[], from = -1): boolean {
    for (let i = 1; i < l.length; i++) { const a = this.tip(l[i - 1], true), b = this.tip(l[i], false); if ((a.v < 0 || a.v !== b.v) && far(a.p, b.p) > 0.5) return false; } const { w } = this, q = l[0], { v } = this.tip(q, false); if (from >= 0) return v === from; if (v >= 0) return w.reaches(v);
    const [line, m] = 'line' in q ? [q.line, q.s0] : 'line' in q.a ? [q.a.line, q.a.s] : [-1, 0]; return w.s.edges.some((e) => e.line === line && m >= e.s0 - 0.01 && m <= e.s1 + 0.01 && (w.reaches(e.a) || w.reaches(e.b)));
  }
  /** Whether a way ends where it is meant to. */
  private leads(l: Step[], to: { v: number } | { site: number }): boolean { const q = l[l.length - 1]; if (!('line' in q)) return 'site' in to ? 'site' in q.b && q.b.site === to.site : 'v' in q.b && q.b.v === to.v; return 'v' in to && this.w.s.edges.some((e) => e.line === q.line && ((e.a === to.v && Math.abs(e.s0 - q.s1) < 0.7) || (e.b === to.v && Math.abs(e.s1 - q.s1) < 0.7))); }
}
