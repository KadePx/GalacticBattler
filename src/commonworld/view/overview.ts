// What a player's people have and how they feel, at a glance: the realm bar that stays on screen,
// and the Overview tab (what needs you, what is under way, happiness, resources, what you can do).

import { yearOf } from '../chronicle';
import { recount } from '../sim/civ';
import { settIncome } from '../sim/econ';
import { GOODS } from '../sim/goods';
import { greatCount } from '../sim/people';
import { COST, INF_CAP, INF_TICKS, influence } from '../sim/player';
import { stabParts } from '../sim/step';
import { TECHS, techCost } from '../sim/techs';
import { TICKS_PER_YEAR, type Civ, type Orders, type World } from '../sim/types';
import { WONDERS, wonderCost, wonderFx } from '../sim/wonders';
import { banner, esc, fmt } from './panels';
import { civColor } from './map';

// ---- Icons: small line drawings in the text colour ----

const svg = (d: string) => `<svg class="ico" viewBox="0 0 20 20" aria-hidden="true">${d}</svg>`;
const S = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
export const ICON = {
  people: svg(`<circle cx="7" cy="6.5" r="2.6" ${S}/><path d="M2.5 16.5c0-3 2-4.8 4.5-4.8s4.5 1.8 4.5 4.8" ${S}/><circle cx="14" cy="7.5" r="2.1" ${S}/><path d="M13 11.8c2.6-.3 4.5 1.4 4.5 4.7" ${S}/>`),
  town: svg(`<path d="M3 17V9l5-4 5 4v8M13 17V11h4v6M2 17h16M6.5 17v-3.5h3V17" ${S}/>`),
  coin: svg(`<ellipse cx="10" cy="10" rx="7" ry="7" ${S}/><path d="M12.4 7.3c-.5-.8-1.4-1.2-2.4-1.2-1.4 0-2.4.8-2.4 1.9 0 2.6 5 1.3 5 4 0 1.1-1.1 1.9-2.6 1.9-1.1 0-2-.4-2.5-1.2M10 4.6v1.5M10 13.9v1.5" ${S}/>`),
  food: svg(`<path d="M10 18V7M10 10c-2.8 0-4-1.6-4-4 2.6 0 4 1.4 4 4zM10 10c2.8 0 4-1.6 4-4-2.6 0-4 1.4-4 4zM10 14c-2.8 0-4-1.6-4-4 2.6 0 4 1.4 4 4zM10 14c2.8 0 4-1.6 4-4-2.6 0-4 1.4-4 4zM10 6.5c-1.2-1-1.2-3 0-4.5 1.2 1.5 1.2 3.5 0 4.5z" ${S}/>`),
  army: svg(`<path d="M4 16l9.5-9.5M13.5 6.5l1-3.5 3.5-1-1 3.5zM3 13l4 4M2.5 17.5l2-2" ${S}/>`),
  inf: svg(`<path d="M10 2.5l5.5 7.5-5.5 7.5-5.5-7.5z" ${S}/><path d="M10 6l2.8 4-2.8 4-2.8-4z" fill="currentColor"/>`),
  clock: svg(`<circle cx="10" cy="10" r="7" ${S}/><path d="M10 6v4.2l2.8 1.8" ${S}/>`),
  alert: svg(`<path d="M10 3l8 14H2z" ${S}/><path d="M10 8.5v3.5M10 14.6v.2" ${S}/>`),
  book: svg(`<path d="M3 4.5c2.5-1 5-1 7 .8 2-1.8 4.5-1.8 7-.8v11c-2.5-1-5-1-7 .8-2-1.8-4.5-1.8-7-.8zM10 5.3v11" ${S}/>`),
  scroll: svg(`<path d="M5 3.5h9.5v11.5a2 2 0 0 1-2 2H5M5 3.5a1.8 1.8 0 0 0 0 3.6h1.5M5 3.5v13.5M8.5 7.5h3.5M8.5 10.5h3.5" ${S}/>`),
  pen: svg(`<path d="M13 3.5l3.5 3.5L7 16.5H3.5V13zM11 5.5l3.5 3.5" ${S}/>`),
  crown: svg(`<path d="M3 15.5h14M3.5 13L2.5 6l4.2 3.2L10 4l3.3 5.2L17.5 6l-1 7z" ${S}/>`),
  bell: svg(`<path d="M5 13.5V9a5 5 0 0 1 10 0v4.5l1.5 2h-13zM8.3 17.5a1.8 1.8 0 0 0 3.4 0" ${S}/>`),
  wonder: svg(`<path d="M3 17h14M5 17V9M15 17V9M8.3 17V9M11.7 17V9M3.5 9h13L10 3.5z" ${S}/>`),
};

/** A face that matches the mood. */
function face(stab: number): string {
  const mouth = stab >= 75 ? 'M6.5 11.5c1.8 2.6 5.2 2.6 7 0' : stab >= 55 ? 'M7 12c1.6 1.4 4.4 1.4 6 0' : stab >= 40 ? 'M7 12.5h6' : 'M6.8 13.6c1.8-2 4.6-2 6.4 0';
  return svg(`<circle cx="10" cy="10" r="7.5" ${S}/><circle cx="7.3" cy="8" r=".9" fill="currentColor"/><circle cx="12.7" cy="8" r=".9" fill="currentColor"/><path d="${mouth}" ${S}/>`);
}

export function moodOf(stab: number): { word: string; cls: string } {
  if (stab < 25) return { word: 'Close to revolt', cls: 'm1' };
  if (stab < 40) return { word: 'Restless', cls: 'm2' };
  if (stab < 55) return { word: 'Uneasy', cls: 'm3' };
  if (stab < 75) return { word: 'Content', cls: 'm4' };
  return { word: 'Loyal', cls: 'm5' };
}

/** Real time for a number of months, like "3h 12m" or "40m". */
function soon(ticks: number, msPerTick: number): string {
  const min = Math.max(1, Math.round((ticks * msPerTick) / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h}h ${min % 60 ? `${min % 60}m` : ''}`.trim() : `${Math.round(h / 24)} days`;
}

const GOOD_NAME = ['Grain', 'Timber', 'Stone', 'Metal', 'Horses', 'Luxuries'];
const GOOD_SHORT = ['Gr', 'Ti', 'St', 'Me', 'Ho', 'Lx'];

// ---- The numbers ----

export interface Ledger {
  towns: number; pop: number; stab: number; unhappy: number; revolt: number;
  fed: number; famine: number; coin: number; income: number; upkeep: number;
  army: number; inf: number; atWar: boolean;
}

export function ledgerOf(w: World, c: Civ): Ledger {
  const towns = w.setts.filter((s) => s.civ === c.id && s.died < 0);
  const pop = towns.reduce((a, s) => a + s.pop, 0);
  const stab = pop ? towns.reduce((a, s) => a + s.stab * s.pop, 0) / pop : 0;
  const cap = towns.reduce((a, s) => a + Math.max(1, s.cap), 0);
  const famine = towns.filter((s) => s.lastFamine >= 0 && w.tick - s.lastFamine < 3 * TICKS_PER_YEAR).length;
  const boost = (greatCount(c, 'merchant') ? 1.15 : 1) * (1 + wonderFx(c).wealth);
  const income = 12 * towns.reduce((a, s) => a + settIncome(w, s, c), 0) * boost;
  return {
    towns: towns.length, pop, stab, unhappy: towns.filter((s) => s.stab < 40).length, revolt: towns.filter((s) => s.stab < 25).length,
    fed: cap ? pop / cap : 0, famine, coin: c.wealth, income, upkeep: (12 * c.army) / 400, army: c.army, inf: influence(w, c),
    atWar: w.wars.some((x) => x.end < 0 && [x.atk, x.def, ...x.atkAllies, ...x.defAllies].includes(c.id)),
  };
}

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${fmt(Math.abs(Math.round(n)))}`;
function foodWord(l: Ledger, c: Civ): [string, string] {
  if (l.famine) return [`Famine in ${l.famine}`, 'lv-bad'];
  if (c.sat[0] < 0.5) return ['Lacking', 'lv-bad'];
  if (c.sat[0] < 0.95) return ['Short', 'lv-warn'];
  return ['Enough', 'lv-ok'];
}

/** How many things are waiting for the player's word. */
export function waitingCount(w: World, civ: number): number {
  return w.omens.filter((o) => o.civ === civ).length + w.offers.filter((o) => o.to === civ).length;
}

// ---- The realm bar (always on screen while you lead a people) ----

export function realmBarHtml(w: World, civ: number, trend: number, underWay: number): string {
  const c = w.civs[civ];
  const l = ledgerOf(w, c);
  const m = moodOf(l.stab);
  const [fw, fc] = foodWord(l, c);
  const net = l.income - l.upkeep;
  const wait = waitingCount(w, civ);
  const tile = (tab: string, icon: string, val: string, label: string, cls: string, tip: string) =>
    `<button class="rb-t ${cls}" data-rb="${tab}" title="${esc(tip)}">${icon}<span class="v">${val}</span><span class="l">${label}</span></button>`;
  const goods = GOODS.map((_, g) => {
    const s = c.sat[g];
    const cls = s >= 0.95 ? 'lv-ok' : s >= 0.5 ? 'lv-warn' : 'lv-bad';
    return `<i class="${cls}" title="${GOOD_NAME[g]}: ${Math.round(s * 100)}% of what they need">${GOOD_SHORT[g]}</i>`;
  }).join('');
  return `<button class="rb-head" data-rb="council" title="Open your people's overview">${banner(c, 26)}<span><b>The ${esc(c.name)}</b><small>Your people · open</small></span></button>
    ${wait ? `<button class="rb-alert" data-rb="council">${ICON.alert}<span class="lg">${wait} ${wait === 1 ? 'decision waits' : 'decisions wait'} for you</span><span class="sm">${wait} waiting</span></button>` : ''}
    <div class="rb-mood ${m.cls}" data-rb="council" role="button" tabindex="0" title="Happiness: the average mood of your towns, out of 100">
      ${face(l.stab)}<div><span class="w">${m.word}</span><span class="bar"><i style="width:${Math.round(l.stab)}%"></i></span></div><b>${Math.round(l.stab)}</b>
    </div>
    <div class="rb-grid">
      ${tile('council', ICON.people, fmt(l.pop) + (trend > 0.02 ? '<em class="up">▲</em>' : trend < -0.02 ? '<em class="down">▼</em>' : ''), `${l.towns} ${l.towns === 1 ? 'town' : 'towns'}`, '', 'People and towns (the arrow shows the last ten years)')}
      ${tile('market', ICON.coin, fmt(Math.round(l.coin)), `${signed(net)} a year`, net < 0 ? 'lv-bad' : '', 'Coin in the treasury, and what it gains or loses each year')}
      ${tile('market', ICON.food, fw, 'Food', fc, 'Whether your towns have enough to eat')}
      ${tile('war', ICON.army, fmt(l.army), l.atWar ? 'At war' : 'Soldiers', l.atWar ? 'lv-bad' : '', 'Soldiers under arms')}
      ${tile('council', ICON.inf, `${l.inf.toFixed(1)}<small>/${INF_CAP}</small>`, 'Influence', l.inf >= INF_CAP - 0.05 ? 'full' : '', 'Influence pays for answering signs, naming, treaties and gifts. It refills by itself.')}
      ${tile('council', ICON.clock, String(underWay), 'Under way', underWay ? 'busy' : '', 'Things your people are working on now')}
    </div>
    <button class="rb-goods" data-rb="market" title="Goods: green is enough, amber is short, red is badly short">${goods}</button>`;
}

// ---- The Overview tab ----

export interface Way { icon: string; text: string; sub?: string; prog?: number; tab?: string; tile?: number; kind?: 'sent' | 'war' | '' }

/** Everything in motion for this people right now. */
export function underWay(w: World, c: Civ, msPerTick: number, sent: string[], pendingOrd: Partial<Orders>): Way[] {
  const out: Way[] = [];
  const toMonth = soon(1, msPerTick);
  for (const s of sent) out.push({ icon: ICON.clock, text: s, sub: `Sent. Heard when the month turns (within ${toMonth}).`, kind: 'sent' });
  if (Object.keys(pendingOrd).length) out.push({ icon: ICON.scroll, text: 'New standing orders', sub: `Sent. They take effect when the month turns (within ${toMonth}).`, kind: 'sent', tab: 'realm' });
  for (const war of w.wars) {
    if (war.end >= 0) continue;
    const att = war.atk === c.id || war.atkAllies.includes(c.id);
    if (!att && !(war.def === c.id || war.defAllies.includes(c.id))) continue;
    const score = att ? war.score : -war.score;
    const going = score >= 10 ? 'going well' : score > -10 ? 'in the balance' : 'going badly';
    const foe = w.civs[att ? war.def : war.atk];
    out.push({ icon: ICON.army, text: `War with the ${esc(foe.name)}`, sub: `${Math.max(1, Math.round((w.tick - war.start) / TICKS_PER_YEAR))} years in, ${going}.`, prog: Math.max(0.04, Math.min(1, (score + 50) / 100)), tab: 'war', kind: 'war' });
  }
  if (c.research >= 0) {
    const t = TECHS[c.research];
    out.push({ icon: ICON.book, text: `Learning ${esc(t.name)}`, sub: 'The scholars at work. Add to their list in Orders.', prog: Math.min(1, c.lore / techCost(t)), tab: 'realm' });
  }
  if (c.work) {
    const s = w.setts[c.work.s];
    out.push({ icon: ICON.wonder, text: `Building ${esc(WONDERS[c.work.id].name)}`, sub: s ? `A wonder, rising in ${esc(s.name)}.` : 'A wonder.', prog: Math.min(1, c.work.prog / wonderCost(c.work.id)), tile: s?.tile });
  }
  for (const o of w.offers) if (o.from === c.id) out.push({ icon: ICON.pen, text: `Your proposal to the ${esc(w.civs[o.to].name)}`, sub: `Waiting for their answer (up to ${soon(Math.max(1, o.due - w.tick), msPerTick)}).`, tab: 'diplo' });
  const pacts = w.pacts.filter((p) => p.a === c.id || p.b === c.id);
  if (pacts.length) out.push({ icon: ICON.pen, text: `${pacts.length} ${pacts.length === 1 ? 'treaty' : 'treaties'} in force`, sub: 'Your word is given. Breaking it costs honour with everyone.', tab: 'diplo' });
  if (c.protectedUntil > w.tick) {
    const left = Math.ceil((c.protectedUntil - w.tick) / TICKS_PER_YEAR);
    out.push({ icon: ICON.crown, text: 'Under protection', sub: `No one may declare war on you for up to ${left} more ${left === 1 ? 'year' : 'years'} while your people are young and small.` });
  }
  if (c.era) out.push({ icon: ICON.crown, text: esc(c.eraName), sub: c.era === 'golden' ? 'A golden age: happier towns and faster growth.' : 'A dark age: harder times, for now.' });
  return out;
}

function wayHtml(x: Way): string {
  const attrs = x.tab ? ` data-ctab="${x.tab}"` : x.tile !== undefined ? ` data-tile="${x.tile}"` : '';
  const tag = x.tab || x.tile !== undefined ? 'button' : 'div';
  return `<${tag} class="way ${x.kind ?? ''}"${attrs}>${x.icon}<span class="wt"><b>${x.text}</b>${x.sub ? `<small>${x.sub}</small>` : ''}${x.prog !== undefined ? `<span class="bar"><i style="width:${Math.round(x.prog * 100)}%"></i></span>` : ''}</span>${tag === 'button' ? '<span class="go">›</span>' : ''}</${tag}>`;
}

/** Happiness: the overall mood, what lifts and weighs on it, and the towns that need care. */
function happinessHtml(w: World, c: Civ, l: Ledger): string {
  const towns = w.setts.filter((s) => s.civ === c.id && s.died < 0);
  const m = moodOf(l.stab);
  // Average each reason over the towns, weighted by people.
  const sum = new Map<string, number>();
  for (const s of towns) for (const [why, v] of stabParts(w, s, c, l.atWar)) if (why !== 'Ordinary life') sum.set(why, (sum.get(why) ?? 0) + (v * s.pop) / Math.max(1, l.pop));
  const parts = [...sum].filter(([, v]) => Math.abs(v) >= 0.5);
  const ups = parts.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const downs = parts.filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]).slice(0, 5);
  const FIX: Record<string, string> = {
    'Heavy taxes': 'Lighten taxes in Orders', 'Size of the realm': 'Raise Faith in Orders, or settle less eagerly', 'Distance from the capital': 'Raise Faith in Orders; temples help far towns',
    'War and weariness': 'Seek peace in Diplomacy', 'No luxuries to be had': 'Trade for luxuries (Market)', 'A poor high priest': 'Choose a better priest (Court)', 'Recent famine': 'Raise Growth in Orders',
  };
  const FIXTAB: Record<string, string> = { 'Heavy taxes': 'realm', 'Size of the realm': 'realm', 'Distance from the capital': 'realm', 'War and weariness': 'diplo', 'No luxuries to be had': 'market', 'A poor high priest': 'court', 'Recent famine': 'realm' };
  const row = ([why, v]: [string, number]) => `<div class="why2"><span>${esc(why)}</span><b class="${v > 0 ? 'up' : 'down'}">${v > 0 ? '+' : '−'}${Math.abs(Math.round(v))}</b>${v < 0 && FIX[why] ? `<button class="fix" data-ctab="${FIXTAB[why]}">${esc(FIX[why])} ›</button>` : ''}</div>`;
  const worst = towns.slice().sort((a, b) => a.stab - b.stab).slice(0, 6);
  return `<div class="mood-big ${m.cls}">${face(l.stab)}<div><b>${m.word}</b><span class="bar"><i style="width:${Math.round(l.stab)}%"></i></span><small>${Math.round(l.stab)} of 100 on average.${l.revolt ? ` <span class="down">${l.revolt} ${l.revolt === 1 ? 'town is' : 'towns are'} close to revolt.</span>` : l.unhappy ? ` ${l.unhappy} ${l.unhappy === 1 ? 'town is' : 'towns are'} restless.` : ' No town is restless.'}</small></div></div>
    <div class="why-cols"><div><div class="wh up">Lifts their mood</div>${ups.map(row).join('') || '<p class="legend">Nothing much.</p>'}</div>
    <div><div class="wh down">Weighs on them</div>${downs.map(row).join('') || '<p class="legend">Nothing at all.</p>'}</div></div>
    ${towns.length > 1 ? `<div class="wh">Your towns, least happy first</div><div class="townlist">${worst.map((s) => { const tm = moodOf(s.stab); return `<button class="trow ${tm.cls}" data-tile="${s.tile}"><span>${esc(s.name)}<small>${fmt(s.pop)} people</small></span><span class="bar"><i style="width:${Math.round(s.stab)}%"></i></span><b>${Math.round(s.stab)}</b></button>`; }).join('')}</div>${towns.length > worst.length ? `<p class="legend">and ${towns.length - worst.length} more, all happier. Tap a town to see it on the map.</p>` : ''}` : ''}`;
}

function resourcesHtml(c: Civ, l: Ledger): string {
  const [fw, fc] = foodWord(l, c);
  const net = l.income - l.upkeep;
  const goods = GOODS.map((_, g) => {
    const s = c.sat[g];
    const cls = s >= 0.95 ? 'lv-ok' : s >= 0.5 ? 'lv-warn' : 'lv-bad';
    return `<div class="gcell ${cls}"><span>${GOOD_NAME[g]}</span><span class="bar"><i style="width:${Math.round(s * 100)}%"></i></span><b>${s >= 0.95 ? 'Enough' : s >= 0.5 ? 'Short' : 'Lacking'}</b></div>`;
  }).join('');
  return `<div class="res">
      <div class="rcard">${ICON.coin}<div><b>${fmt(Math.round(l.coin))}</b><small>coin in the treasury</small></div><span class="${net < 0 ? 'down' : 'up'}">${signed(net)}/yr</span></div>
      <div class="rcard ${fc}">${ICON.food}<div><b>${fw}</b><small>${l.famine ? 'hunger in your towns lately' : c.sat[0] < 0.95 ? 'big towns want more grain' : 'food for everyone'}</small></div></div>
      <div class="rcard">${ICON.army}<div><b>${fmt(l.army)}</b><small>soldiers${l.atWar ? ', at war' : ''}</small></div><span class="legend">−${fmt(Math.round(l.upkeep))}/yr</span></div>
      <div class="rcard">${ICON.people}<div><b>${fmt(l.pop)}</b><small>people in ${l.towns} ${l.towns === 1 ? 'town' : 'towns'}</small></div></div>
    </div>
    <p class="legend">Coin: about ${fmt(Math.round(l.income))} a year from your towns, less ${fmt(Math.round(l.upkeep))} to keep the army${net < 0 ? '. <span class="down">The treasury is shrinking.</span>' : '.'} A full treasury is spent on your towns' buildings.</p>
    <div class="wh">Goods <span class="legend">what your towns need</span></div><div class="goods">${goods}</div>
    <button class="btn sm" data-ctab="market">Trade and goods in detail ›</button>`;
}

export interface ActionInfo { canName: number; atWar: boolean; offersToMe: number; inf: number; push: string }

/** The things a player can do, each with what it costs and what it does. */
function actionsHtml(a: ActionInfo): string {
  const cost = (n: number) => (n ? `<span class="cost ${a.inf >= n ? '' : 'short'}">${ICON.inf}${n}</span>` : '<span class="cost free">Free</span>');
  const act = (tab: string, icon: string, title: string, what: string, price: string, hot = false) =>
    `<button class="act ${hot ? 'hot' : ''}" data-ctab="${tab}">${icon}<span class="wt"><b>${title}</b><small>${what}</small></span>${price}<span class="go">›</span></button>`;
  return `<div class="acts">
    ${act('realm', ICON.scroll, 'Change standing orders', 'Taxes, priorities, settling, army size, how to treat each neighbour, what to learn.', cost(COST.orders))}
    ${act('diplo', ICON.pen, a.offersToMe ? `Answer ${a.offersToMe} ${a.offersToMe === 1 ? 'proposal' : 'proposals'}` : 'Propose a treaty or send gifts', a.offersToMe ? 'Other peoples are waiting for your answer.' : 'Peace, alliance, trade, tribute, marriage or borders, with a short note.', a.offersToMe ? cost(COST.answer) : `<span class="cost">${ICON.inf}${COST.treat}–${COST.gift}</span>`, a.offersToMe > 0)}
    ${a.atWar ? act('war', ICON.army, 'Set what your wars are for', 'Take a town, raid, conquer, or hold. Your captains do the marching.', cost(COST.aim), true) : ''}
    ${act('court', ICON.crown, 'See your court', 'Your ruler, heir, general, steward and high priest. Dismiss one who fails you.', cost(COST.dismiss))}
    ${a.canName ? `<button class="act" data-jump="names">${ICON.pen}<span class="wt"><b>Name what is new</b><small>${a.canName} ${a.canName === 1 ? 'thing' : 'things'} in your land can take a name you choose.</small></span>${cost(COST.name)}<span class="go">›</span></button>` : ''}
  </div>`;
}

export interface OverviewParts { needs: string; names: string; push: string; inf: string }

export function overviewHtml(w: World, c: Civ, msPerTick: number, sent: string[], pendingOrd: Partial<Orders>, parts: OverviewParts, info: ActionInfo): string {
  recount(w);
  const l = ledgerOf(w, c);
  const ways = underWay(w, c, msPerTick, sent, pendingOrd);
  return `<section class="ov"><h3>${ICON.alert} Needs your decision</h3>
      ${parts.needs || '<p class="calm">Nothing needs you right now. Your people are following your standing orders.</p>'}</section>
    <section class="ov"><h3>${ICON.clock} Under way <span class="legend">${ways.length}</span></h3>
      <div class="ways">${ways.map(wayHtml).join('') || '<p class="legend">Nothing in motion.</p>'}</div></section>
    <section class="ov"><h3>Happiness</h3>${happinessHtml(w, c, l)}</section>
    <section class="ov"><h3>Treasury and supplies</h3>${resourcesHtml(c, l)}</section>
    <section class="ov"><h3>What you can do</h3>${parts.inf}${actionsHtml(info)}</section>
    ${parts.names ? `<section class="ov" id="names"><h3>Naming rights <span class="legend">${COST.name} influence each</span></h3>${parts.names}</section>` : ''}
    ${parts.push}
    <p class="legend foot">Your people have lived ${yearOf(w.tick) - yearOf(c.born)} years. A year passes every hour; influence refills by one point every ${soon(INF_TICKS, msPerTick)}.</p>`;
}

export { civColor };
