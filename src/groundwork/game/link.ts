// The page's end of the shared world. It gets the land from the keeper once, then only hears of orders, and runs the
// same rules by the same clock, a moment behind. An order that comes too late for its minute is no harm: the land goes
// back to the last half hour and runs again. On every half hour both ends compare what they have; if that differs, the
// page gets the land anew. How the words travel is not its business: see Wire.
import { Commons, CROWDED, printOf, RULES, type Crowd, type Entry, type Order } from './commons';
import type { Board } from './net';

type Words = Record<string, unknown>;
export interface Wire {
  /** Milliseconds that never jump. */ now(): number;
  /** Asks the keeper for something, or hands it something. Throws where nothing comes back. */ ask(path: string, body?: object): Promise<Words>;
  /** Opens a line on which the keeper speaks by itself. Null where there is no such thing. */ open(on: { ready(): void; said(text: string): void; ended(code?: number): void }): { send(text: string): void; end(): void } | null;
  after(ms: number, f: () => void): void;
}
/** new: nothing is there yet. live: the line is open. slow: there is no line, and the page asks now and then. lost: nobody answers. old: this page is over, only a new one helps. */
export type State = 'new' | 'live' | 'slow' | 'lost' | 'old';
/** Why a page is over: the past was changed, the page is older than the land, or the land is open in too many windows. */
export type Over = 'era' | 'old' | 'many';
export interface Eye { x: number; y: number; at: number }
/** How far the page stays behind the keeper; how often it makes sure that somebody is there, and how long it waits for that; how long for an answer. In milliseconds. */
const BEHIND = 1500, PULSE = 25000, DEAF = 12000, ANSWER = 15000, POLL = 8000;
/** So many minutes in one go: a page that was hidden for hours catches up over a few frames. */
const GO = 240;
const nap = [1000, 2000, 4000, 8000, 15000];

export class Link {
  world!: Commons; me = 0; /** Whoever is not allowed to build any more. */ off = false; shut = ''; state: State = 'new'; /** How many people look at the land right now, oneself among them. */ here = 1; /** Where the others look, by their number. */ readonly eyes = new Map<number, Eye>();
  /** The public half of the check whether somebody is a person; empty where there is none. */ human = ''; minute = 60000; /** How often the page and the keeper compared notes, and how often they were not of one mind. */ noted = 0; odd = 0; /** How often the land had to go back for an order, and how often the keeper had to give it anew. */ again = 0; fresh = 0;
  private era = 0; private offs: number[] = []; private line: { send(text: string): void; end(): void } | null = null; private heard = 0; private tries = 0; private polls = false; /** The land is not the right one: it stands still until a new one has come. */ private sick = false;
  /** Orders that wait for their minute, those that are in since the older copy, and the last number of all. */
  private wait: Entry[] = []; private done: Entry[] = []; private last = 0;
  /** The land on the last two half hours, before anybody gave an order. */
  private copies: { tick: number; seq: number; text: string }[] = []; private checks = new Map<number, string>();
  private k = 0; private asked = new Map<number, (r: { no: string } | { seq: number }) => void>(); private until: { seq: number; f: () => void }[] = [];
  constructor(private wire: Wire, private id: string, /** Only a new page helps. */ private renew: (why: Over) => void, /** Hears of every order that is new to the page. */ private news: (e: Entry, no: string) => void = () => undefined) {}

  // ---------- coming in ----------
  /** Gets the land. tell hears how many minutes the keeper still has to catch up. */
  async begin(tell: (left: number) => void = () => undefined): Promise<Board> { const m = await this.get(tell, 3); this.world = new Commons(m.board as Board, m.state as Crowd); this.take(m); this.call(); return m.board as Board; }
  /** The whole land. tell: how many minutes of it the keeper has yet to work out, or -1 while nobody answers. most: how often it is asked again before giving up. */
  private async get(tell: (left: number) => void, most = 6): Promise<Words> { for (let i = 0; ; i++) { const m = await this.wire.ask('world').catch((e: unknown) => { if (i >= most) throw e; return null; }); if (m && !m.busy && !m.error) { if (m.v !== RULES) { this.over('old'); throw new Error('This page is too old'); } return m; } if (m?.busy) { tell(Number(m.left)); i = 0; } else { if (i >= most) throw new Error('No land came'); tell(-1); } await new Promise<void>((r) => this.wire.after(m?.busy ? 700 : nap[Math.min(i, 4)], r)); } }
  private take(m: Words): void {
    this.era = m.era as number; this.minute = m.minute as number; this.human = String(m.human ?? ''); this.shut = String(m.shut ?? ''); this.heard = this.wire.now(); this.clock(m.now); this.checks.clear(); this.wait = []; this.done = []; this.last = m.seq as number; this.copies = [{ tick: this.world.s.tick, seq: this.last, text: JSON.stringify(this.world.s) }]; this.reached(this.last); for (const e of m.l as Entry[]) this.enter(e);
  }
  /** The land is not what the keeper has, or too much has happened meanwhile. */
  private async anew(): Promise<void> {
    if (this.sick) return; this.sick = true; this.wait = []; for (;;) { const m = await this.get(() => undefined).catch(() => null); if (this.state === 'old') return; if (m && m.era !== this.era) { this.over('era'); return; } if (m) { this.world.restore(m.state as Crowd); this.sick = false; this.fresh++; this.take(m); break; } await new Promise<void>((r) => this.wire.after(POLL, r)); }
    this.greet(); // for what has come meanwhile
  }
  /** Nothing more can be done here: only a new page helps. */
  private over(why: Over): void { if (this.state === 'old') return; this.end(); this.renew(why); }
  private greet(): void { if (this.line) this.say({ t: 'hi', v: RULES, id: this.id, era: this.era, seq: this.last }); }

  // ---------- the clock ----------
  /** What the keeper's clock says. Words take time to arrive, so the one that was quickest of the last few is right. */
  private clock(now: unknown): void { if (typeof now !== 'number') return; this.offs.push(now - this.wire.now()); if (this.offs.length > 8) this.offs.shift(); }
  private age(): number { return Math.max(...this.offs) + this.wire.now(); }
  /** How far the present minute has gone, from 0 to 1. */
  get part(): number { return Math.min(1, Math.max(0, (this.age() - BEHIND) / this.minute - this.world.s.tick)); }
  /** Runs the land on to now. Gives whether it has arrived there. */
  run(): boolean {
    const { world: w } = this; if (!w || this.sick) return false; let goal = this.wait.length ? this.wait[this.wait.length - 1].tick : 0; // an order from a minute shows that the keeper is through with those before it
    goal = Math.max(goal, Math.floor((Math.min(this.age(), Math.max(...this.offs) + this.heard + PULSE * 2) - BEHIND) / this.minute)); // where nothing is heard for a while, time stands still
    if (this.wait.length && this.wait[0].tick < w.s.tick) { this.back(); return false; }
    for (let n = 0; ; n++) { while (this.wait.length && this.wait[0].tick <= w.s.tick) this.put(this.wait.shift()!); if (w.s.tick >= goal) { this.check(); return true; } if (n >= GO) return false; w.pass(); if (w.round) this.copy(); }
  }
  /** old: the page has told of it before. */
  private put(e: Entry, old = false): void { const no = this.world.apply(e); this.done.push(e); if (!old) this.news(e, no); this.reached(e.seq); }
  private reached(seq: number): void { const l = this.until; this.until = l.filter((u) => u.seq > seq); for (const u of l) if (u.seq <= seq) u.f(); }
  private copy(): void {
    const { tick } = this.world.s, text = JSON.stringify(this.world.s); this.copies.push({ tick, seq: this.done.length ? this.done[this.done.length - 1].seq : this.copies[this.copies.length - 1].seq, text }); if (this.copies.length > 2) { this.copies.shift(); const { seq } = this.copies[0]; this.done = this.done.filter((e) => e.seq > seq); }
  }
  /** Compares notes with the keeper, once every order from before is in. */
  private check(): void { for (const [tick, p] of Array.from(this.checks)) { if (tick > this.world.s.tick) continue; this.checks.delete(tick); const c = this.copies.find((x) => x.tick === tick); if (!c) continue; this.noted++; if (printOf(c.text) === p) continue; this.odd++; console.warn('[groundwork] the land differs from the keeper’s at minute', tick); void this.anew(); return; } }
  /** An order came after its minute: back to a copy from before it, and forward again. */
  private back(): void {
    const { tick } = this.wait[0], i = this.copies[1] && this.copies[1].tick <= tick ? 1 : this.copies[0].tick <= tick ? 0 : -1; if (i < 0) { void this.anew(); return; } const c = this.copies[i], now = this.world.s.tick, redo = this.done.filter((e) => e.seq > c.seq); this.again++; this.world.restore(JSON.parse(c.text) as Crowd); this.copies.length = i + 1; this.done = this.done.filter((e) => e.seq <= c.seq);
    const w = this.world, told = w.news.splice(0), again = new Set(redo); this.wait = [...redo, ...this.wait]; for (;;) { while (this.wait.length && this.wait[0].tick <= w.s.tick) { const e = this.wait.shift()!; this.put(e, again.has(e)); } if (w.s.tick >= now) break; w.pass(); if (w.round) this.copy(); } w.news.splice(0, w.news.length, ...told);
  }

  // ---------- the line ----------
  private call(): void {
    if (this.state === 'old' || this.rests) return; const mine = ++this.k, on = { ready: () => { if (mine !== this.lineNo) return; this.heard = this.wire.now(); this.greet(); this.pulse(mine); }, said: (text: string) => { if (mine === this.lineNo) this.hear(text); }, ended: (code?: number) => { if (mine !== this.lineNo) return; if (code === CROWDED) this.over('many'); else this.drop(); } }; this.lineNo = mine; this.line = this.wire.open(on); if (!this.line) this.drop();
  }
  private lineNo = 0;
  private say(m: object): void { this.line?.send(JSON.stringify(m)); }
  /** Asks now and then whether the other end is still there; the keeper need not wake up for that. */
  private pulse(mine: number): void { this.wire.after(PULSE, () => { if (mine !== this.lineNo || !this.line) return; const asked = this.wire.now(); this.line.send('ping'); this.wire.after(DEAF, () => { if (mine === this.lineNo && this.heard < asked) this.drop(); }); this.pulse(mine); }); }
  private cut(): void { const l = this.line; this.line = null; this.lineNo = 0; try { l?.end(); } catch { /* it has ended already */ } if (this.state === 'live') this.state = 'lost'; this.eyes.clear(); for (const f of this.asked.values()) f({ no: 'The connection broke. Look at the land before you try again' }); this.asked.clear(); }
  private drop(): void {
    this.cut(); if (this.state === 'old' || this.rests) return; const wait = nap[Math.min(this.tries++, nap.length - 1)]; if (this.tries > 1 && !this.polls) void this.poll(); this.wire.after(wait * (0.8 + 0.4 * Math.random()), () => { if (!this.line) this.call(); });
  }
  private rests = false;
  /** Nobody looks at the page: the line is given back, so that nobody counts as being here who is not. */
  rest(): void { if (this.rests || this.state === 'old') return; this.rests = true; this.cut(); }
  /** Somebody looks again, or the network is back: no waiting for the next try. */
  wake(): void { if (this.state === 'old' || this.state === 'new' || (!this.rests && this.line && this.wire.now() - this.heard < PULSE * 1.5)) return; this.rests = false; this.cut(); this.tries = 0; this.call(); }
  /** Where no line can be opened, the page asks for new orders every few seconds. */
  private async poll(): Promise<void> { this.polls = true; while (!this.calm()) { await this.fetch(); await new Promise<void>((r) => this.wire.after(POLL, r)); } this.polls = false; }
  /** Whether there is no need to ask. */
  private calm(): boolean { return this.state === 'live' || this.state === 'old' || this.rests; }
  private async fetch(): Promise<void> { const m = await this.wire.ask(`log?since=${this.last}&era=${this.era}`).catch(() => null); if (this.calm()) return; if (!m || m.error) { if (this.state === 'slow') this.state = 'lost'; return; } if (m.busy) return; this.heard = this.wire.now(); if (!this.fits(m)) return; this.clock(m.now); this.state = 'slow'; this.shut = String(m.shut ?? ''); for (const e of m.l as Entry[]) this.enter(e); }
  /** Whether what came goes on from what the page has. */
  private fits(m: Words): boolean { if (m.v !== undefined && m.v !== RULES) { this.over('old'); return false; } if (m.era !== undefined && m.era !== this.era) { this.over('era'); return false; } if (m.stale) { void this.anew(); return false; } return true; }
  private enter(e: Entry): void { if (this.sick || e.seq <= this.last) return; if (e.seq > this.last + 1) { this.greet(); return; } this.last = e.seq; this.wait.push(e); }
  private hear(text: string): void {
    this.heard = this.wire.now(); if (text === 'pong') return; let m: Words; try { m = JSON.parse(text) as Words; } catch { return; }
    if (m.t === 'new') { this.clock(m.now); for (const e of m.l as Entry[]) this.enter(e); } else if (m.t === 'said') { const f = this.asked.get(m.k as number); this.asked.delete(m.k as number); if (m.n) this.me = m.n as number; f?.(m.no ? { no: String(m.no) } : { seq: m.seq as number }); }
    else if (m.t === 'hi') { this.tries = 0; this.state = 'live'; this.me = m.n as number; this.off = !!m.off; this.shut = String(m.shut ?? ''); this.clock(m.now); this.eyes.clear(); for (const [n, x, y] of m.eyes as [number, number, number][]) this.eyes.set(n, { x, y, at: this.wire.now() }); if (this.fits(m)) for (const e of m.l as Entry[]) this.enter(e); }
    else if (m.t === 'eyes') for (const [n, x, y] of m.l as [number, number, number][]) this.eyes.set(n, { x, y, at: this.wire.now() }); else if (m.t === 'crowd') { this.here = m.here as number; if (m.gone) this.eyes.delete(m.gone as number); }
    else if (m.t === 'check') this.checks.set(m.tick as number, m.p as string); else if (m.t === 'stale') this.over('era'); else if (m.t === 'old') this.over('old'); else if (m.t === 'busy') this.wire.after(800, () => this.greet());
  }

  // ---------- going out ----------
  /** Wants something done. Gives the reason if it was not, or nothing once it is on the land. token: shows that somebody is a person. */
  async order(act: Order, token?: string): Promise<string> {
    let r: { no: string } | { seq: number }; if (this.line && this.state === 'live') r = await new Promise((yes) => { const k = ++this.k; this.asked.set(k, yes); this.say({ t: 'do', k, act, token }); this.wire.after(ANSWER, () => { if (this.asked.delete(k)) yes({ no: 'No answer came. Look at the land before you try again' }); }); });
    else { const m = await this.wire.ask('do', { id: this.id, act, token }).catch(() => null); if (!m || m.error) return 'Nobody answers. Is there a connection?'; if (m.n) this.me = m.n as number; r = m.no ? { no: String(m.no) } : { seq: m.seq as number }; if ('seq' in r) void this.fetch(); }
    if ('no' in r) return r.no; const { seq } = r; if (this.done.some((e) => e.seq >= seq)) return ''; return new Promise((yes) => { this.until.push({ seq, f: () => yes('') }); });
  }
  /** Tells the others where one looks. */
  look(x: number, y: number): void { if (this.state === 'live' && this.me) this.say({ t: 'look', x: Math.round(x), y: Math.round(y) }); }
  end(): void { const l = this.line; this.line = null; this.lineNo = 0; this.state = 'old'; l?.end(); }
}
