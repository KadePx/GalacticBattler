// The player's hand: a little Resolve that builds up over real time, spent on nudges that
// lean their colonist one way or another, and the choice of who to carry on as when the
// colonist dies. Nothing here is control. An unspent nudge never costs anything.

import { PROF_LIST } from './data/professions';
import { TICKS_PER_DAY } from '../config';
import { log, note } from './events';
import { think } from './mood';
import { awayPawns, volunteer } from './exped';
import { fillPaint } from './create';
import { ITEM_LIST } from './data/items';
import { boonOffers, boonReady, buyItem, canGift, canTeach, owns, stockOf, takeBoon, takeQuest } from './gear';
import { STAGE, ownedPawn, pawnById, stage } from './pawn';
import { askPet, buyPet, petAct, petActWhy, petWhy } from './herd';
import { goStraight, lieLow, lift, takeShadow, thiefWhy } from './thief';
import { SKILLS, type Colony, type Dead, type Input, type Pawn } from './types';

export const RESOLVE_CAP = 6;
/** Ticks for one point of Resolve: 1800 is three real hours at the usual pace. */
export const RESOLVE_TICKS = 1800;
export const RESOLVE_START = 2;

export interface NudgeDef { k: string; name: string; blurb: string; cost: number; needs: 'person' | 'skill' | 'self' | 'trade' | 'buy' | 'boon' | 'quest' | 'pet' | 'thief' }
export const NUDGES: Record<string, NudgeDef> = {
  befriend: { k: 'befriend', name: 'Reach out', blurb: 'Seek them out and try to get closer.', cost: 1, needs: 'person' },
  court: { k: 'court', name: 'Court', blurb: 'Let them know how you feel.', cost: 1, needs: 'person' },
  peace: { k: 'peace', name: 'Make peace', blurb: 'Swallow your pride and try to mend things.', cost: 1, needs: 'person' },
  confront: { k: 'confront', name: 'Confront', blurb: 'Have it out with them.', cost: 1, needs: 'person' },
  yearn: { k: 'yearn', name: 'Yearn to leave', blurb: 'Go with the next settler party; if none sets out within about 15 days, leave alone for a neighbouring colony.', cost: 1, needs: 'self' },
  stay: { k: 'stay', name: 'Put down roots', blurb: 'Whatever happens, this is home.', cost: 1, needs: 'self' },
  trade: { k: 'trade', name: 'Ask for a trade', blurb: 'Take up this trade if the colony has a place for it. Whoever holds it now is found other work.', cost: 1, needs: 'trade' },
  venture: { k: 'venture', name: 'Step forward', blurb: 'Go with the next expedition the colony sends out. Days away, and not safe, but you will be brought home alive.', cost: 1, needs: 'self' },
  gift: { k: 'gift', name: 'Give a gift', blurb: 'Seek them out and give them something of yours. Few things warm a heart faster.', cost: 1, needs: 'person' },
  spar: { k: 'spar', name: 'Train together', blurb: 'An afternoon practising your best skill side by side. You both come away better.', cost: 1, needs: 'person' },
  learn: { k: 'learn', name: 'Ask to be taught', blurb: 'Ask them to show you what they do best. Works when they know a good deal more than you.', cost: 1, needs: 'person' },
  buy: { k: 'buy', name: 'Buy', blurb: "Buy from the pedlar's stock with your own silver.", cost: 0, needs: 'buy' },
  boon: { k: 'boon', name: 'Choose a boon', blurb: 'A small piece of good fortune, now and then.', cost: 0, needs: 'boon' },
  quest: { k: 'quest', name: 'Take up a quest', blurb: 'Set them on one thing for a while.', cost: 0, needs: 'quest' },
  pet: { k: 'pet', name: 'Look for a pet', blurb: 'Ask around for a stray. The next one that turns up is theirs, within a few days.', cost: 1, needs: 'pet' },
  petbuy: { k: 'petbuy', name: 'Buy a pet', blurb: "Buy the puppy or kitten in the pedlar's basket with your own silver.", cost: 0, needs: 'pet' },
  petplay: { k: 'petplay', name: 'Play', blurb: 'A while in the street with their pet. Good for both of them. Once a day.', cost: 0, needs: 'pet' },
  pettreat: { k: 'pettreat', name: 'Give a treat', blurb: "A scrap from the town's stores. Once a day.", cost: 0, needs: 'pet' },
  petname: { k: 'petname', name: 'Name', blurb: 'Give their pet a name. It can be changed once a year.', cost: 0, needs: 'pet' },
  focus: { k: 'focus', name: 'Focus', blurb: 'Throw yourself into this work for a few days.', cost: 1, needs: 'skill' },
  shadow: { k: 'shadow', name: 'Take to the shadows', blurb: 'Walk the thief\'s path: lift purses, build a name nobody else knows, and stay one step ahead of the guards. Secret until someone catches them.', cost: 1, needs: 'thief' },
  straight: { k: 'straight', name: 'Go straight', blurb: 'Leave the shadows for good. Their rank is lost.', cost: 0, needs: 'thief' },
  lift: { k: 'lift', name: 'Lift a purse', blurb: 'A few silver from someone\'s purse. The more guards about and the hotter they are, the likelier they are seen. One job a day.', cost: 0, needs: 'thief' },
  lowlie: { k: 'lowlie', name: 'Lie low', blurb: 'Keep their head down for a few days: the heat cools faster.', cost: 0, needs: 'thief' },
};

/** Resolve a colonist has right now. */
export function resolveOf(c: Colony, p: Pawn): number {
  if (!p.owner) return 0;
  return Math.min(RESOLVE_CAP, (p.res ?? 0) + Math.floor(Math.max(0, c.tick - (p.resT ?? c.tick)) / RESOLVE_TICKS));
}

/** Ticks until the next point arrives (0 when full). */
export function resolveWait(c: Colony, p: Pawn): number {
  if (resolveOf(c, p) >= RESOLVE_CAP) return 0;
  return RESOLVE_TICKS - (Math.max(0, c.tick - (p.resT ?? c.tick)) % RESOLVE_TICKS);
}

function spend(c: Colony, p: Pawn, n: number): boolean {
  const have = resolveOf(c, p);
  if (have < n) return false;
  // settle what has built up, keeping the part of the next point already earned
  const part = have >= RESOLVE_CAP ? 0 : Math.max(0, c.tick - (p.resT ?? c.tick)) % RESOLVE_TICKS;
  p.res = have - n;
  p.resT = c.tick - part;
  return true;
}

export function grantResolve(c: Colony, p: Pawn): void {
  p.res = RESOLVE_START;
  p.resT = c.tick;
}

/** A nudge arrives. Anything that does not make sense is quietly ignored. */
export function nudge(c: Colony, e: Input): void {
  const p = c.pawns.find((x) => x.owner === e.owner && !x.gone);
  const def = NUDGES[String(e.kind)];
  if (!p || !def || stage(c, p) < STAGE.TEEN) return;
  if (def.k === 'venture') {
    if ((p.vol !== undefined && p.vol > c.tick) || stage(c, p) !== STAGE.ADULT || !spend(c, p, def.cost)) return;
    volunteer(c, p);
    return;
  }
  if (def.needs === 'pet') {
    // (a name is the player's own text: checked here as a colonist's name is, whatever the keeper let through)
    const v = Number(e.v) || 0;
    const s = typeof e.s === 'string' ? e.s : '';
    if (petActWhy(c, p, def.k, v, s)) return;
    if (def.k === 'pet') { if (spend(c, p, def.cost)) askPet(c, p, v, s); }
    else if (def.k === 'petbuy') buyPet(c, p, v, s);
    else petAct(c, p, def.k, s);
    return;
  }
  if (def.needs === 'thief') {
    const o = Number(e.o) || 0;
    if (thiefWhy(c, p, def.k, o)) return;
    if (def.k === 'shadow') { if (spend(c, p, def.cost)) takeShadow(c, p); }
    else if (def.k === 'straight') goStraight(p);
    else if (def.k === 'lowlie') lieLow(c, p);
    else lift(c, p, o);
    return;
  }
  if (def.needs === 'buy') { buyItem(c, p, Number(e.v)); return; }
  if (def.needs === 'boon') { takeBoon(c, p, Number(e.v), (n) => {
    // settle what has built up first (as spend does), so points already earned are not counted twice
    const have = resolveOf(c, p);
    const part = have >= RESOLVE_CAP ? 0 : Math.max(0, c.tick - (p.resT ?? c.tick)) % RESOLVE_TICKS;
    p.res = Math.min(RESOLVE_CAP, have + n);
    p.resT = p.res >= RESOLVE_CAP ? c.tick : c.tick - part;
  }); return; }
  if (def.needs === 'quest') { takeQuest(c, p, Number(e.v)); return; }
  if (def.needs === 'self') {
    if (!spend(c, p, def.cost)) return;
    p.roots = def.k === 'stay' ? 1 : -1;
    p.leaveT = p.roots === -1 ? c.tick : undefined;
    log(c, 'nudge', p.id, undefined, def.k);
    return;
  }
  if (def.needs === 'trade') {
    const i = Number(e.v);
    const k = i >= 0 ? PROF_LIST[i]?.k : undefined;
    if (i >= 0 && !k) return;
    if (k === p.wantProf) return;
    if (!spend(c, p, def.cost)) return;
    p.wantProf = k;
    log(c, 'nudge', p.id, undefined, 'trade', i);
    return;
  }
  if (def.needs === 'person') {
    const o = pawnById(c, Number(e.o));
    if (!o || o === p || o.gone) return;
    const once = def.k === 'gift' || def.k === 'spar' || def.k === 'learn';
    let gk: string | undefined;
    if (def.k === 'gift') {
      gk = ITEM_LIST[Number(e.v)]?.k;
      if (!gk || !canGift(p, o, gk)) return;
    }
    if (def.k === 'learn' && !canTeach(p, o)) return;
    if (!spend(c, p, def.cost)) return;
    p.giftK = gk;
    // (a meeting asked for once is given longer to come about: some people are hard to catch)
    p.urge = [def.k, o.id, c.tick + TICKS_PER_DAY * (once ? 6 : 3), once ? 1 : 3];
    log(c, 'nudge', p.id, o.id, def.k);
  } else {
    const s = Number(e.v);
    if (!(s >= 0 && s < SKILLS.length) || Math.floor(s) !== s) return;
    if (!spend(c, p, def.cost)) return;
    p.focus = [s, c.tick + TICKS_PER_DAY * 6];
    log(c, 'nudge', p.id, undefined, 'focus', s);
  }
}

/** The player's last colonist, if they have no living one. */
export function lastLife(c: Colony, owner: string): Dead | null {
  if (!owner || ownedPawn(c, owner)) return null;
  for (let i = c.dead.length - 1; i >= 0; i--) if (c.dead[i].owner === owner) return c.dead[i];
  return null;
}

/** Who the player could carry on as: living children and grandchildren of their last colonist, then a widowed partner. */
export function heirsOf(c: Colony, owner: string): Pawn[] {
  const d = lastLife(c, owner);
  if (!d) return [];
  const out: Pawn[] = [];
  const kids = c.pawns.filter((p) => !p.gone && !p.owner && (p.mo === d.id || p.fa === d.id));
  out.push(...kids.sort((a, b) => a.born - b.born));
  // grandchildren, through children living or dead
  const childIds = new Set<number>([...c.pawns, ...c.dead].filter((x) => x.mo === d.id || x.fa === d.id).map((x) => x.id));
  for (const p of c.pawns) if (!p.gone && !p.owner && !out.includes(p) && (childIds.has(p.mo) || childIds.has(p.fa))) out.push(p);
  const partner = c.pawns.find((p) => !p.gone && !p.owner && p.id === d.sp);
  if (partner && !out.includes(partner)) out.push(partner);
  return out;
}

/** The player takes up the life of an heir. */
export function takeHeir(c: Colony, e: Input): void {
  const owner = String(e.owner ?? '');
  const d = lastLife(c, owner);
  const heir = heirsOf(c, owner).find((p) => p.id === Number(e.id));
  if (!d || !heir) return;
  heir.owner = owner;
  heir.prev = d.id;
  // a player's colonist carries the pixel editor's look fields (every player's colonist has them, so a reload adds none)
  fillPaint(heir.look, heir.id);
  grantResolve(c, heir);
  log(c, 'heir', heir.id, d.id);
  note(c, heir, 'heir', d.id);
}

/** The world's owner hands a living colonist to a player (one whose browser lost its id, say). The colony is told nothing of it. */
export function giveTo(c: Colony, e: Input): void {
  const owner = String(e.owner ?? '');
  const p = c.pawns.find((x) => x.id === Number(e.id) && !x.gone);
  if (!p || !owner || c.pawns.some((x) => x.owner === owner && !x.gone)) return;
  p.owner = owner;
  fillPaint(p.look, p.id);
}

/** A keepsake passes on when its keeper dies: to the eldest child, else the partner, else a friend. */
export function passHeirloom(c: Colony, p: Pawn): void {
  if (!p.heirloom) return;
  // (kin away with an expedition inherit all the same: it is kept for them)
  const all = [...c.pawns, ...awayPawns(c)];
  const kids = all.filter((o) => !o.gone && o !== p && (o.mo === p.id || o.fa === p.id)).sort((a, b) => a.born - b.born);
  const to = kids.find((o) => !o.heirloom) ?? all.find((o) => !o.gone && o !== p && o.id === p.sp && !o.heirloom) ?? c.pawns.find((o) => !o.gone && !o.heirloom && o.rel[p.id]?.f === 1);
  if (!to) return;
  to.heirloom = p.heirloom;
  think(c, to, 'heirloom', p.id);
  note(c, to, 'heirloom', p.id, p.heirloom);
  log(c, 'heirloom', to.id, p.id, p.heirloom);
}

/** Would this nudge do anything right now? Asked by the host before it is queued, so nothing is spent or stored for a no-op. */
export function nudgeOk(c: Colony, p: Pawn, kind: string, o: number, v: number, s = ''): string | null {
  const def = NUDGES[kind];
  if (!def) return 'No such thing.';
  if (stage(c, p) < STAGE.TEEN) return 'They are too young for that yet.';
  if (def.needs === 'pet') return petActWhy(c, p, def.k, v, s);
  if (def.needs === 'thief') return thiefWhy(c, p, def.k, o);
  if (def.needs === 'boon') {
    if (!boonReady(c, p)) return 'No boon is waiting yet.';
    return boonOffers(c, p)[v]?.k === 'stray' ? petWhy(c, p) : null;
  }
  if (def.needs === 'quest') return p.quest && p.quest[2] > c.tick ? 'They have a quest already, or the board has not changed yet.' : null;
  if (def.needs === 'buy') {
    const d = ITEM_LIST[v];
    if (!d || d.price <= 0 || !stockOf(c).some((x) => x.k === d.k)) return 'The pedlar does not have that today.';
    if (owns(p, d.k)) return 'They have one already.';
    return p.coin >= d.price ? null : 'Not enough silver.';
  }
  if (def.needs === 'person') {
    const t = pawnById(c, o);
    if (!t || t === p || t.gone) return 'They are not here.';
    if (def.k === 'gift') return ITEM_LIST[v] && canGift(p, t, ITEM_LIST[v].k) ? null : 'That cannot be given to them.';
    if (def.k === 'learn') return canTeach(p, t) ? null : 'They have nothing to teach that you do not know.';
  }
  return null;
}
