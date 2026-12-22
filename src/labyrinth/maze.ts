// A round maze. Corridors are cut into arcs by radial barriers; gates in the wall rings join arcs.
// Random gates are opened until everything is connected with no loops (a perfect maze), then the one
// route from the west gate to the centre is read off. Many are drawn and the best route is kept.
import { CORR_N, CORR_W, COURSES, PITCH, RINGS, TAU, WALL_T, type Rng, angDiff, corrR, mod, ringN, ringR } from './layout';

export type Leg =
  | { kind: 'arc'; c: number; a0: number; a1: number } // along corridor c; angles unwrapped, so a1 - a0 is the real turn
  | { kind: 'gate'; ring: number; slot: number; theta: number; inward: boolean };

export interface Maze {
  gates: Uint8Array[]; // per ring, 1 = open
  bars: Uint8Array[]; // per corridor, 1 = barrier up
  route: Leg[];
  length: number;
}

interface Arc { c: number; from: number; span: number }

function attempt(rand: Rng, dense: number): Maze | null {
  const bars: Uint8Array[] = [];
  const barAng: number[][] = [];
  const arcs: Arc[] = [];
  const first: number[] = [];
  for (let c = 0; c < COURSES; c++) {
    const n = CORR_N[c];
    const want = Math.max(1, Math.round((1.1 + c * 0.42) * dense + rand.range(-0.6, 0.6)));
    const b = new Uint8Array(n);
    const ang: number[] = [];
    const base = rand.f() * TAU;
    for (let k = 0; k < want; k++) {
      const slot = mod(Math.round(((base + ((k + rand.range(-0.27, 0.27)) * TAU) / want) / TAU) * n), n);
      if (!b[slot]) { b[slot] = 1; ang.push((slot * TAU) / n); }
    }
    ang.sort((x, y) => x - y);
    first.push(arcs.length);
    ang.forEach((a, i) => arcs.push({ c, from: a, span: i + 1 < ang.length ? ang[i + 1] - a : ang[0] + TAU - a }));
    bars.push(b); barAng.push(ang);
  }
  const OUT = arcs.length, CENTRE = arcs.length + 1;
  const arcAt = (c: number, th: number) => {
    const ang = barAng[c];
    let i = ang.length - 1;
    const t = mod(th, TAU);
    for (let k = 0; k < ang.length; k++) if (t >= ang[k]) i = k;
    return first[c] + i;
  };
  const clear = (c: number, th: number) => c < 0 || c >= COURSES || barAng[c].every((a) => Math.abs(angDiff(a, th)) * corrR(c) > 1.95);

  const parent = Array.from({ length: arcs.length + 2 }, (_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const gates = Array.from({ length: RINGS }, (_, i) => new Uint8Array(ringN(i)));
  const links: { ring: number; slot: number; a: number; b: number }[] = [];
  const open = (ring: number, slot: number) => {
    const th = (slot * TAU) / ringN(ring);
    const a = ring === 0 ? CENTRE : arcAt(ring - 1, th), b = ring === RINGS - 1 ? OUT : arcAt(ring, th);
    if (find(a) === find(b)) return false;
    parent[find(a)] = find(b);
    gates[ring][slot] = 1;
    links.push({ ring, slot, a, b });
    return true;
  };
  const west = ringN(RINGS - 1) / 2;
  if (!clear(COURSES - 1, Math.PI)) return null;
  open(RINGS - 1, west);
  const cand: [number, number][] = [];
  for (let i = 1; i < RINGS - 1; i++) {
    for (let s = 0; s < ringN(i); s++) {
      const th = (s * TAU) / ringN(i);
      if (clear(i - 1, th) && clear(i, th)) cand.push([i, s]);
    }
  }
  rand.shuffle(cand);
  const c0: number[] = [];
  for (let s = 0; s < ringN(0); s++) if (clear(0, (s * TAU) / ringN(0))) c0.push(s);
  if (!c0.length) return null;
  open(0, rand.pick(c0));
  for (const [i, s] of cand) open(i, s);
  for (let i = 0; i < parent.length; i++) if (find(i) !== find(0)) return null;

  // Walk the tree from outside to the centre.
  const back = new Map<number, { from: number; link: (typeof links)[number] }>();
  const queue = [OUT];
  const seen = new Set(queue);
  while (queue.length) {
    const x = queue.shift()!;
    for (const l of links) {
      const y = l.a === x ? l.b : l.b === x ? l.a : -1;
      if (y >= 0 && !seen.has(y)) { seen.add(y); back.set(y, { from: x, link: l }); queue.push(y); }
    }
  }
  const hops: { node: number; link: (typeof links)[number] }[] = [];
  for (let x = CENTRE; x !== OUT;) { const b = back.get(x)!; hops.unshift({ node: x, link: b.link }); x = b.from; }

  const route: Leg[] = [];
  let length = 0, prev = OUT, short = 0, out = 0, longest = 0;
  for (let h = 0; h < hops.length; h++) {
    const { node, link } = hops[h];
    const th = (link.slot * TAU) / ringN(link.ring);
    if (prev !== OUT) {
      const arc = arcs[prev];
      const last = route[route.length - 1] as Extract<Leg, { kind: 'gate' }>;
      const a0 = arc.from + mod(last.theta - arc.from, TAU), a1 = arc.from + mod(th - arc.from, TAU);
      const len = Math.abs(a1 - a0) * corrR(arc.c);
      if (len < 2.2) short++;
      longest = Math.max(longest, len);
      length += len;
      route.push({ kind: 'arc', c: arc.c, a0, a1 });
    }
    const inward = link.ring === RINGS - 1 ? prev === OUT : node === link.a;
    if (!inward) out++;
    route.push({ kind: 'gate', ring: link.ring, slot: link.slot, theta: th, inward });
    length += PITCH;
    prev = node;
  }
  if (short > 0 || longest > 62) return null;
  // A good route wanders: long enough to watch, with a few turns back outward.
  const quality = Math.abs(length - 152) / 40 + Math.abs(out - 2.5) * 0.35;
  return { gates, bars, route, length: length + quality * 1e6 }; // quality smuggled out for the picker
}

/** The best of many random mazes. `dense` scales how many barriers there are. */
export function genMaze(rand: Rng, dense = 1, tries = 260): Maze {
  let best: Maze | null = null, score = Infinity;
  for (let i = 0; i < tries || !best; i++) {
    const m = attempt(rand, dense);
    if (!m) continue;
    const q = Math.floor(m.length / 1e6 * 1e3) / 1e3;
    if (m.length < score) { score = m.length; best = m; }
    if (q < 0.12) break;
  }
  best!.length = routeLength(best!.route);
  return best!;
}

export function routeLength(route: Leg[]) {
  let L = 0;
  for (const l of route) L += l.kind === 'gate' ? PITCH : Math.abs(l.a1 - l.a0) * corrR(l.c);
  return L;
}

/** The middle line of the route, from outside the west gate to the centre, rounded at the corners. */
export function routePath(route: Leg[], fromX: number): { x: Float32Array; z: Float32Array; step: number; gateS: number[] } {
  const step = 0.05;
  const xs: number[] = [], zs: number[] = [];
  const gateS: number[] = [];
  const outer = corrR(COURSES - 1);
  const line = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / step));
    for (let i = 0; i < n; i++) { xs.push(x0 + ((x1 - x0) * i) / n); zs.push(z0 + ((z1 - z0) * i) / n); }
  };
  line(-fromX, 0, -(outer + PITCH), 0);
  for (const l of route) {
    if (l.kind === 'arc') {
      const R = corrR(l.c), n = Math.max(1, Math.round((Math.abs(l.a1 - l.a0) * R) / step));
      for (let i = 0; i < n; i++) { const a = l.a0 + ((l.a1 - l.a0) * i) / n; xs.push(R * Math.cos(a)); zs.push(R * Math.sin(a)); }
    } else {
      const hi = ringR(l.ring) + PITCH / 2, lo = ringR(l.ring) - PITCH / 2;
      const [a, b] = l.inward ? [hi, l.ring === 0 ? 0 : lo] : [lo, hi];
      gateS.push(xs.length + Math.round((PITCH / 2) / step));
      const c = Math.cos(l.theta), s = Math.sin(l.theta);
      line(a * c, a * s, b * c, b * s);
    }
  }
  xs.push(0); zs.push(0);
  // Two passes of a moving average round the corners without leaving the corridor.
  let X = Float64Array.from(xs), Z = Float64Array.from(zs);
  const w = Math.round((CORR_W * 0.42 + WALL_T * 0.1) / step);
  for (let pass = 0; pass < 2; pass++) {
    const nx = new Float64Array(X.length), nz = new Float64Array(X.length);
    let sx = 0, sz = 0, cnt = 0, lo = 0, hi = -1;
    for (let i = 0; i < X.length; i++) {
      const h = Math.min(w, i, X.length - 1 - i);
      while (hi < i + h) { hi++; sx += X[hi]; sz += Z[hi]; cnt++; }
      while (lo < i - h) { sx -= X[lo]; sz -= Z[lo]; cnt--; lo++; }
      while (hi > i + h) { sx -= X[hi]; sz -= Z[hi]; cnt--; hi--; }
      nx[i] = sx / cnt; nz[i] = sz / cnt;
    }
    X = nx; Z = nz;
  }
  return { x: Float32Array.from(X), z: Float32Array.from(Z), step, gateS };
}
