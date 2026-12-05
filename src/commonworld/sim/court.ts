// The court: a handful of named people around each ruler, with skill, loyalty and ambition of
// their own. An heir, a general, a steward and a high priest. They make the realm better or
// worse at what they do, they age and die, and now and then one of them forces a decision.

import { ev, newRuler, tally } from './civ';
import { NAME_KEY, personName } from './names';
import { ruled, share } from './orders';
import { Rand, S } from './rng';
import { RULER_TRAITS, TICKS_PER_YEAR, type Civ, type Courtier, type Omen, type Post, type World } from './types';

const Y = TICKS_PER_YEAR;
export const POSTS: Post[] = ['heir', 'general', 'steward', 'priest'];
const COURT_KEY = 7;

export function courtier(c: Civ, post: Post): Courtier | undefined {
  return c.court.find((x) => x.post === post);
}

/** A general's skill tells in battle; without one the army is led by committee. */
export function generalFx(c: Civ): number {
  const g = courtier(c, 'general');
  return g ? 0.88 + 0.04 * g.skill : 0.95;
}
/** A steward's skill fills (or drains) the treasury. */
export function stewardFx(c: Civ): number {
  const s = courtier(c, 'steward');
  return s ? (s.loyal < 35 ? 0.85 : 0.88 + 0.04 * s.skill) : 0.95;
}
/** A high priest's skill calms the towns. */
export function priestFx(c: Civ): number {
  const p = courtier(c, 'priest');
  return p ? p.skill - 2 : 0;
}

function make(w: World, c: Civ, post: Post, r: Rand): Courtier {
  const age = post === 'heir' ? r.range(8, 30) : r.range(25, 50);
  const life = r.range(50, 78);
  const born = w.tick - age * Y;
  return {
    post, name: personName(c.phon, c.lex, COURT_KEY, c.courtN++), born, dies: Math.max(w.tick + 3 * Y, born + life * Y), since: w.tick,
    skill: 1 + r.int(5), loyal: 40 + r.int(45), amb: 10 + r.int(80), trait: r.pick(RULER_TRAITS),
  };
}

/** Three people to choose from for an empty seat: each strong in a different way. */
function candidates(w: World, c: Civ, post: Post, r: Rand): Courtier[] {
  const out = [make(w, c, post, r), make(w, c, post, r), make(w, c, post, r)];
  out[0].skill = Math.max(out[0].skill, 4); // the able one, whatever else they are
  out[1].loyal = Math.max(out[1].loyal, 75); // the faithful one
  out[1].amb = Math.min(out[1].amb, 35);
  out[2].skill = Math.max(2, Math.min(4, out[2].skill)); // the safe middle
  return out;
}

/** The ruler's own choice when no player answers: by temperament. */
function rulerPick(c: Civ, cs: Courtier[]): number {
  const t = c.ruler.trait;
  const score = (x: Courtier) => (t === 'cautious' || t === 'just' ? x.loyal + x.skill * 5 : t === 'bold' || t === 'wise' ? x.skill * 20 + x.loyal * 0.3 : x.skill * 12 + x.loyal * 0.6 - x.amb * 0.2);
  let best = 0;
  for (let i = 1; i < cs.length; i++) if (score(cs[i]) > score(cs[best])) best = i;
  return best;
}

function seat(w: World, c: Civ, x: Courtier, by: boolean): void {
  c.court = c.court.filter((y) => y.post !== x.post);
  x.since = w.tick;
  c.court.push(x);
  ev(w, { k: 'court_new', a: c.id, x: x.name, y: x.post, n: by ? 1 : 0 });
}

function avgStab(w: World, c: Civ): number {
  const ids = tally.list[c.id] ?? [];
  let s = 0;
  for (const id of ids) s += w.setts[id].stab;
  return ids.length ? s / ids.length : 50;
}

/** A player sends a courtier away. The rest of the court takes note. */
export function dismiss(w: World, c: Civ, post: Post): void {
  const x = courtier(c, post);
  if (!x || post === 'heir') return;
  c.court = c.court.filter((y) => y !== x);
  for (const y of c.court) y.loyal = Math.max(0, y.loyal - 4);
  ev(w, { k: 'court_out', a: c.id, x: x.name, y: post });
}

/** Settle a question of the court. pick < 0: nobody answered and the ruler decides. */
export function resolveCourt(w: World, om: Omen, pick: number): void {
  const c = w.civs[om.civ];
  const by = pick >= 0;
  if (om.k === 'appoint') {
    const cs = om.c ?? [];
    if (!cs.length || !om.p) return;
    seat(w, c, cs[by ? Math.min(pick, cs.length - 1) : rulerPick(c, cs)], by);
    return;
  }
  if (om.k === 'plot') {
    const g = courtier(c, 'general');
    if (!g || g.name !== om.x) return;
    const r = new Rand(w.seed, S.RULER, w.tick, c.id, 0x9107);
    const p = by ? pick : c.ruler.trait === 'cruel' || c.ruler.trait === 'bold' ? 0 : c.wealth > 300 && c.ruler.trait !== 'greedy' ? 1 : 2;
    if (p === 0) {
      // Dismissed: some of his men go with him.
      c.court = c.court.filter((y) => y !== g);
      c.army = Math.floor(c.army * 0.92);
      ev(w, { k: 'plot_end', a: c.id, x: g.name, n: 0 });
    } else if (p === 1) {
      c.wealth *= 0.85;
      g.loyal = Math.min(100, g.loyal + 35);
      ev(w, { k: 'plot_end', a: c.id, x: g.name, n: 1 });
    } else if (r.chance(0.4)) {
      // He strikes: the general takes the throne and founds his own house.
      const old = c.ruler.name;
      c.court = c.court.filter((y) => y !== g);
      c.ruler = { ...newRuler(w, c, null), name: g.name, trait: g.trait };
      for (const id of tally.list[c.id] ?? []) w.setts[id].stab = Math.max(5, w.setts[id].stab - 10);
      c.court = c.court.filter((y) => y.post !== 'heir'); // the old line is set aside
      ev(w, { k: 'coup', a: c.id, x: old, y: g.name, z: c.ruler.house });
    } else {
      g.loyal = Math.min(100, g.loyal + 10);
      ev(w, { k: 'plot_end', a: c.id, x: g.name, n: 2 });
    }
  }
}

/** Yearly, per people: age and death, empty seats, shifting loyalties, and trouble. */
export function yearlyCourt(w: World, c: Civ, openOmen: (w: World, c: Civ, k: Omen['k'], o?: Partial<Omen>) => Omen | null): void {
  const r = new Rand(w.seed, S.RULER, w.tick, c.id, 0xc027);
  for (const x of c.court.slice()) {
    if (x.dies > w.tick) continue;
    c.court = c.court.filter((y) => y !== x);
    ev(w, { k: 'court_died', a: c.id, x: x.name, y: x.post, n: Math.floor((w.tick - x.since) / Y) });
  }
  // Fill empty seats: a player is asked (the ruler chooses if they don't answer); others choose at once.
  for (const post of POSTS) {
    if (courtier(c, post) || (tally.list[c.id] ?? []).length === 0) continue;
    if (post !== 'heir' && tally.pop[c.id] < (post === 'priest' ? 1500 : 800)) continue; // a village has no court
    const cs = candidates(w, c, post, new Rand(w.seed, S.RULER, w.tick, c.id, POSTS.indexOf(post), 0xca4d));
    if (ruled(w, c)) {
      if (!w.omens.some((o) => o.civ === c.id && o.k === 'appoint')) openOmen(w, c, 'appoint', { p: post, c: cs });
    } else seat(w, c, cs[rulerPick(c, cs)], false);
  }
  // Loyalty follows how the realm is run.
  const tr = c.ruler.trait;
  const mood = (avgStab(w, c) - 50) / 5 + (tr === 'just' ? 10 : tr === 'cruel' ? -15 : tr === 'greedy' ? -5 : 0) + (c.ord.tax === 0 ? 4 : c.ord.tax === 2 ? -4 : 0) + (c.era === 'golden' ? 8 : c.era === 'dark' ? -8 : 0);
  for (const x of c.court) {
    let want = 55 + mood - x.amb / 4 + (r.int(21) - 10);
    if (x.post === 'general') want += 20 * (share(c, 'army') - 0.2) * 5;
    if (x.post === 'priest') want += 20 * (share(c, 'faith') - 0.2) * 5;
    x.loyal = Math.max(0, Math.min(100, Math.round(x.loyal + (want - x.loyal) * 0.15)));
  }
  // Trouble.
  const g = courtier(c, 'general');
  if (g && g.loyal < 38 && g.amb > 50 && !w.omens.some((o) => o.civ === c.id && o.k === 'plot') && r.chance(0.2)) {
    if (ruled(w, c)) openOmen(w, c, 'plot', { x: g.name });
    else resolveCourt(w, { id: -1, civ: c.id, k: 'plot', t: w.tick, due: w.tick, x: g.name }, -1);
    return;
  }
  const st = courtier(c, 'steward');
  if (st && st.loyal < 35 && r.chance(0.25)) {
    const lost = c.wealth * 0.15;
    c.wealth -= lost;
    ev(w, { k: 'embezzle', a: c.id, x: st.name, n: Math.round(lost) });
    if (tr === 'just' || tr === 'cruel') { c.court = c.court.filter((y) => y !== st); ev(w, { k: 'court_out', a: c.id, x: st.name, y: 'steward' }); }
  }
  const h = courtier(c, 'heir');
  if (h && h.skill >= 5 && (w.tick - h.born) / Y >= 16 && w.tick - h.since === Y * 3) {
    c.culture += 5;
    ev(w, { k: 'heir_shines', a: c.id, x: h.name });
  }
}

/** The heir takes the throne, if there is one of age. Returns true if the ruler was replaced. */
export function crownHeir(w: World, c: Civ): Courtier | null {
  const h = courtier(c, 'heir');
  if (!h) return null;
  c.court = c.court.filter((y) => y !== h);
  return h;
}

export { NAME_KEY };
