// The page round the picture: the way in, the name, the string of beads that is the round, and what fingers do.
import type { Look } from './gfx/looks';
import { ACT } from './plan';

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** The parts of a round: when each begins, and what happens in it. */
const PARTS: [number, string][] = [
  [0, 'The bowl opens'], [ACT.fill, 'Every gap gets the biggest that fits'], [ACT.flow, 'The pattern slides through itself'], [ACT.dome, 'Now the other half'], [ACT.lift, 'The globe turns inside out'], [ACT.one, 'One ball takes all the room'],
];
const END = ACT.end, WIDE = 264, SCALE = WIDE / END;

export interface Hooks {
  sound(on: boolean): void;
  /** Wind the round to this moment; null when let go. */
  wind(t: number | null): void;
  drag(dx: number, dy: number, dt: number): void; hold(on: boolean): void; zoom(f: number): void;
  /** Across and up the picture, -1 to 1. */
  tap(x: number, y: number): void;
}

export class Ui {
  readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches; loud = false; /** The title stands in the picture (or is about to). */ named = true;
  private t = 0; private part = -1; private n = -1; private timer = 0; private winding = false; private hinted = false; private left = false; private live = false; private step = 0;
  private bar = $('bar'); private name = $('name'); private beads = $('beads'); private view = $<HTMLCanvasElement>('view'); private words = $('part'); private count = $('count'); private ball!: SVGCircleElement; private done!: SVGRectElement;
  constructor(private h: Hooks) { this.string(); this.buttons(); this.touch(); }

  // ---------------------------------------------------------------- the way in
  /** The waiting mark fills up: n of 5. */
  ready(n: number) { const g = document.querySelectorAll('.mark g'); for (; this.step < Math.min(n, g.length); this.step++) g[this.step].classList.add('in'); }
  /** The picture may show. Resolves as it begins to. */
  async open() { this.ready(5); const w = $('wait'); await new Promise((r) => setTimeout(r, this.calm ? 60 : 460)); w.classList.add('gone'); setTimeout(() => w.remove(), 1600); }
  /** Something is wrong and the picture cannot go on. */
  stop(text: string, again: boolean) { const n = $('note'); n.querySelector('p')!.textContent = text; const b = n.querySelector('button')!; b.hidden = !again; b.onclick = () => location.reload(); n.hidden = false; $('wait')?.remove(); }
  begin() {
    this.live = true; const h = this.name.querySelector('h1')!; [...'Tangent'].forEach((l, i) => { const s = document.createElement('span'); s.textContent = l; s.style.setProperty('--i', String(i)); s.ariaHidden = 'true'; h.append(s); });
    setTimeout(() => { if (!this.left) this.name.classList.add('up'); }, 350); setTimeout(() => this.poke(9000), 2200); setTimeout(() => this.leave(), 7000);
  }
  /** The name goes; the first time, a word on how to hold the picture takes its place. */
  private leave() {
    if (this.left) return; this.left = true; this.named = false; this.name.className = 'name down';
    setTimeout(() => { if (this.hinted) { this.name.hidden = true; return; } this.name.querySelector('h1')!.hidden = true; this.name.querySelector('p')!.textContent = matchMedia('(pointer: coarse)').matches ? 'Drag to look around.\nTap a ball.' : 'Drag to look around.\nClick a ball.'; this.name.className = 'name hint up'; setTimeout(() => this.unhint(), 6000); }, 1300);
  }
  private unhint() { if (!this.left) this.leave(); if (this.name.querySelector('h1')!.hidden) this.name.className = 'name hint down'; this.hinted = true; }
  /** The colours of the room, for what lies over it. */
  room(l: Look) { document.documentElement.style.setProperty('--room', l.wall); document.documentElement.style.setProperty('--lamp', l.lamp); }

  // ---------------------------------------------------------------- the round, as beads on a string: each as wide as its part is long
  private string() {
    const b = PARTS.map(([a], i) => { const e = PARTS[i + 1]?.[0] ?? END; return { x: ((a + e) / 2) * SCALE, r: ((e - a) / 2) * SCALE }; }), top = Math.max(...b.map((x) => x.r)), H = Math.ceil(top * 2 + 14), y = H - top - 2;
    const dots = b.map((c) => `<circle cx="${c.x.toFixed(2)}" cy="${y}" r="${(c.r - 0.6).toFixed(2)}"/>`).join(''); this.over = b; this.mid = y;
    this.beads.innerHTML = `<svg viewBox="-6 0 ${WIDE + 12} ${H}" aria-hidden="true"><clipPath id="so-far"><rect x="-6" y="0" width="0" height="${H}"/></clipPath><g class="to-come">${dots}</g><g class="so-far" clip-path="url(#so-far)">${dots}</g><circle class="now" r="4.5"/></svg>`; this.ball = this.beads.querySelector('.now')!; this.done = this.beads.querySelector('rect')!;
    const at = (e: PointerEvent) => { const r = this.beads.getBoundingClientRect(); this.h.wind(clamp((((e.clientX - r.left) / r.width) * (WIDE + 12) - 6) / SCALE, 0, END - 0.05)); };
    this.beads.addEventListener('pointerdown', (e) => { if (e.button || !this.live) return; this.beads.setPointerCapture(e.pointerId); this.winding = true; this.aim = null; at(e); this.leave(); }); this.beads.addEventListener('pointermove', (e) => { if (this.winding) at(e); });
    const up = () => { if (this.winding) { this.winding = false; this.h.wind(null); this.beads.blur(); this.poke(); } }; this.beads.addEventListener('pointerup', up); this.beads.addEventListener('pointercancel', up);
    let off = 0; this.beads.addEventListener('keydown', (e) => {
      const from = e.repeat ? this.t : this.aim ?? this.t, k = this.now(from), s = { ArrowRight: 2, ArrowUp: 2, ArrowLeft: -2, ArrowDown: -2 }[e.key], to = s ? from + s : e.key === 'Home' ? 0 : e.key === 'End' ? END - 3 : e.key === 'PageUp' ? (PARTS[k + 1]?.[0] ?? END - 0.05) : e.key === 'PageDown' ? PARTS[Math.max(0, from - PARTS[k][0] > 2 ? k : k - 1)][0] : null; if (to === null) return;
      e.preventDefault(); e.stopPropagation(); this.h.wind(this.aim = clamp(to, 0, END - 0.05)); clearTimeout(off); off = window.setTimeout(() => this.h.wind(null), 600); this.poke();
    });
  }
  private over: { x: number; r: number }[] = []; private mid = 0;
  /** Where the keys are taking the round while it still winds there, so that quick presses add up. */
  private aim: number | null = null;
  private now(t = this.t) { let k = 0; while (k < PARTS.length - 1 && PARTS[k + 1][0] <= t + 1e-6) k++; return k; }
  /** Every frame: the moment, and how many balls there are to see. */
  tell(t: number, n: number) {
    this.t = t; if (this.aim !== null && Math.abs(t - this.aim) < 0.1) this.aim = null; if (document.body.classList.contains('quiet') && !this.winding) return; const x = t * SCALE, k = this.now(), c = this.over[k], r = c.r + 4.5, d = clamp(x - c.x, -r, r);
    this.done.setAttribute('width', (x + 6).toFixed(2)); this.ball.setAttribute('cx', x.toFixed(2)); this.ball.setAttribute('cy', (this.mid - Math.sqrt(r * r - d * d)).toFixed(2));
    if (k !== this.part) { this.part = k; this.words.textContent = PARTS[k][1]; this.beads.setAttribute('aria-valuetext', PARTS[k][1]); } const pc = String(Math.round((t / END) * 100)); if (this.beads.getAttribute('aria-valuenow') !== pc) this.beads.setAttribute('aria-valuenow', pc);
    if (n !== this.n) { this.n = n; this.count.textContent = n ? `${n.toLocaleString('en')} ${n === 1 ? 'ball' : 'balls'}` : 'Empty'; }
  }

  // ---------------------------------------------------------------- buttons, and leaving the picture alone
  poke(ms = 3600) { document.body.classList.remove('quiet'); clearTimeout(this.timer); this.timer = window.setTimeout(() => { if (this.winding || this.bar.querySelector(':focus-visible')) this.poke(); else document.body.classList.add('quiet'); }, ms); }
  private buttons() {
    this.bar.addEventListener('click', (e) => { if (e.detail) (e.target as Element).closest<HTMLElement>('.btn')?.blur(); }); // after a click or tap the controls may still slip away
    const s = $('sound'), f = $('full'), root = document.documentElement; s.onclick = () => { if (!this.live) return; const on = (this.loud = !this.loud); s.setAttribute('aria-pressed', String(on)); s.querySelector('span')!.textContent = on ? 'Turn off sound' : 'Turn on sound'; s.classList.remove('ask'); this.h.sound(on); this.poke(); };
    if (!document.fullscreenEnabled) f.hidden = true; f.onclick = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined); }; document.addEventListener('fullscreenchange', () => { f.querySelector('span')!.textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; });
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && this.live && (e.movementX || e.movementY)) this.poke(); }); addEventListener('keydown', (e) => { if (!this.live) return; this.poke(); if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); if (k === 'm') s.click(); else if (k === 'f' && !f.hidden) f.click(); });
  }

  // ---------------------------------------------------------------- hands on the picture
  private touch() {
    const v = this.view, h = this.h, P = new Map<number, { x: number; y: number }>(); let moved = 0, t0 = 0, last = 0, gap = 0, many = false;
    const wide = () => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
    v.addEventListener('pointerdown', (e) => { if (e.button) return; v.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = e.timeStamp; if (P.size === 1) { moved = 0; t0 = e.timeStamp; many = false; } else if (P.size === 2) { many = true; gap = wide(); } });
    v.addEventListener('pointermove', (e) => {
      const q = P.get(e.pointerId); if (!q) return; const dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY; const H = innerHeight;
      if (P.size === 1 && !many) { const was = moved; moved += Math.hypot(dx, dy); if (moved > 7) { if (was <= 7) h.hold(true); h.drag(dx / H, dy / H, Math.max(1, e.timeStamp - last) / 1000); } last = e.timeStamp; }
      else if (P.size === 2) { const g = wide(); h.hold(true); h.zoom(gap / g); gap = g; }
    });
    const up = (e: PointerEvent) => { if (!P.delete(e.pointerId) || P.size) return; h.hold(false); if (e.type === 'pointerup' && !many && moved <= 7 && e.timeStamp - t0 < 500) { h.tap((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); this.poke(); } }; v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
    v.addEventListener('wheel', (e) => { e.preventDefault(); this.poke(); h.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 24 : 1), -240, 240) * 0.0011)); }, { passive: false });
    v.addEventListener('keydown', (e) => { const k = e.key, s = { ArrowLeft: [0.05, 0], ArrowRight: [-0.05, 0], ArrowUp: [0, 0.04], ArrowDown: [0, -0.04] }[k]; if (s) h.drag(s[0], s[1], 0.05); else if (k === '+' || k === '=') h.zoom(0.88); else if (k === '-') h.zoom(1.14); else if (k === ' ' || k === 'Enter') h.tap(0, 0); else return; e.preventDefault(); });
    v.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
