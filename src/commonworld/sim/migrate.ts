// Saved worlds outlive the code that made them. Each entry upgrades a save from version v to
// v + 1; load() runs them in order until the save matches SIM_V. Never edit an old step:
// add a new one and bump SIM_V in types.ts.

import { SIM_V } from './types';

type Raw = Record<string, unknown> & { v: number };

const STEPS: Record<number, (o: Raw) => void> = {
  // v2 -> v3: events can be moved out of the world; logBase is the id of the first one kept.
  2: (o) => {
    o.logBase = 0;
  },
  // v3 -> v4: founding. Civs gain banner/byName/protection; the world keeps frontier reserves.
  3: (o) => {
    for (const c of o.civs as Record<string, unknown>[]) {
      c.byName = '';
      c.banner = null;
      c.protectedUntil = -1;
    }
    o.reserves = [];
  },
  // v4 -> v5: four more Ages (Enlightenment to Modern). New techs only; saves are unchanged.
  4: () => {},
  // v5 -> v6: milestones 6 and 7. Founders get influence and edicts; omens, faiths and wonders
  // start empty; culture starts from the great works and temples already standing; every
  // settlement remembers who founded it (taken as its current people).
  5: (o) => {
    const tick = o.tick as number;
    const setts = o.setts as Record<string, unknown>[];
    const civs = o.civs as Record<string, unknown>[];
    const culture = new Map<number, number>();
    for (const s of setts) {
      s.o = s.civ;
      if ((s.died as number) >= 0) continue;
      const b = s.b as Record<string, number>;
      const civ = s.civ as number;
      culture.set(civ, (culture.get(civ) ?? 0) + b.monument * 20 + b.temple * 3);
    }
    for (const c of civs) {
      c.inf = c.founder ? 3 : 0;
      c.infT = tick;
      c.edict = '';
      c.edictUntil = -1;
      c.faith = -1;
      c.culture = culture.get(c.id as number) ?? 0;
      c.work = null;
    }
    o.omens = [];
    o.omenN = 0;
    o.faiths = [];
    o.wonders = [];
  },
  // v6 -> v7: tributaries, golden and dark ages, climate swings. Nobody starts bound, in an
  // age, or in a climate swing; town and river meanings (g) are only given to new names.
  6: (o) => {
    for (const c of o.civs as Record<string, unknown>[]) {
      c.lord = -1;
      c.lordSince = -1;
      c.era = '';
      c.eraSince = -1;
      c.eraUntil = -1;
      c.eraName = '';
    }
    o.eras = [];
    o.climates = [];
  },
  // v7 -> v8: the players' world. Older worlds keep their self-running peoples (ai).
  7: (o) => {
    o.ai = 1;
    o.price = [1, 2, 2, 5, 5, 8];
    o.offers = [];
    o.offerN = 0;
    o.pacts = [];
    o.pactN = 0;
    o.armies = [];
    o.armyN = 0;
    for (const x of o.wars as Record<string, unknown>[]) x.aims = [];
    for (const c of o.civs as Record<string, unknown>[]) {
      c.ord = { tax: 1, pri: [2, 2, 2, 2, 2], settle: 1, dir: -1, queue: [], stance: [], army: 1, bold: 0, war: 0 };
      c.sat = [1, 1, 1, 1, 1, 1];
      c.net = [0, 0, 0, 0, 0, 0];
      c.trade = [0, 0, 0, 0, 0, 0];
      c.honor = 70;
      c.court = [];
      c.courtN = 0;
    }
  },
};

export function migrate(o: Raw): Raw {
  if (o.v > SIM_V) throw new Error(`save is from a newer sim (v${o.v}, this code is v${SIM_V})`);
  while (o.v < SIM_V) {
    const fn = STEPS[o.v];
    if (!fn) throw new Error(`no migration from v${o.v}`);
    fn(o);
    o.v++;
  }
  return o;
}
