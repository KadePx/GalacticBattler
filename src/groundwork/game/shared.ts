// The shared world on a page: gets the land from its keeper, keeps it in step, and tells the page when that is over.
import { founderId } from '../../commonworld/identity';
import type { Picture } from '../gfx/render';
import type { Names } from '../names';
import { stop } from '../ui';
import type { View } from '../view';
import { Balloons } from './balloons';
import type { Commons } from './commons';
import type { More } from './early';
import { type Look, wish, wished } from './keep';
import { Link, type Over } from './link';
import type { Board } from './net';
import { Others } from './others';
import type { Say } from './say';
import type { Sound } from './sound';
import type { Stage } from './stage';
import { wire } from './wire';

const OVER: Record<Over, string> = {
  era: 'The land has been set back to an earlier day, because somebody had damaged it. Reload the page to see it as it is now.',
  old: 'There is a newer version of the game. Reload the page to go on.',
  many: 'This land is open in too many windows. Go on in one of the others, or reload the page to go on here.',
};
/** A page nobody looks at for so long gives its line back. How often the others hear where one looks. In milliseconds. */
const AWAY = 5 * 60000, LOOK = 2000;
export interface Parts { pic: Picture; view: View; stage: Stage; say: Say; names: Names; more: More; sound: Sound; calm: boolean }

export class Shared {
  readonly link: Link; board!: Board; /** Where one was when one left, if it was this land. */ kept: Look | null = null;
  private crowd!: Others; private p!: Parts; private bags!: Balloons; private fresh = 0; private odd = 0; private again = 0; private told = 0; private spot = '';
  constructor(base: string, id: string) { this.link = new Link(wire(base), id, (why) => stop(OVER[why]), (e, no) => this.crowd?.hear(e, no)); }
  get world(): Commons { return this.link.world; }
  /** Fetches the land as it is now. */
  async open(): Promise<void> {
    const small = document.querySelector('#wait small'), say = (left: number) => { if (small) small.textContent = left < 0 ? 'No answer yet, trying again' : left > 90 ? `The land is catching up: ${Math.round(left / 60)} hours to go` : 'The land is catching up'; };
    try { this.board = await this.link.begin(say); } catch (e) { stop('The shared land cannot be reached right now. Try again in a few minutes.'); throw e; } if (small) small.textContent = '';
    try { const l = JSON.parse(wish('world', 'null')) as Look | null; if (l && l.land === this.board.land) this.kept = l; } catch { /* nothing one could use */ }
    let hid = 0; const { link } = this; document.addEventListener('visibilitychange', () => { clearTimeout(hid); if (document.hidden) hid = window.setTimeout(() => link.rest(), AWAY); else link.wake(); }); addEventListener('online', () => link.wake()); addEventListener('pageshow', () => link.wake()); addEventListener('pagehide', () => link.rest());
  }
  /** Checks that the land the page draws is the one the keeper has. */
  take(more: More): void {
    const b = this.board, o = more.board; if (b.sites.length !== o.sites.length || b.places.length !== o.places.length || b.sites.some((q, i) => q.good !== o.sites[i].good || q.node !== o.sites[i].node)) { stop(OVER.old); throw new Error('The keeper has another land'); } more.board = b;
  }
  begin(p: Parts): Others { this.p = p; this.crowd = new Others(this.link, p.say, p.sound); p.say.free = () => this.crowd.free; this.bags = new Balloons(p.pic, p.view, this.link, this.crowd, p.calm); return this.crowd; }
  /** Once a frame: the land goes on to now, and what the page shows follows it. */
  step(): void {
    const { link, p } = this; link.run(); const { s } = this.world; p.stage.part = link.part; p.say.speed = 1000 / (60 * link.minute);
    if (link.fresh !== this.fresh) { if (link.odd !== this.odd) { location.reload(); return; } this.fresh = link.fresh; p.stage.lines.anew(); } this.odd = link.odd; if (link.again !== this.again) { this.again = link.again; p.stage.lines.anew(); }
    for (const n in s.names) if (p.say.names[n] !== s.names[n]) { p.say.names[n] = s.names[n]; const t = p.more.lots.towns[n]; if (t) p.names.rename(t, s.names[n]); }
    if (link.state !== 'live' || !this.crowd.me) { this.spot = ''; return; } const { x, y } = p.view.at, at = `${Math.round(x)} ${Math.round(y)}`, now = performance.now(); if (at !== this.spot && now - this.told > LOOK && p.view.still) { this.spot = at; this.told = now; link.look(x, y); }
  }
  draw(t: number, d: number): void { this.bags?.draw(t, d); }
  keep(l: Look): void { wished('world', JSON.stringify({ ...l, land: this.board.land, hour: this.world.s.hour })); }
}
/** On this PC a test land can be asked for: ?room=name~60000~10 is one called name, with a minute of 60000 milliseconds, on land 10; ?as=ada is somebody called ada. */
export async function open(Q: URLSearchParams, local: boolean): Promise<Shared> {
  const room = local ? Q.get('room') : null, as = local ? Q.get('as') : null, s = new Shared(room ? `/api/gw/~${room}/` : '/api/gw/', as ? `${as}-groundwork-test-person` : founderId()); await s.open(); return s;
}
