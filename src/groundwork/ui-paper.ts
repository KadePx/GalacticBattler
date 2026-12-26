// Cuts the sheets of paper that lie behind the controls. Each is drawn once as a picture of its own and again only when its size
// changes, so nothing here costs anything while the land moves.
export type Pt = [x: number, y: number];

/** Numbers that look like chance and are the same every time. */
const chance = (n: number) => (): number => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), n | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const far = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]), n1 = (v: number) => Math.round(v * 10) / 10;

/** One long smooth line through all points. */
function smooth(p: Pt[], shut: boolean): string {
  const n = p.length, at = (i: number) => (shut ? p[(i + n) % n] : p[Math.min(n - 1, Math.max(0, i))]), way = (i: number): Pt => { const a = at(i - 1), b = at(i + 1), l = far(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  let s = `M${n1(p[0][0])} ${n1(p[0][1])}`; for (let i = 0; i < (shut ? n : n - 1); i++) { const a = at(i), b = at(i + 1), l = far(a, b) / 3, u = way(i), v = way(i + 1); s += `C${[a[0] + u[0] * l, a[1] + u[1] * l, b[0] - v[0] * l, b[1] - v[1] * l, b[0], b[1]].map(n1).join(' ')}`; } return s + 'z';
}
/** Follows a line of corners the way a hand with scissors would: long gentle waves on the way, and every corner rounded by r. sway: how far it wanders off; step: how long a wave is. */
export function cut(corners: Pt[], seed: number, { sway = 2.2, step = 62, r = 16, shut = false } = {}): string {
  const luck = chance(seed), out: Pt[] = [], n = corners.length, side = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const round = corners.map((c, i): Pt[] => { const a = corners[(i - 1 + n) % n], b = corners[(i + 1) % n]; if (!shut && (i === 0 || i === n - 1)) return [c]; const q = Math.min(r * (0.75 + luck() * 0.6), far(a, c) * 0.45, far(b, c) * 0.45), p = side(c, a, q / far(a, c)), o = side(c, b, q / far(b, c)); return [p, side(side(p, c, 0.5), side(c, o, 0.5), 0.5), o]; });
  round.forEach((c, i) => {
    out.push(...c); if (!shut && i === n - 1) return; const a = c[c.length - 1], b = round[(i + 1) % n][0], l = far(a, b), k = Math.round(l / step); let up = luck() < 0.5 ? 1 : -1;
    for (let j = 1; j < k; j++) { const p = side(a, b, (j + (luck() - 0.5) * 0.4) / k), o = up * sway * (0.45 + luck() * 0.75); out.push([p[0] - ((b[1] - a[1]) / l) * o, p[1] + ((b[0] - a[0]) / l) * o]); up = -up; }
  });
  return smooth(out, shut);
}
/** A loose sheet, w by h. out: how far it reaches over that all round. */
export const loose = (w: number, h: number, seed: number, out = 0, r = 18, sway = 2.2): string => cut([[-out, -out], [w + out, -out], [w + out, h + out], [-out, h + out]], seed, { shut: true, r, sway });

/** One sheet: the class that colours it, its outline, and to which side its cut edge shows: [0, 1] is below. */
export interface Sheet { c: string; d: string; edge?: Pt }
/** A sheet that hangs in from above, with one more showing under it. left, right: whether it curves up there or runs on past the window. */
export function hang(w: number, h: number, seed: number, left: boolean, right: boolean): Record<string, Sheet[]> {
  const line = (o: number): string => { const side = (x: number, s: number): Pt[] => [[x + s * (90 + o), -60], [x + s * (36 + o), -5], [x + s * (13 + o), Math.min(h * 0.42, 90)], [x - s * (22 - o), h - 5 + o]]; return cut([...(left ? side(0, -1) : [[-90, -90], [-60, h - 3 + o]] as Pt[]), [w * 0.5, h + 1 + o], ...(right ? side(w, 1).reverse() : [[w + 60, h - 4 + o], [w + 90, -90]] as Pt[])], seed + o, { r: 30, step: 92, sway: 1.7 }); };
  return { under: [{ c: 'half', d: line(8) }, { c: 'deep', d: line(0) }] };
}
const NS = 'http://www.w3.org/2000/svg';
/** What all sheets share: a soft shadow, and the grain of the paper. Both are worked out while a sheet is drawn and never again. */
const ready = () => { if (document.getElementById('paper-soft')) return; const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'paper-tools'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<filter id="paper-soft" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="5"/></filter><filter id="paper-cast" x="-20%" y="-20%" width="150%" height="150%"><feDropShadow dx="1.3" dy="1.5" stdDeviation="0" flood-color="#04222b" flood-opacity=".42"/></filter><filter id="paper-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="4" seed="7" result="n"/><feDiffuseLighting in="n" surfaceScale=".9" diffuseConstant="1.06" lighting-color="#fff" result="l"><feDistantLight azimuth="225" elevation="62"/></feDiffuseLighting><feComposite in="l" in2="SourceGraphic" operator="arithmetic" k1="1.08" k2="0" k3="0" k4="0" result="p"/><feComposite in="p" in2="SourceGraphic" operator="in"/></filter>`; document.body.append(s); };
const draws = new WeakMap<Element, (w: number, h: number) => Record<string, Sheet[]>>();
const draw = (el: HTMLElement): void => {
  const w = el.offsetWidth, h = el.offsetHeight, how = draws.get(el); if (!w || !h || !how) return; const all = how(w, h);
  el.querySelectorAll(':scope > .paper').forEach((s) => { if (!(s.getAttribute('class')!.split(' ')[1] in all)) s.remove(); }); // a layer that another shape of the window does not have
  for (const [layer, sheets] of Object.entries(all)) {
    let s = el.querySelector(`:scope > .paper.${layer}`); if (!s) { s = document.createElementNS(NS, 'svg'); s.setAttribute('class', `paper ${layer}`); s.setAttribute('aria-hidden', 'true'); el.prepend(s); }
    s.innerHTML = sheets.map(({ c, d, edge: [x, y] = [0, 1] }) => `<g class="${c}"><path class="fall" transform="translate(${x * 4} ${y * 4})" filter="url(#paper-soft)" d="${d}"/><path class="rim" transform="translate(${x * 2} ${y * 2})" d="${d}"/><path class="face" filter="url(#paper-grain)" d="${d}"/></g>`).join('');
  }
};
const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((l) => l.forEach((e) => draw(e.target as HTMLElement)));
/** Lays paper behind an element, now and whenever its size changes. how: the sheets for a size, by layer. */
export function paper(el: HTMLElement, how: (w: number, h: number) => Record<string, Sheet[]>): void { ready(); draws.set(el, how); draw(el); watch?.observe(el, { box: 'border-box' }); }
/** Draws it anew, when something inside has moved. */
export const again = draw;
