// The Realm screen: a player's standing orders. Every control carries the whole new value in
// data-ord (JSON), so main.ts only has to merge it and send it. Orders take effect when the
// month turns and hold until changed.

import { relOf } from '../sim/diplo';
import { PRI, STANCES, caretaker, passive } from '../sim/orders';
import { TECHS, available, techCost } from '../sim/techs';
import { strength } from '../sim/war';
import type { Civ, Orders, World } from '../sim/types';
import { banner, esc } from './panels';
import { civColor } from './map';

const ord = (o: Partial<Orders>) => `data-ord='${JSON.stringify(o).replace(/'/g, '&#39;')}'`;

function seg(label: string[], cur: number, make: (i: number) => Partial<Orders>, tips: string[] = []): string {
  return `<div class="seg">${label.map((l, i) => `<button class="${i === cur ? 'on' : ''}" ${ord(make(i))} ${tips[i] ? `title="${esc(tips[i])}"` : ''}>${l}</button>`).join('')}</div>`;
}

const PRI_TEXT: Record<(typeof PRI)[number], [string, string]> = {
  grow: ['Growth', 'Fields, granaries and families.'],
  build: ['Building', 'Workshops, markets and great works.'],
  learn: ['Learning', 'Scholars and new knowledge.'],
  army: ['Army', 'More soldiers, walls and readiness.'],
  faith: ['Faith', 'Temples and calm in the towns.'],
};
const STANCE_TEXT = ['Friend', 'Wary', 'Rival', 'Target'];
const STANCE_TIP = [
  'Never make war on them.',
  'No war, unless a reckless ruler picks a fight.',
  'Make war when the odds look fair.',
  'Make war as soon as your people are able.',
];

/** The orders as the player last set them (sent but not yet heard ones included). */
export function shownOrders(c: Civ, pending: Partial<Orders>): Orders {
  return { ...c.ord, ...pending };
}

export function realmHtml(w: World, c: Civ, pending: Partial<Orders>): string {
  const o = shownOrders(c, pending);
  const waiting = Object.keys(pending).length > 0;
  const sum = o.pri.reduce((a, b) => a + b, 0) || 1;
  const sent = (...ks: (keyof Orders)[]) => (ks.some((k) => k in pending) ? '<span class="sentmark" title="Your change is on its way. It takes effect when the month turns.">Sent · next month</span>' : '');

  const pri = PRI.map((k, i) => {
    const set = (v: number) => { const p = o.pri.slice(); p[i] = v; return { pri: p }; };
    const v = o.pri[i];
    const only = o.pri.filter((x) => x > 0).length === 1 && v > 0;
    return `<div class="prow"><div><b>${PRI_TEXT[k][0]}</b><small>${PRI_TEXT[k][1]}</small></div>
      <div class="step"><button ${v > 0 && !(only && v === 1) ? ord(set(v - 1)) : 'disabled'} aria-label="Less ${PRI_TEXT[k][0]}">−</button>
      <span class="pips5">${[0, 1, 2, 3].map((n) => `<i class="${n < v ? 'on' : ''}"></i>`).join('')}</span>
      <button ${v < 4 ? ord(set(v + 1)) : 'disabled'} aria-label="More ${PRI_TEXT[k][0]}">+</button><span class="pct">${Math.round((100 * v) / sum)}%</span></div></div>`;
  }).join('');

  // Research: what is being learned, the player's list, and what could be added.
  const can = available(c).filter((t) => !o.queue.includes(t.id));
  const now = c.research >= 0 ? TECHS[c.research] : null;
  const queue = o.queue.map((id, i) => {
    const t = TECHS[id];
    const up = o.queue.slice();
    if (i > 0) [up[i - 1], up[i]] = [up[i], up[i - 1]];
    return `<div class="nrow"><div>${i + 1}. <b>${esc(t.name)}</b></div><span>${i > 0 ? `<button class="btn sm" ${ord({ queue: up })} title="Sooner">↑</button>` : ''}<button class="btn sm" ${ord({ queue: o.queue.filter((x) => x !== id) })} title="Remove">✕</button></span></div>`;
  }).join('');
  const add = o.queue.length < 6 ? can.slice().sort((a, b) => techCost(a) - techCost(b)).slice(0, 12).map((t) => `<button class="chipbtn" ${ord({ queue: [...o.queue, t.id] })}>${esc(t.name)}</button>`).join('') : '';

  const known = c.contacts.map((k) => w.civs[k]).filter((x) => x.died < 0);
  const mine = strength(c);
  const stances = known.map((x) => {
    const cur = o.stance.find((e) => e[0] === x.id)?.[1] ?? 1;
    const rl = relOf(w, c.id, x.id);
    const ratio = strength(x) / Math.max(1, mine);
    const might = ratio > 1.5 ? 'stronger' : ratio < 0.67 ? 'weaker' : 'evenly matched';
    const state = rl?.st === 'war' ? '<span style="color:var(--red)">at war</span>' : rl?.st === 'ally' ? 'allies' : rl?.truce && rl.truce > w.tick ? 'truce' : x.protectedUntil > w.tick ? 'protected' : passive(x) ? 'leaderless' : '';
    const make = (i: number) => ({ stance: [...o.stance.filter((e) => e[0] !== x.id), ...(i === 1 ? [] : [[x.id, i] as [number, number]])] });
    return `<div class="srow"><div>${banner(x, 14)} <a href="#" data-civ="${x.id}" style="color:${civColor(x.hue, 70)}">${esc(x.name)}</a><small>${might}${state ? ` · ${state}` : ''}</small></div>${seg(STANCE_TEXT, cur, make, STANCE_TIP)}</div>`;
  }).join('');

  return `${caretaker(w, c) ? '<p class="warnbox">You were away a long time, so your people kept to themselves: no new wars. Any order or visit ends that.</p>' : ''}
    <p class="hint2">These are <b>standing orders</b>, and changing them is <b>free</b>. Your people follow them until you change them, whether you are here or not. Tap a choice to change it; it takes effect when the month turns${waiting ? ' <b>(your changes are on their way)</b>' : ''}.</p>
    <h3>Taxes${sent('tax')}</h3>
    ${seg(['Light', 'Fair', 'Heavy'], o.tax, (i) => ({ tax: i }))}
    <p class="legend">${o.tax === 0 ? 'Less coin (−30%), happier towns (+4 stability), a little more growth.' : o.tax === 2 ? 'More coin (+35%), unhappier towns (−6 stability), a little less growth.' : 'The ordinary levy: no bonus, no cost.'}</p>
    <h3>Priorities <span class="legend">where your people put their effort</span>${sent('pri')}</h3>
    ${pri}
    <h3>Settling new land${sent('settle', 'dir')}</h3>
    ${seg(['Hold', 'Steady', 'Eager'], o.settle, (i) => ({ settle: i }), ['Found no new towns.', 'Send settlers when a town grows crowded.', 'Send settlers as early as a town can spare them.'])}
    <div class="legend" style="margin:8px 0 4px">Prefer land to the</div>
    ${seg(['Anywhere', 'North', 'East', 'South', 'West'], o.dir + 1, (i) => ({ dir: i - 1 }))}
    <h3>Army${sent('army', 'bold')}</h3>
    ${seg(['Small', 'Standing', 'Large'], o.army, (i) => ({ army: i }), ['Fewer soldiers, more hands in the fields.', 'The ordinary levy.', 'Many soldiers; they cost coin and field hands.'])}
    <div style="height:6px"></div>
    ${seg(['Defend what we hold', 'Press our rivals'], o.bold, (i) => ({ bold: i }))}
    <h3>Neighbours <span class="legend">how to treat each people you know</span>${sent('stance')}</h3>
    ${stances || '<p class="legend">Your people have not met anyone yet.</p>'}
    <p class="legend">${STANCE_TEXT.map((s, i) => `<b>${s}</b>: ${STANCE_TIP[i]}`).join(' ')} Nobody can attack a young people under protection, and truces are kept.</p>
    <h3>Learning <span class="legend">what the scholars study next</span>${sent('queue')}</h3>
    <p class="legend">${now ? `Now studying <b>${esc(now.name)}</b>.` : 'Nothing is being studied.'} ${o.queue.length ? 'Your list comes first:' : 'With no list, the scholars choose for themselves.'}</p>
    ${queue}
    ${add ? `<div class="tongues" style="margin-top:8px">${add}</div>` : ''}`;
}

export { STANCES };
