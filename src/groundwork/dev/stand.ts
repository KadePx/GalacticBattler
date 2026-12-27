// A keeper and pages in one process, on a clock that only moves when it is told to: for the tests in this folder.
// Words take their time between them, lines can break, and the keeper can be put to sleep at any moment.
import { Keeper, type Box, type Ear, type Mark } from '../server/keeper';
import type { Commons } from '../game/commons';
import { Link, type Wire } from '../game/link';
import { fs, node } from './node';

declare const setImmediate: (f: () => void) => void;
/** Lets everything go on that waits for nothing but its turn. */
const turn = () => new Promise<void>((r) => setImmediate(r));
export class Clock {
  now = 1_767_000_000_000; private q: { at: number; k: number; f: () => void }[] = []; private k = 0; private busy = new Set<Promise<unknown>>();
  after(ms: number, f: () => void): void { const e = { at: this.now + Math.max(0, ms), k: this.k++, f }; let a = 0, b = this.q.length; while (a < b) { const m = (a + b) >> 1; if (this.q[m].at < e.at || (this.q[m].at === e.at && this.q[m].k < e.k)) a = m + 1; else b = m; } this.q.splice(a, 0, e); }
  /** Time stands still until this is done. */
  hold<T>(p: Promise<T>): Promise<T> { this.busy.add(p); void p.catch(() => undefined).then(() => this.busy.delete(p)); return p; }
  private async calm(): Promise<void> { await turn(); while (this.busy.size) { await Promise.allSettled([...this.busy]); await turn(); } }
  async run(ms: number): Promise<void> { const end = this.now + ms; await this.calm(); for (let e = this.q[0]; e && e.at <= end; e = this.q[0]) { this.q.shift(); this.now = Math.max(this.now, e.at); e.f(); await this.calm(); } this.now = end; }
  /** Runs until something is there. */
  async till<T>(p: Promise<T>, most = 6e7): Promise<T> { let r: { v: T } | null = null, bad: { e: unknown } | null = null; p.then((v) => { r = { v }; }, (e: unknown) => { bad = { e }; }); await this.calm(); for (const end = this.now + most; !r && !bad;) { if (this.now > end) throw new Error('It never came'); await this.run(Math.max(1, (this.q[0]?.at ?? this.now + 1000) - this.now)); } if (bad) throw (bad as { e: unknown }).e; return (r as unknown as { v: T }).v; }
}
interface Stmt { all(...v: unknown[]): Record<string, unknown>[] }
const { DatabaseSync } = node.getBuiltinModule('node:sqlite') as { DatabaseSync: new (f: string) => { prepare(q: string): Stmt } };
export function database(file = ':memory:'): Box['sql'] { const db = new DatabaseSync(file), known = new Map<string, Stmt>(); return (q, ...v) => { let s = known.get(q); if (!s) known.set(q, (s = db.prepare(q))); return s.all(...v.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x))); }; }

export interface Plug extends Ear { net: string; dead: boolean; page: { said(text: string): void; ended(code?: number): void }; lag: () => number; /** When the last words arrive, on their way there and back: later ones never overtake them. */ out: number; in: number }
export class Stand {
  readonly clock = new Clock(); readonly ears: Plug[] = []; keeper!: Keeper; readonly sql: Box['sql']; /** Whether pages reach the keeper at all, and whether they can have a line to it. */ up = true; lines = true; /** Networks from which nobody gets through. */ readonly cut = new Set<string>(); /** Words that went to the pages. */ said = 0; words = 0;
  constructor(readonly land: number, readonly minute: number, private more: Partial<Box> = {}, sql = database()) { this.sql = sql; this.wake(); }
  /** The keeper forgets everything it only had in its head. Those who listen stay. */
  wake(): void { this.keeper = new Keeper({ sql: this.sql, now: () => this.clock.now, ears: () => this.ears, bring: async (n) => fs.readFileSync(`workers/groundwork/ground/${n}.bin`).slice().buffer, land: this.land, minute: this.minute, key: 'dev', ...this.more }); }
  /** The land the keeper has. */
  get world(): Commons { return (this.keeper as unknown as { w: Commons }).w; }
  wire(net: string, lag: () => number = () => 40, skew = 0): Wire {
    const { clock } = this; return {
      now: () => clock.now - skew, after: (ms, f) => clock.after(ms, f),
      ask: (path, body) => new Promise((yes, no) => { clock.after(lag(), () => { if (!this.up || this.cut.has(net)) { no(new Error('Nobody there')); return; } void clock.hold(this.keeper.handle(new Request(`http://x/api/gw/${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : undefined), net).then((r) => r.json())).then((m) => clock.after(lag(), () => yes(m as Record<string, unknown>)), no); }); }),
      open: (on) => {
        if (!this.lines) return null; const p: Plug = { net, dead: false, mark: { net } as Mark, page: on, lag, out: 0, in: 0, send: (text) => { this.said++; this.words += text.length; p.out = Math.max(p.out, clock.now + lag()); clock.after(p.out - clock.now, () => { if (!p.dead) on.said(text); }); }, close: (code) => this.hang(p, true, code) };
        clock.after(lag(), () => { if (!this.up || this.cut.has(net) || !this.keeper.room(net)) { p.dead = true; on.ended(); return; } if (p.dead) return; this.ears.push(p); on.ready(); });
        return { send: (text) => { if (p.dead) return; p.in = Math.max(p.in, clock.now + lag()); clock.after(p.in - clock.now, () => { if (p.dead || !this.up || this.cut.has(net)) return; if (text === 'ping') p.send('pong'); else void clock.hold(this.keeper.hear(p, text)); }); }, end: () => this.hang(p, false) };
      },
    };
  }
  /** A line ends. tell: the page hears of it. */
  hang(p: Plug, tell: boolean, code = 1006): void { if (p.dead) return; p.dead = true; const i = this.ears.indexOf(p); if (i >= 0) { this.ears.splice(i, 1); this.keeper.left(p); } if (tell) this.clock.after(p.lag(), () => p.page.ended(code)); }
  link(name: string, net = `net-${name}`, lag?: () => number, skew?: number, renew: (why: string) => void = () => undefined): Link { return new Link(this.wire(net, lag, skew), idOf(name), renew); }
  /** Asks the keeper as a page would, without one. */
  async ask(path: string): Promise<Record<string, unknown>> { const r = await this.clock.hold(this.keeper.handle(new Request(`http://x/api/gw/${path}`), 'home')); return (await r.json()) as Record<string, unknown>; }
  /** Asks the keeper as whoever looks after the world. */
  async admin(path: string, body?: object, key = 'dev'): Promise<Record<string, unknown>> { const r = await this.clock.hold(this.keeper.handle(new Request(`http://x/api/gw/admin/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-admin-key': key }, ...(body ? { body: JSON.stringify(body) } : {}) }), 'home')); return (await r.json()) as Record<string, unknown>; }
}
/** The secret number of a test player. */
export const idOf = (name: string): string => { let h = ''; for (let i = 0; h.length < 32; i++) h += ((name.charCodeAt(i % name.length) * 7919 + i * 104729) % 65536).toString(16).padStart(4, '0'); return h.slice(0, 32); };
export class Checks { bad = 0; good = 0; constructor(private loud = false) {} ok(yes: boolean, what: string): boolean { if (yes) this.good++; else this.bad++; if (!yes || this.loud) console.log(`${yes ? '  ok  ' : '  FAIL'} ${what}`); return yes; } }
