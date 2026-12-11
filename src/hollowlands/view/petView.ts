// A colonist's pet on their card: a line for everyone, and for the player the pet's own section on the
// Hand page with what they can do with it (see sim/herd.ts). The name is asked for in a small dialog
// (Panels.petDialog), so a redraw of the card never loses what is being typed.

import { TICKS_PER_DAY, dayOf, hourOf } from '../config';
import { BOND_HIGH, PET_ASK, PET_KINDS, PET_PRICE, pedlarPet, petActWhy, petCount, petCap, petOf, petWaiting, petWhy } from '../sim/herd';
import { NUDGES } from '../sim/player';
import { awayById, pawnById } from '../sim/pawn';
import type { Animal, Colony, Pawn } from '../sim/types';
import { esc } from './words';

const KIND_WORD: Record<string, string> = { dog: 'dog', cat: 'cat', lizard: 'lizard' };
const YOUNG_WORD: Record<string, string> = { dog: 'puppy', cat: 'kitten', lizard: 'hatchling' };

/** How old a pet is, in years (a beast's year is the colony's). */
const petYears = (c: Colony, a: Animal): number => Math.floor((c.tick - a.born) / (TICKS_PER_DAY * 60));

/** What the pet is about just now, in a few words. */
export function petDoing(c: Colony, a: Animal): string {
  const o = a.owner ? pawnById(c, a.owner) : undefined;
  const h = hourOf(c.tick);
  const night = h >= 21 || h < 6;
  const still = a.x === a.px && a.y === a.py;
  if (!o && a.owner && awayById(c, a.owner)) return a.k === 'cat' ? 'keeping the house while they are away' : 'waiting at the door for them to come home';
  if (a.k === 'cat') return night ? 'asleep by the hearth' : still ? 'sunning itself near home' : 'prowling the street near home';
  if (a.k === 'lizard') return night ? 'asleep in a warm corner' : still ? 'basking near them' : 'scuttling after them';
  if (night && still) return 'asleep at their feet';
  return still ? 'sitting by them' : 'trotting at their heels';
}

/** A word for how close they are. */
const bondWord = (b: number): string => (b >= 85 ? 'devoted' : b >= BOND_HIGH ? 'close' : b >= 30 ? 'warming to them' : 'still wary');

/** The line in the card's head, for anyone looking. */
export function petLine(c: Colony, p: Pawn): string {
  const a = petOf(c, p);
  if (!a) return '';
  const name = a.name ? esc(a.name) : 'no name yet';
  return `<div class="sub">Has a ${KIND_WORD[a.k] ?? esc(a.k)}, <b>${name}</b>, ${esc(petDoing(c, a))}</div>`;
}

const btn = (k: string, v: number, label: string, why: string | null, title: string, act = 'nudge'): string =>
  `<button class="btn sm" data-act="${act}" data-k="${k}" data-v="${v}" title="${esc(why ?? title)}"${why ? ' disabled' : ''}>${esc(label)}</button>`;

/** The pet section of the player's Hand page. res is the Resolve they hold now. */
export function petHtml(c: Colony, p: Pawn, res: number): string {
  const a = petOf(c, p);
  let h = '<h3>Pet</h3>';
  if (a) {
    const bond = Math.round(a.bond ?? 10);
    const age = petYears(c, a);
    h += `<div class="petbox"><div><b>${a.name ? esc(a.name) : 'Unnamed'}</b> <span class="tie dim">${KIND_WORD[a.k] ?? esc(a.k)} · ${age < 1 ? 'young' : age === 1 ? '1 year' : age + ' years'}</span></div>`;
    const doing = esc(petDoing(c, a));
    h += `<div class="hint">${doing[0].toUpperCase() + doing.slice(1)}. Bond: ${bondWord(bond)}.</div>`;
    h += `<div class="bar" title="Bond ${bond} of 100"><i style="width:${bond}%"></i></div></div>`;
    const day = dayOf(c.tick);
    const play = petActWhy(c, p, 'petplay', 0, '');
    const treat = petActWhy(c, p, 'pettreat', 0, '');
    const rename = a.nt !== undefined ? petActWhy(c, p, 'petname', 0, a.name === 'Xx' ? 'Yy' : 'Xx') : null;
    h += '<div class="nudges">';
    h += btn('petplay', 0, a.pt === day ? 'Played today' : `${NUDGES.petplay.name} with ${a.name ?? 'it'}`, play, NUDGES.petplay.blurb);
    h += btn('pettreat', 0, a.tt === day ? 'Treated today' : NUDGES.pettreat.name, treat, NUDGES.pettreat.blurb);
    h += btn('petname', 0, a.name ? 'Rename' : 'Name it', rename, NUDGES.petname.blurb, 'petdlg');
    h += '</div>';
    if (a.k === 'dog') h += `<div class="hint">${bond >= BOND_HIGH ? 'Close enough now to stand between them and a blow, once a fight.' : 'A dog this close to its person will one day stand between them and a blow.'}</div>`;
    else if (a.k === 'cat') h += '<div class="hint">Keeps the mice from the stores.</div>';
    return h;
  }
  const at = petWaiting(c, p);
  if (at) {
    const q = c.petq!.find((e) => e[0] === p.id)!;
    return h + `<div class="hint">Asking around for a ${KIND_WORD[q[1]] ?? esc(q[1])}${q[2] ? ` to call ${esc(q[2])}` : ''}. ${at === 1 ? 'The next stray is theirs, within a few days.' : `${at - 1} ${at === 2 ? 'is' : 'are'} waiting ahead of them.`}</div>`;
  }
  const full = petWhy(c, p);
  if (full) return h + `<div class="hint">${esc(full)} (${petCount(c)} of ${petCap(c)})</div>`;
  h += '<div class="hint">Ask around and the next stray to turn up is theirs, within a few days. Costs 1 Resolve.</div><div class="nudges">';
  for (const k of PET_ASK) h += btn('pet', PET_KINDS.indexOf(k), `Look for a ${KIND_WORD[k]}`, res >= 1 ? null : 'Needs 1 Resolve.', NUDGES.pet.blurb, 'petdlg');
  h += '</div>';
  const basket = pedlarPet(c);
  if (basket) {
    const why = petActWhy(c, p, 'petbuy', PET_KINDS.indexOf(basket), '');
    h += `<div class="hint">The pedlar has a ${YOUNG_WORD[basket] ?? esc(basket)} in the basket today.</div><div class="nudges">${btn('petbuy', PET_KINDS.indexOf(basket), `Buy the ${YOUNG_WORD[basket] ?? basket} · ${PET_PRICE} silver`, why, NUDGES.petbuy.blurb, 'petdlg')}</div>`;
  }
  return h;
}

/** What the naming dialog says for each of the pet actions that ask for a name. */
export function petAsk(c: Colony, p: Pawn, k: string, v: number): { title: string; text: string; must: boolean; was: string } {
  const kind = PET_KINDS[v] ?? 'dog';
  if (k === 'petname') {
    const a = petOf(c, p);
    return { title: a?.name ? `Rename ${a.name}` : 'Name your pet', text: 'Two to sixteen letters. Everyone in the town will see it, and it can be changed once a year.', must: true, was: a?.name ?? '' };
  }
  if (k === 'petbuy') return { title: `Buy the ${YOUNG_WORD[kind]}`, text: `${PET_PRICE} silver from their own purse. Give it a name now, or leave it blank and one will be found for it.`, must: false, was: '' };
  return { title: `Look for a ${KIND_WORD[kind]}`, text: 'Costs 1 Resolve. Give it a name now, or leave it blank and one will be found for it. Everyone in the town will see the name.', must: false, was: '' };
}
