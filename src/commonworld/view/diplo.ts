// The Diplomacy tab: proposals waiting for an answer, agreements in force, and a small form for
// proposing something new to a neighbour.

import { relOf } from '../sim/diplo';
import { passive, ruled } from '../sim/orders';
import { COST, influence } from '../sim/player';
import { OFFER_TICKS, pactsOf, sworn, wouldAccept } from '../sim/treaty';
import { strength } from '../sim/war';
import { TICKS_PER_YEAR, type Civ, type Offer, type Pact, type Terms, type TreatyKind, type World } from '../sim/types';
import { banner, esc } from './panels';
import { civColor } from './map';

export interface DipForm { to: number; k: TreatyKind | ''; g: number; q: number; pay: 'coin' | 'goods'; coin: number; g2: number; q2: number; years: number; s: number; side: 'pay' | 'ask' | 'none'; note: string }
export const emptyForm = (): DipForm => ({ to: -1, k: '', g: 0, q: 5, pay: 'coin', coin: 10, g2: 1, q2: 5, years: 0, s: -1, side: 'none', note: '' });

const GOOD = ['grain', 'timber', 'stone', 'metal', 'horses', 'luxuries'];
export const KIND_NAME: Record<TreatyKind, string> = {
  nap: 'a non-aggression pact', ally: 'an alliance', trade: 'a trade deal', tribute: 'tribute', marriage: 'a royal marriage', border: 'a border agreement', peace: 'peace',
};
const KIND_BTN: Record<TreatyKind, string> = { nap: 'Non-aggression', ally: 'Alliance', trade: 'Trade deal', tribute: 'Pay tribute', marriage: 'Royal marriage', border: 'Border agreement', peace: 'Peace' };
const KIND_HELP: Record<TreatyKind, string> = {
  nap: 'Neither people makes war on the other while it lasts.',
  ally: 'You fight each other\'s wars. Lasts until one of you ends it.',
  trade: 'You send goods every year; they send coin or other goods.',
  tribute: 'You pay them coin every year. A way to buy goodwill, or peace of mind.',
  marriage: 'Your ruling houses are joined. Good for feelings between you; it may give their house a claim one day.',
  border: 'Neither people founds towns close to the other\'s land.',
  peace: 'End the war now, on the terms you set.',
};

/** Turn the form into the terms the world understands. */
export function formTerms(f: DipForm): Terms {
  if (f.k === 'trade') return f.pay === 'coin' ? { g: f.g, q: f.q, coin: f.coin, years: f.years || undefined } : { g: f.g, q: f.q, g2: f.g2, q2: f.q2, years: f.years || undefined };
  if (f.k === 'tribute') return { coin: f.coin, years: f.years || undefined };
  if (f.k === 'peace') return { coin: f.side === 'pay' ? f.coin : f.side === 'ask' ? -f.coin : 0, s: f.s >= 0 ? f.s : undefined };
  if (f.k === 'nap' || f.k === 'border') return { years: f.years || undefined };
  return {};
}

/** A treaty's terms in plain words, from `me`'s side. */
export function termsText(w: World, k: TreatyKind, t: Terms, from: Civ, to: Civ, me: number): string {
  const they = (c: Civ) => (c.id === me ? 'you' : `the ${esc(c.name)}`);
  const yrs = t.years ? ` for ${t.years} years` : '';
  if (k === 'trade') {
    const back = t.g2 !== undefined ? `${t.q2} loads of ${GOOD[t.g2]}` : t.coin ? `${t.coin} coin` : 'nothing';
    return `${they(from)} send ${t.q} loads of ${GOOD[t.g ?? 0]} a year; ${they(to)} send ${back} in return${yrs}`;
  }
  if (k === 'tribute') return `${they(from)} pay ${they(to)} ${t.coin} coin a year${yrs}`;
  if (k === 'peace') {
    const parts: string[] = [];
    if (t.coin) parts.push(`${they(t.coin > 0 ? from : to)} pay ${Math.abs(t.coin)} coin`);
    if (t.s !== undefined && w.setts[t.s]) parts.push(`${esc(w.setts[t.s].name)} is handed over by ${they(w.civs[w.setts[t.s].civ])}`);
    return parts.length ? `peace: ${parts.join(', and ')}` : 'peace, with nothing owed by either side';
  }
  return `${KIND_NAME[k]}${yrs}`;
}

const cap1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function offerCard(w: World, o: Offer, c: Civ, real: (ticks: number) => string, queuedAns: Set<number>): string {
  const from = w.civs[o.from];
  const would = wouldAccept(w, o);
  const done = queuedAns.has(o.id);
  return `<div class="omen"><div class="ot">${banner(from, 14)} The ${esc(from.name)} propose ${KIND_NAME[o.k]}</div>
    <p>${cap1(termsText(w, o.k, o.terms, from, c, c.id))}.</p>
    ${o.note ? `<p class="note">“${esc(o.note)}”</p>` : ''}
    <div class="row2"><button class="btn gold" data-answer="${o.id}:1" ${done ? 'disabled' : ''}>Accept</button><button class="btn" data-answer="${o.id}:0" ${done ? 'disabled' : ''}>Refuse</button></div>
    <div class="legend">${done ? 'Your answer is on its way.' : `If you do not answer within ${real(o.due - w.tick)}, your ruler will ${would ? 'accept' : 'refuse'}.`}</div></div>`;
}

function pactRow(w: World, p: Pact, c: Civ): string {
  const A = w.civs[p.a];
  const B = w.civs[p.b];
  const left = p.until >= 0 ? `${Math.max(1, Math.ceil((p.until - w.tick) / TICKS_PER_YEAR))} years left` : 'until ended';
  const grave = p.k === 'nap' || p.k === 'ally' || p.k === 'border';
  return `<div class="nrow"><div>${cap1(termsText(w, p.k, p.terms, A, B, c.id))}<span class="legend"> · ${left}</span></div>
    <button class="btn sm" data-break="${p.id}" title="${grave ? 'Breaking your word costs your good name with everyone (−25) and angers your own towns.' : 'Ending this costs a little of your good name (−10).'}">End</button></div>`;
}

function honorText(h: number): string {
  return h >= 65 ? 'keeps their word' : h >= 40 ? '<span class="down">has broken their word before</span>' : '<span class="down">an oath-breaker</span>';
}

function formHtml(w: World, c: Civ, o: Civ, f: DipForm, canPay: boolean): string {
  if (!f.k) return '';
  const sel = (name: string, cur: number, opts: [number, string][]) => `<select data-df="${name}">${opts.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const num = (name: string, v: number, max: number) => `<input data-df="${name}" type="number" inputmode="numeric" min="1" max="${max}" value="${v}">`;
  const goods = GOOD.map((g, i) => [i, `${g} (you can spare ${Math.max(0, Math.round(c.net[i] + c.trade[i]))})`] as [number, string]);
  let body = '';
  if (f.k === 'trade') {
    body = `<label>You send each year ${num('q', f.q, 200)} loads of ${sel('g', f.g, goods)}</label>
      <label>In return they send ${sel('pay', f.pay === 'coin' ? 0 : 1, [[0, 'coin'], [1, 'goods']])}
      ${f.pay === 'coin' ? `${num('coin', f.coin, 100000)} coin a year <span class="legend">(market price: ${Math.round(f.q * w.price[f.g])})</span>` : `${num('q2', f.q2, 200)} loads of ${sel('g2', f.g2, GOOD.map((g, i) => [i, g] as [number, string]).filter(([i]) => i !== f.g))}`}</label>`;
  } else if (f.k === 'tribute') {
    body = `<label>You pay ${num('coin', f.coin, 100000)} coin a year <span class="legend">(treasury: ${Math.round(c.wealth)})</span></label>`;
  } else if (f.k === 'peace') {
    const towns = w.setts.filter((s) => s.died < 0 && (s.civ === c.id || s.civ === o.id) && w.civs[s.civ].capital !== s.id);
    body = `<label>Coin ${sel('side', f.side === 'pay' ? 1 : f.side === 'ask' ? 2 : 0, [[0, 'none changes hands'], [1, 'you pay them'], [2, 'they pay you']])} ${f.side !== 'none' ? num('coin', f.coin, 100000) : ''}</label>
      <label>A town ${sel('s', f.s, [[-1, 'none changes hands'], ...towns.map((s) => [s.id, `${s.name} (${s.civ === c.id ? 'yours, given up' : 'theirs, handed to you'})`] as [number, string])])}</label>`;
  }
  const years = f.k === 'nap' || f.k === 'border' || f.k === 'trade' || f.k === 'tribute'
    ? `<label>For ${sel('years', f.years || (f.k === 'nap' ? 30 : f.k === 'border' ? 40 : 20), [[10, '10 years'], [20, '20 years'], [30, '30 years'], [40, '40 years'], [60, '60 years']])}</label>` : '';
  return `<div class="dform"><div class="ot">${KIND_BTN[f.k]} with the ${esc(o.name)}</div><p class="legend">${KIND_HELP[f.k]}</p>
    ${body}${years}
    <label>A note to go with it <input data-df="note" maxlength="140" placeholder="Optional" value="${esc(f.note)}"></label>
    <div class="row2"><button class="btn gold" data-treat="1" ${canPay ? '' : 'disabled'}>Send proposal</button><button class="btn" data-dform="-1:">Cancel</button></div>
    <div class="legend">Costs ${COST.treat} influence. ${ruled(w, o) ? 'Their player answers at their next visit; after two days their ruler decides.' : 'They have no player, so their ruler answers at once.'}</div></div>`;
}

export function diploHtml(w: World, c: Civ, f: DipForm, msPerTick: number, real: (ticks: number, ms: number) => string, pending: { treats: string[]; answers: Set<number> }): string {
  const inf = influence(w, c);
  const incoming = w.offers.filter((o) => o.to === c.id);
  const outgoing = w.offers.filter((o) => o.from === c.id);
  const mine = strength(c);
  const known = c.contacts.map((k) => w.civs[k]).filter((o) => o.died < 0);
  const rows = known.map((o) => {
    const rl = relOf(w, c.id, o.id);
    const st = rl?.st ?? 'peace';
    const op = Math.round(rl?.op ?? 0);
    const pacts = pactsOf(w, c.id, o.id);
    const ratio = strength(o) / Math.max(1, mine);
    const state = st === 'war' ? '<span style="color:var(--red)">at war</span>' : st === 'ally' ? 'allies' : sworn(w, c.id, o.id) ? 'sworn peace' : 'at peace';
    const kinds: TreatyKind[] = st === 'war' ? ['peace'] : ['nap', 'ally', 'trade', 'tribute', 'marriage', 'border'];
    const can = kinds.filter((k) => !(k === 'nap' && sworn(w, c.id, o.id)) && !(k === 'ally' && st === 'ally') && !(k === 'border' && pacts.some((p) => p.k === 'border'))
      && !(k === 'marriage' && (c.ruler.wed !== undefined || o.ruler.wed !== undefined)) && !outgoing.some((x) => x.to === o.id && x.k === k));
    const open = f.to === o.id;
    return `<details class="whyd nb" data-k="dip${o.id}" ${open ? 'open' : ''}><summary><span class="nbn"><span class="sw" style="background:${civColor(o.hue, 55)}"></span><a href="#" data-civ="${o.id}">${esc(o.name)}</a>
      <small class="legend">${ratio > 1.5 ? 'stronger' : ratio < 0.67 ? 'weaker' : 'evenly matched'}${passive(o) ? ' · leaderless' : o.byName ? ` · led by ${esc(o.byName)}` : ''}</small></span>
      <span class="nbs">${state}${pacts.length ? `<small class="legend">${pacts.length} ${pacts.length === 1 ? 'agreement' : 'agreements'}</small>` : ''}</span><span class="nbo ${op >= 0 ? 'up' : 'down'}">${op > 0 ? '+' : ''}${op}</span></summary>
      <div class="whybox"><div class="legend">The ${esc(o.name)}: ${honorText(o.honor)}.</div>
      ${pacts.map((p) => pactRow(w, p, c)).join('')}
      ${outgoing.filter((x) => x.to === o.id).map((x) => `<div class="legend">Waiting for their answer: ${termsText(w, x.k, x.terms, c, o, c.id)}.</div>`).join('')}
      ${open && f.k ? formHtml(w, c, o, f, inf >= COST.treat) : `<div class="tongues" style="margin-top:8px">${can.map((k) => `<button class="chipbtn" data-dform="${o.id}:${k}">${KIND_BTN[k]}</button>`).join('')}
        ${st !== 'war' ? `<button class="chipbtn" data-gift="${o.id}" ${inf >= COST.gift ? '' : 'disabled'} title="A tenth of your treasury, for goodwill (${COST.gift} influence)">Send gifts</button>` : ''}</div>`}
      </div></details>`;
  }).join('');
  const rt = (t: number) => real(t, msPerTick);
  return `<p class="hint2">Agreements between peoples are kept by the world itself. Propose one and the other player answers when they next visit (their ruler decides after two days). Your good name matters: <b>${c.honor >= 65 ? 'you are known to keep your word' : c.honor >= 40 ? 'you have broken your word before, and others remember' : 'you are known as an oath-breaker'}</b>.</p>
    ${incoming.length ? `<h3>Waiting for your answer</h3>${incoming.map((o) => offerCard(w, o, c, rt, pending.answers)).join('')}` : ''}
    ${pending.treats.length ? `<div class="queued">On its way: ${pending.treats.map(esc).join(', ')}</div>` : ''}
    <h3>Peoples you know <span class="legend">tap one to propose something</span></h3>
    ${rows || '<p class="legend">Your people have not met anyone yet.</p>'}
    <p class="legend">Proposals wait up to ${rt(OFFER_TICKS)} for an answer.</p>`;
}
