// Everything the player touches: the wanted list on the left, one card on the right, the plan that comes up from below,
// the figures along the lower edge, the clock, signs on the land, taps and keys. It asks the rules what is so and tells
// them what the player wants; it decides nothing itself.
import type { Picture } from '../gfx/render';
import type { Time } from '../gfx/light';
import { type Land, LANDS } from '../lands';
import { H, hypot, lerp, ss, W } from '../paper';
import type { Pt } from '../types';
import { measure, rooms, shelf } from '../ui';
import { drawn, FIGURES, figure } from '../ui-figures';
import { crew, hole, stand } from '../ui-game';
import { again, cut, hang, paper, type Sheet } from '../ui-paper';
import type { View } from '../view';
import { type Card, Cards, fills, type Go, toolOf } from './cards';
import type { Order } from './commons';
import { engine, hand, mill, sight, sign, sketch, small } from './figures';
import type { Goal } from './find';
import type { Deed } from './hands';
import { icon, TINT } from './icons';
import { Marks, type Sign, type Trace } from './marks';
import { Plan, type Tools, type Worked } from './plan';
import { amount, cityOf, list, many, noun, type Say, several, siteOf, up, word } from './say';
import { Panel, safe } from './sheet';
import type { Sound } from './sound';
import type { Offer, Sort, Want } from './think';
import type { Traffic } from './traffic';
import { G, GI, housed, IDS, opts, works, type Action, type Job } from './world';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T, on = document.body.classList;
export interface Page extends Tools { view: View; say: Say; land: Land; pic: Picture; traffic: Traffic; sound: Sound; canvas: HTMLCanvasElement; /** What the player has been told already. */ seen: Set<string>; calm: boolean; touch: boolean; again: () => void; tour: () => void; hush: () => void; setTime: (t: Time) => void }
export type Speed = 0 | 1 | 3;
const TOOLS: [id: string, figure: string, name: string, card: Card][] = [['roads', 'wagon', 'Roads', { k: 'roads' }], ['dig', 'windmill', 'Resources', { k: 'dig' }], ['mills', 'mill', 'Works', { k: 'mills' }], ['towns', 'houses', 'Villages', { k: 'towns' }], ['goods', 'crates', 'Goods', { k: 'goods' }], ['ideas', 'lamp', 'Ideas', { k: 'ideas' }]];
/** A sheet that comes up from the lower edge, on phones. Where the phone is held sideways it only takes one side. */
const low = (w: number, h: number, seed: number, right = true): Record<string, Sheet[]> => { const half = w < innerWidth - 20, line = (o: number, k: number) => cut([...(half && right ? [[-o, h + 60], [3 - o, 16 - o], [20 - o, -o]] as Pt[] : [[-60, h + 60], [-60, -o]] as Pt[]), [w * 0.5, 2 - o], ...(half && !right ? [[w - 20 + o, -o], [w - 3 + o, 16 - o], [w + o, h + 60]] as Pt[] : [[w + 60, -1 - o], [w + 60, h + 60]] as Pt[])], seed + k, { step: 100 }); return { under: [{ c: 'half', d: line(7, 0), edge: [0, -1] }, { c: 'deep', d: line(0, 3), edge: [0, -1] }] }; };
const phone = (): boolean => innerWidth < 700 || innerHeight <= 480, narrow = (): boolean => innerWidth < 1100;

export class Panels {
  speed: Speed = 1; private before: Speed = 1; private readonly marks = new Marks($('#signs'), $('#lines')); private readonly cards: Cards; private readonly wants = new Panel($('#wants')); private readonly card = new Panel($('#card')); private readonly send = new Panel($('#send')); private readonly cab = new Panel($('#ride'));
  private stack: Card[] = []; private plan: Plan | null = null; private list: Want[] = []; private open = ''; private unfolded = false; private worked = new Map<string, { at: number; edges: number; done: Worked | null }>(); private queue: Action[] = [];
  /** The view goes along with a train: from where to where, for how long already, where the train is, and how everything was before. */ private trip: { a: number; b: number; t: number; x: number; y: number; seen: boolean; blown: boolean; end?: Card; turn: number; was: number; speed: Speed; cars: number[]; free: [number, number, number, number]; /** How far the view leans over: less where trees would hide the train. */ tilt: number; looked: number; go: Pt } | null = null; private off = -9;
  /** An order is on its way to the keeper of the land, or has come back with a no. */ private sent = false; private no = '';
  private since = 9; private slow = 9; private done: { j: Job; at: number; html: string; label: string }[] = []; private news: { text: string; act?: () => void; near: number }[] = []; private near = 0; private told = 0; private clock = 0; private far = false; private grip = -1; private shown = ''; private flows = ''; private year = '';

  constructor(private p: Page) {
    this.cards = new Cards(p, p.say); this.send.box.classList.add('send'); const { canvas, view } = p;
    // the clock
    const pace = $('#pace'); pace.innerHTML = `<button class="leaf scrap" title="What the land has come to"></button>${p.crowd ? '<button class="folk"></button>' : `<div role="group" aria-label="How fast time runs">${(['stop', 'go', 'fast'] as const).map((k, i) => `<button data-v="${[0, 1, 3][i]}" aria-label="${['Stop the clock', 'Let time run', 'Let time run three times as fast'][i]}" title="${['Stop the clock (space)', 'Let time run', 'Three times as fast'][i]}">${sign(k)}</button>`).join('')}</div>`}`;
    pace.addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (!b) return; if (b.classList.contains('leaf')) this.toggle({ k: 'land' }); else if (p.crowd) this.toggle({ k: 'folk' }); else this.setSpeed(Number(b.getAttribute('data-v')) as Speed); }); this.setSpeed(1);
    // the figures along the lower edge
    const bar = $('#bar'); bar.innerHTML = `<div id="go" role="group" aria-label="What to build">${TOOLS.map(([id, f, name], i) => `<button data-tool="${id}" style="--i:${i}" title="${name} (${i + 1})">${sight(f)}<span class="scrap ${'abc'[i % 3]}">${name}</span></button>`).join('')}</div><fieldset class="crews"><legend>Crews</legend><button data-tool="crews" style="--i:6">${crew(0)}<span class="scrap"></span></button></fieldset><fieldset class="hours"><legend>Hour of the day</legend>${(['day', 'dusk', 'night'] as Time[]).map((t, i) => `<label style="--i:${7 + i}"><input type="radio" name="time" value="${t}"${t === p.pic.light.time ? ' checked' : ''}><i>${figure(t)}</i><span class="scrap">${up(t)}</span></label>`).join('')}</fieldset>`;
    bar.addEventListener('click', (e) => { const b = (e.target as Element).closest('[data-tool]'); if (!b) return; const id = b.getAttribute('data-tool')!; this.toggle(id === 'crews' ? { k: 'crews' } : TOOLS.find((t) => t[0] === id)![3]); }); bar.addEventListener('change', (e) => { const t = (e.target as HTMLInputElement).value as Time; p.setTime(t); }); document.body.dataset.time = p.pic.light.time;
    // compass
    const north = $('#north'); north.innerHTML = `<svg class="fig" viewBox="-24 -24 48 48" aria-hidden="true">${drawn(FIGURES.star)}</svg>`; north.addEventListener('click', () => view.go({ turn: 0 }));
    for (const q of [this.card, this.send]) { const b = document.createElement('button'); b.className = 'shut'; b.innerHTML = sign('shut'); b.setAttribute('aria-label', 'Close'); b.title = 'Close (Esc)'; b.addEventListener('click', () => (q === this.send ? this.drop() : this.shut())); q.el.append(b); }

    // the sheets they are on
    paper($('#top'), (w, h) => hang(w, h, 11, false, w < innerWidth - 4)); paper(bar, shelf); paper(this.wants.el, (w, h) => (phone() ? low(w, h, 71, false) : hang(w, h, 71, false, true))); paper(this.card.el, (w, h) => (phone() ? low(w, h, 83) : hang(w, h, 83, true, false))); paper(this.send.el, (w, h) => this.under(w, h)); paper(this.cab.el, (w, h) => { const f = this.cab.el.querySelector<HTMLElement>('.who'), t = this.cab.el.querySelector<HTMLElement>('.told'); return f && t ? stand(w, h, t.offsetTop - 20, f.offsetTop + 13, f.offsetLeft + 6, f.offsetLeft + (f.firstElementChild as HTMLElement).getBoundingClientRect().width - 6, 63, w > innerWidth - 60) : { under: [] }; });
    paper(north, (w, h) => { const line = (o: number) => cut([[w + 40, -30 - o], [w - 1, -9 - o], [w - 16, 1 - o], [12 - o, 4 - o], [-o, h * 0.5], [13 - o, h - 3 + o], [w - 16, h + 1 + o], [w - 1, h + 11 + o], [w + 40, h + 30 + o]], 41 + o, { r: 14, sway: 0.6 }); return { under: [{ c: 'half', d: line(5) }, { c: 'deep', d: line(0) }] }; });
    $('#north').addEventListener('transitionend', () => this.fit()); addEventListener('animationend', (e) => { if (e.target instanceof Element && e.target.matches('[data-room]')) this.fit(); }); const room = new ResizeObserver(() => this.fit()); document.querySelectorAll('[data-room]').forEach((e) => room.observe(e)); addEventListener('resize', () => { again(this.wants.el); again(this.card.el); again(this.send.el); this.fit(); this.marks.measure(); }); void document.fonts?.ready.then(() => { again(bar); this.fit(); this.marks.measure(); });

    // the land itself, and the keys
    view.tapped = (x, y) => this.tap(x, y); view.over = (x, y) => this.hover(x, y); view.used = () => { p.seen.add('move'); };
    let mouse = false; addEventListener('pointerdown', () => { mouse = true; canvas.classList.remove('ring'); }, true); addEventListener('keydown', (e) => { mouse = false; if (e.key !== 'Tab') canvas.classList.remove('ring'); this.key(e); }, true); canvas.addEventListener('focus', () => { canvas.classList.toggle('ring', !mouse); }); canvas.addEventListener('blur', () => { canvas.classList.remove('ring'); });
    addEventListener('click', (e) => { if (mouse && e.target !== canvas && !on.contains('naming') && !(e.target as Element).closest?.('a, #join')) canvas.focus({ preventScroll: true }); }); // after a click the keys belong to the land again
    $('#signs').addEventListener('pointerdown', (e) => { const g = (e.target as Element).closest('.grip'); if (!g || !this.plan) return; e.preventDefault(); this.grip = Number(g.getAttribute('data-grip')); this.held = [e.clientX, e.clientY]; });
    addEventListener('pointermove', (e) => { if (this.grip < 0 || !this.plan || (this.held && hypot(e.clientX - this.held[0], e.clientY - this.held[1]) < 5)) return; this.held = null; this.pull = [e.clientX, e.clientY]; }); addEventListener('pointerup', (e) => { const k = this.grip; this.grip = -1; this.pull = null; if (k < 0 || !this.plan) return; if (this.held) this.plan.forget(k); else if (!this.plan.steer(k, ...this.ground(e.clientX, e.clientY), true)) { this.tell('No way goes through there'); p.sound.play('no'); this.renew(); return; } p.sound.play('open'); this.renew(); }); addEventListener('pointercancel', () => { this.grip = -1; this.pull = null; });
    this.refresh(true);
  }
  /** Where a point of a way is being dragged to, and where it was taken hold of, as long as it has not moved. */
  private pull: Pt | null = null; private held: Pt | null = null; private steered = 0;

  // ---------- for the surveyor who shows how it is done ----------
  /** A plan lies open and waits for a yes. */
  get planning(): boolean { return !!this.plan; }
  /** The plan is one for a road. */
  get laying(): boolean { return this.plan?.choices[0]?.act.do === 'road'; }
  /** The wanted list is only one line, as on phones until somebody opens it. */
  get folded(): boolean { return phone() && !this.unfolded; }
  /** What stands at the top of the wanted list. */
  get top(): Want | undefined { return this.list.find((w) => w.id === this.open); }
  /** Whether one can begin something that is wanted. */
  private may(w: Want): boolean { return this.offers(w).some((o) => !this.p.crowd?.bars(o.act)); }
  get able(): boolean { const w = this.top; return !!w && this.may(w); }
  /** Whether something of a kind is wanted, and one can do something about it. */
  has(sort: Sort): boolean { return this.list.some((w) => w.sort === sort && this.may(w)); }
  /** Turns the list to it. */
  turn(sort: Sort): boolean { const w = this.list.find((q) => q.sort === sort && this.may(q)); if (!w) return false; if (this.open !== w.id) { this.open = w.id; this.slow = 9; this.refresh(); this.wants.box.scrollTop = 0; } return true; }

  // ---------- the clock ----------
  setSpeed(v: Speed): void { if (this.p.crowd) return; if (v) this.before = v; this.speed = v; document.querySelectorAll('#pace [data-v]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-v')) === v))); this.p.say.speed = (v || this.before) / 12; on.toggle('still', !v); this.since = 9; }

  // ---------- once a frame ----------
  tick(dt: number): void {
    const { p } = this, { world, view, moves } = p; this.clock += dt; this.since += dt; this.slow += dt;
    const news = world.news.splice(0), first = news.some((n) => n.t === 'train'); for (const n of news) if (n.t === 'train') this.maiden(n.a, n.b); else if (n.t === 'done') { if (!first || n.job.what !== 'road' || n.job.to !== 'rail') this.finished(n.job); } else if (n.t === 'grown' && n.n === world.s.cities[0]?.n) this.charter(); else if (n.t === 'grown') { const of = this.cards.pioneer(n.n); this.tell(of ? `${p.say.name(n.n)} is the first city in ${of}` : `${p.say.name(n.n)} is a ${p.say.size(n.n).toLowerCase()} now`, () => this.visit(n.n), of ? 1 : 0); p.sound.play(of ? 'city' : 'grown'); } else this.finale();
    if (this.trip) this.along(dt);
    if (this.pull && this.plan?.over[this.grip]) { const at = this.ground(...this.pull); this.plan.over[this.grip] = at; this.marks.move(`grip${this.grip}`, ...at); if (this.clock - this.steered > 0.12) { this.pull = null; this.steered = this.clock; this.plan.steer(this.grip, ...at); this.renew(); } }
    // one way is worked out a frame, so that nobody notices
    const a = this.queue.shift(); if (a) { const act = moves.dress(a); this.worked.set(JSON.stringify(a), { at: world.s.hour, edges: world.s.edges.length, done: act && { act, q: world.quote(act), fresh: [], old: [], bridges: moves.bridges } }); if (!this.queue.length) this.since = 9; }
    if (this.slow > (this.wants.el.matches(':hover') ? 6 : 0.6)) { this.slow = 0; // under the mouse the list holds still
      this.list = this.mine(p.mind.wants()); this.ask(); if (this.worked.size > 300) this.worked.clear(); }
    if (this.since > 0.25) { this.since = 0; this.refresh(); }
    if (!p.seen.has('move') && this.clock > 12 && !on.contains('tour') && !this.trip) { p.seen.add('move'); this.tell(p.touch ? 'Drag to move, pinch to come closer, twist to turn' : 'Drag to move, scroll to come closer, right-drag to turn'); }
    this.speak(dt); const turned = Math.abs(view.at.turn) > 0.02; if (turned !== on.contains('turned')) { on.toggle('turned', turned); this.fit(); } const star = $('#north svg'); if (star) star.style.transform = `rotate(${view.at.turn}rad)`; const far = view.eye > 120; if (far !== this.far) { this.far = far; $('#signs').classList.toggle('far', far); this.marks.measure(); } this.marks.draw(view);
  }
  /** The big project stands: whoever is here sees it at once, and in the shared world the others when they come back. */
  finale(): void { const { p } = this, q = p.world.s.shops.find((x) => x.first); p.sound.play('end'); this.stack = []; this.show({ k: 'end' }); if (q) this.look([[q.x - 3, q.y - 3], [q.x + 3, q.y + 3]], 24, true); }
  /** The land has its first city: whoever is here sees it at once, the others when they come back. Those who are in the middle of something are only told. */
  charter(): void {
    const { p } = this, [c] = p.world.s.cities, t = c && p.more.lots.towns[c.n]; if (!c) return; p.sound.play('city'); const see = () => { this.stack = []; this.show({ k: 'city' }); if (t) this.look([[t.cx - 5, t.cy - 5], [t.cx + 5, t.cy + 5]], 34, true); }; if (this.plan || this.trip || on.contains('tour')) this.tell(`${p.say.name(c.n)} is the first city of the land`, see, 2); else see();
  }
  /** Which places have become cities since that hour, besides the very first one. */
  risen(since: number): void { const { p } = this, l = p.world.s.cities.slice(1).filter((c) => c.hour > since), [c] = l; if (c) this.tell(l.length > 1 ? `${up(word(l.length))} more towns have become cities` : `${p.say.name(c.n)} has become a city`, () => (l.length > 1 ? this.show({ k: 'goal', of: 'city' }) : this.visit(c.n)), 1); }
  /** The first train of the land sets off, and whoever is here goes along with it. Those who are in the middle of something are only told. */
  private maiden(a: number, b: number): void { if (this.plan || on.contains('tour')) this.tell(`The first train of the land leaves ${this.p.say.name(a)}`, () => this.ride([a, b], { k: 'train' }), 2); else this.ride([a, b], { k: 'train' }); }
  /** The first railway is open: its card, and the whole line in sight. */
  opening(turn?: number): void { const { view } = this.p; this.show({ k: 'train' }); setTimeout(() => { const pts = this.cards.first(); if (pts.length && this.stack[this.stack.length - 1]?.k === 'train' && view.still) view.go(view.frame(pts, this.free(), 40, 0, turn), 2.4); }, 620); } // the sheets are back in their places by then

  // ---------- along with a train ----------
  /** Goes along with a train: everything else makes way until it has come, or until a hand takes hold of the land. ends: from where to where; without them any train will do. end: the card that is opened afterwards. */
  private ride(ends?: [number, number], end?: Card): void {
    const { p } = this, { view, world, traffic, more } = p, any = this.trip || (ends && p.calm) ? null : ends ?? traffic.trains.next(), it = any && traffic.trains.soon(...any, 2.4); if (this.trip) return; if (!it) { if (end) this.opening(); else this.tell('No train runs just now'); return; }
    const { a, b, wait } = it, spot = (n: number): Pt => { const h = world.b.places[n].halt, t = more.lots.towns[n]; return h ? [h.x, h.y] : t ? [t.cx, t.cy] : [world.b.places[n].x, world.b.places[n].y]; }, [x, y] = spot(a), [u, v] = spot(b), go = Math.atan2(v - y, u - x), side = [1.15, 1.95].flatMap((d) => [d, -d]).map((d) => { const t = Math.PI / 2 - go - d; return Math.atan2(Math.sin(t), Math.cos(t)); }).sort((k, l) => Math.abs(k) - Math.abs(l))[0]; // from the side and a little from the front or from behind, and as near to north as that can be
    this.stack = []; this.unfolded = false; this.trip = { a, b, t: 0, x, y, seen: false, blown: wait < -2, end, turn: side, was: view.at.turn, speed: this.speed, cars: [], free: [0, 0, innerWidth, innerHeight], tilt: 0.2, looked: -9, go: [0, 0] }; if (this.speed !== 1) this.setSpeed(1); on.add('riding'); this.refresh(true); this.caption(); this.cab.show(true); again(this.cab.el); this.fit(); view.go(this.seat()!, wait < 0 ? 1.4 : 2.3); view.ride(() => this.seat());
  }
  /** Where the view has to be to have the train in the middle of what is free. */
  private seat(): ReturnType<View['frame']> | null {
    const r = this.trip; if (!r) return null; if (r.t - r.looked > 0.15) { r.looked = r.t; r.tilt = lerp(0.2, -0.46, ss(1, 11, this.p.stage.trees(r.x + r.go[0] * 0.7, r.y + r.go[1] * 0.7, [Math.sin(r.turn), Math.cos(r.turn)], 6.5, 3.2))); }
    return this.p.view.frame([[r.x, r.y]], r.free, 23, r.tilt, r.turn);
  }
  private caption(): void {
    const r = this.trip!, { say } = this.p, [a, b] = [say.name(r.a), say.name(r.b)], l = [...new Set(r.cars.filter((g) => g >= 0))].map((g) => noun(IDS[g])), load = !r.cars.length ? '' : l.length ? `It carries ${list(l)}.` : r.cars[0] === -2 ? 'It carries whoever wants to see the world.' : 'Its wagons are empty on the way back.';
    this.cab.write(() => `<div class="who">${sketch('railways')}</div><div class="told"><h2>${r.end ? 'The first train' : `${safe(a)} to ${safe(b)}`}</h2><p>${r.end ? `From ${safe(a)} to ${safe(b)}. ` : ''}${load}</p></div><button class="do scrap"${this.cab.on(() => this.alight(false))}>Get off</button>`);
  }
  private along(dt: number): void {
    const r = this.trip!, { view, traffic, sound } = this.p, q = traffic.trains.at.find((e) => e.a === r.a && e.b === r.b); r.t += dt;
    if (q) { if (r.seen && dt > 0) r.go = [(q.x - r.x) / dt, (q.y - r.y) / dt]; r.x = q.x; r.y = q.y; if (!r.seen) { r.seen = true; r.cars = q.cars; this.caption(); } if (!r.blown && q.now > 1.9) { r.blown = true; sound.play('train'); } }
    if (!view.riding) this.alight(true); else if (r.seen ? !q || q.left < 1.4 : r.t > 25) this.alight(false); else if (r.t > 90) this.alight(false);
  }
  /** It has come, or one has seen enough. hands: somebody moves the view already, so it stays where it is. */
  private alight(hands: boolean): void {
    const r = this.trip, { view } = this.p; if (!r) return; this.trip = null; this.off = this.clock; view.ride(null); on.remove('riding'); this.cab.show(false); if (r.speed !== this.speed && this.speed) this.setSpeed(r.speed); if (!r.end) { if (!hands) view.go({ turn: r.was }, 1.2); this.refresh(true); } else if (hands) this.show(r.end); else this.opening(r.was); this.fit();
  }

  /** Signs on the land, for the names to keep clear of. */
  get boxes(): number[][] { return this.marks.boxes; }

  /** Writes every open sheet anew where something has changed. */
  private refresh(all = false): void {
    const { p } = this, { world } = p, { s } = world, y = String(world.year()); if (y !== this.year) { this.year = y; $('#pace .leaf').textContent = y; } p.crowd?.status($('#pace .folk'));
    while (this.stack.length && !this.cards.alive(this.stack[this.stack.length - 1])) this.stack.pop(); const c = this.stack[this.stack.length - 1]; this.card.show(!!c && !this.plan); if (c && !this.plan && this.card.write(() => this.cards.write(c, this.go(this.card))) && all) this.card.box.scrollTop = 0; on.toggle('card', !!c && !this.plan);
    if (this.plan) { this.plan.look(); if (this.send.write(() => this.sheet())) { again(this.send.el); this.draw(); } } this.send.show(!!this.plan); on.toggle('plan', !!this.plan);
    this.wants.write(() => this.wanted()); on.toggle('unfolded', this.unfolded); const free = this.spare, tool = this.plan ? '' : this.stack.map(toolOf).filter(Boolean).pop() ?? '', text = free ? `${free} free` : 'All busy', b = $('#bar .crews .scrap'); if (b.textContent !== text) b.textContent = text;
    document.querySelectorAll('#bar [data-tool]').forEach((e) => { if (e.getAttribute('data-tool') === tool) e.setAttribute('aria-current', 'true'); else e.removeAttribute('aria-current'); });
    this.signs(); this.flow(c); if (all) this.fit(); if (s.done && !p.seen.has('end')) p.seen.add('end');
  }
  private go(q: Panel): Go { const { p } = this; return { on: (f) => q.on(() => { f(); p.sound.play('open'); this.refresh(); }), card: (c) => this.show(c), swap: (c) => { this.stack.pop(); this.show(c); }, plan: (l, gain, ends) => this.think(l, gain, ends), look: (pts, near) => this.look(pts, near, true), shut: () => this.shut(), ride: () => this.ride(), night: () => { $<HTMLInputElement>('#bar [value=night]').checked = true; p.setTime('night'); this.stack = []; this.refresh(true); }, order: (a) => this.order(a), again: p.again, tour: () => { this.stack = []; p.tour(); }, loud: p.sound.on, hush: p.hush, lands: p.crowd ? [] : LANDS.filter((l) => l !== p.land).map((l) => ({ n: l.n, name: l.name })), land: p.land.name }; }

  // ---------- the wanted list ----------
  /** In the shared world new people start with small things: what is too big for them yet comes last on their list, and gives way where there is something smaller. Whoever has no name here yet sees first what they can build themselves and still see finished. */
  private mine(l: Want[]): Want[] { const { crowd: c, say } = this.p; if (!c) return l; const fit = (o: Offer) => !c.early(o.act), rank = (w: Want): number => { const o = w.offers[0]; return o && !fit(o) ? 3 : c.me || !o ? 1 : w.sort === 'first' ? 2 : say.eta(o.q) <= 0.5 ? 0 : 1; }; for (const w of l) if (w.offers.some(fit)) w.offers = w.offers.filter(fit); return l.map((w) => ({ w, r: rank(w) })).sort((a, b) => a.r - b.r).map((x) => x.w); }
  /** Makes sure that every way out that is shown can really be walked. */
  private ask(): void { const { s } = this.p.world; for (const w of this.list.filter((q) => q.offers.length).slice(0, 7)) for (const o of w.offers.slice(0, w.id === this.open ? 3 : 1)) { if (o.act.do === 'first') continue; const k = JSON.stringify(o.act), had = this.worked.get(k); if (had && s.hour - had.at < (this.p.crowd ? 0.1 : 2.5) && had.edges === s.edges.length) continue; if (!this.queue.some((a) => JSON.stringify(a) === k)) this.queue.push(o.act); } }
  private offers(w: Want): Offer[] { return w.offers.flatMap((o) => { const h = this.worked.get(JSON.stringify(o.act)); if (!h) return [o]; return h.done && !h.done.q.why ? [{ ...o, q: h.done.q }] : []; }); }
  private picture(w: Want): string { return w.sort === 'water' ? small('well') : w.sort === 'way' || w.sort === 'worn' || w.sort === 'full' ? small('road') : w.sort === 'store' ? small('store') : w.sort === 'harbour' ? small(this.p.world.s.port[w.n] > 1 ? 'cranes' : 'harbour') : w.sort === 'idea' ? sketch(w.id.slice(5)) : w.sort === 'big' ? engine() : w.sort === 'rail' ? small('rail') : w.sort === 'city' ? small(cityOf(w)) : icon(w.good || 'planks'); }
  private act(a: Action): string { return a.do === 'site' ? icon(this.p.world.b.sites[a.i].good) : a.do === 'works' ? mill(a.w) : a.do === 'steam' ? mill(this.p.world.s.shops.find((q) => q.id === a.id)?.w ?? 'sawmill', true) : a.do === 'road' && a.to === 'rail' ? small('rail') : a.do === 'found' ? small('village') : a.do === 'invent' ? sketch(a.id) : a.do === 'big' ? engine() : a.do === 'first' ? icon('planks') : small(a.do === 'water' && a.hill ? 'hill' : a.do); }
  private wanted(): string {
    const { p, list: all } = this, { say, world } = p, { on: hit } = this.wants, can = all.map((w) => ({ w, l: this.offers(w) })).filter((x) => x.l.length), now = can.find((x) => x.w.id === this.open) ?? can[0], rest = can.filter((x) => x !== now).slice(0, innerHeight > 1000 ? 5 : 4 - Math.max(1, now?.l.length ?? 1)), jobs = world.queue(); this.open = now?.w.id ?? '';
    const turn = hit(() => { this.unfolded = !this.unfolded; if (this.unfolded) this.shut(); this.refresh(true); }), title = now ? say.title(now.w) : jobs.length ? 'Everything is under way' : 'Nothing is missing', plea = p.crowd?.plea(), pull = `<button class="pull${plea ? ' asks' : ''}"${turn} aria-expanded="${this.unfolded}">${plea ? hand(true) : now ? hole(this.picture(now.w)) : crew(0)}<span><small>${plea ? plea.who : 'Wanted'}</small><b>${plea ? plea.what : safe(title)}</b></span>${sign('open')}</button>`;
    const r = this.cards.ready(), big = jobs.find((j) => j.what === 'big'), goal = world.s.done ? this.next(now?.w) : now?.w.sort === 'big' ? '' : `<h3>What it all leads to</h3><ul class="rows goal"><li>${fills('goal', engine, (r.goods + r.keys) / (r.all + r.ideas))}<button class="to"${hit(() => { this.show(big ? { k: 'job', id: big.id } : { k: 'goal' }); p.sound.play('open'); })}><b>The first engine works</b><small>${big ? say.state(big) : `${r.goods} of ${r.all} goods made, ${r.keys} of ${r.ideas} ideas known`}</small></button></li></ul>`;
    if (!now) return `${pull}${this.asked()}<h2>Wanted</h2><p class="short">${title}</p><p>${jobs.length ? 'Nothing more can be done about what is missing until some of this is finished.' : 'Look at the goods, or found a new village.'}</p>${this.jobs(jobs.slice(0, 6))}${!p.crowd && this.speed === 1 && jobs.length ? `<div class="acts"><button class="do scrap"${hit(() => this.setSpeed(3))}>Let time run faster</button></div>` : ''}${goal}`;
    const { w, l } = now, coming = w.coming.map((id) => world.s.jobs.find((j) => j.id === id)).filter((j): j is Job => !!j);
    return `${pull}${this.asked()}<h2>Wanted</h2><p class="short">${safe(say.title(w))}</p>${this.cause(w)}<p>${safe(say.because(w))}</p><div class="ways">${l.map((o, i) => `<button class="way scrap ${'abc'[i % 3]}"${hit(() => this.take(o))}>${this.act(o.act)}<div>${((t) => `<span${t.length > 15 ? ' class="two"' : ''}><b>${safe(say.what(o.act, w.n))}</b><i>${t}</i></span>`)(o.act.do === 'first' ? 'At once' : say.long(o.q))}<small>${safe(p.crowd?.early(o.act) || (p.crowd && o.act.do === 'first' ? 'Your crews go there, and everything else waits a little.' : say.gives(o.act, o.q, o.gain, l.length > 1)))}</small></div></button>`).join('')}</div>${coming.length ? `<h3>Already on its way</h3>${this.jobs(coming.slice(0, 2))}` : ''}`
      + `${rest.length ? `<h3>Also wanted</h3><ul class="rows">${rest.map((x) => { const [a, b] = say.brief(x.w, x.l[0]); return `<li>${x.w.sort === 'good' || x.w.sort === 'idea' || x.w.sort === 'city' ? hole(this.picture(x.w)) : this.picture(x.w)}<button class="to"${hit(() => { this.open = x.w.id; this.slow = 9; p.sound.play('open'); this.refresh(); this.wants.box.scrollTop = 0; })}><b>${safe(a)}</b><small>${p.crowd?.early(x.l[0].act) ? 'For people who have built more' : safe(b)}</small></button></li>`; }).join('')}</ul>` : ''}${goal}`;
  }
  /** What the second age leads to, as the last row of the list: the first train, a city in every climate, trains for everybody, and then cities everywhere. */
  private next(top?: Want): string {
    const { world: w } = this.p, { s } = w; if (top?.id === 'rail') return ''; const all = s.train ? this.p.mind.stops() : [], at = all.filter((v) => w.line(v).length > 1).length; if (s.train && (this.cards.climates() < 4 || at === all.length)) { const q = this.cards.cityward(); return `<h3>What it all leads to</h3><ul class="rows goal"><li>${q.pic}<button class="to"${this.wants.on(() => { this.show({ k: 'goal', of: 'city' }); this.p.sound.play('open'); })}><b>${q.name}</b><small>${q.text}</small></button></li></ul>`; } const l = s.train ? [] : this.cards.steps(), n = l.filter((x) => x.ok).length;
    return `<h3>What it all leads to</h3><ul class="rows goal"><li>${s.train ? fills('railway', () => sketch('railways'), at / Math.max(1, all.length)) : fills('first train', () => sketch('railways'), n / l.length)}<button class="to"${this.wants.on(() => { this.show({ k: 'goal' }); this.p.sound.play('open'); })}><b>${s.train ? 'Trains for everybody' : 'The first railway'}</b><small>${s.train ? `They stop at ${at} of ${all.length} places` : `${n} of ${l.length} steps done`}</small></button></li></ul>`;
  }
  /** What others would like to take away, and what one has asked for oneself. */
  private asked(): string { return this.p.crowd?.asks((o) => this.wants.on(() => this.order(o)), (a) => this.wants.on(() => { this.show(a.do === 'close' ? { k: 'shop', id: a.id } : a.do === 'shrink' ? { k: 'site', i: a.i } : { k: 'job', id: a.id }); this.p.sound.play('open'); })) ?? ''; }
  private jobs(l: Job[]): string { const { say } = this.p; return `<ul class="rows">${l.map((j) => `<li>${this.cards.sketch(j)}<button class="to"${this.wants.on(() => { this.show({ k: 'job', id: j.id }); })}><b>${safe(say.called(j))}</b><small>${say.state(j)}</small></button></li>`).join('')}</ul>`; }
  /** What is missing, followed back to its cause, as a row of pictures. What is not there is a hole in the sheet. */
  private cause(w: Want): string {
    if (w.sort === 'city') { const l = this.cards.civics(w.n), says = (ok: boolean) => list(l.filter((c) => c.ok === ok).map((c) => c.name.toLowerCase())); return `<div class="cause four" role="img" aria-label="${safe(`Missing: ${says(false)}${l.some((c) => c.ok) ? `. There already: ${says(true)}` : ''}`)}">${l.map((c) => `<span>${c.ok ? small(c.pic) : hole(small(c.pic))}${c.short}</span>`).join('')}</div>`; }
    const { say } = this.p, cell = (pic: string, text: string) => `<span>${pic}${safe(text)}</span>`, rib = (tint: string) => `<i style="--tint:${tint}"></i>`, first = cell(Cards.town(), say.name(w.n)); let l = [first];
    if (w.sort === 'good') for (const c of w.chain.slice(0, 3)) { const pic = c.w ? mill(c.w) : icon(c.good); l.push(rib(TINT[c.good] ?? '#9ff0da'), cell(c.state === 'none' ? hole(pic) : pic, c.w ? works(c.w).name : up(siteOf(c.good)))); }
    else if (w.sort === 'rail') { const a = w.offers[0]?.act, q = a?.do === 'road' ? a.steps[0] : undefined, [x, y] = q && 'a' in q && 'v' in q.a && 'v' in q.b ? [q.a.v, q.b.v] : [-1, -1]; l = x < 0 ? [] : [cell(Cards.town(), say.name(x)), rib('#8fb7c9'), cell(hole(small('rail')), 'Railway'), rib('#8fb7c9'), cell(Cards.town(), say.name(y))]; }
    else if (w.sort === 'worn' || w.sort === 'full' || w.sort === 'first' || w.sort === 'engine') l = []; else l.push(rib(w.sort === 'water' ? '#4cc6ca' : '#e9c07d'), cell(hole(this.picture(w)), { water: 'Clean water', way: 'Road', store: 'Storehouse', harbour: this.p.world.s.port[w.n] > 1 ? 'Steam cranes' : 'Harbour', idea: 'Idea', big: 'Engine works' }[w.sort as 'water'] ?? ''));
    return l.length ? `<div class="cause n${(l.length + 1) / 2}" aria-hidden="true">${l.join('')}</div>` : '';
  }
  private take(o: Offer): void { if (o.act.do === 'first') this.order(o.act, 'build'); else this.think([o.act], o.gain); }
  /** Something that needs no plan: it is done, or one hears why not. */
  private order(a: Deed | Order, sound?: 'build'): void { const { p } = this, end = (no: string) => { if (no) this.tell(no); if (no || sound) p.sound.play(no ? 'no' : sound!); this.slow = 9; this.refresh(); }, r = p.crowd ? p.crowd.do(a) : p.hands.do(a as Deed); if (typeof r === 'string') end(r); else void r.then(end); }

  // ---------- the plan ----------
  /** Somebody wants to do something: it is shown on the land with all it takes, and waits for a yes. */
  private think(acts: Action[], gain?: Offer['gain'], ends?: [Goal, Goal]): void {
    const { p } = this; this.no = ''; this.plan = new Plan(p, acts, gain, ends); this.unfolded = false; p.sound.play('open'); this.refresh(true); if (narrow()) on.add('plan'); const pts = this.plan.places(); if (pts.length) this.look(pts, 30, false, !!ends || acts[0].do === 'road'); }
  private renew(): void { this.no = ''; this.draw(); this.refresh(); }
  private drop(): void { this.plan = null; this.marks.trace('plan', []); this.p.sound.play('open'); this.refresh(true); }
  /** The plan is good: it is done. */
  build(): boolean {
    const { p, plan } = this, d = plan?.done; if (!plan || !d || this.sent) return false; let a = d.act;
    const not = (no: string): false => { if (this.plan === plan) { if (p.crowd) { plan.renew(); this.draw(); this.no = no; } else { d.q = p.world.quote(a); if (!d.q.why) this.no = no; } } p.sound.play('no'); this.refresh(); return false; };
    const done = (): true => { if (this.plan === plan) { this.plan = null; this.marks.trace('plan', []); while (toolOf(this.stack[this.stack.length - 1])) this.stack.pop(); } p.sound.play('build'); this.worked.clear(); this.slow = 9; this.refresh(true); return true; };
    if (a.do === 'found') { const name = p.say.christen(a.n, a.good); if (p.crowd) a = { ...a, name }; } const bars = d.q.why || p.crowd?.bars(a); if (bars) return not(bars); const r = p.hands.do(a); if (typeof r === 'string') return r ? not(r) : done();
    this.sent = true; this.refresh(); void r.then((no) => { this.sent = false; if (no) not(no); else done(); }); return false;
  }
  /** Draws the plan on the land. */
  private draw(): void { this.marks.trace('plan', this.plan?.shape() ?? []); this.signs(); }
  private label(i: number): [pic: string, name: string, note: string] {
    const { p } = this, c = this.plan!.choices[i], a = c.act, d = c.done, { b } = p.world; if (c.mode) { const n = { cheap: ['Least work', crew(0)], quick: ['Quickest trip', sight('wagon')], flat: ['Fewest hills', figure('mountain')] }[c.mode], st = d?.q.parts.stone, pl = d?.q.parts.planks, ra = d?.q.parts.rails; return [n[1], n[0], d ? `${Math.round(d.q.km ?? 0)} km${ra ? `, ${ra} rails` : st ? `, ${st} stone` : pl ? `, ${pl} planks` : ''}` : 'No way through']; }
    if (a.do === 'site') { const q = b.sites[a.i], v = Math.round(p.world.rate(a.i) * p.world.boost(q.good) * 10); return [icon(q.good, 'fig'), p.say.name(q.node), `${v} a year${q.far > 1.5 && !p.world.s.level[a.i] ? `, ${Math.round(q.far)} km` : ''}`]; }
    if (a.do === 'found') return [a.good ? icon(a.good, 'fig') : sight('houses'), a.good && this.plan!.choices.every((x) => x.act.do === 'found' && x.act.n === a.n) ? up(siteOf(a.good)) : 'New village', d?.q.km ? `${Math.round(d.q.km)} km of track` : 'By boat'];
    if (a.do === 'works') { const m = works(a.w), k = Object.keys(m.in).map((x) => [x, p.world.reach[a.n * G + GI[p.world.best(a.n, x) || opts(x)[0]]]] as const).sort((x, y) => x[1] - y[1])[0], v = Math.round(k[1] * 10); return [sight('houses'), p.say.name(a.n), v ? `${v} of 10 ${noun(k[0]).replace(' or timber', '')} arrive` : `No ${noun(k[0])} yet`]; }
    if (a.do === 'water') return a.hill ? [small('hill', 'fig'), 'From the hills', `${Math.round(d?.q.km ?? 0)} km, no coal`] : [small('water', 'fig'), 'Steam pumps', 'They burn coal'];
    return [sight('houses'), 'n' in a ? p.say.name(a.n!) : '', ''];
  }
  private sheet(): string {
    const { p } = this, { say, world } = p, plan = this.plan!, d = plan.done, { on: hit } = this.send, a = d?.act ?? plan.now.act, strip = plan.choices.length > 1 ? `<div class="strip" role="group" aria-label="${plan.ends ? 'Which way' : 'Where'}">${plan.choices.map((c, i) => { const [pic, name, note] = this.label(i); return `<button aria-pressed="${i === plan.i}"${hit(() => { plan.i = i; p.sound.play('open'); this.renew(); if (!plan.ends) this.look(plan.places(), 30); })}>${pic}<span class="scrap">${safe(name)}</span><small>${safe(note)}</small></button>`; }).join('')}</div>` : this.gang(d);
    const kind = plan.ends ? `<div class="choose" role="group" aria-label="What to lay">${plan.kinds.map((k) => `<button class="scrap" aria-pressed="${plan.to === k}"${hit(() => { plan.turn(k); p.sound.play('open'); this.renew(); })}>${{ track: 'Only a track', road: 'A road', rail: 'A railway' }[k]}</button>`).join('')}</div>` : '';
    if (!d) return `<div class="job"><h2>${plan.ends ? 'No way through' : 'No room for it'}</h2><p>${plan.ends ? `Water or mountains are in between. Try another end${plan.over.length ? ', or take a point away that it has to go through' : ''}.` : plan.moves ? `Every street of ${safe(say.name((plan.now.act as { n: number }).n))} is taken. Where works close there is room again.` : 'The land has no place for it here.'}</p>${kind}</div>${strip}<div class="time"><b>Not here</b><button class="do scrap" disabled>Build</button></div>`;
    const { q } = d, bars = q.why || p.crowd?.bars(a) || '', cost = Object.entries(q.parts), shuts = plan.closes(), way = plan.ends || a.do === 'found' || (a.do === 'site' && d.fresh.length), hint = plan.ends ? (plan.over.length ? 'Drag a point to move it, tap it to take it away.' : 'Tap the land to send it through there.') : plan.moves ? 'Tap a street to put it there.' : '';
    return `<div class="job"><h2>${safe(say.what(a))}</h2>${kind}${cost.length ? `<p>It takes ${list(cost.map(([k, v]) => `<span class="cost">${icon(world.best(q.n, k) || opts(k)[0])}${amount(v, k)}</span>`))}. ${safe(say.brings(q))}</p>` : bars ? '' : '<p>It takes nothing but work.</p>'}${bars || this.no ? `<p class="no">${safe(bars || this.no)}.</p>` : `<p>${safe(say.gives(a, q, plan.gain))}</p>`}${shuts.length ? `<p class="no">To free hands, ${safe(list(shuts.map((k) => (k.startsWith('site:') ? `a ${siteOf(k.slice(5))}`.replace('a fishing', 'fishing').replace('a salt pans', 'salt pans') : `the ${k}`))))} at ${safe(say.name(q.n))} will close. ${shuts.length > 1 ? 'They have' : 'It has'} had next to nothing to do.</p>` : ''}${d.bridges && way ? `<p class="soft">With ${d.bridges === 1 ? 'a bridge' : `${word(d.bridges)} bridges`}.</p>` : ''}</div>${strip}<div class="time"><b>${bars ? 'Not now' : say.long(q)}</b><small>${bars ? hint : `${this.who(d)}${hint ? ` ${hint}` : ''}`}</small><button class="do scrap lit"${bars || this.sent ? ' disabled' : hit(() => this.build())}>${this.sent ? 'One moment' : a.do === 'invent' ? 'Work it out' : 'Build'}</button></div>`;
  }
  /** Crews that would go to something new at once. */
  private get spare(): number { return Math.max(0, this.p.say.free()); }
  /** Who would go. */
  private who(d: Worked): string { const g = Math.min(this.spare, d.q.most); return this.p.say.none(d.q).length ? 'It begins with what is there.' : g > 0 ? `${up(word(g))} ${g === 1 ? 'crew goes' : 'crews go'} at once.` : 'It begins when a crew is free.'; }
  private gang(d: Worked | null): string { const { world } = this.p, all = Math.min(3, world.crews()), n = Math.min(this.spare, d?.q.most ?? 1); return `<div class="strip gang">${Array.from({ length: all }, (_, i) => `<span class="${i < n ? 'goes' : 'rest'}">${crew(i)}</span>`).join('')}</div>`; }
  /** The sheet of a plan: the figures stand between two layers of it. */
  private under(w: number, h: number): Record<string, Sheet[]> { if (!this.plan) return { under: [] }; const s = this.send.box.querySelector('.strip'); if (!s || phone()) return low(w, h, 91); const o = this.send.el.getBoundingClientRect(), r = s.getBoundingClientRect(), c = s.querySelector('.scrap')?.getBoundingClientRect(), f = s.querySelector('.fig')!.getBoundingClientRect(), front = (c ? c.top : r.top + f.height + 2) - o.top - 7; return stand(w, h, front, r.top - o.top - 8, r.left - o.left + 8, r.right - o.left - 8, 91, w > innerWidth - 60); }

  // ---------- cards ----------
  /** Opens a card on top of the one that is there. */
  show(c: Card): void { const was = this.stack[this.stack.length - 1]; if (was && JSON.stringify(was) === JSON.stringify(c)) return; if (this.plan) this.drop(); this.cards.sure = ''; this.stack.push(c); if (this.stack.length > 12) this.stack.shift(); this.unfolded = false; this.refresh(true); this.card.box.scrollTop = 0; const p = this.where(c); if (p) this.look([p], 60); else this.gather(c); }
  /** Signs of a list that stands open: if hardly any are in sight, the view goes where the first of them are. */
  private gather(c: Card): void {
    const { view } = this.p, l = this.cards.pins(c, this.go(this.card)).map((q): Pt => [q.x, q.y]); if (!l.length) return; const [x0, y0, x1, y1] = this.free(), see = ([x, y]: Pt) => { const z = this.marks.at(view, x, y); return !!z && z[0] > x0 + 30 && z[0] < x1 - 30 && z[1] > y0 + 40 && z[1] < y1 - 24; }; const roads = c.k === 'roads'; if (l.filter(see).length >= Math.min(roads ? 5 : 3, l.length)) return;
    if (roads) { const [mx, my] = c.a ? l[0] : this.ground((x0 + x1) / 2, (y0 + y1) / 2); l.sort((a, b) => hypot(a[0] - mx, a[1] - my) - hypot(b[0] - mx, b[1] - my)); } this.look(l.slice(0, roads ? 6 : 4), 60);
  }
  /** Puts all cards away. */
  stow(): void { if (!this.plan && this.stack.length) { this.stack = []; this.refresh(true); } }
  toggle(c: Card): void { if (!this.plan && this.stack[this.stack.length - 1]?.k === c.k) { this.stack = []; this.refresh(true); } else { if (this.plan) this.drop(); this.stack = []; this.show(c); this.p.sound.play('open'); } }
  /** Back to the card before, or none. */
  private shut(): void { this.cards.sure = ''; if (this.stack.length) this.stack.pop(); this.refresh(true); }
  private visit(n: number): void { this.stack = []; this.show({ k: 'town', n }); const t = this.p.more.lots.towns[n]; if (t) this.look([[t.cx, t.cy]], 55, true); }
  /** The point of the land a card is about. */
  private where(c: Card): Pt | null { const { more, world, moves } = this.p, town = (n: number): Pt | null => { const t = more.lots.towns[n]; return t ? [t.cx, t.cy] : null; }; if (c.k === 'town') return town(c.n); if (c.k === 'shop') { const q = world.s.shops.find((x) => x.id === c.id); return q ? [q.x, q.y] : null; } if (c.k === 'site') { const q = more.lots.plots[c.i]; return [q.x, q.y]; } if (c.k === 'job') { const j = world.s.jobs.find((x) => x.id === c.id); return j ? this.cards.spot(j) : null; } if (c.k === 'way') { const e = world.s.edges[c.e], l = moves.piece(e.line, e.s0, e.s1); return l[l.length >> 1] ?? null; } return null; }

  // ---------- what lies over the land ----------
  private finished(j: Job): void {
    const { p } = this, { say, world } = p, [name, at] = say.head(j), big = j.what === 'big', me = p.crowd?.me ?? 0, near = !!me && (j.by === me || !!j.team?.some((t) => t[0] === me)); if (big) return; const text = j.what === 'found' ? `${name} has been founded` : j.what === 'invent' ? `${j.name} ${j.w === 'railways' ? 'are' : 'is'} known now` : `${up(say.job(j))} ${(j.what === 'works' && several(j.w)) || j.what === 'cranes' || j.what === 'sewers' ? 'are' : j.what === 'site' && many(world.b.sites[j.i].good) ? 'is' : j.what === 'site' && ['fish', 'salt'].includes(world.b.sites[j.i].good) ? 'are' : 'is'} ready`;
    this.done.push({ j, at: this.clock, label: text, html: `<span class="scrap lit">${this.cards.sketch(j)}<span><b>${safe(name)}</b><small>${j.what === 'found' ? 'founded' : 'finished'} in ${world.year()}</small></span></span>` }); if (this.done.length > 6) this.done.shift(); this.tell(p.crowd && j.by && j.by !== p.crowd.me ? `${text}, begun by ${p.crowd.name(j.by)}` : text, () => { const c: Card | null = j.what === 'found' ? { k: 'town', n: j.i } : j.what === 'works' ? { k: 'shop', id: j.id } : j.what === 'steam' ? { k: 'shop', id: j.i } : j.what === 'site' || j.what === 'pump' ? { k: 'site', i: j.i } : j.what === 'invent' ? { k: 'ideas' } : j.what === 'road' ? null : { k: 'town', n: j.n }; if (c && this.cards.alive(c)) this.show(c); this.look([this.cards.spot(j)], 45, true); }, near ? 1 : 0); if (j.w === 'sodainv') this.tell('Towns ask for soap and paper from now on, and the warm south for light cloth', () => this.show({ k: 'goods' })); if (near || !p.crowd || !j.by) p.sound.play(j.what === 'invent' ? 'idea' : 'done'); this.slow = 9; void at;
  }
  private signs(): void {
    const { p, plan } = this, { say, world, more } = p, l: Sign[] = [], top = this.stack[this.stack.length - 1], pins = plan ? [] : this.cards.pins(top, this.go(this.card)), calm = !!plan || pins.length > 0; this.done = this.done.filter((d) => this.clock - d.at < 9);
    // While one chooses a place, the signs of the building sites lie down: they would hang over it and catch the tap.
    if (!calm) for (const j of world.s.jobs) { const [x, y] = this.cards.spot(j), [name] = say.head(j), go = j.crews > 0 || say.fresh(j); l.push({ id: `job${j.id}`, x, y, rank: (go ? 50 : 40) + (j.first ? 5 : 0) + (j.what === 'big' ? 8 : 0), cls: go ? 'job' : 'job waits', html: `<span class="scrap b">${this.cards.sketch(j)}<span><b>${safe(name)}</b><small>${say.state(j)}</small></span></span>`, label: `${up(say.job(j))}: ${say.state(j)}`, act: () => this.show({ k: 'job', id: j.id }) }); }
    for (const d of this.done) { const [x, y] = this.cards.spot(d.j); l.push({ id: `done${d.j.id}`, x, y, rank: calm ? 20 : 90, cls: 'ready', html: d.html }); }
    l.push(...pins); if (p.crowd && !calm) l.push(...p.crowd.signs()); plan?.over.forEach(([x, y], i) => l.push({ id: `grip${i}`, x, y, rank: 200, cls: 'grip', html: '<span></span>', label: 'A point the road goes through', act: () => undefined }));
    if (plan?.ends) for (const [i, e] of plan.ends.entries()) { const q = plan.spot(e); if (q) l.push({ id: `tip${i}`, x: q[0], y: q[1], rank: 150, cls: 'tip', html: `<span class="scrap lit"><b>${safe('place' in e ? say.name(e.place) : 'site' in e ? up(siteOf(world.b.sites[e.site].good)) : '')}</b></span>` }); }
    this.marks.signs(l); document.querySelectorAll('#signs .grip').forEach((e, i) => e.setAttribute('data-grip', String(i))); void more;
  }
  /** The ways a good is on right now, while its card is open; or the stretch of road a card is about. */
  private flow(c: Card | undefined): void {
    const { world, moves, traffic } = this.p, key = !c || this.plan ? '' : c.k === 'good' ? `${c.g} ${[...new Set(world.s.loads.filter((q) => q.g === GI[c.g]).flatMap((q) => q.via))].sort((a, b) => a - b).join()}` : c.k === 'way' ? `way ${c.e} ${world.s.edges[c.e].s1}` : c.k === 'train' ? `train ${world.s.edges.length}` : ''; if (key === this.flows) return; this.flows = key; const t: Trace[] = [];
    if (key && c?.k === 'good') for (const v of new Set(world.s.loads.filter((q) => q.g === GI[c.g]).flatMap((q) => q.via))) { const e = world.s.edges[v], pts = v < 0 ? traffic.lane(-1 - v) : moves.piece(e.line, e.s0, e.s1); if (pts && pts.length > 1) t.push({ pts: pts as Pt[], c: 'flow', tint: TINT[c.g] ?? '#9ff0da' }); } else if (key && c?.k === 'way') { const e = world.s.edges[c.e]; t.push({ pts: moves.piece(e.line, e.s0, e.s1), c: 'old' }); } else if (key) t.push({ pts: this.cards.first(), c: 'flow', tint: '#9ff0da' }); this.marks.trace('flow', t);
  }
  /** Goes to a place where somebody else is looking. */
  fly(x: number, y: number): void { this.look([[x, y]], 45, true); }
  /** Moves a sign along with what it hangs on. */
  glide(id: string, x: number, y: number, up: number): void { this.marks.move(id, x, y, up); }
  /** Opens the wanted list where it is folded or covered. */
  unfold(): void { if (this.plan) this.drop(); if (narrow()) this.stack = []; this.unfolded = true; this.refresh(true); this.wants.box.scrollTop = 0; }
  /** Tells something in a line at the top of the window. */
  /** near: 2 is what somebody says to oneself, 1 what one's own crews have done, 0 everything else. What is nearer goes first, and is never pushed out by what is not. */
  tell(text: string, act?: () => void, near = 0): void {
    const { news } = this, at = news.findIndex((n) => n.near < near); news.splice(at < 0 ? news.length : at, 0, { text, act, near }); if (near > this.near) this.told = Math.min(this.told, 1.2);
    if (news.length > 3) { const low = Math.min(...news.map((n) => n.near)); news.splice(news.findIndex((n) => n.near === low), 1); }
  }
  private speak(dt: number): void { this.told -= dt; const box = $('#says'); if (this.told > 0) return; const n = this.news.shift(); if (!n) { if (this.shown && this.told < -0.1) { box.classList.remove('on'); this.shown = ''; this.marks.taken = null; } return; } this.told = this.news.length ? 2.6 : 5; this.shown = n.text; this.near = n.near; box.classList.remove('on'); box.replaceChildren(); const e = document.createElement(n.act ? 'button' : 'span'); e.className = 'scrap'; e.textContent = n.text; if (n.act) e.addEventListener('click', n.act); box.append(e); this.perch(); void e.offsetWidth; box.classList.add('on'); }
  /** The news hangs from the upper edge, clear of the sheets to the left and right, and under the one across the top where there is no room beside it. While the surveyor speaks it comes out from behind their sheet. */
  private perch(): void {
    const box = $('#says'); if (!box.firstElementChild) return; const t = $('#top').getBoundingClientRect(), [l, , r] = this.free(), g = this.guide(); let x = l, under = t.width > innerWidth - 10; if (g) { under = true; x = g.left; } else if (!under) { const beside = Math.max(l, t.right - 26); if (r - beside >= 300) x = beside; else under = true; }
    box.style.maxWidth = `${Math.round(r - x - 16)}px`; const w = box.offsetWidth / 2 + 8; box.style.left = `${Math.round(Math.max(x + w, Math.min(r - w, g ? (g.left + g.right) / 2 : innerWidth / 2)))}px`; box.style.top = under ? `${Math.round((g ?? t).bottom + 7)}px` : ''; const b = box.getBoundingClientRect(); this.marks.taken = this.shown ? [b.left, b.top, b.right, b.bottom].map(Math.round) : null;
  }

  // ---------- hands on the land ----------
  /** The point of the land under a point of the window, hills and all. */
  ground(x: number, y: number): Pt { const { view } = this.p, [X, Z] = view.spot(x, y), m: Pt = [X - 0.5 + W / 2, Z - 0.5 + H / 2]; for (let i = 0; i < 5; i++) { const o = this.marks.at(view, m[0], m[1]), a = this.marks.at(view, m[0] + 0.1, m[1]), b = this.marks.at(view, m[0], m[1] + 0.1); if (!o || !a || !b) break; const ax = (a[0] - o[0]) * 10, ay = (a[1] - o[1]) * 10, bx = (b[0] - o[0]) * 10, by = (b[1] - o[1]) * 10, d = ax * by - bx * ay, ex = x - o[0], ey = y - o[1]; if (Math.abs(d) < 1e-6 || Math.hypot(ex, ey) < 0.5) break; const u = (ex * by - ey * bx) / d, v = (ey * ax - ex * ay) / d, k = Math.min(1, 6 / Math.hypot(u, v)); m[0] += u * k; m[1] += v * k; } return m; }
  /** What stands at a point of the window. ways: also look for roads. */
  private at(x: number, y: number, ways: boolean): Card | null {
    const { p } = this, { world, view, more, stage, moves } = p, { s, b } = world, [mx, my] = this.ground(x, y), o = this.marks.at(view, mx, my), e = this.marks.at(view, mx + Math.cos(view.at.turn), my - Math.sin(view.at.turn)), px = o && e ? Math.max(0.5, hypot(e[0] - o[0], e[1] - o[1])) : 10; let c: Card | null = null, d = 1; const see = (X: number, Y: number, r: number, k: Card) => { const v = hypot(X - mx, Y - my) / Math.max(r, 16 / px); if (v < d) { d = v; c = k; } };
    for (const q of s.shops) see(q.x, q.y, 1.3, { k: 'shop', id: q.id }); for (const j of s.jobs) if (housed(j)) see(j.x, j.y, 1.3, { k: 'job', id: j.id }); if (c && px > 9) return c;
    const f = stage.field(mx, my); if (f >= 0 && s.level[f] + s.coming[f]) return { k: 'site', i: f }; b.sites.forEach((_, i) => { if (s.level[i]) { const q = more.lots.plots[i]; see(q.x, q.y, 2.4, { k: 'site', i }); } }); if (c && px > 9) return c; const near = c; d = 1; c = null; more.lots.towns.forEach((t, n) => { if (t && s.size[n]) see(t.cx, t.cy, stage.paved(mx, my) ? t.reach + 3 : Math.max(3, 26 / px), { k: 'town', n }); }); if (c) return c; if (near) return near;
    if (ways) { let best = 11, at = -1; s.edges.forEach((q, i) => { if (q.kind === 'none') return; const l = moves.piece(q.line, q.s0, q.s1); let a: Pt | null = null; for (let k = 0; k < l.length; k += l.length > 60 ? 3 : 1) { if (hypot(l[k][0] - mx, l[k][1] - my) > 60 / px + 3) { a = null; continue; } const z = this.marks.at(view, l[k][0], l[k][1]); if (z && a) { const vx = z[0] - a[0], vy = z[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1))), v = hypot(a[0] + vx * t - x, a[1] + vy * t - y); if (v < best) { best = v; at = i; } } a = z; } }); if (at >= 0) return { k: 'way', e: at }; }
    return null;
  }
  private tap(x: number, y: number): void {
    if (this.trip || this.clock - this.off < 0.7) return; // that was to get off the train
    const { p, plan } = this, top = this.stack[this.stack.length - 1]; if (plan) { if (!plan.moves) return; if (plan.point(...this.ground(x, y))) { p.sound.play('open'); this.renew(); } else { p.sound.play('no'); this.tell(plan.ends ? 'No way goes through there' : 'There is no room for it there'); } return; }
    const c = this.at(x, y, true); if (top?.k === 'roads' && c && (c.k === 'town' || c.k === 'site')) {
      const rail = !!top.rail && p.mind.tracks, n = c.k === 'town' ? c.n : rail ? p.world.b.sites[c.i].node : -1, g: Goal = n >= 0 ? { place: n } : { site: (c as { i: number }).i }, from = top.a && 'place' in top.a ? top.a.place : -1; if (rail && (!p.world.b.places[n].halt || !p.world.s.size[n] || (from >= 0 && from !== n && p.world.line(from, true).includes(n)))) { p.sound.play('no'); this.tell(from < 0 || !p.world.b.places[n].halt || !p.world.s.size[n] ? 'Trains do not stop there' : p.world.line(from).includes(n) ? 'Trains go there already' : 'A railway there is being laid'); return; }
      if (!top.a) this.go(this.card).swap({ k: 'roads', a: g, ...(rail ? { rail: true as const } : {}) }); else if (JSON.stringify(top.a) !== JSON.stringify(g)) this.think([{ do: 'road', to: rail ? 'rail' : 'road', steps: [] }], undefined, [top.a, g]); return;
    }
    if (c) { if (!toolOf(top)) this.stack = []; this.show(c); p.sound.play('open'); } else if (this.unfolded) { this.unfolded = false; this.refresh(true); } else if (top && !this.cards.pins(top, this.go(this.card)).length) { this.stack = []; this.refresh(true); }
  }
  private hovered = 0;
  private hover(x: number, y: number): void { if (this.clock - this.hovered < 0.05) return; this.hovered = this.clock; const { canvas } = this.p, c = this.plan ? (this.plan.moves ? 'crosshair' : '') : this.at(x, y, false) ? 'pointer' : ''; if (canvas.style.cursor !== c) canvas.style.cursor = c; }
  private key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || on.contains('naming')) return; const t = e.target as Element, own = t.matches?.('button, a, input'); if (this.trip && (e.key === 'Escape' || (!own && (e.key === 'Enter' || /^[1-6]$/.test(e.key))))) { this.alight(false); return; } if (e.key === 'Escape') { if (this.plan) this.drop(); else if (this.stack.length) this.shut(); else if (this.unfolded) { this.unfolded = false; this.refresh(true); } } else if (own && (e.key === ' ' || e.key === 'Enter')) return;
    else if (e.key === ' ') { e.preventDefault(); if (!on.contains('no-clock')) this.setSpeed(this.speed ? 0 : this.before); } else if (e.key === 'Enter' && this.plan) this.build(); else if (/^[1-6]$/.test(e.key) && !e.repeat) this.toggle(TOOLS[Number(e.key) - 1][3]);
  }

  // ---------- the view ----------
  /** The sheet of the surveyor, while it hangs from the upper edge. */
  private guide(): DOMRect | null { const e = $('#tour'); return e.hidden || e.matches('.hello, .gone') ? null : e.getBoundingClientRect(); }
  /** The part of the window no sheet covers. */
  private free(): [number, number, number, number] { const o = this.clear(), g = this.guide(); if (g && Math.min(g.right, o[2]) - Math.max(g.left, o[0]) > (o[2] - o[0]) * 0.3 && o[3] - g.bottom > 90) o[1] = Math.max(o[1], g.bottom); return o; }
  private clear(): [number, number, number, number] {
    const r = (q: string) => { const e = $(q); if (e.hidden || getComputedStyle(e).visibility === 'hidden') return null; const b = e.getBoundingClientRect(); return b.width ? b : null; }, a = r('#wants'), c = r('#card'), s = r('#send'), b = r('#bar'), t = r('#top'), o: [number, number, number, number] = [0, 10, innerWidth, innerHeight - 10];
    if (phone() && innerWidth >= 640) { if (t && t.width > innerWidth - 10) o[1] = t.bottom; if (c || s) o[2] = Math.min(c?.left ?? innerWidth, s?.left ?? innerWidth); else if (a && this.unfolded) o[0] = a.right; else if (a) o[3] = a.top; if (b && !s) o[3] = Math.min(o[3], b.top); return o; }
    if (phone()) { if (t) o[1] = t.bottom; for (const q of [a, c, s, b]) if (q) o[3] = Math.min(o[3], q.top); return o[3] - o[1] < 120 ? [0, 0, innerWidth, innerHeight * 0.5] : o; }
    if (a) o[0] = a.right; else if (t) o[1] = t.bottom; if (c) o[2] = c.left; const l = s ?? b; if (l) o[3] = l.top; return o[2] - o[0] < 200 ? [0, o[1], innerWidth, o[3]] : o;
  }
  /** Brings points into sight, but leaves the view alone when they are there already and large enough. near: how close to go at most. force: go in any case. way: they are a road, which is seen well enough once it is long, unless the view lies so flat over the land that it is only a scribble. */
  private look(pts: Pt[], near = 30, force = false, way = false): void {
    const { view } = this.p, [l, t, r, b] = this.free(), q = pts.map(([x, y]) => this.marks.at(view, x, y)); if (!force && q.every((z) => z && z[0] > l + 30 && z[0] < r - 30 && z[1] > t + 40 && z[1] < b - 24)) { const w = Math.max(...q.map((z) => z![0])) - Math.min(...q.map((z) => z![0])), h = Math.max(...q.map((z) => z![1])) - Math.min(...q.map((z) => z![1])); if ((way && Math.max(w, h) > 170 && view.lean < 1.15) || (view.eye < near * 5 && pts.every((o) => this.grain(...o) * near > 0.25 * innerHeight))) return; }
    const e = view.eye, d = pts.length < 2 ? Math.max(near, force ? near : Math.min(e, 150)) : near; view.go(view.frame(pts, [l, t, r, b], d, 0), 1.1);
  }
  /** How large the land is drawn at a point: the side of a square there, in points of the screen. */
  private grain(x: number, y: number): number { const { view } = this.p, o = this.marks.at(view, x, y), a = this.marks.at(view, x + 1, y), b = this.marks.at(view, x, y + 1); return o && a && b ? Math.sqrt(Math.abs((a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]))) : 0; }
  /** Where the sheets are has changed: names, signs and the news keep clear of them. */
  fit(): void { if (this.trip) { const t = $('#top').getBoundingClientRect(), c = this.cab.el.getBoundingClientRect(); this.trip.free = [0, t.width > innerWidth - 10 ? t.bottom : 0, innerWidth, innerHeight - c.height]; } measure(); this.marks.walls = [...rooms]; this.perch(); }
}
