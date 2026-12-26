// One land as one small file. Every number is rounded to a fixed step and foretold from the ones before it,
// so little is left to store, and the browser's own unzip does the rest. One description serves writing and
// reading, so the two cannot drift apart. The planner reads its own file back and checks that, not what it
// had in mind.
import { FH, FW, H, measure, W } from './paper';
import type { Bed, Field, Grove, House, Lamp, Line, Plan, Pt, Rail, Road, Smoke, TreeKind } from './types';

export const FORMAT = 2;
/** How a column is kept: words, or numbers rounded to a step and foretold from none, one or two before. */
type Col = 'word' | [step: number, order?: 0 | 1 | 2];
type Cols<T> = { [K in keyof T]-?: Col };

/** Writes numbers one after the other, or reads them back in the same order. */
class Tape {
  private out: Uint8Array[] = []; private at = 0;
  constructor(private from?: Uint8Array) {}
  /** Given a list it writes it; reading, it needs none. Whole numbers only. */
  ints(v?: ArrayLike<number>, order: 0 | 1 | 2 = 0): Int32Array {
    if (this.from) {
      const b = this.from, o = this.at, n = b[o] | (b[o + 1] << 8) | (b[o + 2] << 16), planes = b[o + 3], r = new Int32Array(n); let p = o + 4;
      for (let k = 0; k < planes; k++) for (let i = 0; i < n; i++) r[i] |= b[p++] << (8 * k);
      let a = 0, c = 0; for (let i = 0; i < n; i++) { const d = (r[i] >>> 1) ^ -(r[i] & 1), e = order === 0 ? d : order === 1 ? d + a : d + 2 * a - c; r[i] = e; c = a; a = e; }
      this.at = p; return r;
    }
    const n = v!.length, z = new Uint32Array(n); let a = 0, c = 0, top = 0;
    for (let i = 0; i < n; i++) { const e = v![i], d = order === 0 ? e : order === 1 ? e - a : e - 2 * a + c, q = ((d << 1) ^ (d >> 31)) >>> 0; if (d !== (d | 0)) throw new Error('Only whole numbers can be packed, not ' + d); z[i] = q; if (q > top) top = q; c = a; a = e; }
    const planes = top > 0xffffff ? 4 : top > 0xffff ? 3 : top > 0xff ? 2 : 1, b = new Uint8Array(4 + planes * n); b.set([n & 255, (n >> 8) & 255, n >> 16, planes]); let p = 4;
    for (let k = 0; k < planes; k++) for (let i = 0; i < n; i++) b[p++] = z[i] >>> (8 * k);
    this.out.push(b); return Int32Array.from(v!);
  }
  nums(v: number[] | undefined, step: number, order: 0 | 1 | 2 = 0): number[] { return Array.from(this.ints(v?.map((x) => Math.round(x / step)), order), (x) => x * step); }
  /** Bytes as they are. */
  raw(v?: Uint8Array): Uint8Array<ArrayBuffer> {
    if (this.from) { const b = this.from, o = this.at, n = b[o] | (b[o + 1] << 8) | (b[o + 2] << 16); this.at = o + 3 + n; return new Uint8Array(b.slice(o + 3, o + 3 + n)); }
    const n = v!.length; this.out.push(Uint8Array.of(n & 255, (n >> 8) & 255, n >> 16), v!); return new Uint8Array(v!);
  }
  /** Small things; numbers keep four decimals. */
  json<T>(v?: T): T { return JSON.parse(new TextDecoder().decode(this.raw(this.from ? undefined : new TextEncoder().encode(JSON.stringify(v, (_, x) => (typeof x === 'number' ? Math.round(x * 1e4) / 1e4 : x)))))); }
  words(v?: string[]): string[] { const dict = this.json(v && [...new Set(v)]); return Array.from(this.ints(v?.map((x) => dict.indexOf(x))), (i) => dict[i]); }
  /** A list of things, kept property by property. A number left out counts as 0. */
  rows<T extends object>(v: T[] | undefined, cols: Cols<T>): T[] {
    let o: Record<string, unknown>[] = []; for (const k in cols) { const c = cols[k] as Col, got = v?.map((r) => r[k] ?? 0), back = c === 'word' ? this.words(got as string[]) : this.nums(got as number[], c[0], c[1]); if (!o.length) o = back.map(() => ({})); back.forEach((x, i) => { o[i][k] = x; }); }
    return o as T[];
  }
  bytes(): Uint8Array { const b = new Uint8Array(this.out.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of this.out) { b.set(x, p); p += x.length; } return b; }
  /** Whether everything was read. */
  get spent(): boolean { return this.at === this.from?.length; }
}

export const GRAIN = 1024; // the height field is kept in this many steps per level
/** Foretold from the three cells before, which on smooth land leaves next to nothing. */
function field(t: Tape, f?: Float32Array): Float32Array {
  const n = FW * FH, guess = (q: Int32Array, i: number) => { const x = i % FW; return i < FW ? (x ? q[i - 1] : 0) : x ? q[i - 1] + q[i - FW] - q[i - FW - 1] : q[i - FW]; };
  if (f) { const q = Int32Array.from(f, (v) => Math.round(v * GRAIN)); t.ints(q.map((v, i) => v - guess(q, i))); return f; }
  const q = t.ints(), o = new Float32Array(n); for (let i = 0; i < n; i++) { q[i] += guess(q, i); o[i] = q[i] / GRAIN; } return o;
}
/** Lines end to end, each with its own number of points. */
function lines(t: Tape, v: ArrayLike<number>[][] | undefined, step: number): Pt[][] {
  const n = t.ints(v?.map((l) => l.length)), all = v?.flat(), x = t.nums(all?.map((p) => p[0]), step, 2), y = t.nums(all?.map((p) => p[1]), step, 2); let o = 0; return Array.from(n, (k) => Array.from({ length: k }, (): Pt => [x[o], y[o++]]));
}
/** One number for every point of some lines. */
function alongside(t: Tape, on: Pt[][], v: ArrayLike<number>[] | undefined, step: number, order: 0 | 1 | 2): number[][] { const all = t.nums(v?.flatMap((l) => Array.from(l)), step, order); let o = 0; return on.map((l) => all.slice(o, (o += l.length))); }

const NEVER = 255, KINDS: TreeKind[] = ['leaf', 'fir', 'palm', 'flat', 'bush', 'reed'];
/** Trees go row by row over the map: which cell, and where in it. */
function grove(t: Tape, kind: TreeKind, v?: Grove): Grove {
  const F = 64, at = v && Array.from(v.x, (x, i) => ({ i, X: Math.round(x * F), Y: Math.round(v.y[i] * F) })).sort((a, b) => (a.Y >> 6) - (b.Y >> 6) || a.X - b.X || a.Y - b.Y || a.i - b.i), time = (a: ArrayLike<number>) => at && Uint8Array.from(at, (q) => (a[q.i] > 1 ? NEVER : Math.round(a[q.i] * 250)));
  const c = t.ints(at?.map((q) => (q.Y >> 6) * W + (q.X >> 6)), 1), fx = t.raw(at && Uint8Array.from(at, (q) => q.X & 63)), fy = t.raw(at && Uint8Array.from(at, (q) => q.Y & 63)), s = t.raw(at && Uint8Array.from(at, (q) => Math.round(v!.s[q.i] * 100))), col = t.raw(at && Uint8Array.from(at, (q) => v!.c[q.i])), from = t.raw(v && time(v.from)), gone = t.raw(v && time(v.gone));
  const back = (b: Uint8Array) => Float32Array.from(b, (x) => (x === NEVER ? 9 : x / 250)); return { kind, x: Float32Array.from(c, (q, i) => (q % W) + fx[i] / F), y: Float32Array.from(c, (q, i) => Math.floor(q / W) + fy[i] / F), s: Float32Array.from(s, (x) => x / 100), c: col, from: back(from), gone: back(gone) };
}

const P9 = 1 / 512, P8 = 1 / 256, Y = 1 / 1024;
const HOUSE: Cols<House> = { m: 'word', x: [P8, 1], y: [P8, 1], gy: [Y, 1], th: [P9, 1], s: [1 / 128], sy: [1 / 128], w: 'word', r: 'word', at: [P8], gone: [P8], o: [P8] };
const LAMP: Cols<Lamp> = { x: [P8, 1], y: [P8, 1], gy: [Y, 1], at: [P8, 1], up: [1 / 128], c: 'word', k: [1 / 16], s: [1 / 128], post: [1], v: [1 / 128], h: [1 / 128] };
const SMOKE: Cols<Smoke> = { x: [P8, 1], z: [P8, 1], gy: [Y, 1], up: [1 / 128], at: [P8], small: [1] };
type Flat = Omit<Field, 'q'> & Record<'x0' | 'y0' | 'x1' | 'y1' | 'x2' | 'y2' | 'x3' | 'y3', number>;
const FIELD: Cols<Flat> = { x0: [P9, 1], y0: [P9, 1], x1: [P9], y1: [P9], x2: [P9], y2: [P9], x3: [P9], y3: [P9], y: [Y, 1], h: [P9], c: 'word', kind: [1], at: [P8], gone: [P8], dir: [P8, 1] };
/** The other corners are kept as steps from the first. */
const flat = ({ q: [a, b, c, d], ...f }: Field): Flat => { const X = Math.round(a[0] / P9) * P9, Z = Math.round(a[1] / P9) * P9; return { ...f, x0: a[0], y0: a[1], x1: b[0] - X, y1: b[1] - Z, x2: c[0] - X, y2: c[1] - Z, x3: d[0] - X, y3: d[1] - Z }; };
const corners = ({ x0, y0, x1, y1, x2, y2, x3, y3, ...f }: Flat): Field => ({ ...f, q: [[x0, y0], [x0 + x1, y0 + y1], [x0 + x2, y0 + y2], [x0 + x3, y0 + y3]] });

/** The whole file, in order: given a plan it writes it, without one it reads it. */
function run(t: Tape, p?: Plan): Plan {
  const m = p?.maps, head = t.json(p && { format: FORMAT, seed: p.seed, towns: p.towns, ships: p.ships, clouds: p.clouds, rose: p.rose, channel: [...m!.channel], colours: p.woods.colours }); if (head.format !== FORMAT) throw new Error('This land was packed in another way (' + head.format + ').');
  const f = field(t, m?.field), clim = t.raw(m?.clim), lake = t.raw(m?.lake);
  const bed = lines(t, m?.rivers, 1 / 64), half = alongside(t, bed, m?.rivers.map((r) => r.map((q) => q[2])), 1 / 128, 1), rivers = bed.map((r, i): Bed => r.map((q, j) => [q[0], q[1], half[i][j]]));
  const houses = t.rows(p?.houses, HOUSE), fields = t.rows(p?.fields.map(flat), FIELD).map(corners), lamps = t.rows(p?.lamps, LAMP), smoke = t.rows(p?.smoke, SMOKE);
  const groves = KINDS.map((k) => grove(t, k, p?.woods.groves.find((g) => g.kind === k) ?? (p && { kind: k, x: new Float32Array(), y: new Float32Array(), s: new Float32Array(), c: new Uint8Array(), from: new Float32Array(), gone: new Float32Array() })));
  const line = <T extends Line, K extends keyof T>(v: T[] | undefined, own: K[]): T[] => { const more = t.json(v?.map((l) => own.map((k) => l[k] ?? null))), pts = lines(t, v, P9), y = alongside(t, pts, v?.map((l) => l.y!), Y, 2); return pts.map((q, i) => { const l = measure(q as Line) as T; l.y = y[i]; own.forEach((k, j) => { if (more[i][j] !== null) l[k] = more[i][j] as T[K]; }); return l; }); };
  const rails = line<Rail, 't0' | 'ta' | 'tb' | 'caps' | 'arch' | 'spans'>(p?.rails, ['t0', 'ta', 'tb', 'caps', 'arch', 'spans']), over = alongside(t, rails, p?.rails.map((r) => r.over), 1, 0); rails.forEach((r, i) => { r.over = Uint8Array.from(over[i]); });
  const roads = line<Road, 'late' | 'bridges'>(p?.roads, ['late', 'bridges']), gone = alongside(t, roads, p?.roads.map((r) => r.gone), P8, 1); roads.forEach((r, i) => { r.gone = gone[i]; });
  const seaways = line<Line, never>(p?.seaways, []);
  return { seed: head.seed, maps: { field: f, clim: clim, channel: Int8Array.from(head.channel), lake, rivers }, towns: head.towns, rails, roads, houses, fields, lamps, smoke, woods: { colours: head.colours, groves }, ships: head.ships, seaways, clouds: head.clouds, rose: head.rose };
}
export const pack = (p: Plan): Uint8Array => { if (p.maps.clim.length !== W * H) throw new Error('Not a whole land.'); const t = new Tape(); run(t, p); return t.bytes(); };
export const unpack = (b: Uint8Array): Plan => { const t = new Tape(b), p = run(t); if (!t.spent) throw new Error('This file does not end where it should.'); return p; };
