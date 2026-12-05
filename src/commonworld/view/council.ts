// Milestone 6 views: the founder's council (influence, omens, edicts, naming rights, envoys) and
// the "while you were away" digest. Each returns HTML; main.ts wires the buttons.

import { line, yearOf } from '../chronicle';
import type { History } from '../history';
import { relOf } from '../sim/diplo';
import { COST, INF_CAP, INF_TICKS, PROTECT_MAX_YEARS, influence, nameable } from '../sim/player';
import { strength } from '../sim/war';
import { vassalsOf } from '../sim/realm';
import { TICKS_PER_YEAR, type Civ, type Edict, type Omen, type World } from '../sim/types';
import { banner, esc, fmt } from './panels';
import { civColor } from './map';
import { REFOUND_YEARS, mayFound, passive } from '../sim/orders';
import { realmHtml, shownOrders } from './realm';
import { warHtml } from './warroom';
import { marketHtml } from './market';
import { POST_NAME, courtHtml, personHtml } from './court';
import { diploHtml, emptyForm, type DipForm } from './diplo';
import type { Orders } from '../sim/types';

/** An action sent to the server but not yet applied (it lands when the month turns). */
export interface Queued { label: string; cost: number; omen?: number; tick: number; treat?: string; answer?: number }

export const EDICT_TEXT: Record<Edict, [string, string]> = {
  grow: ['Grow', 'Fields, granaries and families come first.'],
  expand: ['Expand', 'Send settlers out to claim new land.'],
  fortify: ['Fortify', 'Raise walls and keep the levies ready.'],
  worship: ['Worship', 'Build temples and keep the towns calm.'],
  build: ['Build', 'Raise great works and wonders.'],
  trade: ['Trade', 'Markets, roads and merchant wealth.'],
  research: ['Research', 'Scholars work 35% faster. Goals are left to the people.'],
};

/** Real time for a number of months, like "3h 12m" or "40m". */
export function realTime(ticks: number, msPerTick: number): string {
  const min = Math.max(0, Math.round((ticks * msPerTick) / 60000));
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h}h ${min % 60}m` : `${Math.round(h / 24)} days`;
}

function infMeter(w: World, c: Civ, msPerTick: number): string {
  const inf = influence(w, c);
  const pips = Array.from({ length: INF_CAP }, (_, i) => {
    const f = Math.max(0, Math.min(1, inf - i));
    return `<i style="--f:${(f * 100).toFixed(0)}%"></i>`;
  }).join('');
  const next = inf >= INF_CAP ? 'full: spend some, or it goes to waste' : `next point in ${realTime((1 - (inf % 1)) * INF_TICKS, msPerTick)}`;
  return `<div class="infl"><div class="pips">${pips}</div><div class="legend"><b>${inf.toFixed(1)}</b> of ${INF_CAP} influence · ${next}</div></div>`;
}

function omenCard(w: World, om: Omen, c: Civ, msPerTick: number, canPay: boolean, queued: boolean): string {
  const other = om.b !== undefined ? w.civs[om.b] : null;
  const on = other ? `<a href="#" data-civ="${other.id}" style="color:${civColor(other.hue, 70)}">the ${esc(other.name)}</a>` : '';
  let title = '';
  let body = '';
  let choices: [string, string][] = [];
  let silence = '';
  if (om.k === 'claim') {
    title = 'Who should rule?';
    body = `The old ruler is dead. <b>${esc(om.x ?? '')}</b> has taken the seat, but <b>${esc(om.y ?? '')}</b> of House ${esc(om.z ?? '')} claims it too.`;
    choices = [[`Confirm ${om.x}`, 'The rival is forgotten and every town takes heart (+5 stability).'], [`Crown ${om.y}`, `House ${om.z} takes the throne, without bloodshed.`]];
    silence = 'If no sign comes, the heir keeps the throne.';
  } else if (om.k === 'war') {
    const war = w.wars[om.n ?? -1];
    title = 'War has come';
    body = `Your people are at war with ${on}${war ? ` (${esc(war.name)})` : ''}. How should they meet it?`;
    choices = [['Rally the levies', 'The army grows by 30% and war-weariness eases.'], ['Seek terms', 'Pay a quarter of the treasury and make peace.']];
    if (war && war.def === c.id && c.lord < 0 && other && other.lord < 0) choices.push(['Bow to them', 'The war ends now. Your people pay them tribute each year until they can break free.']);
    silence = 'If no sign comes, the war goes on as the rulers see fit.';
  } else if (om.k === 'appoint') {
    const post = om.p ?? 'general';
    title = `Who shall be ${POST_NAME[post].toLowerCase()}?`;
    body = `The seat is empty. Three have come forward.`;
    choices = (om.c ?? []).map((x) => [x.name, personHtml(w, x)] as [string, string]);
    silence = 'If you do not choose, your ruler will, by their own temper.';
  } else if (om.k === 'plot') {
    title = 'The general plots';
    body = `Word has reached the court that <b>${esc(om.x ?? 'the general')}</b>, your general, means to take the throne.`;
    choices = [['Dismiss him', 'He goes, and some of his soldiers with him (the army shrinks by 8%).'], ['Buy his loyalty', 'Pay 15% of the treasury. He is yours again, for now.'], ['Watch and wait', 'It may come to nothing. Or he may strike: four chances in ten.']];
    silence = 'If you do not choose, your ruler decides.';
  } else if (om.k === 'sign') {
    title = 'A sign in the sky';
    body = 'A comet crossed the sky. The people ask what it means.';
    choices = [['Plenty', 'Rich harvests around the capital for three years.'], ['Wisdom', 'A burst of new learning for the scholars.'], ['Strength', 'The army swells by a quarter and towns stand prouder (+3 stability).']];
    silence = 'If no sign comes, the priests will read it as they like.';
  } else {
    title = 'An offer of alliance';
    body = `${on ? on.charAt(0).toUpperCase() + on.slice(1) : 'A people'} offer an alliance.`;
    choices = [['Accept', 'Your peoples become allies.'], ['Refuse', 'Turn them down.']];
    silence = 'If no sign comes, your rulers decide by how they feel about them.';
  }
  const left = realTime(om.due - w.tick, msPerTick);
  return `<div class="omen"><div class="ot">${title}</div><p>${body}</p>
    <div class="ochoices">${choices.map(([a, d], i) => `<button class="ochoice" data-omen="${om.id}" data-pick="${i}" ${(canPay || om.k === 'appoint') && !queued ? '' : 'disabled'}><b>${esc(a)}</b>${om.k === 'appoint' ? d : `<small>${d}</small>`}</button>`).join('')}</div>
    <div class="legend">${queued ? 'Your answer is on its way; it is heard when the month turns.' : `${om.k === 'appoint' ? 'Free.' : `Costs ${COST.omen} influence.`} ${silence} ${left} left.`}</div></div>`;
}

/** How the founder's people are doing, in plain words: mood, food, standing, threats, protection. */
function fareHtml(w: World, c: Civ): string {
  const towns = w.setts.filter((s) => s.civ === c.id && s.died < 0);
  const pop = towns.reduce((a, s) => a + s.pop, 0);
  const stab = towns.length ? towns.reduce((a, s) => a + s.stab, 0) / towns.length : 0;
  const mood = stab < 25 ? '<span class="down">close to revolt</span>' : stab < 40 ? '<span class="down">restless</span>' : stab < 55 ? 'uneasy' : stab < 75 ? 'content' : '<span class="up">loyal</span>';
  const hungry = towns.filter((s) => s.lastFamine >= 0 && w.tick - s.lastFamine < 3 * TICKS_PER_YEAR).length;
  const rows: string[] = [];
  rows.push(`<div>People</div><div>${fmt(pop)} in ${towns.length} ${towns.length === 1 ? 'town' : 'towns'} · ${mood}</div>`);
  rows.push(`<div>Food</div><div>${hungry ? `<span class="down">famine in ${hungry} ${hungry === 1 ? 'town' : 'towns'} lately</span>` : 'enough to eat'}</div>`);
  if (c.era) rows.push(`<div>Era</div><div class="${c.era === 'golden' ? 'gold-t' : 'dark-t'}">${c.era === 'golden' ? '☀' : '☾'} ${esc(c.eraName)}</div>`);
  if (c.lord >= 0) rows.push(`<div>Tribute</div><div>You pay tribute to the ${esc(w.civs[c.lord].name)}</div>`);
  const vs = vassalsOf(w, c.id);
  if (vs.length) rows.push(`<div>Tribute</div><div>${vs.map((v) => `the ${esc(v.name)}`).join(', ')} ${vs.length === 1 ? 'pays' : 'pay'} you tribute</div>`);
  // Neighbours who are stronger and dislike them.
  const mine = strength(c);
  const threats = c.contacts.map((k) => w.civs[k]).filter((o) => o.died < 0).map((o) => ({ o, op: relOf(w, c.id, o.id)?.op ?? 0, ratio: strength(o) / Math.max(1, mine) }))
    .filter((x) => x.ratio > 1.3 && x.op < 0 && relOf(w, c.id, x.o.id)?.st !== 'ally').sort((a, b) => a.op - b.op).slice(0, 3);
  rows.push(`<div>Threats</div><div>${threats.length ? threats.map((x) => `<a href="#" data-civ="${x.o.id}">the ${esc(x.o.name)}</a> <span class="legend">(${x.ratio > 3 ? 'far ' : ''}stronger, feeling ${Math.round(x.op)})</span>`).join('<br>') : 'none close at hand'}</div>`);
  const age = (w.tick - c.born) / TICKS_PER_YEAR;
  const prot = c.protectedUntil > w.tick
    ? `No one may declare war on you while your people are young (under ${PROTECT_MAX_YEARS} years) and smaller than most. At the latest it ends in ${Math.max(1, Math.ceil(PROTECT_MAX_YEARS - age))} years.`
    : age < PROTECT_MAX_YEARS ? 'Your people have outgrown protection: others may now make war on them.' : 'Protection has ended. Your people stand on their own.';
  return `<div class="kv" style="margin-top:8px">${rows.join('')}</div><p class="legend" style="margin-top:6px">${prot}</p>`;
}

/** Rivers that cross a people's land. */
function riversOf(w: World, civ: number): number[] {
  const out = new Set<number>();
  const t = w.t;
  for (let i = 0; i < t.river.length; i++) if (t.river[i] && t.owner[i] === civ) out.add(t.river[i] - 1);
  return [...out];
}

/** For a people's first years: three orders worth setting before leaving them to it. */
function firstOrders(w: World, c: Civ): string {
  if (w.tick - c.born > 10 * TICKS_PER_YEAR || c.parent >= 0) return '';
  return `<div class="warnbox"><b>Three good first orders</b><br>1. <b>Settling</b>: choose Eager while there is open land around you, and a direction if you want to reach a river or the coast first.<br>2. <b>Priorities</b>: raise Growth for a young people; raise Army if a neighbour is close.<br>3. <b>Learning</b>: add one or two things to the scholars' list.<br><span class="legend">Then leave them to it. A year passes every hour; a look-in once or twice a day is plenty.</span></div>`;
}

/** What is waiting on the player right now, for the top of the return summary. */
export function needsYou(w: World, civ: number): string {
  const items: string[] = [];
  for (const o of w.omens) if (o.civ === civ) items.push(o.k === 'appoint' ? 'An empty seat at your court needs filling.' : o.k === 'plot' ? 'Your general is plotting.' : o.k === 'war' ? 'War has come: your people ask how to meet it.' : o.k === 'claim' ? 'Two claim your throne.' : 'Your people await a sign.');
  const offers = w.offers.filter((o) => o.to === civ);
  if (offers.length) items.push(`${offers.length} ${offers.length === 1 ? 'proposal from another people waits' : 'proposals from other peoples wait'} for your answer.`);
  const wars = w.wars.filter((x) => x.end < 0 && [x.atk, x.def, ...x.atkAllies, ...x.defAllies].includes(civ));
  if (wars.length) items.push(`Your people are at war (${wars.map((x) => esc(x.name)).join(', ')}).`);
  if (!items.length) return '';
  return `<div class="warnbox"><b>Waiting for you</b><br>${items.join('<br>')}<div class="row2" style="margin-top:8px"><button class="btn gold" data-open="mine">Open your council</button></div></div>`;
}

/** Tabs of the council. More arrive with later systems. */
export const COUNCIL_TABS: [string, string][] = [['council', 'Council'], ['realm', 'Realm'], ['market', 'Market'], ['diplo', 'Diplomacy'], ['war', 'War'], ['court', 'Court']];

/** For a visitor with no living people: found a new one, or take up a leaderless one. */
export function joinHtml(w: World, me: string, msPerTick: number): string {
  const can = mayFound(w, me);
  const fell = w.civs.filter((c) => c.founder === me).reduce((t, c) => Math.max(t, c.died), -1);
  const wait = fell >= 0 ? fell + REFOUND_YEARS * TICKS_PER_YEAR - w.tick : 0;
  const idle = w.civs.filter((c) => c.died < 0 && passive(c)).map((c) => {
    const towns = w.setts.filter((s) => s.civ === c.id && s.died < 0);
    return { c, towns: towns.length, pop: towns.reduce((a, s) => a + s.pop, 0) };
  }).sort((a, b) => b.pop - a.pop);
  return `<p class="hint2">Every people in this world is led by a player. You can found a new people on open land, or take up one that has lost its leader and carry on its story.</p>
    <h3>Found a new people</h3>
    ${can ? '<button class="btn gold" data-join="found">Choose a homeland</button>' : `<p class="legend">Your last people fell not long ago. You can found a new one in <b>${realTime(wait, msPerTick)}</b>. Taking up a leaderless people needs no wait.</p>`}
    <h3>Peoples without a leader <span class="legend">${idle.length}</span></h3>
    ${idle.length ? idle.map(({ c, towns, pop }) => `<div class="nrow"><div>${banner(c, 18)} <a href="#" data-civ="${c.id}" style="color:${civColor(c.hue, 70)}">${esc(c.name)}</a><span class="legend"> · ${towns} ${towns === 1 ? 'town' : 'towns'} · ${fmt(pop)} people${c.parent >= 0 ? ` · broke from the ${esc(w.civs[c.parent].name)}` : ''}</span></div><button class="btn sm" data-claim="${c.id}">Lead them</button></div>`).join('') : '<p class="legend">None right now. They appear when a realm splits in revolt or civil war.</p>'}`;
}

export function councilHtml(w: World, civ: number, msPerTick: number, queued: Queued[], naming: string, tab = 'council', pendingOrd: Partial<Orders> = {}, dip: DipForm = emptyForm(), push: 'off' | 'on' | 'denied' | 'none' = 'none'): string {
  const c = w.civs[civ];
  if (c.died >= 0) {
    return `<div class="civhead">${banner(c, 56)}<div><div class="nm">The ${esc(c.name)}</div><div class="sub" style="color:var(--red)">Fell in ${yearOf(c.died)} AW</div></div></div>
      <p>Your people are gone, but they live on in the chronicle${w.civs.some((x) => x.parent === c.id) ? ' and in the peoples who came after them' : ''}. Each day you can still leave a pilgrim's offering at any town or wonder: select it on the map.</p>
      <button class="btn" data-civ="${c.id}">Their history</button>`;
  }
  const inf = influence(w, c);
  const owed = queued.reduce((n, q) => n + q.cost, 0);
  const can = (n: number) => inf - owed >= n;
  const qOmens = new Set(queued.filter((q) => q.omen !== undefined).map((q) => q.omen));
  const omens = w.omens.filter((o) => o.civ === civ);

  // Naming rights.
  const names: string[] = [];
  const nameRow = (what: string, id: number, label: string, kind: string) => {
    const key = `${what}:${id}`;
    const form = naming === key
      ? `<span class="nameform"><input id="nameinp" maxlength="24" placeholder="A new name" autocomplete="off"><button class="btn sm" data-dosname="${key}">Name it</button></span>`
      : `<button class="btn sm" data-askname="${key}" ${can(COST.name) ? '' : 'disabled'}>Name</button>`;
    names.push(`<div class="nrow"><div><b>${esc(label)}</b><span class="legend"> · ${kind}</span></div>${form}</div>`);
  };
  for (const s of w.setts) if (nameable(w, c, 'sett', s.id)) nameRow('sett', s.id, s.name, `town, founded ${yearOf(s.born)} AW`);
  c.greats.forEach((g, i) => { if (nameable(w, c, 'great', i)) nameRow('great', i, g.name, `${g.kind}, risen ${yearOf(g.born)} AW`); });
  w.wonders.forEach((x, i) => { if (nameable(w, c, 'wonder', i)) nameRow('wonder', i, x.name, 'wonder'); });
  for (const r of riversOf(w, civ)) if (nameable(w, c, 'river', r)) nameRow('river', r, w.rivers[r].name ? `the ${w.rivers[r].name}` : 'An unnamed river', 'river');

  const head = `<div class="civhead">${banner(c, 56)}<div><div class="nm">The ${esc(c.name)}</div><div class="sub">Your people · ${yearOf(w.tick) - yearOf(c.born)} years old${c.protectedUntil > w.tick ? ' · under protection' : ''}</div></div></div>
    <div class="tabs">${COUNCIL_TABS.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-ctab="${k}">${l}${(k === 'council' && omens.length) || (k === 'diplo' && w.offers.some((o) => o.to === civ)) || (k === 'war' && w.wars.some((x) => x.end < 0 && [x.atk, x.def, ...x.atkAllies, ...x.defAllies].includes(civ))) ? '<span class="badge">!</span>' : ''}</button>`).join('')}</div>`;
  if (tab === 'realm') return head + firstOrders(w, c) + realmHtml(w, c, pendingOrd);
  if (tab === 'market') return head + marketHtml(w, c);
  if (tab === 'court') return head + courtHtml(w, c);
  if (tab === 'war') return head + warHtml(w, c, shownOrders(c, pendingOrd));
  if (tab === 'diplo') return head + diploHtml(w, c, dip, msPerTick, realTime, { treats: queued.filter((q) => q.treat).map((q) => q.treat!), answers: new Set(queued.filter((q) => q.answer !== undefined).map((q) => q.answer!)) });
  return `${head}
    ${fareHtml(w, c)}
    <p class="hint2">Your people follow your <b>standing orders</b> (the Realm tab) day and night. Here are the questions they put to you and the favours you can grant; these spend <b>influence</b>, which refills by itself (about three points a day). Nothing is ever required: unanswered questions are settled by your rulers.</p>
    ${infMeter(w, c, msPerTick)}
    ${queued.length ? `<div class="queued">Waiting for the month to turn: ${queued.map((q) => esc(q.label)).join(', ')}</div>` : ''}
    ${omens.length ? `<h3>Your people await a sign</h3>${omens.map((o) => omenCard(w, o, c, msPerTick, can(COST.omen), qOmens.has(o.id))).join('')}` : ''}
    <h3>Naming rights <span class="legend">${COST.name} influence each</span></h3>
    ${names.join('') || '<p class="legend">Nothing to name right now. New towns, great people, wonders and rivers in your land can be named while they are young.</p>'}
    ${push === 'none' ? '' : `<h3>Notifications</h3>${push === 'on' ? '<p class="legend">On for this device: you are told when war comes, a treaty is proposed, or your court needs you (at most one every two hours).</p><button class="btn sm" data-push="off">Turn off</button>' : push === 'denied' ? '<p class="legend">Blocked in this browser. Allow notifications for this site in your browser settings to use them.</p>' : '<p class="legend">Hear when war comes, when someone proposes a treaty, or when your court needs a decision. At most one every two hours.</p><button class="btn sm gold" data-push="on">Turn on notifications</button>'}`}
`;
}

// ---- While you were away ----

const DIGEST_KINDS = new Set([
  'found_sett', 'tier_up', 'famine', 'revolt', 'secede', 'abandon', 'capital_move', 'civ_fall', 'tech', 'war', 'conquest', 'peace', 'crisis', 'claim_war',
  'new_dynasty', 'succession', 'great_born', 'monument', 'plague_reach', 'ally', 'pact', 'gift', 'proposal', 'proposal_refused', 'omen_claim', 'omen_war',
  'omen_sign', 'faith_found', 'convert', 'schism', 'wonder', 'wonder_beaten', 'quake', 'eruption', 'fire', 'tsunami', 'collapse', 'revival', 'defect', 'contact',
  'pilgrims', 'omen', 'tribute', 'tribute_end', 'era', 'era_end', 'marriage', 'regency', 'regency_end', 'usurp', 'cede', 'refugees', 'claimed', 'join', 'treaty_offer', 'treaty', 'treaty_refused', 'treaty_broken', 'treaty_end', 'raid', 'court_new', 'court_died', 'court_out', 'plot_end', 'coup', 'embezzle', 'heir_shines',
]);
const WORLD_KINDS = new Set(['age', 'civ_fall', 'found_civ', 'wonder', 'faith_found', 'schism', 'collapse', 'revival', 'war', 'plague_start', 'eruption', 'climate', 'climate_end']);

export function digestHtml(w: World, hist: History, civ: number, fromTick: number, msPerTick: number): string | null {
  const span = w.tick - fromTick;
  if (span < 24) return null;
  const fromYear = yearOf(fromTick);
  const nowYear = yearOf(w.tick);
  const lines: { year: number; html: string }[] = [];
  for (let i = 0; i < w.log.length; i++) {
    const e = w.log[i];
    if (e.t < fromTick) continue;
    const mine = civ >= 0 && (e.a === civ || e.b === civ);
    if (civ >= 0 ? !mine || !DIGEST_KINDS.has(e.k) : !WORLD_KINDS.has(e.k)) continue;
    if (e.k === 'found_civ' && civ < 0 && !(e.a !== undefined && w.civs[e.a].founder)) continue;
    const l = line(w, e, w.logBase + i);
    const tile = e.s !== undefined ? w.setts[e.s]?.tile : undefined;
    lines.push({ year: l.year, html: `<div class="dline${tile !== undefined ? ' click' : ''}"${tile !== undefined ? ` data-tile="${tile}" data-year="${l.year}"` : ''}>${esc(l.text)}</div>` });
  }
  // Long absences read by decade.
  const byDecade = nowYear - fromYear > 40;
  const groups = new Map<number, string[]>();
  for (const l of lines) {
    const k = byDecade ? Math.floor(l.year / 10) * 10 : l.year;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(l.html);
  }
  const body = [...groups].map(([k, hs]) => `<div class="dgroup"><div class="dyear">${byDecade ? `${k}s` : `${k} AW`}</div>${hs.slice(-12).join('')}${hs.length > 12 ? `<div class="legend">and ${hs.length - 12} more</div>` : ''}</div>`).join('');
  let head = '';
  if (civ >= 0) {
    const c = w.civs[civ];
    const p0 = hist.civPopAt(civ, fromYear);
    const p1 = hist.civPopAt(civ, nowYear) || (c.died < 0 ? w.setts.filter((s) => s.civ === civ && s.died < 0).reduce((a, s) => a + s.pop, 0) : 0);
    const ser = hist.civs.get(civ);
    const s0 = ser?.setts[fromYear - ser.from] ?? 0;
    const s1 = ser?.setts[nowYear - ser.from] ?? 0;
    const techs = lines.length ? w.log.filter((e) => e.t >= fromTick && e.a === civ && e.k === 'tech').length : 0;
    const delta = (a: number, b: number) => `${fmt(a)} → <b>${fmt(b)}</b>${b > a ? ' <span class="up">▲</span>' : b < a ? ' <span class="down">▼</span>' : ''}`;
    head = `<div class="civhead">${banner(c, 44)}<div><div class="nm">The ${esc(c.name)}</div><div class="sub">${c.died >= 0 ? `<span style="color:var(--red)">fell in ${yearOf(c.died)} AW</span>` : 'your people'}</div></div></div>
      <div class="kv"><div>People</div><div>${delta(p0, p1)}</div><div>Towns</div><div>${delta(s0, s1)}</div><div>New knowledge</div><div>${techs} ${techs === 1 ? 'tech' : 'techs'}</div></div>
      ${c.died < 0 ? needsYou(w, civ) : ''}`;
  }
  return `<div class="dhead"><div class="dt">While you were away</div><div class="legend">${nowYear - fromYear} years passed (${realTime(span, msPerTick)}) · ${fromYear}–${nowYear} AW</div></div>
    ${head}<div class="dbody">${body || '<p class="legend">A quiet time. Nothing much happened.</p>'}</div>
    <div class="row2"><button class="btn" data-digest="close">Back to the world</button></div>`;
}
