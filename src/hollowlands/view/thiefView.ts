// The thief's path on the player's own Hand page (see sim/thief.ts). Only the player sees any of
// it: to everyone else their colonist is whatever their trade says, until someone catches them.

import { dayOf } from '../config';
import { NUDGES } from '../sim/player';
import { SHADOW_AT, THIEF_RANKS, rankName, rankOf, thiefWhy } from '../sim/thief';
import type { Colony, Pawn } from '../sim/types';
import { esc } from './words';

const heatWord = (h: number): string => (h >= 75 ? 'the guards are watching them' : h >= 50 ? 'hot' : h >= 25 ? 'warm' : 'cool');

const btn = (k: string, label: string, why: string | null, o = 0): string =>
  `<button class="btn sm" data-act="nudge" data-k="${k}" data-o="${o}" data-v="0" title="${esc(why ?? NUDGES[k].blurb)}"${why ? ' disabled' : ''}>${esc(label)}</button>`;

/** The Shadows section of the player's Hand page. res is the Resolve they hold now. */
export function thiefHtml(c: Colony, p: Pawn, res: number): string {
  const t = p.thf;
  let h = '<h3>Shadows <span class="legend">only you can see this</span></h3>';
  if (!t) {
    const why = thiefWhy(c, p, 'shadow', 0);
    // (nothing is said to a colonist who could never take it up: a child, a guard, someone held in thrall)
    if (why && why !== 'There are as many thieves in this town as it can hide.') return '';
    h += '<div class="hint">Walk the thief\'s path: lift purses, rise from cutpurse to the Shadow of the town, and keep ahead of the guards. Nobody knows unless someone catches them. Costs 1 Resolve.</div>';
    return h + `<div class="nudges">${btn('shadow', NUDGES.shadow.name, why ?? (res >= 1 ? null : 'Needs 1 Resolve.'))}</div>`;
  }
  const i = rankOf(p);
  const next = THIEF_RANKS[i + 1];
  const day = dayOf(c.tick);
  const low = t.lo > day;
  h += `<div class="petbox"><div><b>${esc(rankName(c, p))}</b> <span class="tie dim">${t.ok} clean ${t.ok === 1 ? 'job' : 'jobs'}${t.n ? ` · caught ${t.n === 1 ? 'once' : t.n + ' times'}` : ''}</span></div>`;
  h += `<div class="hint">${next ? `${next[1] - t.ok} more for ${next[0]}.` : t.ok < SHADOW_AT ? `${SHADOW_AT - t.ok} more and the best in town is its Shadow.` : 'The best in town is its Shadow.'} Heat: ${heatWord(t.h)}${low ? ', lying low' : ''}.</div>`;
  h += `<div class="bar" title="Heat ${Math.round(t.h)} of 100"><i style="width:${Math.round(t.h)}%"></i></div></div>`;
  h += '<div class="nudges">';
  h += btn('lift', t.at === day ? 'Done for today' : 'Lift a purse from someone well-off', thiefWhy(c, p, 'lift', 0));
  h += btn('lowlie', low ? 'Lying low' : NUDGES.lowlie.name, thiefWhy(c, p, 'lowlie', 0));
  h += btn('straight', NUDGES.straight.name, null);
  h += '</div><div class="hint">To rob someone in particular, open their card. The more guards nearby, the hotter they are and the clumsier their fingers, the likelier they are seen.</div>';
  return h;
}

/** On someone else's card, for a colonist on the path: rob this one. */
export function liftButton(c: Colony, me: Pawn, o: Pawn): string {
  if (!me.thf) return '';
  return `<div class="nudges">${btn('lift', `Lift ${o.first}'s purse`, thiefWhy(c, me, 'lift', o.id), o.id)}</div>`;
}
