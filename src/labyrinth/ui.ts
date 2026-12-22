// The page round the picture: the way in, the name, the dial that winds the day, and what fingers do.
import { clamp, smooth } from './layout';
import type { Cycle } from './score';

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const PI = Math.PI, RISE = 3.2; // seconds into the day the sun clears the horizon
const MOVES: Record<string, string> = {
  counter: 'Rings turn against each other', dial: 'Rings turn like a dial', swell: 'A swell runs through the stone', teeth: 'Walls stand up and lie down', tower: 'The middle climbs', settle: 'Tonight\u2019s maze takes shape',
};

export interface Hooks {
  sound(on: boolean): void; film(): void;
  /** Wind the day to this moment; null when let go. */
  wind(t: number | null): void;
  drag(dx: number, dy: number, dt: number): void; hold(on: boolean): void; zoom(f: number): void; pan(dx: number, dy: number): void;
  /** Across and up the picture, -1 to 1. */
  tap(x: number, y: number): void;
}

export class Ui {
  readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private c?: Cycle; private sun!: SVGCircleElement; private rings: SVGElement[] = []; private words = ''; private timer = 0; private winding = false; private lined = 0; private hinted = false; private left = false; private live = false;
  private bar = $('bar'); private name = $('name'); private dial = $('dial'); private part = $('part'); private view = $<HTMLCanvasElement>('view');
  constructor(private h: Hooks) { this.draw(); this.buttons(); this.touch(); }

  // ---------------------------------------------------------------- the way in
  /** One more ring of the waiting mark falls into line (0 to 4). */
  ready(n: number) {
    const el = document.querySelectorAll<HTMLElement>('.mark i');
    for (; this.lined < Math.min(n, el.length); this.lined++) {
      const e = el[this.lined], m = new DOMMatrix(getComputedStyle(e).transform), a = (Math.atan2(m.b, m.a) * 180) / PI, dir = this.lined % 2 ? -1 : 1, to = dir > 0 ? (a > -40 ? 360 : 0) : a < 40 ? -360 : 0;
      e.style.animation = 'none'; e.animate([{ transform: `rotate(${a}deg)` }, { transform: `rotate(${to}deg)` }], { duration: this.calm ? 1 : 500 + Math.abs(to - a) * 2.4, easing: 'cubic-bezier(.35,0,.2,1)', fill: 'forwards' });
    }
  }
  /** The last ring lines up and the sun goes out through the gaps. Resolves as the picture begins to show. */
  async open() {
    this.ready(4); const el = Array.from(document.querySelectorAll<HTMLElement>('.mark i')), b = document.querySelector<HTMLElement>('.mark b')!, w = $('wait');
    await Promise.all(el.map((e) => e.getAnimations().at(-1)?.finished));
    if (!this.calm) { b.animate([{ transform: 'none' }, { transform: `translateX(${Math.round(innerWidth * 0.5 + 40)}px)` }], { duration: 1500, easing: 'cubic-bezier(.7,0,.9,.6)', fill: 'forwards' }); await new Promise((r) => setTimeout(r, 620)); }
    w.classList.add('gone'); setTimeout(() => w.remove(), 2200);
  }
  /** Something is wrong and the picture cannot go on. */
  stop(text: string, again: boolean) { const n = $('note'); n.querySelector('p')!.textContent = text; const b = n.querySelector('button')!; b.hidden = !again; b.onclick = () => location.reload(); n.hidden = false; $('wait')?.remove(); }

  begin() {
    this.live = true; const h = this.name.querySelector('h1')!; [...'Labyrinth'].forEach((l, i) => { const s = document.createElement('span'); s.textContent = l; s.style.setProperty('--i', String(i)); s.ariaHidden = 'true'; h.append(s); });
    setTimeout(() => { if (!this.left) this.name.classList.add('up'); }, 700); setTimeout(() => this.poke(12000), 2600); setTimeout(() => this.leave(), 7600);
  }
  /** The name goes; the first time, a word on how to hold the picture takes its place. */
  private leave() {
    if (this.left) return; this.left = true; this.name.classList.add('down'); this.name.classList.remove('up');
    setTimeout(() => { if (this.hinted) { this.name.hidden = true; return; } const p = this.name.querySelector('p')!; this.name.querySelector('h1')!.hidden = true; p.textContent = matchMedia('(pointer: coarse)').matches ? 'Drag to look around. Tap the stones or the water.' : 'Drag to look around. Click the stones or the water.'; this.name.className = 'name up'; setTimeout(() => this.unhint(), 6500); }, 1900);
  }
  private unhint() { if (this.name.querySelector('h1')!.hidden) this.name.className = 'name down'; this.hinted = true; }

  // ---------------------------------------------------------------- the dial
  private draw() {
    const ring = (r: number, g: number) => { const a = (g / r) * 0.5, x = -r * Math.cos(a), y = r * Math.sin(a); return `<path class="ring" d="M${x.toFixed(2)} ${(-y).toFixed(2)}A${r} ${r} 0 1 1 ${x.toFixed(2)} ${y.toFixed(2)}"/>`; };
    this.dial.innerHTML = `<svg viewBox="-50 -50 100 100" aria-hidden="true"><path class="line" d="M-43 0A43 43 0 0 1 43 0M-48 0H-38M38 0H48"/><path class="line night" d="M-43 0A43 43 0 0 0 43 0"/>${ring(29, 10)}${ring(20, 10)}${ring(11, 10)}<circle class="sun" r="5.5"/></svg>`;
    this.sun = this.dial.querySelector('.sun')!; this.rings = Array.from(this.dial.querySelectorAll<SVGElement>('.ring'));
    const at = (e: PointerEvent) => { const b = this.dial.getBoundingClientRect(); this.h.wind(this.time(Math.atan2(b.top + b.height / 2 - e.clientY, e.clientX - b.left - b.width / 2))); };
    this.dial.addEventListener('pointerdown', (e) => { this.dial.setPointerCapture(e.pointerId); this.winding = true; at(e); this.leave(); });
    this.dial.addEventListener('pointermove', (e) => { if (this.winding) at(e); }); const up = () => { if (this.winding) { this.winding = false; this.h.wind(null); this.dial.blur(); this.poke(); } }; this.dial.addEventListener('pointerup', up); this.dial.addEventListener('pointercancel', up);
    let let_ = 0; this.dial.addEventListener('keydown', (e) => { const c = this.c; if (!c) return; const s = { ArrowRight: 3, ArrowUp: 3, ArrowLeft: -3, ArrowDown: -3, PageUp: 15, PageDown: -15 }[e.key]; const to = s ? this.at + s : e.key === 'Home' ? 0 : e.key === 'End' ? c.length - 4 : null; if (to === null) return; e.preventDefault(); e.stopPropagation(); this.h.wind(clamp(to, 0, c.length - 0.1)); clearTimeout(let_); let_ = window.setTimeout(() => this.h.wind(null), 700); this.poke(); });
  }
  private at = 0;
  private time(a: number) { const c = this.c!, s = c.ph.sunset, t = a >= 0 ? RISE + (1 - a / PI) * (s - RISE) : s + (-a / PI) * (c.length + RISE - s); return t >= c.length ? t - c.length : t; }
  /** Every frame. */
  day(c: Cycle, t: number) {
    this.c = c; this.at = t; if (document.body.classList.contains('quiet') && !this.winding) return;
    const p = c.ph, s = p.sunset, a = t < RISE ? -PI * ((t + c.length - s) / (c.length + RISE - s)) : t < s ? PI * (1 - (t - RISE) / (s - RISE)) : -PI * ((t - s) / (c.length + RISE - s));
    this.sun.setAttribute('cx', (43 * Math.cos(a)).toFixed(2)); this.sun.setAttribute('cy', (-43 * Math.sin(a)).toFixed(2));
    this.rings.forEach((r, i) => { const k = [7, 4, 1][i], open = smooth(c.locks[k] - 5, c.locks[k], t) * (1 - smooth(p.sink, p.sinkEnd, t)), turn = ((i % 2 ? -1 : 1) * (150 + 47 * i) + t * (i % 2 ? -1.6 : 1.2)) * (1 - open); r.setAttribute('transform', `rotate(${turn.toFixed(1)})`); });
    const w = t < p.rise ? 'First light' : t < p.dayA - 0.6 ? 'The walls rise' : t < p.dayB - 0.6 ? MOVES[c.names[1]] : t < p.dayC - 0.6 ? MOVES[c.names[2]] : t < p.dayCEnd - 1.5 ? MOVES[c.names[3]] : t < p.orbIn ? 'The sun goes down' : t < p.run ? 'A small sun comes in' : t < p.runEnd ? 'It looks for the way through' : t < p.release ? 'The rings line up' : t < p.sink + 1 ? 'It leaves for the morning' : 'The walls sink';
    if (w && w !== this.words) { this.words = w; this.part.textContent = w; this.dial.setAttribute('aria-valuetext', w); } this.dial.setAttribute('aria-valuenow', String(Math.round((t / c.length) * 100)));
  }

  // ---------------------------------------------------------------- buttons, and leaving the picture alone
  poke(ms = 3800) { document.body.classList.remove('quiet'); clearTimeout(this.timer); this.timer = window.setTimeout(() => { if (this.winding || this.bar.matches(':focus-visible') || document.activeElement?.matches('.btn:focus-visible, .dial:focus-visible')) this.poke(); else document.body.classList.add('quiet'); }, ms); }
  free(on: boolean) { $('film').hidden = !on; if (on) { this.poke(6000); this.hinted = true; if (this.name.classList.contains('up')) this.leave(); this.unhint(); } }
  private buttons() {
    this.bar.addEventListener('click', (e) => { if (e.detail) (e.target as Element).closest<HTMLElement>('.btn')?.blur(); }); // after a click or tap the controls may still slip away
    const s = $('sound'), f = $('full'), root = document.documentElement; s.onclick = () => { if (!this.live) return; const on = s.getAttribute('aria-pressed') !== 'true'; s.setAttribute('aria-pressed', String(on)); s.querySelector('span')!.textContent = on ? 'Turn off sound' : 'Turn on sound'; s.classList.remove('ask'); this.h.sound(on); this.poke(); };
    $('film').onclick = () => { this.h.film(); this.view.focus({ preventScroll: true }); this.poke(); };
    if (!document.fullscreenEnabled) f.hidden = true; f.onclick = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined); }; document.addEventListener('fullscreenchange', () => { f.querySelector('span')!.textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; });
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) this.poke(); }); addEventListener('keydown', (e) => { if (!this.live) return; this.poke(); if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); if (k === 'm') s.click(); else if (k === 'f' && !f.hidden) f.click(); });
  }

  // ---------------------------------------------------------------- hands on the picture
  private touch() {
    const v = this.view, h = this.h, P = new Map<number, { x: number; y: number }>(); let moved = 0, t0 = 0, last = 0, gap = 0, mx = 0, my = 0, many = false;
    const mid = () => { const [a, b] = [...P.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
    v.addEventListener('pointerdown', (e) => { if (e.button) return; v.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = e.timeStamp; if (P.size === 1) { moved = 0; t0 = e.timeStamp; many = false; } else if (P.size === 2) { many = true; const m = mid(); gap = m.d; mx = m.x; my = m.y; } });
    v.addEventListener('pointermove', (e) => {
      const q = P.get(e.pointerId); if (!q) return; const dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY; const H = innerHeight;
      if (P.size === 1 && !many) { const was = moved; moved += Math.hypot(dx, dy); if (moved > 7) { if (was <= 7) h.hold(true); h.drag(dx / H, dy / H, Math.max(1, e.timeStamp - last) / 1000); } last = e.timeStamp; }
      else if (P.size === 2) { const m = mid(); h.hold(true); h.zoom(gap / m.d); h.pan((m.x - mx) / H, (m.y - my) / H); gap = m.d; mx = m.x; my = m.y; }
    });
    const up = (e: PointerEvent) => { if (!P.delete(e.pointerId) || P.size) return; h.hold(false); if (e.type === 'pointerup' && !many && moved <= 7 && e.timeStamp - t0 < 500) { h.tap((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); this.poke(); } }; v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
    v.addEventListener('wheel', (e) => { e.preventDefault(); this.poke(); h.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 24 : 1), -240, 240) * 0.0011)); }, { passive: false });
    v.addEventListener('keydown', (e) => { const k = e.key, s = { ArrowLeft: [0.05, 0], ArrowRight: [-0.05, 0], ArrowUp: [0, 0.04], ArrowDown: [0, -0.04] }[k]; if (s) h.drag(s[0], s[1], 0.05); else if (k === '+' || k === '=') h.zoom(0.88); else if (k === '-') h.zoom(1.14); else if (k === 'Escape') h.film(); else if (k === ' ' || k === 'Enter') h.tap(0, 0); else return; e.preventDefault(); });
    v.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
