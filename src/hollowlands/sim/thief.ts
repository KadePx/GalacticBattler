// The thief's path (wish #2): a player's colonist may take to the shadows and lift purses from
// the townsfolk. Each job is a gamble: the more guards about, the hotter they are and the clumsier
// their fingers, the likelier someone sees. Seen, it goes the way any theft does (crime.caught):
// a hush, a player's choice, or an accusation and a trial. Clean jobs build a rank, which only the
// player sees; the best of them in a town is its Shadow. Nobody else is ever on this path, so a
// colony without it runs exactly as before.

import { dayOf, hourOf } from '../config';
import { caught } from './crime';
import { bump, log } from './events';
import { think } from './mood';
import { STAGE, has, pawnById, stage } from './pawn';
import { Rand, S } from './rng';
import { addFact } from './social';
import type { Colony, Pawn } from './types';

/** The ranks, and the clean jobs each needs. */
export const THIEF_RANKS: [string, number][] = [['Cutpurse', 0], ['Prowler', 5], ['Fence', 15], ['Master thief', 30]];
/** Clean jobs before the best thief in town is its Shadow. */
export const SHADOW_AT = 50;
/** Most silver a single lift takes, and what is always left in a purse. */
export const LIFT_MAX = 5;
export const PURSE_FLOOR = 3;
/** Heat: added by a job, by being seen, and lost each day (more when lying low). */
const HEAT_JOB = 4;
const HEAT_SEEN = 15;
const COOL = 8;
const COOL_LOW = 18;
/** Heat after a conviction: every eye on them, for a while. */
const HEAT_CONVICTED = 50;
/** Days a lie-low lasts. */
export const LOW_DAYS = 3;

export const rankOf = (p: Pawn): number => {
  const ok = p.thf?.ok ?? 0;
  let i = 0;
  for (let k = 0; k < THIEF_RANKS.length; k++) if (ok >= THIEF_RANKS[k][1]) i = k;
  return i;
};

/** The best thief in town, if anyone has done enough: most clean jobs, the longest-standing on a tie. */
export function shadowOf(c: Colony): Pawn | undefined {
  let best: Pawn | undefined;
  for (const p of c.pawns) {
    if (p.gone || !p.thf || p.thf.ok < SHADOW_AT) continue;
    if (!best || p.thf.ok > best.thf!.ok || (p.thf.ok === best.thf!.ok && p.id < best.id)) best = p;
  }
  return best;
}

export const rankName = (c: Colony, p: Pawn): string => (shadowOf(c) === p ? `Shadow of ${c.name}` : THIEF_RANKS[rankOf(p)][0]);

/** How many player colonists of a town may walk the path at once: a third of them, at least one. */
export const thiefCap = (c: Colony): number => Math.max(1, Math.floor(c.pawns.filter((p) => p.owner && !p.gone).length / 3));

/** Is someone worth robbing: old enough, here, awake or not, with more than the floor in their purse. */
const markable = (c: Colony, p: Pawn, o: Pawn): boolean => o !== p && !o.gone && !o.thrall && stage(c, o) >= STAGE.TEEN && o.coin >= PURSE_FLOOR + 1;

/** Why this colonist cannot do this thief's thing now, or null. o is the person to rob (0: whoever looks well-off). */
export function thiefWhy(c: Colony, p: Pawn, kind: string, o: number): string | null {
  const t = p.thf;
  if (kind === 'shadow') {
    if (t) return 'They walk the shadows already.';
    if (!p.owner) return 'Only a player\'s colonist chooses this.';
    if (stage(c, p) < STAGE.ADULT) return 'They are too young for that yet.';
    if (p.prof === 'guard') return 'A guard cannot work the shadows.';
    if (p.thrall) return 'They are not their own to choose.';
    const n = c.pawns.filter((x) => x.thf && !x.gone).length;
    return n >= thiefCap(c) ? 'There are as many thieves in this town as it can hide.' : null;
  }
  if (!t) return 'They do not walk the shadows.';
  if (kind === 'straight') return null;
  const day = dayOf(c.tick);
  if (kind === 'lowlie') return t.lo > day ? 'They are lying low already.' : null;
  if (kind === 'lift') {
    if (p.prof === 'guard') return 'A guard cannot work the shadows.';
    if (t.at === day) return 'One job a day. Tomorrow.';
    if (o) {
      const x = pawnById(c, o);
      if (!x || x === p || x.gone) return 'They are not here.';
      if (stage(c, x) < STAGE.TEEN) return 'Not from a child.';
      if (x.thrall || x.coin < PURSE_FLOOR + 1) return 'Their purse is nearly empty.';
      return null;
    }
    return c.pawns.some((x) => markable(c, p, x)) ? null : 'Nobody here has a purse worth lifting.';
  }
  return 'No such thing.';
}

/** Take to the shadows (the caller has taken the Resolve). */
export function takeShadow(c: Colony, p: Pawn): void {
  p.thf = { ok: 0, h: 0, at: -1, lo: -1, n: 0 };
}

/** Leave the shadows for good. What was done stays done. */
export function goStraight(p: Pawn): void {
  p.thf = undefined;
}

export function lieLow(c: Colony, p: Pawn): void {
  if (p.thf) p.thf.lo = dayOf(c.tick) + LOW_DAYS;
}

/** Whoever looks well-off: the fullest purse of three glanced at. */
function pickMark(c: Colony, p: Pawn, r: Rand): Pawn | undefined {
  // (nobody picks a guard's pocket by choice)
  const all = c.pawns.filter((x) => markable(c, p, x) && x.prof !== 'guard');
  if (!all.length) return undefined;
  let best = r.pick(all);
  for (let i = 0; i < 2; i++) { const x = r.pick(all); if (x.coin > best.coin) best = x; }
  return best;
}

const near = (a: Pawn, b: Pawn, d: number): boolean => Math.abs(a.x - b.x) <= d && Math.abs(a.y - b.y) <= d;

/** The chance this job is seen. */
export function seenChance(c: Colony, p: Pawn, o: Pawn): number {
  const guards = c.pawns.filter((g) => g.prof === 'guard' && g !== p && !g.gone && g.act.k !== 'sleep' && near(g, o, 8)).length;
  const h = hourOf(c.tick);
  const night = h >= 21 || h < 5;
  let s = 0.09 + Math.min(3, guards) * 0.04 + (p.thf?.h ?? 0) / 600 - rankOf(p) * 0.025 - p.sk[6] * 0.01;
  if (has(p, 'nimble')) s -= 0.08;
  if (has(p, 'clumsy')) s += 0.12;
  if (has(o, 'sharp')) s += 0.05;
  if (o.prof === 'guard' && o.act.k !== 'sleep') s += 0.25;
  if (night) s -= 0.05;
  return s < 0.04 ? 0.04 : s > 0.6 ? 0.6 : s;
}

/** A purse lifted, or tried for. o: who (0: whoever looks well-off). */
export function lift(c: Colony, p: Pawn, o: number): void {
  const t = p.thf;
  if (!t) return;
  const r = new Rand(c.seed, S.CRIME, c.tick, p.id, 71);
  const mark = o ? pawnById(c, o) : pickMark(c, p, r);
  if (!mark || !markable(c, p, mark)) return;
  const day = dayOf(c.tick);
  t.at = day;
  t.lo = -1;
  t.h = Math.min(100, t.h + HEAT_JOB);
  const f = addFact(c, 'theft', p.id, mark.id, true, 'purse');
  p.know.push(f.id);
  if (r.chance(seenChance(c, p, mark))) {
    t.h = Math.min(100, t.h + HEAT_SEEN);
    bump(c, 'liftsSeen');
    // the mark felt the hand, or someone close by saw it: a guard if one is near, else a passer-by
    const guard = c.pawns.find((g) => g.prof === 'guard' && g !== p && !g.gone && g.act.k !== 'sleep' && near(g, mark, 8));
    const by = c.pawns.filter((x) => x !== p && x !== mark && !x.gone && stage(c, x) >= STAGE.TEEN && x.act.k !== 'sleep' && near(x, mark, 6));
    const witness = r.chance(0.45) ? mark : guard && r.chance(0.6) ? guard : by.length ? r.pick(by) : mark;
    think(c, p, 'nearlycaught');
    caught(c, p, witness, f, 'purse');
    return;
  }
  const n = Math.min(LIFT_MAX, 2 + r.int(3) + rankOf(p), Math.floor(mark.coin - PURSE_FLOOR));
  if (n < 1) return;
  mark.coin -= n;
  p.coin += n;
  t.ok++;
  bump(c, 'lifts');
  think(c, p, 'gotaway');
  think(c, mark, 'pickpocketed');
  log(c, 'lifted', mark.id, undefined, undefined, n);
}

/** Once a day: heat cools, and a colonist who is no longer a player's leaves the path. */
export function thiefDaily(c: Colony): void {
  const day = dayOf(c.tick);
  for (const p of c.pawns) {
    const t = p.thf;
    if (!t) continue;
    if (!p.owner || p.gone) { p.thf = undefined; continue; }
    t.h = Math.max(0, t.h - (t.lo > day ? COOL_LOW : COOL));
    if (t.lo >= 0 && t.lo <= day) t.lo = -1;
  }
}

/** Convicted of theft while on the path: down a rank, and every eye on them for a while. */
export function thiefConvicted(p: Pawn): void {
  const t = p.thf;
  if (!t) return;
  const i = rankOf(p);
  t.ok = THIEF_RANKS[Math.max(0, i - 1)][1];
  t.h = Math.max(t.h, HEAT_CONVICTED);
  t.n++;
}
