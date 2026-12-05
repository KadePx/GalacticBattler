// The Market tab: what a people makes, needs, buys and sells, and what each shortage costs.

import { recount } from '../sim/civ';
import { GOODS, G, armsFx, buildFx, ledger, luxFx } from '../sim/goods';
import type { Civ, World } from '../sim/types';
import { banner, esc } from './panels';
import { civColor } from './map';

const NAME = ['Grain', 'Timber', 'Stone', 'Metal', 'Horses', 'Luxuries'];
const FROM = [
  'Farmland beyond what your towns eat.', 'Forest, taiga and jungle your towns work; workshops.', 'Hills, mountains and quarries.',
  'Iron and copper deposits; a little from mountains.', 'Horse country.', 'Gold, spices, furs, and the wares of markets.',
];
const USE = [
  'Feeds towns too big for their own fields.', 'Every town needs timber to build.', 'Larger towns need stone to build.',
  'Arms the soldiers, from the Bronze Age on.', 'Mounts for the army.', 'Keeps towns and cities content.',
];
const n1 = (x: number) => (Math.abs(x) >= 100 ? Math.round(x).toString() : (Math.round(x * 10) / 10).toString());

export function marketHtml(w: World, c: Civ): string {
  recount(w);
  const { make, need } = ledger(w);
  const rows = GOODS.map((_, g) => {
    const m = make[g][c.id];
    const n = need[g][c.id];
    const tr = c.trade[g];
    const met = c.sat[g];
    const cls = n <= 0 ? '' : met >= 0.95 ? 'up' : met < 0.5 ? 'down' : '';
    return `<details class="whyd nb" data-k="good${g}"><summary><span class="nbn"><b>${NAME[g]}</b><small class="legend">makes ${n1(m)} · needs ${n1(n)}${tr ? ` · ${tr > 0 ? `buys ${n1(tr)}` : `sells ${n1(-tr)}`}` : ''}</small></span>
      <span class="nbs"><span class="meter"><i style="width:${Math.round(met * 100)}%"></i></span></span><span class="nbo ${cls}">${n <= 0 ? '–' : `${Math.round(met * 100)}%`}</span></summary>
      <div class="whybox"><div class="why"><span>Comes from</span><span>${FROM[g]}</span></div><div class="why"><span>Used for</span><span>${USE[g]}</span></div>
      <div class="why"><span>Price this year</span><span>${w.price[g]} coin a load</span></div></div></details>`;
  }).join('');

  const fx: string[] = [];
  const b = buildFx(c);
  fx.push(`<div>Building</div><div class="${b < 0.9 ? 'down' : ''}">${b >= 0.99 ? 'Well supplied with timber and stone.' : `Slowed to ${Math.round(b * 100)}% for want of timber or stone.`}</div>`);
  const a = armsFx(c);
  fx.push(`<div>Army</div><div class="${a < 0.9 ? 'down' : a > 1.02 ? 'up' : ''}">${a < 0.95 ? `Fights at ${Math.round(a * 100)}% strength: short of metal${c.sat[G.HORSES] < 0.5 ? ' and horses' : ''}.` : a > 1.02 ? `Fights at ${Math.round(a * 100)}% strength, well armed and mounted.` : 'Armed well enough.'}</div>`);
  const l = luxFx(c, 2);
  fx.push(`<div>Towns</div><div class="${l < 0 ? 'down' : l > 1 ? 'up' : ''}">${l > 0 ? `Luxuries cheer the larger towns (+${l} stability).` : l < 0 ? `Larger towns grumble for luxuries (${l} stability).` : 'Luxuries make no difference yet.'}</div>`);

  // Who they trade with: partners joined by at least one route.
  const partners = new Map<number, number>();
  for (const r of w.routes) {
    const x = w.setts[r.a].civ;
    const y = w.setts[r.b].civ;
    if (x === c.id) partners.set(y, (partners.get(y) ?? 0) + 1);
    else if (y === c.id) partners.set(x, (partners.get(x) ?? 0) + 1);
  }
  const plist = [...partners].map(([k, n]) => `<div class="nrow"><div>${banner(w.civs[k], 14)} <a href="#" data-civ="${k}" style="color:${civColor(w.civs[k].hue, 70)}">${esc(w.civs[k].name)}</a></div><span class="legend">${n} ${n === 1 ? 'route' : 'routes'}</span></div>`).join('');

  return `<p class="hint2">Each year your people trade what they can spare for what they lack, along their trade routes, paying in coin. Routes open by themselves with peoples who think well of you; markets and merchants add more. Marking a people as a rival or target ends trade with them.</p>
    <div class="kv">${fx.join('')}<div>Treasury</div><div>${Math.round(c.wealth)} coin</div></div>
    <h3>Goods <span class="legend">how well each need is met · tap for details</span></h3>
    ${rows}
    <h3>Trading partners</h3>
    ${plist || '<p class="legend">No trade routes yet. They open once your towns have grown and a neighbour is within reach.</p>'}`;
}
