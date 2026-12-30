// Test players who share one world: npm run gw:many -- 10 [people=3 visits=3 moves=6 days=20 seed=1 log=1]
// Everybody drops in a few times a day, follows the wanted list for some minutes and leaves. It shows how long the
// first age takes them in days on the wall clock, and that whoever joins on the way sees the same world as those who
// were there from the start: a world read from a file and played on has to be the same to the last digit. At the end
// stands how long things took against what their sheet had said: half of all lie between the two outer numbers.
import { LANDS } from '../lands';
import { rng } from '../paper';
import { Commons, print, type Crowd } from '../game/commons';
import { Say } from '../game/say';
import { Mind } from '../game/think';
import type { Action } from '../game/world';
import { Folk } from './folk';
import { each, node as proc } from './node';
import { ready } from './ready';

const args = proc.argv.slice(2), opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=')));
function play(land: number): string {
  const { more } = ready(land), b = more.board, names = LANDS.find((l) => l.n === land)?.towns ?? [], people = +(opt.people ?? 3), visits = +(opt.visits ?? 3), moves = +(opt.moves ?? 6), days = +(opt.days ?? 20), folk = new Folk(land, more, { people, visits, moves, days, seed: +(opt.seed ?? 1) }), { w, list } = folk, log: string[] = [], saves: { tick: number; seq: number; s: string; p: string }[] = [];
  const name = (n: number) => names[b.places[n]?.town] ?? `new${n}`, say = (s: string) => { if (opt.log) log.push(`day ${(w.s.tick / 1440).toFixed(2)} ${s}`); };
  const tell = new Say(w, []), told = new Map<number, [what: string, hours: number, at: number]>(), took1: Record<string, [said: number, took: number][]> = {};
  const why: Record<string, number> = {}; folk.hears = (act, seq) => { if (!/^(well|harbour|store|site|works|road|found|invent|big|steam|pump|water|sewers|gas|school)$/.test(act.do)) return; const q = w.quote(act as Action), h = tell.eta(q); if (h < 1e6) told.set(seq, [q.what, h, w.s.tick]); }; folk.refused = (no) => { const k = no.replace(/\d+/g, '#'); why[k] = (why[k] ?? 0) + 1; };
  folk.did = (who, a, x) => { acts++; say(`${who}: ${a.do} ${'n' in a && a.n !== undefined ? name(a.n) : 'i' in a ? `${b.sites[a.i].good} ${name(b.sites[a.i].node)}` : ''} for ${x.id}`); }; let acts = 0, none = 0, idle = 0, all = 0, most = 0; const t0 = performance.now(); let spent = 0;
  const towns: number[] = [], over = () => (opt.until === 'age' ? w.s.done > 0 : opt.until === 'city' ? towns.length >= +(opt.cities ?? 1) : w.s.train > 0);
  while (w.s.tick < days * 1440 && !over()) {
    const t = performance.now(); w.pass(); const ms = performance.now() - t; spent += ms; most = Math.max(most, ms); for (const x of w.news.splice(0)) { if (x.t === 'grown') { say(`-- ${name(x.n)} grows to ${x.size}`); if (x.size > 3) towns.push(w.s.tick / 1440); } else if (x.t === 'done') { const q = told.get(x.job.id); if (q) (took1[q[0]] ??= []).push([q[1], (w.s.tick - q[2]) / 60]); } if (x.t === 'done') say(`   done: ${x.job.name} ${name(x.job.what === 'found' ? x.job.i : x.job.n)} by ${x.job.by}, with ${(x.job.team ?? []).map((q) => `${q[0]}:${q[2].toFixed(2)}`).join(' ')}`); } all += w.crews(); idle += w.crews() - w.busy();
    if (w.round && w.s.tick % 360 === 0) { const s = JSON.stringify(w.s); saves.push({ tick: w.s.tick, seq: list.length, s, p: print(w.s) }); }
    none += folk.turn();
  }
  const took = performance.now() - t0, end = print(w.s); let bad = 0, checks = 0; const from = [0, Math.floor(saves.length / 3), Math.floor((saves.length * 2) / 3), saves.length - 2].filter((i, k, l) => i >= 0 && l.indexOf(i) === k);
  for (const i of from) { // somebody who joins at this moment, whose page asks about all sorts of things between the minutes
    const q = saves[i], v = new Commons(b, JSON.parse(q.s) as Crowd), r = rng(i + 9), m = new Mind(v); let k = q.seq; const more1 = saves.slice(i + 1, i + 14); for (const goal of more1) { while (v.s.tick < goal.tick) { while (k < list.length && list[k].tick === v.s.tick) v.apply(list[k++]); if (r() < 0.05) { m.wants(); v.quote({ do: 'well', n: Math.floor(r() * v.P) }); for (const y of v.s.young) v.why(y.by, { do: 'undo', id: y.id }); } v.pass(); v.news.length = 0; } checks++; if (print(v.s) !== goal.p) { bad++; const A = JSON.parse(goal.s) as Record<string, unknown>, B = v.s as unknown as Record<string, unknown>; log.push(`!! joined at ${q.tick}, differs at ${goal.tick}: ${Object.keys(A).filter((key) => JSON.stringify(A[key]) !== JSON.stringify(B[key])).join(', ')}`); break; } }
  }
  const third = (l: number[], k: number) => [...l].sort((a, b) => a - b)[Math.floor(l.length * k)] ?? 0, right = Object.entries(took1).map(([k, l]) => `${k} ${l.length}: said ${third(l.map((q) => q[0]), 0.5).toFixed(2)} h, took ${third(l.map((q) => q[1]), 0.5).toFixed(2)} h, x${[0.25, 0.5, 0.75].map((p) => third(l.map((q) => q[1] / q[0]), p).toFixed(2)).join('/')}`);
  const s = w.s, last = saves[saves.length - 1]; if (bad) proc.exitCode = 1;
  return `${log.join('\n')}${log.length ? '\n' : ''}land ${land}, ${people} people, ${visits} visits a day: ${s.done ? `FINISHED on day ${(s.done / 24).toFixed(1)}, ${s.train ? `FIRST TRAIN on day ${(s.train / 24).toFixed(1)}` : 'no train yet'}${towns.length ? `, CITIES on day ${towns.map((d) => d.toFixed(1)).join(', ')}` : ''}` : `NOT finished on day ${(s.tick / 1440).toFixed(1)}`}, year ${w.year()}; ${acts} orders, ${none} visits' minutes with nothing to do, idle crews ${((100 * idle) / all).toFixed(0)}% of ${w.crews()}; ${s.shops.length} works, sizes ${[1, 2, 3, 4].map((z) => s.size.filter((x) => x === z).length).join('/')} | refused: ${Object.entries(why).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, v]) => `${v} "${k}"`).join(', ') || 'nothing'} | gave ${Object.values(s.who).map((p) => p.gave.toFixed(0)).join('/')} h, began ${Object.values(s.who).map((p) => p.done).join('/')} | joining late: ${checks - bad} of ${checks} checks the same${bad ? ' !!!' : ''}${opt.eta ? `\n  ${right.join('\n  ')}\n ` : ''} | saved ${Math.round((last?.s.length ?? 0) / 1024)} KB, a minute ${(spent / s.tick).toFixed(3)} ms (longest ${most.toFixed(1)}), ${(took / 1000).toFixed(1)} s ${end}`;
}
const lands = args.map(Number).filter((n) => Number.isInteger(n) && n > 0); if (args.includes('--one') || lands.length === 1) console.log(play(lands[0])); else await each((lands.length ? lands : [10, 36, 40]).map((n) => ['--one', String(n), ...args.filter((a) => a.includes('='))]));
