// What a colonist owns, the pedlar's stock, the boon a player may choose now and then, and the
// quest a player may set their colonist on. All of it small: a nudge, never control.

import { TICKS_PER_DAY, dayOf } from '../config';
import { EARNED, FOUND, ITEMS, ITEM_AT, ITEM_CAP, ITEM_LIST, LUCKY, type ItemDef } from './data/items';
import { bump, log, note } from './events';
import { think } from './mood';
import { PET_ASK, givePet, petWhy } from './herd';
import { Rand, S } from './rng';
import { SKILL_NAMES, type Colony, type Pawn } from './types';

// ---------- Items ----------

export const owns = (p: Pawn, k: string): boolean => !!p.items && p.items.some((i) => i[0] === k);

/** Hand someone an item (once each, up to what one person keeps). True if they took it. */
export function giveItem(c: Colony, p: Pawn, k: string, how: string, from?: number): boolean {
  if (!ITEMS[k] || owns(p, k) || (p.items?.length ?? 0) >= ITEM_CAP) return false;
  (p.items ??= []).push([k, c.tick]);
  think(c, p, 'newthing');
  if (how !== 'gift' && how !== 'kept') log(c, 'item', p.id, from, `${how}|${k}`);
  bump(c, 'items');
  return true;
}

/** What the pedlar has out today: four things, the same for everyone in town. */
export function stockOf(c: Colony): ItemDef[] {
  const r = new Rand(c.seed, S.MARKET, dayOf(c.tick), 77);
  const pool = ITEM_LIST.filter((d) => d.price > 0);
  const out: ItemDef[] = [];
  while (out.length < 4 && pool.length) out.push(pool.splice(r.int(pool.length), 1)[0]);
  return out;
}

/** A player's colonist buys from today's stock, if they can pay and do not have it already. */
export function buyItem(c: Colony, p: Pawn, at: number): void {
  const d = ITEM_LIST[at];
  if (!d || d.price <= 0 || owns(p, d.k) || p.coin < d.price || p.thrall) return;
  if (!stockOf(c).some((x) => x.k === d.k)) return;
  if (!giveItem(c, p, d.k, 'bought')) return;
  p.coin -= d.price;
  note(c, p, 'bought', undefined, d.name);
}

// ---------- Boons: now and then a player may choose one small piece of good fortune ----------

/** Ticks between boons: 2400 is four real hours at the usual pace. */
export const BOON_TICKS = TICKS_PER_DAY * 10;

export interface BoonDef { k: string; name: string; blurb: string }
export const BOONS: BoonDef[] = [
  { k: 'drill', name: 'A day of hard practice', blurb: 'They throw themselves at their best skill and come away better at it.' },
  { k: 'purse', name: 'A lucky find', blurb: 'Three silver, where nobody had thought to look.' },
  { k: 'rest', name: 'A good night', blurb: 'They wake rested and whole, and it stays with them for days.' },
  { k: 'cheer', name: 'Good company', blurb: 'An evening that goes right. Their spirits lift for days.' },
  { k: 'clear', name: 'A clear head', blurb: 'One Resolve, to spend as you like.' },
  { k: 'find', name: 'Something in the grass', blurb: 'A small thing to keep, picked up by chance.' },
];
/** A seventh, offered now and then in place of one of the three (SIM_V 22). */
export const BOON_STRAY: BoonDef = { k: 'stray', name: 'A stray follows you home', blurb: 'A dog or a cat with nobody of its own decides on them. Theirs to name.' };

export const boonReady = (c: Colony, p: Pawn): boolean => !!p.owner && (p.boonT === undefined || c.tick - p.boonT >= BOON_TICKS);

/** The three on offer to this colonist right now (the same until they take one). */
export function boonOffers(c: Colony, p: Pawn): BoonDef[] {
  const r = new Rand(c.seed, S.PAWN, p.id, p.boonT ?? 0, 78);
  const pool = BOONS.slice();
  const out: BoonDef[] = [];
  while (out.length < 3) out.push(pool.splice(r.int(pool.length), 1)[0]);
  // (only among offers made since pets' new ways began: nobody's waiting offer changes under them)
  const seen = c.stats.petSeen;
  if (seen > 0 && p.boonT !== undefined && dayOf(p.boonT) >= seen) {
    const r2 = new Rand(c.seed, S.PAWN, p.id, p.boonT, 83);
    if (r2.chance(0.4)) out[r2.int(3)] = BOON_STRAY;
  }
  return out;
}

/** Take a boon. `spend` grants Resolve (kept in player.ts, passed in to avoid a loop of imports). */
export function takeBoon(c: Colony, p: Pawn, at: number, addResolve: (n: number) => void): void {
  if (!boonReady(c, p)) return;
  const b = boonOffers(c, p)[at];
  if (!b) return;
  // (a stray cannot follow home someone who has a pet, or into a town with no room for one: the offer waits)
  if (b.k === 'stray' && petWhy(c, p)) return;
  p.boonT = c.tick;
  switch (b.k) {
    case 'stray': {
      const r = new Rand(c.seed, S.PAWN, p.id, c.tick, 84);
      givePet(c, p, PET_ASK[r.int(PET_ASK.length)], '', 'boon');
      break;
    }
    case 'drill': {
      let s = 0;
      for (let i = 1; i < p.sk.length; i++) if (p.sk[i] + p.pas[i] * 2 > p.sk[s] + p.pas[s] * 2) s = i;
      p.sk[s] = Math.min(20, p.sk[s] + 0.15);
      break;
    }
    case 'purse': p.coin += 3; break;
    case 'rest': p.rest = 100; think(c, p, 'boon_rest'); break;
    case 'cheer': p.soc = 100; p.joy = Math.max(p.joy, 85); think(c, p, 'boon_cheer'); break;
    case 'clear': addResolve(1); break;
    default: {
      const r = new Rand(c.seed, S.PAWN, p.id, c.tick, 79);
      const free = LUCKY.filter((k) => !owns(p, k));
      if (free.length) giveItem(c, p, r.pick(free), 'found'); else p.coin += 3;
    }
  }
  log(c, 'boon', p.id, undefined, b.k);
}

// ---------- Quests: one thing a player may set their colonist on ----------

export interface QuestDef { k: string; name: string; blurb: string; need: number; silver: number; item?: boolean; val: (c: Colony, p: Pawn) => number }

const dcOf = (p: Pawn, ...ks: string[]): number => { let n = 0; for (const k of ks) n += p.dc?.[k] ?? 0; return n; };
const learned = (p: Pawn): number => { let n = 0; for (const v of p.sk) n += v; return n; };

export const QUESTS: QuestDef[] = [
  { k: 'friend', name: 'Make a new friend', blurb: 'Reach out to someone until it takes.', need: 1, silver: 3, val: (_c, p) => dcOf(p, 'friends') },
  { k: 'learn', name: 'Learn something', blurb: 'A full point of skill, in anything at all.', need: 1, silver: 3, val: (_c, p) => learned(p) },
  { k: 'earn', name: 'Put ten silver by', blurb: 'Ten more silver than they have today.', need: 10, silver: 0, item: true, val: (_c, p) => p.coin },
  { k: 'build', name: 'Raise a roof', blurb: 'Finish a building with their own hands.', need: 1, silver: 4, val: (_c, p) => p.built ?? 0 },
  { k: 'make', name: 'Make something fine', blurb: 'A masterwork, from their own bench.', need: 1, silver: 5, val: (_c, p) => dcOf(p, 'masterwork') },
  { k: 'gift', name: 'Give something away', blurb: 'A gift, to someone who matters.', need: 1, silver: 2, val: (_c, p) => dcOf(p, 'gave') },
  { k: 'spar', name: 'Train with someone', blurb: 'An afternoon of practice, side by side.', need: 1, silver: 2, val: (_c, p) => dcOf(p, 'sparred') },
  { k: 'taught', name: 'Learn from a better hand', blurb: 'Ask someone who knows more to show them.', need: 1, silver: 2, val: (_c, p) => dcOf(p, 'taught') },
  { k: 'fight', name: 'Win a fight', blurb: 'A brawl or a duel, and come out on top.', need: 1, silver: 3, val: (_c, p) => dcOf(p, 'brawl_won', 'n_duel_won') },
  { k: 'journey', name: 'Go out and come home', blurb: 'Join an expedition and live to tell of it.', need: 1, silver: 8, item: true, val: (_c, p) => dcOf(p, 'x_went', 'x_led') },
];
const QUEST_AT: Record<string, QuestDef> = {};
for (const q of QUESTS) QUEST_AT[q.k] = q;
export const questDef = (k: string): QuestDef | undefined => QUEST_AT[k];

/** How long a quest stays open, and how often the board changes. */
export const QUEST_DAYS = 15;
export const BOARD_DAYS = 5;

/** The three quests on the board for this colonist (they change every few days). */
export function questOffers(c: Colony, p: Pawn): QuestDef[] {
  const r = new Rand(c.seed, S.PAWN, p.id, Math.floor(dayOf(c.tick) / BOARD_DAYS), 80);
  const pool = QUESTS.slice();
  const out: QuestDef[] = [];
  while (out.length < 3) out.push(pool.splice(r.int(pool.length), 1)[0]);
  return out;
}

export function takeQuest(c: Colony, p: Pawn, at: number): void {
  if (!p.owner || (p.quest && p.quest[2] > c.tick)) return;
  const q = questOffers(c, p)[at];
  if (!q) return;
  p.quest = [q.k, q.val(c, p), c.tick + QUEST_DAYS * TICKS_PER_DAY];
  log(c, 'quest_set', p.id, undefined, q.name);
}

/** How far along their quest is: [done so far, needed], or null with no quest. */
export function questProgress(c: Colony, p: Pawn): [number, number] | null {
  const q = p.quest && questDef(p.quest[0]);
  if (!p.quest || !q) return null;
  return [Math.max(0, Math.min(q.need, q.val(c, p) - p.quest[1])), q.need];
}

/** Once a day: quests met are paid, quests run out are forgotten. */
export function dailyGear(c: Colony): void {
  // what a life already lived has earned: handed over quietly, the day after the deed at the latest
  // (this is also how those who did their deeds before there were things to earn come by them)
  for (const p of c.pawns) {
    if (p.gone || p.bio.length === 0) continue;
    for (const [kind, item, need] of FOUND) {
      if (owns(p, item)) continue;
      let n = p.dc?.[kind] ?? 0;
      if (!p.dc) { for (const b of p.bio) if (kind === 'n_dragon_awe' ? b.k === 'n_dragon' && b.s === 'awe' : b.k === kind) n++; }
      if (n >= need) giveItem(c, p, item, 'kept');
    }
  }
  for (const p of c.pawns) {
    if (!p.quest || p.gone) continue;
    const q = questDef(p.quest[0]);
    // (a quest done leaves a mark until the board changes, so the same one is not taken straight again)
    if (!q) { if (p.quest[2] <= c.tick) p.quest = undefined; continue; }
    if (q.val(c, p) - p.quest[1] >= q.need) {
      p.quest = ['done', 0, c.tick + BOARD_DAYS * TICKS_PER_DAY];
      p.coin += q.silver;
      think(c, p, 'questdone');
      note(c, p, 'quest', undefined, q.name);
      log(c, 'quest', p.id, undefined, q.name, q.silver);
      bump(c, 'quests');
      if (q.item) {
        const r = new Rand(c.seed, S.PAWN, p.id, c.tick, 81);
        const free = LUCKY.filter((k) => !owns(p, k));
        if (free.length) giveItem(c, p, r.pick(free), 'found');
      }
    } else if (p.quest[2] <= c.tick) p.quest = undefined;
  }
}

// ---------- Meetings a player asked for: a gift, an afternoon's practice, a lesson ----------

/** The skill two people would practise together: the first one's best. */
export function bestSkill(p: Pawn): number { let s = 0; for (let i = 1; i < p.sk.length; i++) if (p.sk[i] > p.sk[s]) s = i; return s; }

/** What happens when they meet. Returns how the talk should go (see social.interact), or undefined to leave it to chance. */
export function meetFor(c: Colony, p: Pawn, o: Pawn, k: string): string | undefined {
  if (k === 'gift') {
    const gk = p.giftK;
    p.giftK = undefined;
    const at = gk && p.items ? p.items.findIndex((i) => i[0] === gk) : -1;
    if (!gk || at < 0 || EARNED[gk] || owns(o, gk) || (o.items?.length ?? 0) >= ITEM_CAP) return 'praise';
    p.items!.splice(at, 1);
    giveItem(c, o, gk, 'gift', p.id);
    think(c, o, 'gifted', p.id);
    think(c, p, 'gave', o.id);
    note(c, p, 'gave', o.id, ITEMS[gk].name);
    note(c, o, 'given', p.id, ITEMS[gk].name);
    log(c, 'gave_item', p.id, o.id, ITEMS[gk].name);
    return 'praise';
  }
  if (k === 'spar') {
    const s = bestSkill(p);
    p.sk[s] = Math.min(20, p.sk[s] + 0.05);
    o.sk[s] = Math.min(20, o.sk[s] + 0.03);
    think(c, p, 'sparred', o.id);
    think(c, o, 'sparred', p.id);
    note(c, p, 'sparred', o.id, SKILL_NAMES[s].toLowerCase());
    return 'chat';
  }
  if (k === 'learn') {
    const s = bestSkill(o);
    if (o.sk[s] > p.sk[s] + 1) {
      p.sk[s] = Math.min(20, p.sk[s] + Math.min(0.1, (o.sk[s] - p.sk[s]) * 0.02));
      think(c, p, 'wastaught', o.id);
      note(c, p, 'taught', o.id, SKILL_NAMES[s].toLowerCase());
    }
    return 'deeptalk';
  }
  return undefined;
}

export { ITEM_AT };

/** Can this person be given this thing, and can that person teach this one anything? (asked before Resolve is spent) */
export const canGift = (p: Pawn, o: Pawn, k: string): boolean => !!ITEMS[k] && !EARNED[k] && owns(p, k) && !owns(o, k) && (o.items?.length ?? 0) < ITEM_CAP;
export const canTeach = (p: Pawn, o: Pawn): boolean => { const s = bestSkill(o); return o.sk[s] > p.sk[s] + 1; };
