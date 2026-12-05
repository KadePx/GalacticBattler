// The Court tab: the ruler and the people around them.

import { yearOf } from '../chronicle';
import { POSTS, courtier, generalFx, priestFx, stewardFx } from '../sim/court';
import { COST, influence } from '../sim/player';
import { TICKS_PER_YEAR, type Civ, type Courtier, type Post, type World } from '../sim/types';
import { esc } from './panels';

export const POST_NAME: Record<Post, string> = { heir: 'Heir', general: 'General', steward: 'Steward', priest: 'High priest' };
const POST_DOES: Record<Post, string> = {
  heir: 'Takes the throne when the ruler dies. An able, loyal heir is rarely challenged.',
  general: 'Leads the army. Skill tells in every battle.',
  steward: 'Keeps the treasury. Skill brings in more coin; a disloyal one steals.',
  priest: 'Keeps the towns calm. Skill adds or costs stability everywhere.',
};
const age = (w: World, born: number) => Math.floor((w.tick - born) / TICKS_PER_YEAR);
export const loyalWord = (l: number) => (l >= 75 ? '<span class="up">devoted</span>' : l >= 50 ? 'loyal' : l >= 30 ? 'wavering' : '<span class="down">disloyal</span>');
export const ambWord = (a: number) => (a >= 70 ? 'very ambitious' : a >= 40 ? 'ambitious' : 'content with their place');
export const skillPips = (s: number) => `<span class="pips5" title="Skill ${s} of 5">${[0, 1, 2, 3, 4].map((n) => `<i class="${n < s ? 'on' : ''}"></i>`).join('')}</span>`;

/** One person, as a card. */
export function personHtml(w: World, x: Courtier, extra = ''): string {
  return `<div class="person"><div><b>${esc(x.name)}</b> <span class="legend">${age(w, x.born)} years old · ${x.trait}</span></div>
    <div class="prow2">${skillPips(x.skill)}<span>${loyalWord(x.loyal)} · ${ambWord(x.amb)}</span></div>${extra}</div>`;
}

function effect(c: Civ, post: Post): string {
  if (post === 'general') return `Army fights at ${Math.round(generalFx(c) * 100)}%.`;
  if (post === 'steward') return `Income at ${Math.round(stewardFx(c) * 100)}%.`;
  if (post === 'priest') { const p = priestFx(c); return p ? `${p > 0 ? '+' : ''}${p} stability in every town.` : 'No effect on the towns.'; }
  return '';
}

export function courtHtml(w: World, c: Civ): string {
  const r = c.ruler;
  const inf = influence(w, c);
  const seats = POSTS.map((post) => {
    const x = courtier(c, post);
    const asking = w.omens.some((o) => o.civ === c.id && o.k === 'appoint' && o.p === post);
    const body = x
      ? personHtml(w, x, `<div class="legend">${effect(c, post)} In the post since ${yearOf(x.since)} AW.</div>`)
      : `<p class="legend">${asking ? 'Empty. Candidates are waiting for your choice on the Council tab.' : post === 'heir' ? 'No heir yet.' : 'Empty. Your people are too few for this post, or candidates will come forward within the year.'}</p>`;
    return `<h3>${POST_NAME[post]} <span class="legend">${POST_DOES[post]}</span></h3>${body}
      ${x && post !== 'heir' ? `<button class="btn sm" data-dismiss="${post}" ${inf >= COST.dismiss ? '' : 'disabled'} title="Send them away (${COST.dismiss} influence). The rest of the court grows a little warier.">Dismiss</button>` : ''}`;
  }).join('');
  return `<p class="hint2">The people around your ruler. Their loyalty follows how the realm is run: calm towns, fair taxes and a just ruler keep them close; ambition pulls them away. When a seat falls empty you choose from three candidates.</p>
    <h3>Ruler</h3>
    <div class="person"><div><b>${esc(r.name)}</b> <span class="legend">of House ${esc(r.house)} · ${age(w, r.born)} years old · ${r.trait}</span></div>
    <div class="legend">On the throne since ${yearOf(r.since)} AW${r.regent ? ` · a child: ${esc(r.regent)} rules as regent` : ''}${r.wed !== undefined && w.civs[r.wed] ? ` · married into the ${esc(w.civs[r.wed].name)}` : ''}</div></div>
    ${seats}`;
}
