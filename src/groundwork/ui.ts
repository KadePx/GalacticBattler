// Everything that lies over the picture. Nothing floats: each part is a sheet of sea paper that reaches in from the edge of the window,
// and along the lower edge the sights of the land stand between two sheets like the figures of a pop-up book.
import type { Time } from './gfx/light';
import { type Land, LANDS } from './lands';
import { drawn, FIGURES, figure } from './ui-figures';
import { crew } from './ui-game';
import { outlines } from './ui-lands';
import { again, cut, hang, loose, paper, type Pt, type Sheet } from './ui-paper';
import type { Place, View } from './view';

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as unknown as T, all = <T extends Element = HTMLElement>(s: string) => [].slice.call(document.querySelectorAll(s)) as T[], on = document.body.classList;
const SHEETS = ['#11657d', '#178a9f', '#45c0c4', '#f4ecd4', '#4aa15f', '#a6cd60', '#e4a55a', '#fcfdf8']; // from the deep sea to the peaks
const flat = (n: number) => `<svg class="land" viewBox="28 24 420 328" aria-hidden="true">${outlines(n).slice(2).map((d, i) => `<path fill="${SHEETS[i + 2]}" d="${d}"/>`).join('')}</svg>`;
/** The whole land as a figure: its sheets lie on each other, seen from the side. */
const island = (n: number) => `<svg class="fig" viewBox="0 0 60 50" aria-hidden="true"><g filter="url(#paper-cast)">${outlines(n).slice(2).map((d, i) => `<g transform="translate(-4.5 ${15 - i * 2.1}) scale(.147 .094)"><path class="${'BSDGYN'[i]}" transform="translate(0 20)" d="${d}"/><path class="${'bsGgyn'[i]}" d="${d}"/></g>`).join('')}</g></svg>`;
const KINDS: [RegExp, string][] = [[/harbour/i, 'lighthouse'], [/farm/i, 'windmill'], [/viaduct/i, 'viaduct'], [/strait/i, 'steamer'], [/mountain/i, 'mountain'], [/jungle/i, 'palm'], [/dry/i, 'houses']];

/** Where the page's own things lie, so the names of the towns keep clear of them: left, top, right, bottom. */
export const rooms: number[][] = [];
export const measure = (): void => { rooms.length = 0; for (const e of all('[data-room]')) { const r = e.getBoundingClientRect(); if (r.width && !(e.id === 'hint' && on.contains('used')) && !(e.id === 'north' && !on.contains('turned'))) rooms.push([r.left, r.top, r.right, r.bottom]); } };

/** Something is wrong and the picture cannot go on. What went wrong first is what gets told. */
export function stop(text: string, retry = true): void {
  if (on.contains('off')) return; const n = $('#note'), b = n.querySelector('button')!; n.querySelector('.fig')!.innerHTML = drawn(FIGURES.boat); n.querySelector('p')!.textContent = text; b.hidden = !retry; b.onclick = () => location.reload(); n.hidden = false; $('#wait')?.remove(); on.add('off');
  paper(n, (w, h) => ({ under: [{ c: 'half', d: loose(w, h, 5, 12, 40, 5) }, { c: 'back', d: loose(w, h, 9, 6, 36, 4) }, { c: 'deep', d: loose(w, h, 3, 0, 30, 3) }] })); if (retry) b.focus();
}
/** The waiting picture: the land one is going to, as sheets that are not laid yet. */
export function waiting(land: Land): void { $('.model').innerHTML = outlines(land.n).map((d, i) => `<svg viewBox="0 0 474 371"><path fill="${SHEETS[i]}" d="${d}"/></svg>`).join(''); $('#wait small').textContent = land.name; }
/** The sheets of the waiting picture go down one by one. k: how much is done, from 0 to 1. */
export function laid(k: number): void { const g = all('.model svg'); g.forEach((e, i) => { if ((i + 0.5) / g.length <= k) e.classList.add('in'); }); }
/** The first picture is there: the waiting picture goes. */
export function up(): void { on.add('up'); setTimeout(() => $('#wait')?.remove(), 900); }

/** What the page offers, and what happens when it is asked for. year: 0 is 1800, 1 is 1890. */
export interface Offer { places: { label: string; at: () => Partial<Place>; go: () => void }[]; year: 0 | 1; time: Time; touch: boolean; calm: boolean; setYear: (y: 0 | 1) => void; setTime: (t: Time) => void }

/** The coast along the lower edge: a hill for each group, one sheet behind the figures and one in front. On a narrow page the second row stands on a terrace of its own. */
export function shelf(w: number, h: number): Record<string, Sheet[]> {
  const groups = all('#bar > :is(#go, fieldset)').map((b) => [b.offsetLeft, b.offsetTop, b.offsetWidth, b.offsetHeight]), [go, ...rest] = groups, wide = innerWidth <= w + 4;
  /** The edge of one sheet over some of the groups. top: how high it lies; dip: how far it sinks between two; out: how far it reaches beyond. */
  const coast = (part: number[][], top: number, dip: number, seed: number, out = 0): Sheet => {
    const p: Pt[] = wide ? [[-60, h + 90], [-50, top + 4 - out]] : [[part[0][0] - 96 - out, h + 60], [part[0][0] - 50 - out, h - 4], [part[0][0] - 22 - out, top + 16 - out]], end = part[part.length - 1], x = end[0] + end[2];
    part.forEach((b, i) => { const n = part[i + 1]; if (i || !wide) p.push([b[0] + 22, top - out]); if (!n) { if (!wide) p.push([x - 22, top - out - 1]); return; } p.push([b[0] + b[2] - 20, top - out + (i % 2 ? 1.5 : -1)], [(b[0] + b[2] + n[0]) / 2, top + dip - out]); });
    if (wide) p.push([w + 50, top - out], [w + 60, h + 90]); else p.push([x + 22 + out, top + 15 - out], [x + 52 + out, h - 3], [x + 98 + out, h + 60]); return { c: seed < 60 ? (out ? 'half' : 'back') : 'deep', d: cut(p, seed, { r: 34, step: 104, sway: 2 }), edge: [0, -1] };
  };
  const words = parseFloat(getComputedStyle($('#bar')).getPropertyValue('--words')), front = (b: number[]) => b[1] + b[3] - words, k = Math.max(1, words / 33), back = go[1] + 14 * k; if (rest.every((b) => b[1] < go[1] + 20)) return { under: [coast(groups, back, 15 * k, 51, 6), coast(groups, back, 15 * k, 53)], over: [coast(groups, front(go), 6, 63)] };
  return { under: [coast([go], go[1] + 12, 0, 51, 6), coast([go], go[1] + 12, 0, 53)], over: [{ ...coast([go], front(go), 0, 63), c: 'half' }], last: [coast(rest, front(rest[0]), 5, 71)] };
}

export class Ui {
  private year: 0 | 1 = 1; /** Somebody has chosen a year, or the page has gone to one. */ private asked = false; private time: Time = 'day'; private calm = false; private view: View | null = null; private star: SVGElement | null = null;
  private places: { at: () => Partial<Place>; el: HTMLElement }[] = []; private here = -1; private bound = -1; private was = [NaN, NaN, NaN]; private turn = NaN; private shown = NaN;
  /** Built before the land is there, so one can still choose another. */
  constructor(private land: Land) {
    waiting(land); const top = $('#top'), play = $('#top .play'), ways = $('#ways'), way = (href: string, who: string, title: string, text: string, cls = '') => `<a class="scrap${cls}" href="${href}">${who}<span><b>${title}</b><small>${text}</small></span></a>`;
    ways.innerHTML = way('/groundwork/world/', crew(0), 'Build together', 'One land for everybody. What you build carries your name, and the work goes on while you are away.') + way(`/groundwork/play/?land=${land.n}`, crew(1).replace('0 -4 135', '0 -4 48'), 'Build alone', 'A land of your own, where time runs three hundred times as fast.', ' b');
    const show = (open: boolean) => { top.classList.toggle('open', open); play.setAttribute('aria-expanded', String(open)); }; play.addEventListener('click', () => show(!top.classList.contains('open'))); paper(ways, (w, h) => hang(w, h, 17, false, true));
    addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest('#top')) show(false); }, true); addEventListener('keydown', (e) => { if (e.key === 'Escape' && top.classList.contains('open')) { show(false); play.focus(); } }, true);
    const nav = $('#lands'), list = document.createElement('div'), which = document.createElement('button'), name = (l: Land) => `${flat(l.n)}<span class="scrap">${l.name}</span>`; which.className = 'which'; which.innerHTML = name(land); which.title = 'Choose another land'; which.setAttribute('aria-expanded', 'false'); which.setAttribute('aria-controls', 'land-list'); list.id = 'land-list';
    list.append(...LANDS.map((l) => { const a = document.createElement('a'); a.href = `?land=${l.n}`; a.innerHTML = name(l); if (l === land) a.setAttribute('aria-current', 'page'); a.addEventListener('click', () => { a.href = `?land=${l.n}${this.year ? '' : '&year=1800'}${this.time === 'day' ? '' : `&time=${this.time}`}`; }); return a; })); // the year and the hour come along
    which.addEventListener('click', () => this.unfold(!nav.classList.contains('open'))); nav.append(which, list); nav.hidden = LANDS.length < 2;
    paper($('#top'), (w, h) => hang(w, h, 11, false, w < innerWidth - 4)); if (!nav.hidden) { paper(nav, (w, h) => (innerWidth > 700 ? hang(w, h, 23, true, false) : { under: [] })); paper(list, (w, h) => (which.offsetWidth ? hang(w, h, 29, true, false) : { under: [] })); }
    matchMedia('(max-width: 700px)').addEventListener('change', () => again(nav)); // when a phone is turned the corner keeps its size, but needs a sheet of its own or loses it
  }
  /** On narrow pages the other lands lie folded under the present one. */
  private unfold(open: boolean): void { $('#lands').classList.toggle('open', open); $('.which').setAttribute('aria-expanded', String(open)); }

  /** The land is there, and everything can be used. */
  open(o: Offer): void {
    this.year = o.year; this.time = o.time; this.calm = o.calm; document.body.dataset.time = o.time; const canvas = $('#view'), bar = $('#bar'), north = $('#north');
    $('#go').append(...o.places.map((p, i) => { const b = document.createElement('button'); b.style.setProperty('--i', String(i)); b.innerHTML = `${i ? figure(KINDS.find(([r]) => r.test(p.label))?.[1] ?? 'firs') : island(this.land.n)}<span class="scrap ${'abc'[i % 3]}"></span>`; b.querySelector('span')!.textContent = p.label; b.addEventListener('click', () => { this.used(); this.bound = i; p.go(); }); this.places.push({ at: p.at, el: b }); return b; }));
    all<HTMLInputElement>('#bar input').forEach((i, n) => {
      i.parentElement!.style.setProperty('--i', String(o.places.length + n)); i.checked = i.value === (i.name === 'year' ? (o.year ? '1890' : '1800') : o.time); if (i.name === 'time') i.nextElementSibling!.innerHTML = figure(i.value);
      i.addEventListener('change', () => { if (i.name === 'time') { o.setTime((this.time = i.value as Time)); document.body.dataset.time = i.value; } else { this.asked = true; this.year = i.value === '1890' ? 1 : 0; this.leaf(this.shown, false); o.setYear(this.year); } });
    });
    north.innerHTML = `<svg class="fig" viewBox="-24 -24 48 48" aria-hidden="true">${drawn(FIGURES.star)}</svg>`; this.star = north.querySelector('svg'); north.addEventListener('click', () => { this.used(); this.view?.go({ turn: 0 }); });
    if (o.touch) $('#hint span').textContent = 'Drag to move, pinch to zoom, twist to turn, slide two fingers up or down to tilt';

    paper(bar, shelf); paper($('#hint'), (w, h) => hang(w, h, 31, w < innerWidth - 4, w < innerWidth - 4));
    paper(north, (w, h) => { const line = (o: number) => cut([[w + 40, -30 - o], [w - 1, -9 - o], [w - 16, 1 - o], [12 - o, 4 - o], [-o, h * 0.5], [13 - o, h - 3 + o], [w - 16, h + 1 + o], [w - 1, h + 11 + o], [w + 40, h + 30 + o]], 41 + o, { r: 14, sway: 0.6 }); return { under: [{ c: 'half', d: line(5) }, { c: 'deep', d: line(0) }] }; });
    const room = new ResizeObserver(measure); all('[data-room]').forEach((e) => room.observe(e)); addEventListener('resize', measure); measure(); void document.fonts?.ready.then(() => { again(bar); measure(); }); // the letters may have changed width

    // after a click the keys belong to the land again; after a key they stay where they are
    let hand = false; addEventListener('pointerdown', (e) => { hand = true; canvas.classList.remove('ring'); if (!(e.target as Element).closest('#lands')) this.unfold(false); }, true);
    addEventListener('keydown', (e) => { hand = false; if (e.key !== 'Tab') canvas.classList.remove('ring'); if (e.key === 'Escape' && $('#lands').classList.contains('open')) { this.unfold(false); $('.which').focus(); } }, true);
    canvas.addEventListener('focus', () => { canvas.classList.toggle('ring', !hand); }); canvas.addEventListener('blur', () => { canvas.classList.remove('ring'); }); [bar, north].forEach((e) => e.addEventListener('click', () => { if (hand) canvas.focus({ preventScroll: true }); }));
  }

  /** The page itself has gone to another year or another hour, and the bar shows it. */
  tell(year: 0 | 1, time: Time): void {
    all<HTMLInputElement>('#bar input').forEach((i) => { i.checked = i.value === (i.name === 'year' ? (year ? '1890' : '1800') : time); }); this.time = time; document.body.dataset.time = time; if (year !== this.year) { this.asked = true; this.year = year; this.leaf(this.shown, false); }
  }
  /** Hands have taken over the view: the hint can go. */
  used(): void { this.bound = -1; if (on.contains('used')) return; on.add('used'); measure(); }
  /** Once a frame. year: from 0 to 1 while a century goes by. open: how far the land is laid out, from 0 to 1.4. film: the opening still runs, and nobody has touched anything. */
  draw(view: View, year: number, open: number, film: boolean): void {
    this.view = view; const calm = !on.contains('opening') || (open >= 1.4 && !film && !view.flying); if (calm && on.contains('opening')) { on.remove('opening'); measure(); } // the hint and the compass come in when the opening is over
    const y = 1800 + Math.round(year * 9) * 10, early = y === 1800 && this.year === 1 && !this.asked, told = early ? 1890 : y; // the opening begins in 1800, so that is the card that is lit until the years begin to pass
    if (told !== this.shown) { this.leaf(told, !this.calm && this.shown > 0 && !on.contains('early')); this.shown = told; } if (early !== on.contains('early')) on.toggle('early', early);
    const { at } = view, t = Math.atan2(Math.sin(at.turn), Math.cos(at.turn)); if (!(Math.abs(t - this.turn) < 0.002)) { this.turn = t; this.star!.style.transform = `rotate(${t.toFixed(3)}rad)`; }
    const off = calm && Math.abs(t) > 0.05; if (off !== on.contains('turned')) { on.toggle('turned', off); $('#north').tabIndex = off ? 0 : -1; measure(); }
    if (at.x !== this.was[0] || at.y !== this.was[1] || at.k !== this.was[2]) { this.was = [at.x, at.y, at.k]; const i = this.nearest(view, open); if (i !== this.here) { this.places[this.here]?.el.removeAttribute('aria-current'); this.places[i]?.el.setAttribute('aria-current', 'location'); this.here = i; } }
  }
  /** Which of the places this is, or where the flight is going; -1 is none of them. */
  private nearest(view: View, open: number): number {
    if (view.flying && this.bound >= 0) return this.bound; if (open < 1.4 || view.at.k < view.home.k + 0.12) return 0;
    let best = -1, d = 26 + view.eye * 0.32; this.places.forEach(({ at }, i) => { const p = at(), l = Math.hypot((p.x ?? 0) - view.at.x, (p.y ?? 0) - view.at.y); if (i && l < d && view.at.k > (p.k ?? 0) - 0.2) { d = l; best = i; } }); return best;
  }
  /** The card of the chosen year shows the year that is passing; its old leaf flips over the top, or comes back down when time runs backwards. */
  private leaf(year: number, flip: boolean): void {
    const [a, b] = all('.years .card'), card = this.year ? b : a, face = card.querySelector('b')!, leaf = card.querySelector('i')!, old = face.textContent!; (this.year ? a : b).querySelector('b')!.textContent = this.year ? '1800' : '1890'; if (old === String(year)) return; const later = year > +old, open = { transform: 'rotateX(88deg)', opacity: 1 }, shut = { transform: 'none', opacity: 1 };
    if (!flip) { face.textContent = String(year); return; } leaf.textContent = later ? old : String(year); if (later) face.textContent = String(year); leaf.animate(later ? [shut, open] : [open, shut], { duration: 300, easing: later ? 'cubic-bezier(.5,0,.9,.6)' : 'cubic-bezier(.1,.5,.4,1)' }).onfinish = () => { if (!later && this.shown === year) face.textContent = String(year); };
  }
}
