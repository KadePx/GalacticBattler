// The colony's event log and each colonist's own life record.

import { FOUND, ITEM_CAP } from './data/items';
import type { Colony, Fact, Id, Pawn } from './types';

const LOG_KEEP = 1200;

export function log(c: Colony, k: string, a?: Id, b?: Id, s?: string, n?: number): void {
  c.log.push({ t: c.tick, k, a, b, s, n });
  // some things are worth telling the neighbours
  if (k === 'ruler' || k === 'outbreak' || k === 'saint' || k === 'coup') {
    const p = a ? c.pawns.find((x) => x.id === a) : undefined;
    c.out.push({ k: 'news', what: k, who: k === 'outbreak' ? s ?? '' : p ? `${p.first} ${p.fam}` : '' });
  }
  if (c.log.length > LOG_KEEP) {
    const drop = c.log.length - LOG_KEEP + 100;
    c.log.splice(0, drop);
    c.logBase += drop;
  }
}

function countKind(dc: Record<string, number>, k: string, s?: string): void {
  dc[k] = (dc[k] ?? 0) + 1;
  // the few who watched the dragon and were not afraid are counted apart
  if (k === 'n_dragon' && s === 'awe') dc.n_dragon_awe = (dc.n_dragon_awe ?? 0) + 1;
}

/** A deed that earns something to keep, the first time the count is reached (see data/items.ts). */
function earn(c: Colony, p: Pawn, k: string): void {
  for (const [kind, item, need] of FOUND) {
    if (kind !== k || (p.dc?.[kind] ?? 0) < need) continue;
    if ((p.items?.length ?? 0) >= ITEM_CAP || p.items?.some((i) => i[0] === item)) continue;
    (p.items ??= []).push([item, c.tick]);
    log(c, 'item', p.id, undefined, `earned|${item}`);
    bump(c, 'items');
  }
}

/** Write a line in someone's life story. */
export function note(c: Colony, p: Pawn, k: string, o?: Id, s?: string): void {
  // the story forgets its middle when it grows long; the count of each kind of thing never does
  if (!p.dc) { p.dc = {}; for (const b of p.bio) countKind(p.dc, b.k, b.s); }
  countKind(p.dc, k, s);
  earn(c, p, k);
  if (k === 'n_dragon' && s === 'awe') earn(c, p, 'n_dragon_awe');
  p.bio.push({ t: c.tick, k, o, s });
  if (p.bio.length > 80) p.bio.splice(8, 1); // keep the earliest and the latest
}

export function bump(c: Colony, k: string, n = 1): void {
  c.stats[k] = (c.stats[k] ?? 0) + n;
}

export function factById(c: Colony, id: number): Fact | undefined {
  for (let i = c.facts.length - 1; i >= 0; i--) if (c.facts[i].id === id) return c.facts[i];
  return undefined;
}
