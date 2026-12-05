// What a colonist owns, and what a player can do for their own: choose a boon, take up a quest, buy
// from the pedlar, and seek out one particular person. All read from the colony; the buttons only
// send nudges (see sim/player.ts), which the colony may or may not act on.

import { TICKS_PER_DAY } from '../config';
import { ITEMS, ITEM_AT, ITEM_LIST, type ItemDef } from '../sim/data/items';
import { BOON_TICKS, boonOffers, boonReady, canGift, canTeach, owns, questDef, questOffers, questProgress, stockOf } from '../sim/gear';
import { NUDGES, resolveOf } from '../sim/player';
import { stage } from '../sim/pawn';
import { SKILL_NAMES, type Colony, type Dead, type Pawn } from '../sim/types';
import { esc } from './words';

const RARE = ['', 'Common', 'Fine', 'Rare', 'Storied'];
const SLOT: Record<string, string> = { tool: 'Tool', garb: 'Garb', charm: 'Charm', trophy: 'Trophy' };

/** A small pixel picture by name (public/hollow-lands/icons). */
export const icon = (k: string, size = 32): string => `<img class="ico" src="/hollow-lands/icons/${k}.png" width="${size}" height="${size}" alt="" loading="lazy">`;

const tipOf = (d: ItemDef): string => `${d.name} · ${RARE[d.rare]} ${SLOT[d.slot].toLowerCase()}. ${d.blurb}`;

/** One item as a tile: picture, name, and how rare. */
function tile(d: ItemDef, extra = '', attrs = ''): string {
  return `<div class="item r${d.rare}" title="${esc(tipOf(d))}"${attrs}>${icon(d.k)}<b>${esc(d.name)}</b><small>${RARE[d.rare]} ${SLOT[d.slot].toLowerCase()}${d.sk !== undefined ? ` · ${SKILL_NAMES[d.sk]}` : ''}</small>${extra}</div>`;
}

/** What they carry, for anyone's card. */
export function packHtml(p: Pawn | Dead): string {
  const list = (p.items ?? []).map((i) => ITEMS[i[0]]).filter(Boolean).sort((a, b) => b.rare - a.rare || ITEM_AT[a.k] - ITEM_AT[b.k]);
  if (!list.length) return '';
  return `<h3>Belongings <span class="legend">${list.length}</span></h3><div class="items">${list.map((d) => tile(d)).join('')}</div>`;
}

const daysText = (ticks: number): string => { const d = ticks / TICKS_PER_DAY; return d >= 1.5 ? `${Math.round(d)} game days` : d >= 0.2 ? `${Math.max(1, Math.round(d * 24))} game hours` : 'moments'; };

/** The player's own colonist: the boon to choose, the quest, the pedlar. */
export function handHtml(c: Colony, p: Pawn, seen: number, total: number): string {
  let h = '';
  // a boon, when one is waiting
  if (boonReady(c, p)) {
    h += `<div class="boonbox"><b>A boon awaits</b><span>Choose one piece of good fortune for ${esc(p.first)}. Another comes in about ${daysText(BOON_TICKS)}.</span><div class="boons">` +
      boonOffers(c, p).map((b, i) => `<button class="boon" data-act="nudge" data-k="boon" data-v="${i}">${icon('boon-' + b.k, 40)}<b>${esc(b.name)}</b><small>${esc(b.blurb)}</small></button>`).join('') + '</div></div>';
  } else if (p.boonT !== undefined) {
    h += `<div class="hint boonwait">${icon('star', 16)} Next boon in about ${daysText(BOON_TICKS - (c.tick - p.boonT))}.</div>`;
  }
  // the quest
  h += '<h3>Quest</h3>';
  const q = p.quest && p.quest[2] > c.tick ? questDef(p.quest[0]) : undefined;
  if (q && p.quest) {
    const [have, need] = questProgress(c, p) ?? [0, 1];
    const shown = need > 1 ? `${Math.floor(have)} of ${need}` : have >= need ? 'done: paid at dawn' : 'not yet';
    h += `<div class="questbox on">${icon('scroll', 32)}<div><b>${esc(q.name)}</b><small>${esc(q.blurb)}</small><div class="xp"><i style="width:${Math.round((have / need) * 100)}%"></i></div><small>${shown} · ${q.silver ? `${q.silver} silver` : ''}${q.silver && q.item ? ' and ' : ''}${q.item ? 'a small find' : ''} on the day it is done · ${daysText(p.quest[2] - c.tick)} left</small></div></div>`;
  } else if (p.quest && p.quest[2] > c.tick) {
    h += `<div class="hint">Quest done. The board changes in about ${daysText(p.quest[2] - c.tick)}.</div>`;
  } else {
    h += `<div class="hint">Set ${esc(p.first)} on one thing. It costs nothing, pays when it is done, and the board changes every few days.</div><div class="quests3">` +
      questOffers(c, p).map((d, i) => `<button class="questbox" data-act="nudge" data-k="quest" data-v="${i}">${icon('scroll', 32)}<div><b>${esc(d.name)}</b><small>${esc(d.blurb)}</small><small class="pay">${d.silver ? `${d.silver} silver` : ''}${d.silver && d.item ? ' + ' : ''}${d.item ? 'a small find' : ''}</small></div></button>`).join('') + '</div>';
  }
  // the pedlar
  const stock = stockOf(c);
  h += `<h3>The pedlar <span class="legend">today's stock · you have ${Math.floor(p.coin)} silver</span></h3><div class="items shop">` +
    stock.map((d) => {
      const have = owns(p, d.k);
      const can = !have && p.coin >= d.price && !p.thrall;
      return tile(d, `<button class="btn sm go" data-act="nudge" data-k="buy" data-v="${ITEM_AT[d.k]}"${can ? '' : ' disabled'}>${have ? 'Owned' : `${d.price} silver`}</button>`);
    }).join('') + '</div>';
  h += `<div class="hint"><a class="who" data-act="collection">${icon('chest', 16)} Collection: ${seen} of ${total} found</a> · trophies are never sold, only earned.</div>`;
  return h;
}

/** On someone else's card: what my colonist can do about them. */
export function interactHtml(c: Colony, me: Pawn, o: Pawn): string {
  if (stage(c, me) < 2 || o.gone) return '';
  const res = resolveOf(c, me);
  const busy = me.urge && me.urge[2] > c.tick ? me.urge : undefined;
  const teach = canTeach(me, o);
  // (what they already mean to do stays lit, with the days it has left, and cannot be paid for twice)
  const btn = (k: string): string => { const held = !!busy && busy[0] === k && busy[1] === o.id; return `<button class="btn sm${held ? ' on held' : ''}" data-act="nudge" data-k="${k}" data-v="${o.id}" title="${esc(k === 'learn' && !teach ? `${o.first} has nothing to teach that ${me.first} does not know.` : NUDGES[k].blurb + ' Costs 1 Resolve.')}"${res >= 1 && !held && (k !== 'learn' || teach) ? '' : ' disabled'}>${esc(NUDGES[k].name)}${held ? ` · ${Math.max(1, Math.ceil((busy![2] - c.tick) / 240))}d left` : ''}</button>`; };
  let h = `<h3>${esc(me.first)} and ${esc(o.first)} <span class="legend">Resolve ${res} · each costs 1</span></h3>`;
  if (busy && busy[1] === o.id) h += `<div class="note">${esc(me.first)} means to: ${esc((NUDGES[busy[0]]?.name ?? busy[0]).toLowerCase())}. It will happen when they next find each other.</div>`;
  h += `<div class="nudges">${['befriend', 'court', 'spar', 'learn', 'peace', 'confront'].map(btn).join('')}</div>`;
  const mine = (me.items ?? []).map((i) => ITEMS[i[0]]).filter((d) => d && canGift(me, o, d.k));
  if (mine.length) {
    h += `<div class="hint">Give a gift (it is theirs for good, and they will not forget it):</div><div class="gifts">` +
      mine.map((d) => `<button class="gift r${d.rare}" data-act="nudge" data-k="gift" data-o="${o.id}" data-v="${ITEM_AT[d.k]}" title="Give ${esc(d.name)}. Costs 1 Resolve."${res >= 1 ? '' : ' disabled'}>${icon(d.k, 24)}${esc(d.name)}</button>`).join('') + '</div>';
  } else h += `<div class="hint">With something to spare that ${esc(o.first)} does not have, ${esc(me.first)} could give a gift. What a deed earned is kept for life.</div>`;
  return h;
}

/** Every item there is, with the ones this browser's colonists have ever held filled in. */
export function collectionHtml(seen: Set<string>): string {
  const slots = ['tool', 'garb', 'charm', 'trophy'] as const;
  let h = '';
  for (const s of slots) {
    const list = ITEM_LIST.filter((d) => d.slot === s);
    h += `<h3 class="wsec">${s === 'trophy' ? 'Trophies' : SLOT[s] + 's'} <span class="legend">${list.filter((d) => seen.has(d.k)).length} of ${list.length}</span></h3><div class="items">` +
      list.map((d) => (seen.has(d.k) ? tile(d) : `<div class="item unk r${d.rare}" title="${RARE[d.rare]} ${SLOT[d.slot].toLowerCase()}, not yet found.${d.price ? ' The pedlar sells it some days.' : ' Never sold: it has to be earned.'}"><i class="q">?</i><b>Unknown</b><small>${RARE[d.rare]} ${SLOT[d.slot].toLowerCase()}</small></div>`)).join('') + '</div>';
  }
  return h;
}

export const ITEM_TOTAL = ITEM_LIST.length;
