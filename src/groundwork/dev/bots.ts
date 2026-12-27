// Players without a face, who reach the shared world through the network as pages do:
//   npm run gw:bots -- [at=http://localhost:5191] [land=10] [people=4] [seconds=45] [minute=1000] [wreck=1] [plain=1 key=dev]
// On the dev server they get a land of their own, on which a minute lasts `minute` milliseconds; plain=1 sends them
// to the land that is really there. They measure how long it takes until everybody sees what one of them did, and
// in the end compare their lands. wreck=1 lets two more come and do all the harm they can; then whoever looks after
// the world takes everything back, and the land has to be what it would have been without them.
import { rng } from '../paper';
import { Commons, print, type Crowd, type Entry } from '../game/commons';
import { Link } from '../game/link';
import type { Board } from '../game/net';
import { wire } from '../game/wire';
import { HOME } from '../lands';
import { node } from './node';
import { copyOf, harm, Player } from './player';
import { ready } from './ready';
import { Checks, idOf } from './stand';

const opt = Object.fromEntries(node.argv.slice(2).map((a) => a.split('='))), land = +(opt.land ?? 10), seconds = +(opt.seconds ?? 45), R = rng(+(opt.seed ?? 1) * 7 + land), base = `${opt.at ?? 'http://localhost:5191'}/api/gw/${opt.plain ? '' : `~bots${Date.now() % 1e7}~${opt.minute ?? 1000}~${land}/`}`, { more } = ready(land), c = new Checks(true), pause = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); }), late: number[] = [], own: number[] = [], did: Record<string, number> = {};
const admin = async (path: string, body?: object): Promise<Record<string, unknown>> => (await (await fetch(`${base}admin/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-admin-key': opt.key ?? 'dev' }, ...(body ? { body: JSON.stringify(body) } : {}) })).json()) as Record<string, unknown>;
interface Bot { p: Player; began: number; over: string; off(): void }
const all: Bot[] = [];
async function come(name: string): Promise<Bot> {
  const b: Bot = { p: null as unknown as Player, began: 0, over: '', off: () => undefined }; b.p = new Player(new Link(wire(base), idOf(`${name}${Date.now() % 1e6}`), (why) => { b.over = why; }, (e: Entry) => { const from = all.find((q) => q.p.link.me === e.who); if (!from?.began) return; (from === b ? own : late).push(performance.now() - from.began); }), name, copyOf(more));
  await b.p.come(); const t = setInterval(() => { b.p.link.run(); b.p.world.news.length = 0; }, 16); b.off = () => { clearInterval(t); b.p.link.end(); }; all.push(b); return b;
}
async function act(b: Bot, what?: Parameters<Link['order']>[0]): Promise<void> { b.began = performance.now(); const r = what ? { act: what, no: await b.p.link.order(what) } : await b.p.act(); if (!r || r.no) b.began = 0; if (r) { const k = r.no ? `refused ${r.act.do}` : r.act.do; did[k] = (did[k] ?? 0) + 1; if (r.no && opt.log) console.log(`${b.p.name} ${r.act.do}: ${r.no}`); } }
const mean = (l: number[], at: number): string => (l.length ? [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * at))].toFixed(0) : '–');

const names = ['Ada', 'Ben', 'Cy', 'Dee', 'Eve', 'Flo'].slice(0, +(opt.people ?? 4)); for (const n of names) await come(n); console.log(`${names.length} people are there: ${base}`); const t0 = performance.now(), mob: Bot[] = []; let rounds = 0;
const busy = async (b: Bot): Promise<void> => { while (performance.now() - t0 < seconds * 1000 && !b.over) { await act(b); b.p.link.look(200 + R() * 500, 200 + R() * 300); await pause(300 + R() * 1200); } };
const mobs = async (): Promise<void> => { if (!opt.wreck) return; await pause(seconds * 150); for (const n of ['Mob', 'Rob']) mob.push(await come(n)); while (performance.now() - t0 < seconds * 1000) { if (mob.some((b) => (b.p.world.s.who[b.p.link.me]?.done ?? 0) < 3)) { for (const b of mob) await act(b); await pause(400); continue; } rounds++; for (const b of mob) for (const a of harm(b.p, mob.map((q) => q.p), R).slice(0, 7)) await act(b, a); await pause(1500); } };
await Promise.all([...all.map(busy), mobs()]); await pause(2500);
c.ok(late.length > 10, `Everybody saw what the others did ${late.length} times`); c.ok(+mean(late, 0.95) < 1000, `within a second: half of the time within ${mean(late, 0.5)} ms, nineteen times out of twenty within ${mean(late, 0.95)} ms, at the latest after ${mean(late, 1)} ms (one's own work after ${mean(own, 0.5)} ms)`); c.ok(all.every((b) => b.p.link.state === 'live' && !b.p.link.odd), 'All lines held, and nobody ever had another land'); c.ok(all.every((b) => b.p.link.here === all.length), `Everybody knows that ${all.length} people are here`); c.ok(all.every((b) => b.p.link.eyes.size >= names.length - 1), 'and where they look');
const same = (l: Bot[]): boolean => { const tick = Math.max(...l.map((b) => b.p.world.s.tick)); return l.every((b) => { while (b.p.world.s.tick < tick) b.p.world.pass(); return true; }) && new Set(l.map((b) => print(b.p.world.s))).size === 1; };
if (!opt.wreck) c.ok(same(all), 'All of them have the same land'); else {
  const bad = mob.map((b) => b.p.link.me), before = all[0].p.world.s, story = (s: Crowd) => `${s.size.filter((z) => z).length} villages, ${s.level.reduce((a, b) => a + b, 0)} fields and pits, ${s.shops.length} works, ${s.edges.filter((e) => e.kind !== 'none').length} stretches of way`; c.ok(rounds > 2, `The two went ${rounds} rounds of harm: ${story(before)}`); let orders = 0; const t = performance.now(); for (const who of bad) { let r = await admin('back', { who }); while (r.busy) { await pause(50); r = await admin('back', { who }); } orders += r.orders as number; await admin('ban', { who }); } c.ok(orders > 5, `${orders} orders taken back in ${(performance.now() - t).toFixed(0)} ms`); await pause(1500); c.ok(all.every((b) => b.over === 'era'), 'Every page that is open hears that the past was changed'); for (const b of all) b.off();
  const w = (await (await fetch(`${base}world`)).json()) as { era: number; board: Board; seq: number }, l = ((await (await fetch(`${base}log?since=0&era=${w.era}`)).json()) as { l?: Entry[] }).l; if (!l) c.ok(false, 'The list of orders is too long to be read in one go: fewer seconds'); else {
    const first = new Commons(w.board, undefined, HOME[land] ?? 0), here = await come('Zoe'); await pause(300); here.p.link.run(); const { s } = here.p.world, todo = l.filter((e) => e.tick <= s.tick).map((e): Entry => (bad.includes(e.who) ? { ...e, off: 1 } : (({ off, ...rest }) => { void off; return rest; })(e))); for (;;) { while (todo.length && todo[0].tick <= first.s.tick) first.apply(todo.shift()!); if (first.s.tick >= s.tick) break; first.pass(); } c.ok(print(first.s) === print(s), `The land is as if the two had never been there: ${story(s)}`); c.ok(!bad.some((n) => s.who[n]) && !JSON.stringify(s).includes('Mobtown'), 'Nothing of theirs is left'); const no = await here.p.link.order({ do: 'join', name: 'Zoe' }); c.ok(!no || no.includes('from your network'), 'and it goes on'); here.off();
  }
}
for (const b of all) b.off(); const st = await admin('status'); console.log(`what they did: ${JSON.stringify(did)}\nthe keeper says: ${JSON.stringify({ ...st, lost: (st.lost as unknown[] | undefined)?.length, asks: undefined })}`); console.log(c.bad ? `${c.bad} FAILED` : `all ${c.good} right`); if (c.bad) node.exitCode = 1; setTimeout(() => (node as unknown as { exit(n?: number): void }).exit(c.bad ? 1 : 0), 300);
