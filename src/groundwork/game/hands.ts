// Everything that changes the land goes through one pair of hands. Whoever plays alone has it done at once; in the
// shared world (others.ts) the keeper of the land is asked, and says whether it was done.
import type { Action, World } from './world';

/** What can be ordered: something new, or taking away what is there. */
export type Deed = Action | { do: 'close'; id: number } | { do: 'shrink'; i: number } | { do: 'stop'; id: number };
export interface Hands { /** Gives why it was not done, or nothing if it was. */ do(a: Deed): string | Promise<string> }

export class Alone implements Hands {
  constructor(private world: World) {}
  do(a: Deed): string {
    const { world: w } = this; if (a.do === 'close') { const q = w.s.shops.find((x) => x.id === a.id); if (q) w.close(q); return ''; } if (a.do === 'shrink') { w.shrink(a.i); return ''; } if (a.do === 'stop') { w.stop(a.id); return ''; }
    const j = w.act(a); return j || a.do === 'first' ? '' : w.quote(a).why || 'It cannot be done just now';
  }
}
