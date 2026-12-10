// Which hand-drawn figure (art kind 'person') stands for a colonist: shared by the map, the creator and the
// pixel portraits, so a person looks the same in all three. Display only.

import type { RaceK } from '../../sim/types';
import { STAGE } from '../../sim/pawn';

/** Trades that share a figure. */
export const FIG_OF: Record<string, string> = { baker: 'baker-cook', cook: 'baker-cook', builder: 'carpenter-builder', carpenter: 'carpenter-builder', miner: 'miner-mason', mason: 'miner-mason' };
/** Which people's set of figures each people uses (humans: the main set); half-elves and half-orcs use the elf and orc sets. */
export const RACE_SET: Partial<Record<RaceK, string>> = { dwarf: 'dwarf', elf: 'elf', halfling: 'halfling', orc: 'orc', goblin: 'goblin', halfelf: 'elf', halforc: 'orc' };

/**
 * Looks drawn for one colonist from their player's own description, once reviewed: '<town id>:<colonist id>' to the
 * figure's name under custom/. Shown to everyone, kept while that colonist lives, and worn from their teens on.
 */
export const CUSTOM_LOOKS: Record<string, string> = {
  '2c1:66': 'custom/look-1', // Meric Goodbough of Fallowcross: a snow leopard with a frost blade (look request 1)
  '2c7:99': 'custom/look-2', // Dirty Dan of Ravenhaven: a bald travelling bard, lute on his back (look request 2)
  '2c7:100': 'custom/look-4', // Breedmie Onmaback of Ravenhaven: an Edo-period townswoman, kitchen knives sheathed on her back (look request 4)
  '2c21:6': 'custom/look-4', // the same Breedmie, gone with Ravenhaven's settlers to found Stonebarrow (look request 10)
  '2c3:98': 'custom/look-5', // Kayloid Bone of Mirerest: short red hair with bangs, overalls (look request 5)
  '2c8:58': 'custom/look-6', // Kade Steelfist of Ashwater: a royal dwarf in heavy gilded plate with a great axe (look request 6)
  '2c7:110': 'custom/look-7', // Swiggity GnobGobbler of Ravenhaven: a bald one-eyed goblin in a top hat and monocle, red shirt, pointed boots (look request 7)
  '2c7:111': 'custom/look-8', // Snarky Puppy of Ravenhaven: a green slug in a shirt who slides about (look request 8)
  '2c7:125': 'custom/look-9', // Mind Goblin of Ravenhaven: a hooded, caped thief with red eyes, Gopher the turtle on his back (look request 9)
};

/** The custom figure for a colonist of a town, if they have one. */
export const customLook = (town: string, id: number): string | undefined => CUSTOM_LOOKS[`${town}:${id}`];

export interface FigWho { race: RaceK; sex: 0 | 1; stage: number; prof?: string; ruler?: boolean; /** their own drawn look, if they have one */ custom?: string; /** made by a player: plain clothes at any trade, so they keep one look of their own sex */ player?: boolean }

/** The figure for someone, or '' where nothing is drawn for them (a baby, say). `has` tells whether a figure is drawn. */
export function figureFor(has: (fig: string) => boolean, w: FigWho): string {
  if (w.stage === STAGE.BABY) return '';
  if (w.custom && w.stage >= STAGE.TEEN && has(w.custom)) return w.custom;
  const sx = w.sex ? 'man' : 'woman';
  let f: string;
  if (w.stage === STAGE.CHILD) f = w.sex ? 'child-boy' : 'child-girl';
  else if (w.stage === STAGE.TEEN) f = w.sex ? 'teen-boy' : 'teen-girl';
  else if (w.ruler) f = `ruler-${sx}`;
  else if (w.prof && !w.player) f = FIG_OF[w.prof] ?? w.prof;
  else if (w.stage === STAGE.ELDER) f = `elder-${sx}`;
  else f = `unskilled-${sx}`;
  // other peoples: their own version of the figure, else their people's unskilled body (never the human one)
  const set = RACE_SET[w.race];
  if (set) {
    if (has(`${set}/${f}`)) return `${set}/${f}`;
    if (has(`${set}/unskilled-${sx}`)) return `${set}/unskilled-${sx}`;
  }
  return has(f) ? f : '';
}
