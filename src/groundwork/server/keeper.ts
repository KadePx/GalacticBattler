// Keeps a shared land. One keeper runs inside a Cloudflare Durable Object for every land, and one inside the dev
// server; it knows nothing of either. It runs the rules of game/commons.ts by the clock on the wall, checks every
// order, writes it down, and tells everybody who listens. What it sends out are orders, never the land: every page
// works the land out from them by itself, and compares notes with the keeper on every half hour.
// It can be stopped at any moment. Whatever happened is in the list of orders, and a copy of the land from the last
// hour or so together with the orders since gives the same land again, to the last digit.
import { founderHash, isFounderId } from '../../commonworld/shared/text';
import { Commons, CROWDED, printOf, RULES, type Crowd, type Entry, type Order } from '../game/commons';
import { grown, LAYERS } from '../game/carry';
import type { Board } from '../game/net';
import { HOME } from '../lands';
import { boardOf, openGround } from './ground';
import { Judge, ODD } from './judge';

/** What the place it runs in gives the keeper: a small database, the time, and the people who listen. */
export interface Box {
  sql(q: string, ...v: (string | number | null | ArrayBuffer)[]): Record<string, unknown>[];
  now(): number;
  ears(): Ear[];
  /** Fetches the file of a land that `npm run gw:ground` made. */ bring(land: number): Promise<ArrayBuffer>;
  /** The land a new world begins on, and how many milliseconds a minute has there. */ land: number; minute: number;
  /** Opens the doors of whoever looks after the world. */ key?: string;
  /** Asks whether somebody is a person, where that is set up. */ human?: { site: string; ask(token: string): Promise<boolean> };
}
/** What is remembered of somebody who listens, also while the keeper sleeps. id: their number in the list of people, n: the same once they have said who they are, or 0; x, y: where they look. */
export interface Mark { net: string; id?: string; n?: number; x?: number; y?: number; at?: number }
export interface Ear { mark: Mark; send(text: string): void; close(code: number, why: string): void }

const TABLES = [
  'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS log (seq INTEGER PRIMARY KEY, tick INTEGER NOT NULL, who INTEGER NOT NULL, act TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS snaps (tick INTEGER PRIMARY KEY, seq INTEGER NOT NULL, v INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS people (n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, born INTEGER NOT NULL, net TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS ground (i INTEGER PRIMARY KEY, data BLOB NOT NULL)',
];
/** In minutes of the world: how many are run in one go, how often a copy is kept while something happens and while nothing does, and how long all copies are kept; after that, one of each day. */
const GO = 1500, HOUR = 60, QUIET = 720, DAY = 1440, KEEP = 2 * DAY;
/** The most orders somebody may give in two minutes and in an hour; new people from one network in a day; windows from one network, and of one person; how far back orders are sent one by one; how often, in milliseconds, somebody's balloon moves. */
const LIMIT = { burst: 16, hour: 150, fresh: 6, net: 16, windows: 4, back: 400, look: 1500 };
const WAIT = 'The land is still catching up. Try again in a moment';
/** Orders that change nothing one could trip over. */
const LIGHT = new Set(['join', 'here', 'pick', 'yes', 'no', 'name']);

type Raw = Record<string, unknown>;
export const inflate = async (b: ArrayBuffer): Promise<Uint8Array> => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
const reply = (o: unknown, status = 200): Response => new Response(typeof o === 'string' ? o : JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const row = (q: Raw): Entry => ({ seq: q.seq as number, tick: q.tick as number, who: q.who as number, act: JSON.parse(q.act as string) as Order, ...(q.off ? { off: 1 as const } : {}) });

export class Keeper {
  private w!: Commons; private judge: Judge | null = null; private board!: Board; private opening: Promise<void> | null = null;
  private born = 0; /** Goes up when the past is changed: then every page has to get the land anew. */ private era = 1; private shut = '';
  /** The last order there is, the last one the land has seen, and those in between that have been read already. */
  private last = 0; private seen = 0; private wait: Entry[] = [];
  /** The land on the last half hour, for whoever comes; and which copy was kept last. */
  private copy = { tick: 0, seq: 0, text: '' }; private kept = { tick: 0, seq: 0 };
  /** Who gave orders in the last hour, and when. */
  private lately: { tick: number; who: number }[] = [];
  constructor(private box: Box) { for (const q of TABLES) box.sql(q); }

  // ---------- opening ----------
  private get(k: string): string | undefined { return this.box.sql('SELECT v FROM meta WHERE k = ?', k)[0]?.v as string | undefined; }
  private put(k: string, v: string | number): void { this.box.sql('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', k, String(v)); }
  private open(): Promise<void> { return (this.opening ??= this.load().catch((e: unknown) => { this.opening = null; throw e; })); }
  private async load(): Promise<void> {
    if (!this.get('born')) {
      const file = await this.box.bring(this.box.land), board = boardOf(await inflate(file)), w = new Commons(board, undefined, HOME[board.land] ?? 0); // from here on nothing waits, so a world is there whole or not at all
      this.pave(file, board); this.box.sql('INSERT OR REPLACE INTO snaps (tick, seq, v, data) VALUES (0, 0, ?, ?)', RULES, JSON.stringify(w.s)); this.put('era', 1); this.put('born', this.box.now());
    } else if (Number(this.get('rules') ?? 1) < RULES) await this.renew();
    this.wake();
  }
  /** Writes down the ground and the board, and by which rules the land is run on them. */
  private pave(file: ArrayBuffer, board: Board): void { const PIECE = 1 << 20; let i = 0; for (; i * PIECE < file.byteLength; i++) this.box.sql('INSERT OR REPLACE INTO ground (i, data) VALUES (?, ?)', i, file.slice(i * PIECE, (i + 1) * PIECE)); this.box.sql('DELETE FROM ground WHERE i >= ?', i); this.put('board', JSON.stringify(board)); this.put('rules', RULES); }
  /** A land from before gets the ground and the board of today's rules. If they are not what it stands on, or its last copy cannot be read, nothing is changed: it waits until somebody has looked, and earlier rules could still run it. */
  private async renew(): Promise<void> {
    const old = JSON.parse(this.get('board')!) as Board, file = await this.box.bring(old.land), board = boardOf(await inflate(file)); if (!grown(old, board)) throw new Error('This land stands on another ground than the one there is now');
    const w = new Commons(board, JSON.parse(this.box.sql('SELECT data FROM snaps ORDER BY tick DESC LIMIT 1')[0].data as string) as Crowd, HOME[old.land] ?? 0); if (!whole(w.s)) throw new Error('This land cannot be carried over'); // from here on nothing waits
    this.pave(file, board); this.put('era', Number(this.get('era')) + 1);
  }
  /** Goes on from the last copy. */
  private wake(): void {
    const sql = (q: string) => this.box.sql(q); this.born = Number(this.get('born')); this.era = Number(this.get('era')); this.shut = this.get('shut') ?? ''; this.board = JSON.parse(this.get('board')!) as Board; const q = sql('SELECT tick, seq, data FROM snaps ORDER BY tick DESC LIMIT 1')[0], [tick, seq, text] = [q.tick as number, q.seq as number, q.data as string];
    const s = JSON.parse(text) as Crowd, before = s.v < LAYERS; this.w = new Commons(this.board, s, HOME[this.board.land] ?? 0); this.judge = null; this.seen = seq; this.copy = { tick, seq, text: before ? JSON.stringify(this.w.s) : text }; this.kept = { tick, seq }; this.wait = []; this.last = (sql('SELECT MAX(seq) AS m FROM log')[0]?.m as number | null) ?? 0;
    this.lately = sql('SELECT tick, who FROM log ORDER BY seq DESC LIMIT 600').map((r) => ({ tick: r.tick as number, who: r.who as number })).reverse();
  }
  /** The ground is only needed once somebody builds. */
  private async ready(): Promise<Judge> {
    if (this.judge) return this.judge; const l = this.box.sql('SELECT data FROM ground ORDER BY i').map((q) => new Uint8Array(q.data as ArrayBuffer)), all = new Uint8Array(l.reduce((n, b) => n + b.length, 0)); let o = 0; for (const b of l) { all.set(b, o); o += b.length; } const g = openGround(await inflate(all.buffer)); return (this.judge ??= new Judge(g, this.w));
  }

  // ---------- the minutes pass ----------
  private next(): Entry | undefined { if (!this.wait.length && this.seen < this.last) this.wait = this.box.sql('SELECT seq, tick, who, act, off FROM log WHERE seq > ? ORDER BY seq LIMIT 200', this.seen).map(row); return this.wait[0]; }
  /** Runs the land on to this minute. Gives how many minutes are left, where that would be too much in one go. Should a minute ever fail half way through, nothing goes on from there: the next who asks begins at the last copy again. */
  private advance(): number { try { return this.run(); } catch (e) { this.opening = null; throw e; } }
  private run(): number {
    const { w } = this, goal = Math.max(0, Math.floor((this.box.now() - this.born) / this.box.minute)); let fresh = false;
    for (let n = 0; ; n++) {
      for (let e = this.next(); e && e.tick <= w.s.tick; e = this.next()) { const no = w.apply(e); this.seen = e.seq; this.wait.shift(); if (no && !e.off) this.put(`lost:${e.seq}`, `${e.who} ${e.act.do}: ${no}`); }
      if (w.s.tick >= goal || n >= GO) break; w.pass(); w.news.length = 0; const { tick } = w.s; if (!w.round) continue; // on the half hours, before anybody gives an order, the land can be written down
      const near = goal - tick < 30, keep = tick % DAY === 0 || (tick % HOUR === 0 && (this.seen > this.kept.seq || tick - this.kept.tick >= QUIET)); if (!near && !keep) continue; const text = JSON.stringify(w.s); if (near) { this.copy = { tick, seq: this.seen, text }; fresh = true; }
      if (keep) { this.box.sql('INSERT OR REPLACE INTO snaps (tick, seq, v, data) VALUES (?, ?, ?, ?)', tick, this.seen, RULES, text); this.kept = { tick, seq: this.seen }; this.box.sql(`DELETE FROM snaps WHERE tick < ? AND tick % ${DAY} != 0`, tick - KEEP); }
    }
    if (fresh && this.box.ears().length) this.tell({ t: 'check', tick: this.copy.tick, p: printOf(this.copy.text) }); while (this.lately.length && this.lately[0].tick < w.s.tick - 60) this.lately.shift(); return goal - w.s.tick;
  }
  /** Called now and then when nobody is there, so that nobody who comes has to wait long. Gives how much is left. */
  async tick(): Promise<number> { await this.open(); return this.advance(); }
  private write(who: number, act: Order): number { const e: Entry = { seq: ++this.last, tick: this.w.s.tick, who, act }; this.box.sql('INSERT INTO log (seq, tick, who, act) VALUES (?, ?, ?, ?)', e.seq, e.tick, who, JSON.stringify(act)); this.w.apply(e); this.w.news.length = 0; this.seen = e.seq; this.lately.push({ tick: e.tick, who }); this.tell({ t: 'new', l: [e], now: this.age() }); return e.seq; }
  /** How old the world is, in milliseconds. */
  private age(): number { return this.box.now() - this.born; }

  // ---------- orders ----------
  private who(id: string): { n: number; off: number } | null { const q = this.box.sql('SELECT n, off FROM people WHERE id = ?', id)[0]; return q ? { n: q.n as number, off: q.off as number } : null; }
  /** Somebody wants something done. */
  private async order(id: string, net: string, act: unknown, token: unknown): Promise<{ no: string } | { seq: number; n: number }> {
    const no = (why: string) => ({ no: why }), { box } = this; await this.open(); const judge = await this.ready(), joins = !!act && (act as Raw).do === 'join'; if (joins && box.human && !this.who(id) && !(typeof token === 'string' && token.length < 3000 && (await box.human.ask(token)))) return no('We could not tell whether you are a person. Please try once more');
    let owed = 1; for (let i = 0; i < 4 && owed > 0; i++) owed = this.advance(); if (judge !== this.judge || owed > 0) return no(WAIT); if (this.shut) return no(this.shut); const { w } = this; let p = this.who(id); if (p?.off) return no('You cannot build here any more'); if (!p && !joins) return no('Choose a name first'); // from here on nothing waits
    const a = judge.read(act); if (typeof a === 'string') return no(a);
    if (a.do === 'join') { for (const n in w.s.who) if (+n !== p?.n && w.s.who[n].name.toLowerCase() === a.name.toLowerCase()) return no('Somebody else has that name'); if (!p && (box.sql('SELECT COUNT(*) AS c FROM people WHERE net = ? AND born > ?', net, box.now() - 864e5)[0].c as number) >= LIMIT.fresh) return no('Many people have come from your network today. Try again tomorrow'); }
    if (p) { const { n } = p, mine = this.lately.filter((q) => q.who === n), soon = mine.filter((q) => q.tick >= w.s.tick - 1).length; if (soon >= LIMIT.burst || mine.length >= LIMIT.hour) return no(soon >= LIMIT.burst ? 'That was a lot at once. Wait a minute' : 'You have done a great deal in the last hour. Take a break'); }
    if (p) { const why = w.why(p.n, a) || (LIGHT.has(a.do) ? '' : this.dare(p.n, a)); if (why) return no(why); }
    else { box.sql('INSERT INTO people (n, id, name, born, net) VALUES ((SELECT COALESCE(MAX(n), 0) + 1 FROM people), ?, ?, ?, ?)', id, (a as { name: string }).name, box.now(), net); p = this.who(id)!; }
    return { seq: this.write(p.n, a), n: p.n };
  }
  /** Tries an order on a copy first. If anything goes wrong, it goes wrong there. */
  private dare(who: number, act: Order): string { try { const c = new Commons(this.board, JSON.parse(JSON.stringify(this.w.s)) as Crowd), no = c.apply({ seq: this.last + 1, tick: this.w.s.tick, who, act }); if (no) return no; c.step(0.5); return whole(c.s) ? '' : ODD; } catch (e) { console.error('[groundwork] refused', JSON.stringify(act).slice(0, 300), e); return ODD; } }

  // ---------- who listens ----------
  private tell(m: object, but?: Ear): void { const text = JSON.stringify(m); for (const e of this.box.ears()) if (e !== but && e.mark.id) try { e.send(text); } catch { /* they have just left */ } }
  /** Whether one more window may listen. */
  room(net: string): boolean { return this.box.ears().filter((e) => e.mark.net === net).length < LIMIT.net; }
  /** Somebody who listens says something. */
  async hear(e: Ear, text: string): Promise<void> {
    let m: Raw; try { m = JSON.parse(text) as Raw; } catch { e.close(1003, 'Only words'); return; } const say = (o: object) => e.send(JSON.stringify(o)), { mark } = e; if (text.length > 65536) { e.close(1009, 'Too much at once'); return; }
    if (m.t === 'hi') {
      if (m.v !== RULES) { say({ t: 'old' }); return; } if (!isFounderId(m.id)) { e.close(1008, 'Who is that?'); return; } const id = await founderHash(m.id); await this.open(); const owed = this.advance(); if (owed > 0) { say({ t: 'busy', left: owed }); return; }
      const p = this.who(id), n = p?.off ? 0 : (p?.n ?? 0), mine = this.box.ears().filter((x) => x !== e && x.mark.id === id); if (mine.length >= LIMIT.windows) mine[0].close(CROWDED, 'Open in too many windows'); e.mark = { net: mark.net, id, n };
      const known = this.w.s.who[n]; if (known && this.w.s.tick - known.seen >= 600 && !this.shut) this.write(n, { do: 'here' }); const from = Number(m.seq), stale = m.era !== this.era || !(from >= 0) || from > this.last || this.last - from > LIMIT.back;
      say({ t: 'hi', n, off: p?.off ? 1 : 0, era: this.era, now: this.age(), minute: this.box.minute, shut: this.shut, ...(stale ? { stale: 1 } : { l: this.since(from) }), eyes: this.eyes(e) }); this.tell({ t: 'crowd', here: this.here() });
    } else if (!mark.id) return;
    else if (m.t === 'do') { const r = await this.order(mark.id, mark.net, m.act, m.token); if ('n' in r && r.n !== mark.n) e.mark = { ...e.mark, n: r.n }; say({ t: 'said', k: m.k, ...r }); }
    else if (m.t === 'look') { const x = Math.round(Number(m.x)), y = Math.round(Number(m.y)), now = this.box.now(); if (!mark.n || !(x >= 0 && y >= 0 && x < 1024 && y < 768) || now - (mark.at ?? 0) < LIMIT.look) return; e.mark = { ...mark, x, y, at: now }; this.tell({ t: 'eyes', l: [[mark.n, x, y]] }, e); }
  }
  left(e: Ear): void { const { n, id } = e.mark; if (id) this.tell({ t: 'crowd', here: this.here(e), ...(n && !this.box.ears().some((x) => x !== e && x.mark.n === n) ? { gone: n } : {}) }, e); }
  /** How many people look at the land right now. */
  private here(but?: Ear): number { return new Set(this.box.ears().filter((x) => x !== but && x.mark.id).map((x) => x.mark.id)).size; }
  private eyes(but: Ear): [n: number, x: number, y: number][] { return this.box.ears().filter((x) => x !== but && x.mark.n && x.mark.x !== undefined).map((x) => [x.mark.n!, x.mark.x!, x.mark.y!]); }
  private since(seq: number): Entry[] { return this.box.sql('SELECT seq, tick, who, act, off FROM log WHERE seq > ? ORDER BY seq', seq).map(row); }

  // ---------- requests ----------
  async handle(req: Request, net: string): Promise<Response> {
    const url = new URL(req.url), path = url.pathname.replace(/^.*\/api\/gw\//, '').replace(/\/$/, ''); try {
      if (path.startsWith('admin/')) return await this.admin(path.slice(6), req, url); await this.open();
      if (path === 'world') { const owed = this.advance(); if (owed > 0) return reply({ busy: 1, left: owed }, 503); const { copy, w } = this, { human, minute } = this.box; return reply(`{"v":${RULES},"era":${this.era},"land":${this.board.land},"now":${this.age()},"minute":${minute},"human":${JSON.stringify(human?.site ?? '')},"shut":${JSON.stringify(this.shut)},"tick":${w.s.tick},"seq":${copy.seq},"board":${this.get('board')},"state":${copy.text},"l":${JSON.stringify(this.since(copy.seq))}}`); }
      if (path === 'log') { const owed = this.advance(), from = Number(url.searchParams.get('since')), stale = Number(url.searchParams.get('era')) !== this.era || !(from >= 0) || this.last - from > LIMIT.back; return owed > 0 ? reply({ busy: 1, left: owed }, 503) : reply({ v: RULES, era: this.era, now: this.age(), minute: this.box.minute, shut: this.shut, ...(stale ? { stale: 1 } : { l: this.since(from) }) }); }
      if (path === 'do' && req.method === 'POST') { const text = await req.text(); if (text.length > 65536) return reply({ no: 'That is too much at once' }, 413); let b: Raw; try { b = JSON.parse(text) as Raw; } catch { return reply({ no: ODD }, 400); } if (!isFounderId(b.id)) return reply({ no: ODD }, 400); return reply(await this.order(await founderHash(b.id), net, b.act, b.token)); }
      return reply({ error: 'There is nothing here' }, 404);
    } catch (e) { console.error('[groundwork]', e); return reply({ error: 'The land cannot be reached right now' }, 500); }
  }

  // ---------- whoever looks after the world ----------
  private async admin(path: string, req: Request, url: URL): Promise<Response> {
    if (!this.box.key || req.headers.get('x-admin-key') !== this.box.key) return reply({ error: 'No' }, 403); const { box } = this, b = (req.method === 'POST' ? await req.json().catch(() => ({})) : Object.fromEntries(Array.from(url.searchParams as unknown as Iterable<[string, string]>))) as Raw; await this.open(); let owed = 0, stuck = ''; try { owed = this.advance(); } catch (e) { stuck = String(e); await this.open(); } /* a land that stands still can still be looked into, and what stopped it taken back */ const { w } = this, num = (x: unknown) => (x === undefined || x === '' ? NaN : Number(x));
    if (path === 'status') return reply({ ...(stuck ? { stuck } : {}), land: this.board.land, rules: RULES, era: this.era, day: +(w.s.tick / DAY).toFixed(2), year: w.year(), left: owed, orders: this.last, people: box.sql('SELECT COUNT(*) AS c FROM people')[0].c, active: w.folk().length, crews: w.crews(), listening: box.ears().length, shut: this.shut, size: this.copy.text.length, copies: box.sql('SELECT COUNT(*) AS c, SUM(LENGTH(data)) AS bytes FROM snaps')[0], villages: w.s.size.filter((z) => z > 0).length, works: w.s.shops.length, jobs: w.s.jobs.length, asks: w.s.asks, done: w.s.done, lost: box.sql("SELECT k, v FROM meta WHERE k LIKE 'lost:%' ORDER BY k LIMIT 200") });
    if (path === 'people') return reply(box.sql('SELECT p.n, p.name, p.born, p.net, p.off, COUNT(l.seq) AS orders, MAX(l.tick) AS last FROM people p LEFT JOIN log l ON l.who = p.n GROUP BY p.n ORDER BY p.n').map((q) => ({ ...q, name: w.s.who[q.n as number]?.name ?? q.name, began: w.s.who[q.n as number]?.done ?? 0, gave: w.s.who[q.n as number]?.gave ?? 0 })));
    if (path === 'log') { const who = num(b.who), from = num(b.from); return reply(box.sql('SELECT seq, tick, who, off, SUBSTR(act, 1, 400) AS act FROM log WHERE (? < 0 OR who = ?) AND seq >= ? ORDER BY seq DESC LIMIT 200', who >= 0 ? who : -1, who >= 0 ? who : -1, from >= 0 ? from : 0)); }
    if (req.method !== 'POST') return reply({ error: 'There is nothing here' }, 404); if (owed > 0) return reply({ busy: 1, left: owed }, 503);
    if (path === 'shut') { this.shut = String(b.why ?? '').slice(0, 200); this.put('shut', this.shut); return reply({ shut: this.shut }); }
    if (path === 'ban') { const n = num(b.who), off = b.off === false ? 0 : 1; box.sql('UPDATE people SET off = ? WHERE n = ?', off, n); if (off) for (const e of box.ears()) if (e.mark.n === n) e.mark = { ...e.mark, n: 0 }; return reply({ who: n, off }); }
    if (path === 'do') { if (stuck) return reply({ error: `The land stands still: ${stuck}` }, 500); const a = b.act as Order, why = w.why(0, a) || this.dare(0, a); return why ? reply({ no: why }, 409) : reply({ seq: this.write(0, a) }); }
    if (path === 'back') { // takes back what somebody did since some minute, or single orders; what others built on it goes where it no longer fits
      const who = num(b.who), since = num(b.since) || 0, seqs = Array.isArray(b.seqs) ? b.seqs.filter((x): x is number => Number.isInteger(x)).slice(0, 90) : [], back = b.undo === true ? 0 : 1, where = seqs.length ? `seq IN (${seqs.map(() => '?').join(',')})` : 'who = ? AND tick >= ?', v = seqs.length ? seqs : [who, since]; if (!seqs.length && !(who > 0)) return reply({ error: 'Whose, or which orders?' }, 400);
      const first = box.sql(`SELECT MIN(seq) AS seq, COUNT(*) AS c FROM log WHERE ${where} AND off = ?`, ...v, 1 - back)[0]; if (!first.c) return reply({ orders: 0 }); box.sql(`UPDATE log SET off = ? WHERE ${where}`, back, ...v); box.sql('DELETE FROM snaps WHERE seq >= ? AND tick > 0', first.seq as number); box.sql("DELETE FROM meta WHERE k LIKE 'lost:%'"); this.put('era', this.era + 1); this.wake(); this.tell({ t: 'stale' }); const { era } = this; let left = 0, still = ''; try { left = this.advance(); } catch (e) { still = String(e); } return reply({ orders: first.c, from: first.seq, era, left, ...(still ? { stuck: still } : {}) });
    }
    return reply({ error: 'There is nothing here' }, 404);
  }
}
/** Whether every number in a world is one, and every way has two ends. */
export function whole(s: Crowd): boolean {
  const ok = (l: number[]) => l.every((x) => Number.isFinite(x)), P = s.size.length, V = s.ends.length; return ok(s.stock) && ok(s.happy) && ok(s.pile) && ok(s.pump) && ok(s.level) && ok([s.train, s.done]) && ok(s.dock) && ok(s.dockFlow) && ok(s.wait) && ok(s.made) && ok(s.pace) && s.ends.every(ok) && s.door.every((v) => v >= -1 && v < V) && s.edges.every((e) => e.a >= 0 && e.a < V && e.b >= 0 && e.b < V && ok([e.km, e.hard, e.hills, e.s0, e.s1, e.left, e.back, e.flow]) && e.km >= 0 && e.hard > 0 && e.s1 >= e.s0)
    && s.jobs.every((j) => j.n >= 0 && j.n < P && ok([j.h, j.did, j.x, j.y, j.th]) && j.parts.every((p) => ok([p.need, p.got]))) && s.shops.every((q) => ok([q.x, q.y, q.th, q.util, q.full]));
}
