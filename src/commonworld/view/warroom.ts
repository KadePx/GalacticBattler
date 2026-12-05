// The War tab: each war a people is in, how it is going, where the armies are, and what the
// player has told their captains to fight for.

import { AIMS, aimOf, garrison, power, sideA, sideD } from '../sim/campaign';
import { recount } from '../sim/civ';
import { hexDist } from '../sim/hex';
import { TICKS_PER_YEAR, type Army, type Civ, type Orders, type War, type World } from '../sim/types';
import { esc, fmt } from './panels';
import { civColor } from './map';
import { BIOMES } from '../sim/worldgen';

const AIM_NAME = ['Take a town', 'Raid for plunder', 'Conquer', 'Hold and defend'];
const AIM_TIP = [
  'March on one town, take it, then look for peace.',
  'Plunder their towns for coin and go home. No land changes hands.',
  'Keep taking towns for as long as your people can bear the war.',
  'Keep the army home. Fight only what comes to you.',
];

function whereText(w: World, a: Army): string {
  let near = '';
  let bd = Infinity;
  for (const s of w.setts) {
    if (s.died >= 0) continue;
    const d = hexDist(w.W, s.tile, a.tile);
    if (d < bd) { bd = d; near = s.name; }
  }
  const land = BIOMES[w.t.biome[a.tile]].land ? '' : ' (at sea)';
  return bd <= 1 ? `at ${esc(near)}` : `${Math.round(bd)} hexes from ${esc(near)}${land}`;
}

function armyRow(w: World, a: Army, mine: boolean): string {
  const c = w.civs[a.civ];
  const goal = a.goal >= 0 && w.setts[a.goal] ? w.setts[a.goal] : null;
  const doing = (a.rout ?? -1) > w.tick ? 'falling back after a defeat' : goal ? (hexDist(w.W, a.tile, goal.tile) <= 1 ? `besieging ${esc(goal.name)}` : `marching on ${esc(goal.name)}`) : 'holding';
  const sup = a.sup >= 70 ? 'well supplied' : a.sup >= 30 ? '<span class="down">supplies running low</span>' : '<span class="down">starving</span>';
  return `<div class="nrow"><div><a href="#" data-tile="${a.tile}" style="color:${civColor(c.hue, 70)}">${mine ? 'Your army' : `The ${esc(c.name)}`}</a><span class="legend"> · ${fmt(a.n)} soldiers · ${whereText(w, a)}</span>
    <small class="legend" style="display:block">${doing}${mine ? ` · ${sup}` : ''}</small></div></div>`;
}

function warCard(w: World, war: War, c: Civ): string {
  const attacker = sideA(war).includes(c.id);
  const foes = attacker ? sideD(war) : sideA(war);
  const friends = (attacker ? sideA(war) : sideD(war)).filter((k) => k !== c.id);
  const score = attacker ? war.score : -war.score;
  const going = score >= 30 ? '<span class="up">going very well</span>' : score >= 10 ? '<span class="up">going well</span>' : score > -10 ? 'in the balance' : score > -30 ? '<span class="down">going badly</span>' : '<span class="down">going very badly</span>';
  const [aim, town] = aimOf(w, war, c);
  const set = war.aims.some((x) => x[0] === c.id);
  const towns = w.setts.filter((s) => s.died < 0 && foes.includes(s.civ)).sort((a, b) => b.pop - a.pop);
  const armies = w.armies.filter((a) => a.war === war.id);
  const mine = armies.find((a) => a.civ === c.id);
  const pick = (aim === 0 || aim === 2) && towns.length
    ? `<div class="legend" style="margin:8px 0 4px">${aim === 0 ? 'Which town?' : 'Start with'}</div><div class="tongues">
      <button class="chipbtn ${town < 0 ? 'on' : ''}" data-aim="${war.id}:${aim}:-1">The nearest</button>
      ${towns.slice(0, 10).map((s) => { const odds = mine ? power(w, mine) / Math.max(1, garrison(w, s)) : 0; return `<button class="chipbtn ${town === s.id ? 'on' : ''}" data-aim="${war.id}:${aim}:${s.id}" title="${odds >= 1.5 ? 'Weakly held' : odds >= 0.85 ? 'An even fight' : 'Strongly held'}">${esc(s.name)}${mine ? (odds >= 1.5 ? ' ●' : odds >= 0.85 ? ' ◐' : ' ○') : ''}</button>`; }).join('')}</div>
      <div class="legend">● weakly held · ◐ an even fight · ○ too strong for your army as it stands</div>` : '';
  return `<div class="omen"><div class="ot">${esc(war.name.charAt(0).toUpperCase() + war.name.slice(1))}</div>
    <p>${attacker ? 'You are attacking' : 'You are defending against'} ${foes.map((k) => `<a href="#" data-civ="${k}" style="color:${civColor(w.civs[k].hue, 70)}">the ${esc(w.civs[k].name)}</a>`).join(', ')}${friends.length ? `, alongside ${friends.map((k) => `the ${esc(w.civs[k].name)}`).join(', ')}` : ''}.
    ${Math.max(1, Math.round((w.tick - war.start) / TICKS_PER_YEAR))} years in, the war is ${going}. ${fmt(war.deaths)} have died.</p>
    <div class="seg">${AIM_NAME.map((n, i) => `<button class="${aim === i ? 'on' : ''}" data-aim="${war.id}:${i}:-1" title="${AIM_TIP[i]}">${n}</button>`).join('')}</div>
    <div class="legend" style="margin-top:4px">${AIM_TIP[aim]}${set ? '' : ' (From your standing orders; choose here to change it for this war.)'}</div>
    ${pick}
    <h3>Armies</h3>
    ${armies.length ? armies.sort((x, y) => Number(y.civ === c.id) - Number(x.civ === c.id)).map((a) => armyRow(w, a, a.civ === c.id)).join('') : '<p class="legend">No army is in the field yet. Soldiers are still gathering.</p>'}
    <div class="row2"><button class="btn" data-ctab="diplo">Propose peace</button></div></div>`;
}

export function warHtml(w: World, c: Civ, o: Orders): string {
  recount(w);
  const wars = w.wars.filter((x) => x.end < 0 && (sideA(x).includes(c.id) || sideD(x).includes(c.id)));
  const ord = (v: number) => `data-ord='${JSON.stringify({ war: v })}'`;
  return `<p class="hint2">Your captains march the armies; you tell them what to fight for. Armies need supply: far from home, in desert, snow or mountains, they starve. Walls, hills and rivers favour the defender.</p>
    ${wars.length ? wars.map((x) => warCard(w, x, c)).join('') : '<p class="legend">Your people are at peace.</p>'}
    <h3>In wars you start <span class="legend">standing order</span></h3>
    <div class="seg">${AIM_NAME.slice(0, 3).map((n, i) => `<button class="${o.war === i ? 'on' : ''}" ${ord(i)} title="${AIM_TIP[i]}">${n}</button>`).join('')}</div>
    <p class="legend">${AIM_TIP[Math.min(2, o.war)]} When others attack you, your army holds and defends unless your Realm orders say to press your rivals.</p>
    <div class="kv"><div>Soldiers</div><div>${fmt(c.army)}</div><div>War-weariness</div><div class="${c.weary > 40 ? 'down' : ''}">${Math.round(c.weary)} of 100</div></div>`;
}

export { AIMS };
