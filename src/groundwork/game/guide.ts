// The first visit: a surveyor shows how the land is built on, by letting the player do it. Every step asks for one thing
// and sees for itself when that has been done, in whatever way, so nothing goes wrong when somebody does it differently.
// What has not been explained yet stays away until its turn. It can be skipped at any time, and seen again from the
// card behind the year.
import type { Land } from '../lands';
import { stand } from '../ui-game';
import { again, hang, paper } from '../ui-paper';
import type { Place, View } from '../view';
import type { Others } from './others';
import type { Panels } from './panels';
import { type Say, up, word } from './say';
import { safe } from './sheet';
import type { Sound } from './sound';
import { pointer, type Pose, rods, surveyor } from './surveyor';
import type { World } from './world';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T, on = document.body.classList;
/** The steps in their order. plan and lay are what a sheet that lies open makes of want and road. In the shared world nobody can speed up time: there one lends somebody else a hand instead. */
const STEPS = ['hello', 'look', 'want', 'plan', 'wait', 'road', 'lay', 'time', 'free', 'help'] as const;
type Id = (typeof STEPS)[number];
interface Page { pose: Pose; title: string; text: string; /** The button to go on with, where one does not have to do anything. */ next?: string; /** What the hand points at. */ at?: string; /** Which lesson it belongs to. */ rod: number }
export interface Tour { panels: Panels; world: World; view: View; say: Say; land: Land; sound: Sound; touch: boolean; calm: boolean; /** Where the land is looked at from once the welcome is over. */ start: Place; /** Everybody else, in the shared world. */ crowd?: Others; /** Keeps how far one has come. */ note: (id: string) => void }
type Side = 'right' | 'left' | 'below' | 'above';

export class Guide {
  private id: Id = 'hello'; private busy = false; private time = 0; private slow = 0; private shown = ''; private pose = ''; /** The first job that belongs to this lesson. */ private from = 0; /** How often crews had been sent to somebody when it began. */ private lent = 0; private was: Place | null = null; private keys = false; private hello = false; /** The first time, and not a look back: only then is what has not been explained yet kept away. */ private first = false; /** How fast time ran when the step began. */ private pace = 1; /** What is to be pressed has been brought into view. */ private brought = ''; /** A plan or a card already lay open when the step began. */ private held = false; /** The welcome is on its way out. */ private leaving = false; private spot = ''; /** Whose work one is shown how to help with. */ private job = 0; private readonly el = $('#tour'); private readonly hand = $('#point');

  constructor(private p: Tour) {
    const { el } = this; el.innerHTML = '<div class="who"></div><div class="told" aria-live="polite"></div><div class="acts"></div>'; this.hand.innerHTML = `<i>${pointer()}</i>`;
    el.addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (!b) return; if (b.classList.contains('skip')) this.end(true); else this.next(); });
    paper(el, (w, h) => { if (!this.hello) { const r = el.getBoundingClientRect(); return hang(w, h, 57, r.left > 8, r.right < innerWidth - 8); } const f = el.querySelector<HTMLElement>('.who')!, t = el.querySelector<HTMLElement>('.told')!; return stand(w, h, t.offsetTop - 26, f.offsetTop + f.offsetHeight * 0.5, f.offsetLeft + 6, f.offsetLeft + f.offsetWidth - 6, 57, w > innerWidth - 60); });
    addEventListener('resize', () => { if (this.busy) again(el); }); addEventListener('pointerdown', () => { this.keys = false; }, true);
    addEventListener('keydown', (e) => { this.keys = true; if (!this.busy || !this.hello || (e.target as Element).matches?.('button, a, input')) return; if (e.key === 'Enter') { e.stopPropagation(); this.next(); } else if (e.key === 'Escape') this.end(true); }, true);
  }
  get on(): boolean { return this.busy; }
  /** Until the first thing is ordered the land waits: whoever reads slowly misses nothing. */
  get holds(): boolean { return this.busy && this.fresh && !this.p.crowd; }
  /** Nothing has been ordered here yet; in the shared world, not by whoever is at this page. */
  private get fresh(): boolean { const { crowd, world } = this.p; return crowd ? !crowd.me : world.s.next === 1; }
  /** Goes up with everything that is ordered at this page. */
  private get begun(): number { const { crowd, world } = this.p; return crowd ? crowd.count : world.s.next; }

  /** Begins, or goes on where it was. */
  begin(id: string = 'look', first = false): void {
    const i = STEPS.indexOf(id as Id), bare = this.fresh, to: Id = i < 0 || (!i && !bare) ? 'look' : id === 'plan' || (i > 2 && bare) ? 'want' : id === 'lay' ? 'road' : (id as Id); // where something has been built the welcome would not be true any more, and where nothing has been ordered it begins with the well
    this.busy = true; this.first = first; this.shown = ''; this.leaving = false; on.add('tour'); if (to === 'hello') this.p.view.jump({ ...this.p.view.home }); this.enter(to); // the welcome is said over the whole land with all its villages
  }
  private enter(id: Id): void {
    const { p } = this, k = STEPS.indexOf(id); this.id = id; this.time = 0; this.spot = ''; this.from = this.begun; this.lent = p.crowd?.sent ?? 0; this.hello = id === 'hello'; this.pace = p.panels.speed; this.held = p.panels.planning || on.contains('card'); this.brought = ''; this.el.dataset.step = id; if (this.first) p.note(id);
    on.toggle('welcome', !k); on.toggle('no-list', this.first && k < 2); on.toggle('no-clock', this.first && k < 7); on.toggle('no-bar', this.first && k < 8); this.was = null; if (id === 'road') p.panels.turn('way'); on.toggle('helping', id === 'help'); if (id === 'free' && p.crowd) p.panels.stow(); if (id === 'help') { this.job = p.crowd?.other?.id ?? 0; if (this.job) p.panels.show({ k: 'job', id: this.job }); } this.write(); this.point();
  }
  private next(): void {
    const { p, id } = this; if (this.leaving) return; p.sound.play('open'); if (id === 'free') this.end(false); else if (id !== 'hello') this.enter(id === 'look' ? 'want' : id === 'want' && p.crowd?.other ? 'help' : 'free');
    else { this.leaving = true; this.el.classList.add('gone'); p.view.go(p.start, 3.4); setTimeout(() => { if (this.leaving) { this.leaving = false; this.enter('look'); } }, p.calm ? 0 : 420); } // the welcome goes down while the view flies to the village
  }
  /** Over, or enough of it. */
  end(early: boolean): void {
    if (!this.busy || this.leaving) return; const { p, el } = this; if (this.hello) p.view.go(p.start, 2.6); this.busy = false; p.note('done'); for (const c of ['tour', 'welcome', 'no-list', 'no-clock', 'no-bar', 'helping']) on.remove(c); this.hand.classList.remove('on'); el.classList.add('gone'); p.sound.play(early ? 'open' : 'idea'); if (el.contains(document.activeElement)) $('#view').focus({ preventScroll: true });
    setTimeout(() => { if (this.busy) return; el.hidden = true; el.classList.remove('gone'); p.panels.fit(); }, p.calm ? 0 : 520); if (early) p.panels.tell('To see this again, press the year');
  }

  // ---------- what each step says ----------
  private page(): Page {
    const { p, id } = this, { panels, world, say, touch, crowd } = p, { s } = world, top = panels.top, able = crowd ? panels.able : !!top, home = say.name(top?.n ?? s.home), press = touch ? 'tap' : 'press', plan = `Here you see what it takes, how long it lasts and what it changes. The ring on the land shows where. If you agree, ${press} Build.${crowd && !crowd.me ? ' The first time you are asked for your name.' : ''}`;
    switch (id) {
      case 'hello': if (crowd) { const n = Object.values(crowd.all).filter((q) => q.done).length; return { pose: 'hello', title: `Welcome to ${p.land.name}`, text: `It is ${world.year()}. Everybody who comes here builds on this one land. It belongs to all of you, and what you build stays and carries your name.${n > 1 ? ` ${up(word(n))} people have built here so far.` : ''} I am the surveyor. Shall I show you how it is done?`, next: 'Show me how', rod: 0 }; } return { pose: 'hello', title: `Welcome to ${p.land.name}`, text: `It is ${world.year()}. This land has ${word(s.size.filter((z) => z).length)} small villages and a few old tracks. You begin in ${home}, and one day the first engine works will run here. I am the surveyor. Shall I show you how it is done?`, next: 'Show me how', rod: 0 };
      case 'look': return { pose: 'look', title: 'Have a look around', text: touch ? 'Drag the land to move it, pinch to come closer, and twist to turn.' : 'Drag the land to move it, scroll to come closer, and drag with the right button to turn.', next: 'Next', rod: 1 };
      case 'want': return panels.folded ? { pose: 'list', title: 'What people need most', text: 'It always stands here at the bottom. Tap it to see what can be done.', at: '#wants .pull', rod: 2 } : { pose: 'list', title: 'What people need most', text: top?.sort === 'water' ? `${home} has only bad water, and until that changes the village cannot grow. Choose the well.` : top && !able ? `It stands in this list, with what can be done about it. Just now ${top.offers[0] && crowd?.early(top.offers[0].act) ? 'all of that is work for people who have built more' : 'you have as many jobs open as you can have'}.` : top ? 'It stands at the top of the list, with what can be done about it. Choose something.' : `It stands in this list, with what can be done about it. Just now ${s.jobs.length ? 'everything is under way' : 'nothing is missing'}.`, at: able ? '#wants .way' : undefined, next: able ? undefined : 'Next', rod: 2 };
      case 'plan': return { pose: 'plan', title: 'First a plan', text: plan, at: '#send .do', rod: 2 };
      case 'wait': return { pose: 'open', title: 'Off they go', text: crowd ? 'Your crews are on their way. Small things take a few minutes and big ones hours, and all of it goes on while you are away.' : 'The crews are at work. Small things take only a moment, and big ones go on while you plan the next.', rod: 2 };
      case 'road': return { pose: 'rod', title: 'Now a road', text: `Carts find their own way. But on an old track half of every load is used up within 50 km, so ${home} needs a good road.`, at: panels.folded ? '#wants .pull' : top?.sort === 'way' ? '#wants .way' : undefined, rod: 3 };
      case 'lay': return panels.laying ? { pose: 'plan', title: 'Look where it runs', text: `The line on the land shows it. If there are several ways, compare them in the plan. Then ${press} Build.`, at: '#send .do', rod: 3 } : { pose: 'plan', title: 'First a plan', text: plan, at: '#send .do', rod: 3 };
      case 'time': return { pose: 'watch', title: 'This takes longer', text: `With the double arrow time runs three times as fast.${world.crews() > world.busy() ? ' Or plan the next thing now, there are crews left.' : ''}`, at: '#pace [data-v="3"]', next: 'Next', rod: 4 };
      case 'help': { const j = s.jobs.find((q) => q.id === this.job); return { pose: 'rod', title: 'Lend a hand', text: j && crowd ? `${up(crowd.name(j.by ?? 0))} has begun ${say.job(j)}. Send your crews there, and it is finished sooner.` : 'It is finished already.', at: '#card .foot .do', next: 'Next', rod: 4 }; }
      case 'free': return { pose: 'open', title: 'The rest is yours', text: `At the bottom is everything you can build. You can also ${press} whatever stands on the land. If you are not sure what comes next, look at the list.${crowd ? ' The small figure beside the year shows who else is here.' : ''}`, next: 'Start building', rod: 5 };
    }
  }
  private write(): void {
    const { el } = this, q = this.page(), html = `<h2>${safe(q.title)}</h2><p>${safe(q.text)}</p>`, key = `${this.id}${html}`; if (key === this.shown) return; const had = el.contains(document.activeElement), first = el.hidden || this.hello !== el.classList.contains('hello'); this.shown = key; el.hidden = false; el.classList.remove('gone'); el.classList.toggle('hello', this.hello);
    const who = el.querySelector('.who')!, doll = who.firstElementChild; if (!doll) { this.pose = this.hello && !this.p.calm ? 'rod' : q.pose; who.innerHTML = surveyor(this.pose as Pose); } if (!this.hello) this.stance(q.pose);
    const told = el.querySelector<HTMLElement>('.told')!; told.innerHTML = html; if (!first) { told.classList.remove('new'); void told.offsetWidth; told.classList.add('new'); }
    el.querySelector('.acts')!.innerHTML = `${q.next ? `<button class="do scrap lit">${q.next}</button>` : ''}${this.id === 'free' ? '' : '<button class="skip">Skip</button>'}${this.hello ? '' : rods(q.rod, 5)}`; again(el); if (this.keys || had) this.lead(q);
  }
  /** Whoever plays with the keys gets the focus where the hand points. */
  private lead(q: Page): void { setTimeout(() => { if (this.busy) ((q.at && this.keys && document.querySelector<HTMLElement>(q.at)) || this.el.querySelector<HTMLElement>('.do') || $('#view')).focus({ preventScroll: true }); }, 60); }
  private stance(pose: Pose): void { if (pose === this.pose) return; this.pose = pose; this.el.querySelector('.doll')?.setAttribute('data-pose', pose); }

  // ---------- once a frame ----------
  tick(dt: number): void {
    if (!this.busy) return; this.time += dt; this.slow += dt; if (this.slow < 0.12) return; this.slow = 0; const { p, id, time: t } = this, { panels, world, view, crowd } = p, { s } = world, ordered = this.begun > this.from, mine = s.jobs.some((j) => j.id >= this.from), open = panels.planning;
    if (id === 'hello') { if (t > 2.1) this.stance(t < 4.8 || p.calm ? 'hello' : 'open'); } // once everything has come up the hat is lifted, and then put on again
    else if (id === 'look') { if (view.flying || on.contains('card')) return; const a = view.at, b = this.was; if (!b) this.was = { ...a }; else if (t > 1.6 && view.still && (Math.hypot(a.x - b.x, a.y - b.y) > view.eye * 0.06 || Math.abs(a.k - b.k) > 0.03 || Math.abs(a.turn - b.turn) > 0.12)) this.enter('want'); }
    else if (id === 'want' || id === 'plan') { if (ordered) this.go('wait'); else if (crowd && crowd.sent > this.lent) this.enter('free'); /* whoever sent their crews to somebody has done something too */ else if (open !== (id === 'plan')) this.go(open ? 'plan' : 'want'); }
    else if (id === 'wait' && crowd) { if (t > 9) this.enter(crowd.other ? 'help' : panels.has('way') ? 'road' : 'free'); }
    else if (id === 'help') { if (!s.jobs.some((j) => j.id === this.job) || crowd?.all[crowd.me]?.pick === this.job) this.enter('free'); }
    else if (id === 'wait') { if (t > 3.4 && (!mine || t > 12)) { if (panels.turn('way')) this.enter('road'); else if (!s.well[s.home] && panels.turn('water')) this.enter('want'); /* something else came first, and the well is still missing */ else if (t > 7) this.enter(s.jobs.length ? 'time' : 'free'); } }
    else if (id === 'road' || id === 'lay') { if (ordered) this.enter(crowd ? 'free' : 'time'); else if (open !== (id === 'lay')) this.go(open ? 'lay' : 'road'); else if (!open && t > 3 && !panels.has('way')) this.enter('free'); }
    else if (id === 'time') { if (t > 1.8 && (ordered || (panels.speed === 3 && this.pace !== 3) || !s.jobs.length)) this.enter('free'); }
    else if (id === 'free') { if (!open && !on.contains('card')) this.held = false; else if (!this.held && t > 1) this.end(false); } // whoever begins has seen enough
    if (this.busy) { this.write(); this.point(); }
  }
  /** On to a step that belongs to the same lesson: what was ordered in it still counts. */
  private go(id: Id): void { const { from } = this; this.enter(id); this.from = from; }

  // ---------- the hand ----------
  /** Puts the hand next to what one is to press, on the side where it covers the least. What lies further down in a list is brought up first. */
  private point(): void {
    const { hand } = this, at = this.page().at, e = at ? document.querySelector<HTMLElement>(at) : null, r = e?.getBoundingClientRect(), mx = r ? r.left + r.width / 2 : 0, my = r ? r.top + r.height / 2 : 0, hit = r && r.width ? document.elementFromPoint(mx, my) : null;
    if (!e || !r || !hit || !(e.contains(hit) || hit.contains(e)) || (e as HTMLButtonElement).disabled) { hand.classList.remove('on'); this.spot = ''; if (e && r?.width && this.brought !== at && this.time > 0.7) { this.brought = at!; e.scrollIntoView({ block: 'nearest', behavior: this.p.calm ? 'auto' : 'smooth' }); } return; }
    const key = [at, r.left, r.top, r.width, r.height].map((v) => (typeof v === 'number' ? Math.round(v) : v)).join(); if (key === this.spot) return; this.spot = key; const k = innerWidth >= 2000 && innerHeight >= 1100 ? 1.3 : innerWidth < 700 || innerHeight <= 480 ? 0.86 : 1, L = 92 * k, B = 46 * k, tip = 19 * k, gap = k < 1 && r.width < 160 ? -15 : 5, px = r.width < 120 ? mx : r.right - 36, seen = 0.6;
    const box: Record<Side, [number, number, number, number]> = { right: [r.right + gap, my - tip, L, B], left: [r.left - gap - L, my - tip, L, B], below: [px - B + tip, r.bottom + gap, B, L], above: [px - tip, r.top - gap - L, B, L] }, range = document.createRange(), busy = Array.from(document.querySelectorAll('.panel:not([hidden]) :is(h2, h3, p, b, small, .cause, .cost, .strip > *, .shut), #tour :is(h2, p, button, .doll), #top h1, #pace button')).filter((q) => !e.contains(q)).flatMap((q) => { if (q.matches('button, .doll, .strip > *')) return [q.getBoundingClientRect()]; range.selectNodeContents(q); return Array.from(range.getClientRects()); }).filter((q) => q.width); // of texts only where words stand
    let best: Side = 'right', least = Infinity; for (const [i, side] of (['right', 'left', 'below', 'above'] as Side[]).entries()) { const [x, y, w, h] = box[side]; let v = i * 60 + (x < 4 - (side === 'left' ? L * (1 - seen) : 0) || y < 4 - (side === 'above' ? L * (1 - seen) : 0) || x + (side === 'right' ? L * seen : w) > innerWidth - 4 || y + (side === 'below' ? L * seen : h) > innerHeight - 4 ? 1e6 : x < 0 || y < 0 || x + w > innerWidth || y + h > innerHeight ? 260 : 0); // the sleeve may come in over the edge of the window, but not gladly
      for (const q of busy) v += Math.max(0, Math.min(x + w, q.right) - Math.max(x, q.left)) * Math.max(0, Math.min(y + h, q.bottom) - Math.max(y, q.top)); if (v < least) { least = v; best = side; } }
    const [x, y] = box[best], fresh = !hand.classList.contains('on'); if (fresh) { hand.style.transition = 'none'; } hand.dataset.side = best; hand.style.setProperty('--k', String(k)); hand.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`; if (fresh) { void hand.offsetWidth; hand.style.transition = ''; } hand.classList.add('on');
  }
}
