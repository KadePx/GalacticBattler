// Brings a land that was begun under earlier rules up to those of today. Goods and sites that have come since then
// stand at the end of their lists, so nothing that is there changes its number: there is only more of everything.
import type { Board } from './net';
import type { State } from './world';

/** What a saved land is counted by. Goes up whenever there is something to carry over. */
export const LAYERS = 3;
/** Whether a board is what it was, with nothing but more at the end of its list of sites. Where trains can stop has been added too, and where water comes down from the hills. */
export function grown(old: Board, now: Board): boolean {
  const text = (x: unknown) => JSON.stringify(x, (k, v: unknown) => (k === 'halt' || k === 'spring' ? undefined : v)); return old.land === now.land && now.sites.length >= old.sites.length && text(old.sites) === text(now.sites.slice(0, old.sites.length)) && (['places', 'ways', 'sea', 'cross', 'old'] as const).every((k) => text(old[k]) === text(now[k]));
}
/** b: the board of today, G: how many goods there are today. */
export function carry(s: State, b: Board, G: number): State {
  if (s.v >= LAYERS) return s; const P = s.size.length, S = b.sites.length, had = s.stock.length / P; if (P !== b.places.length || s.level.length > S || !Number.isInteger(had) || had > G) throw new Error('This land does not fit its board');
  const old = s.stock, longer = (l: number[], n: number, v = 0): number[] => { while (l.length < n) l.push(v); return l; }; s.stock = Array.from({ length: P * G }, (_, i) => (i % G < had ? old[Math.floor(i / G) * had + (i % G)] : 0));
  for (const l of [s.made, s.pace, s.wait]) longer(l, G); longer(s.waitAt, G, -1); for (const l of [s.level, s.since, s.coming, s.pile, s.full]) longer(l, S); longer(s.door, S, -1); s.pump = longer(s.v < 2 ? [] : s.pump, S); if (s.v < 2) s.train = 0; s.civic = longer([], P); s.cities = [];
  // the engine works that ended the first age used to be only a building; now it works
  const i = s.v < 2 ? s.stands.findIndex((q) => q.what === 'big') : -1; if (i >= 0) { const [{ n, x, y, th }] = s.stands.splice(i, 1); s.shops.push({ id: s.built.find((q) => q.what === 'big')?.id ?? s.next++, w: 'engineworks', n, util: 0.6, lack: '', full: 0, born: s.done, x, y, th, first: true }); }
  s.v = LAYERS; return s;
}
