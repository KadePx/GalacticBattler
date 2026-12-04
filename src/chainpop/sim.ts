// Chain Pop rules: the day's board and how blasts spread. Pure and deterministic, so a day's three
// taps can be re-run anywhere (the server too) to check a score.
//
// The rule that makes it a puzzle: after each tap settles, every bubble still on the board charges
// up, and its blast reaches CHARGE times further. A blob popped early blasts small; the same blob
// saved for last can reach across the gaps and take its neighbours with it. Bombs never charge, so
// they're worth as much on the first tap as on the last.
import { rng } from '../daily/day';

// Only + - * / and Math.sqrt here (never hypot, pow, sin or cos, or sort with a random comparator):
// those are exact and ordered the same in every JS engine, so a board and its taps play out the same
// on a phone and on the server.
const len2 = (x: number, y: number) => Math.sqrt(x * x + y * y);

export const W = 1000;
export const H = 1400;
export const TAPS = 3;
export const TAP_R = 60; // the blast a tap makes (never charges)
export const BLAST = 2.0; // a bubble's blast reaches this many of its radii...
export const CHARGE = 1.3; // ...times this for every tap already made
export const BOMB_R = 170; // a bomb's blast: big from the start, and it never charges
export const SPREAD = 190; // how far a cluster spreads from its middle

// Timing, for the show only: when each bubble pops never changes which ones pop.
export const GROW = 0.16; // seconds for a blast to reach full size
export const FUSE = 0.07; // seconds between being hit and popping

export type Kind = 'pop' | 'bomb' | 'armor';
export interface Bubble { id: number; x: number; y: number; r: number; kind: Kind; group: number }
export interface Board { bubbles: Bubble[] }

/** How far `b` blasts at a charge level (taps already made). */
export function reach(b: Bubble, charge: number): number {
  if (b.kind === 'bomb') return BOMB_R;
  let R = b.r * BLAST;
  for (let i = 0; i < charge; i++) R *= CHARGE;
  return R;
}

/** The day's board: clusters that pop together, gaps between them, bombs that bridge gaps,
 *  armored bubbles that need two blasts. Positions are whole numbers. */
export function makeBoard(day: string): Board {
  const r = rng(`chainpop2:${day}`);
  const between = (a: number, b: number) => a + r() * (b - a);
  const bubbles: Bubble[] = [];
  const fits = (x: number, y: number, rad: number) =>
    x > rad + 20 && x < W - rad - 20 && y > rad + 20 && y < H - rad - 20 &&
    bubbles.every((o) => len2(o.x - x, o.y - y) > o.r + rad + 6);
  const add = (x: number, y: number, rad: number, kind: Kind, group: number) => {
    x = Math.round(x); y = Math.round(y); rad = Math.round(rad);
    if (fits(x, y, rad)) bubbles.push({ id: bubbles.length, x, y, r: rad, kind, group });
  };

  const clusters = 5 + Math.floor(r() * 3);
  for (let c = 0; c < clusters; c++) {
    const cx = between(120, W - 120), cy = between(140, H - 140);
    const n = 5 + Math.floor(r() * 8);
    for (let i = 0, tries = 0; i < n && tries < 80; tries++) {
      const ox = between(-SPREAD, SPREAD), oy = between(-SPREAD, SPREAD);
      if (ox * ox + oy * oy > SPREAD * SPREAD) continue; // a point in a circle, without sin and cos
      const before = bubbles.length;
      add(cx + ox, cy + oy, between(20, 32), r() < 0.12 ? 'armor' : 'pop', c);
      if (bubbles.length > before) i++;
    }
  }
  // loners in the gaps, and a few bombs
  for (let i = 0, tries = 0; i < 14 && tries < 300; tries++) {
    const before = bubbles.length;
    add(between(60, W - 60), between(60, H - 60), between(18, 28), 'pop', -1);
    if (bubbles.length > before) i++;
  }
  for (let i = 0, tries = 0; i < 4 && tries < 300; tries++) {
    const before = bubbles.length;
    add(between(120, W - 120), between(140, H - 140), 30, 'bomb', -1);
    if (bubbles.length > before) i++;
  }
  return { bubbles };
}

export interface State {
  popped: boolean[];
  cracked: boolean[]; // armored bubbles hit once
  charge: number; // taps made so far
  counts: number[]; // pops per tap
}

export const newState = (b: Board): State => ({
  popped: b.bubbles.map(() => false), cracked: b.bubbles.map(() => false), charge: 0, counts: [],
});

/** One thing that happens in a tap: a bubble cracks or pops at time t (seconds after the tap),
 *  hit by the blast of `from` (a bubble id, or -1 for the tap itself). */
export interface Pop { id: number; t: number; from: number; crack: boolean }

/** Make a tap at (x, y) and play it out. Changes `st` and returns what happened, in time order.
 *  Which bubbles pop doesn't depend on timing; the times are for the show. */
export function tapOut(b: Board, st: State, x: number, y: number): Pop[] {
  const bs = b.bubbles, n = bs.length, charge = st.charge;
  const done = st.popped.slice(); // popped, or about to (its pop time is final)
  const at: number[] = bs.map(() => Infinity); // when it pops (so far)
  const via: number[] = bs.map(() => -1);
  const first: number[] = bs.map(() => Infinity); // first hit on a fresh armored bubble, this tap
  const firstVia: number[] = bs.map(() => -1);
  const out: Pop[] = [];
  // A blast from (sx, sy) with reach R, set off at time t0, reaches each bubble it can.
  const blast = (src: number, sx: number, sy: number, R: number, t0: number) => {
    for (let j = 0; j < n; j++) {
      if (done[j] || j === src) continue;
      const q = bs[j];
      const gap = len2(q.x - sx, q.y - sy) - q.r;
      if (gap > R) continue;
      const hit = t0 + (gap > 0 ? (GROW * gap) / R : 0);
      if (q.kind === 'armor' && !st.cracked[j]) {
        // needs two different blasts: it pops at the second one
        if (hit < first[j]) {
          if (first[j] < Infinity && first[j] + FUSE < at[j]) { at[j] = first[j] + FUSE; via[j] = firstVia[j]; }
          first[j] = hit; firstVia[j] = src;
        } else if (hit + FUSE < at[j]) { at[j] = hit + FUSE; via[j] = src; }
      } else if (hit + FUSE < at[j]) { at[j] = hit + FUSE; via[j] = src; }
    }
  };
  blast(-1, x, y, TAP_R, 0);
  for (;;) {
    let k = -1;
    for (let j = 0; j < n; j++) if (!done[j] && at[j] < Infinity && (k < 0 || at[j] < at[k])) k = j;
    if (k < 0) break;
    done[k] = true;
    out.push({ id: k, t: at[k], from: via[k], crack: false });
    blast(k, bs[k].x, bs[k].y, reach(bs[k], charge), at[k]);
  }
  let pops = out.length;
  for (const p of out) st.popped[p.id] = true;
  // armored bubbles hit once and still standing crack (and stay cracked for later taps)
  for (let j = 0; j < n; j++) {
    if (!st.popped[j] && first[j] < Infinity) {
      st.cracked[j] = true;
      out.push({ id: j, t: first[j], from: firstVia[j], crack: true });
    }
  }
  out.sort((a, c) => a.t - c.t || a.id - c.id);
  st.charge++;
  st.counts.push(pops);
  return out;
}

export const poppedCount = (st: State) => st.popped.reduce((s, p) => s + (p ? 1 : 0), 0);

/** Check and play a day's taps: [[x, y], ...] whole numbers on the board. A string says what's wrong. */
export function replay(b: Board, taps: unknown): State | string {
  if (!Array.isArray(taps) || taps.length !== TAPS) return 'need three taps';
  const st = newState(b);
  for (const t of taps) {
    if (!Array.isArray(t) || t.length !== 2) return 'bad tap';
    const [x, y] = t;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x > W || y < 0 || y > H) return 'bad tap';
    tapOut(b, st, x, y);
  }
  return st;
}

// ---------- the best line: an exact search over taps on bubbles and between pairs of them ----------

export interface Line { score: number; taps: number[][]; counts: number[] }

/** Par only counts taps with this much room: moving one up to ROOM board units any way still
 *  touches the same bubbles. Without it par can hinge on a spot a few pixels wide on a phone. */
export const ROOM = 9;

/** The most bubbles three fair taps can pop. A tap's outcome depends only on which bubbles it
 *  touches, so the search tries each distinct set once and every line of three over those. A set
 *  counts if some spot touches exactly it with ROOM to spare (no circle edge within ROOM); every
 *  such spot-region has a corner where two of the circles (grown or shrunk by ROOM) cross, so trying
 *  those corners finds them all. Up to a second or so: run it off the main thread. */
export function bestLine(b: Board): Line {
  const bs = b.bubbles, n = bs.length;
  // Candidate taps, de-duplicated by which bubbles they touch.
  const cands: { x: number; y: number; hits: number[] }[] = [];
  const seen = new Set<string>();
  const tryAt = (x: number, y: number) => {
    x = Math.round(x); y = Math.round(y);
    if (!(x >= 0 && x <= W && y >= 0 && y <= H)) return;
    const hits: number[] = [];
    for (let j = 0; j < n; j++) {
      const e = len2(bs[j].x - x, bs[j].y - y) - bs[j].r - TAP_R; // < 0: touched
      if (e > -ROOM && e < ROOM) return; // too near an edge: not a fair tap
      if (e < 0) hits.push(j);
    }
    const k = hits.join(',');
    if (hits.length && !seen.has(k)) { seen.add(k); cands.push({ x, y, hits }); }
  };
  for (const q of bs) tryAt(q.x, q.y);
  const M = ROOM + 1.5; // a little past ROOM, so rounding to whole numbers stays clear
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = bs[i], c = bs[j];
    const dx = c.x - a.x, dy = c.y - a.y, d = len2(dx, dy);
    if (d === 0 || d >= 2 * TAP_R + a.r + c.r + 2 * M) continue;
    tryAt((a.x + c.x) / 2, (a.y + c.y) / 2);
    // the far side of each from the other (for spots ringed by one circle with the other inside)
    for (const [p, o, rr] of [[a, 1, a.r], [c, -1, c.r]] as const) {
      const k = (TAP_R + rr - M) / d;
      tryAt(p.x - o * dx * k, p.y - o * dy * k);
    }
    for (const ga of [-M, M]) for (const gc of [-M, M]) {
      const ra = TAP_R + a.r + ga, rc = TAP_R + c.r + gc;
      if (d >= ra + rc || d <= (ra > rc ? ra - rc : rc - ra)) continue;
      const along = (d * d + ra * ra - rc * rc) / (2 * d), h = Math.sqrt(ra * ra - along * along);
      const px = a.x + (dx * along) / d, py = a.y + (dy * along) / d;
      tryAt(px - (dy * h) / d, py + (dx * h) / d);
      tryAt(px + (dy * h) / d, py - (dx * h) / d);
    }
  }
  // Who each bubble's blast reaches, at each charge level.
  const nb: number[][][] = [];
  for (let c = 0; c < TAPS; c++) {
    nb.push(bs.map((a) => {
      const R = reach(a, c), list: number[] = [];
      for (let j = 0; j < n; j++) if (j !== a.id && len2(bs[j].x - a.x, bs[j].y - a.y) - bs[j].r <= R) list.push(j);
      return list;
    }));
  }
  // Fast outcome of a tap (no timing): 0 = standing, 1 = cracked, 2 = popped.
  const queue = new Int32Array(n);
  const hitBy = new Int32Array(n);
  const closure = (s: Uint8Array, hits: number[], c: number): Uint8Array => {
    const o = s.slice();
    let qn = 0;
    hitBy.fill(0);
    const hit = (j: number) => {
      if (o[j] === 2) return;
      if (bs[j].kind === 'armor' && s[j] === 0 && ++hitBy[j] < 2) { o[j] = 1; return; }
      o[j] = 2; queue[qn++] = j;
    };
    for (const j of hits) hit(j);
    for (let qi = 0; qi < qn; qi++) for (const j of nb[c][queue[qi]]) hit(j);
    return o;
  };
  const score = (s: Uint8Array) => { let k = 0; for (let j = 0; j < n; j++) if (s[j] === 2) k++; return k; };
  const distinct = (s: Uint8Array, c: number) => {
    const m = new Map<string, { i: number; s: Uint8Array }>();
    for (let i = 0; i < cands.length; i++) {
      const o = closure(s, cands[i].hits, c);
      const k = String.fromCharCode(...o);
      if (!m.has(k)) m.set(k, { i, s: o });
    }
    return [...m.values()];
  };
  // On the last tap nothing is saved for later, so touching more is never worse: skip any tap that
  // touches a subset of what another touches.
  const covers = (a: number[], b2: number[]) => b2.length <= a.length && b2.every((j) => a.includes(j));
  const last: number[] = [];
  for (let i = 0; i < cands.length; i++) {
    if (!cands.some((o, k) => k !== i && covers(o.hits, cands[i].hits) && (o.hits.length > cands[i].hits.length || k < i))) last.push(i);
  }
  const s0 = new Uint8Array(n);
  let best: Line = { score: -1, taps: [], counts: [] };
  const lvl1 = distinct(s0, 0);
  const tried = new Set<string>(); // the same board after two taps, reached two ways, is tried once
  for (const a of lvl1) {
    const sa = score(a.s);
    for (const m of distinct(a.s, 1)) {
      const k = String.fromCharCode(...m.s);
      if (tried.has(k)) continue;
      tried.add(k);
      const sm = score(m.s);
      for (const i of last) {
        const v = score(closure(m.s, cands[i].hits, 2));
        if (v > best.score) best = { score: v, taps: [a.i, m.i, i].map((t) => [cands[t].x, cands[t].y]), counts: [sa, sm - sa, v - sm] };
      }
    }
  }
  return best;
}
