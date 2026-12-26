// Parts for the playable version that the draft page does not load yet: empty places, amounts, crews, ribbons that are cut.
// They take finished drawings as text, so it does not matter where those come from. The kit sheet shows all of them in use.
import { cut, type Pt, type Sheet } from './ui-paper';

let made = 0;
/** The first tag of a drawing, and its pieces without the small shadows between them. */
const apart = (svg: string): [string, string] => { const i = svg.indexOf('>') + 1; return [svg.slice(0, i), svg.slice(i, -6).replace(/<g opacity="\.3"[^>]*>.*?<\/g>/g, '')]; };
const wideOf = (tag: string): number[] => (tag.match(/viewBox="([^"]*)"/)?.[1] ?? '0 0 48 48').split(' ').map(Number);
const gap = (tag: string, pieces: string): string => { const p = pieces.replace(/(fill|stroke)="#[^"]*"/g, '$1="currentColor"'); return `<g class="lip" transform="translate(0 ${wideOf(tag)[2] / 27})">${p}</g><g class="gap">${p}</g>`; };
/** The empty place of something that is missing, cut out of the sheet in its own outline. */
export const hole = (svg: string): string => { const [tag, pieces] = apart(svg); return `${tag.replace('class="', 'class="hole ')}${gap(tag, pieces)}</svg>`; };
/** A drawing that fills up from below as the work goes on. share: how much is there, 0 to 1. */
export const filled = (svg: string, share: number): string => { const [tag, pieces] = apart(svg), [, , w, h] = wideOf(tag), y = h * (1 - share), id = `filled${++made}`; return `${tag.replace('class="', 'class="hole ')}${gap(tag, pieces)}<clipPath id="${id}"><path d="M0 ${y + 3}L${w * 0.32} ${y - 3}L${w * 0.7} ${y + 2}L${w} ${y - 2}V${h}H0z"/></clipPath><g clip-path="url(#${id})">${svg.slice(svg.indexOf('>') + 1, -6)}</g></svg>`; };
/** An amount: what is there, what is on its way, and the rest that is missing. The words belong next to it. */
export const slot = (there: number, coming: number, need: number, tint: string): string => `<span class="slot" style="--a:${there / need};--b:${coming / need};--tint:${tint}" aria-hidden="true"><i></i><b></b></span>`;

/** One half of a paper person, from the fold down the middle: head, arm and coat, leg. s: 1 for the right half, -1 for the left. */
const half = (x: number, s: number, c: string): string => { const p = (...a: number[]) => a.map((v, i) => (i % 2 ? v : Math.round((x + v * s) * 10) / 10)).join(' '); return `<path class="${c}" d="M${p(0, 5.4)}A6.4 6.4 0 0 ${s > 0 ? 1 : 0} ${p(0, 18.2)}zM${p(0, 17.6)}L${p(3, 18.6, 7.6, 20.4, 19.8, 28.6, 19.8, 34, 8.2, 29.2, 10.8, 44.6, 7.8, 45, 7.2, 60, 1.6, 60, 0, 47.4)}z"/>`; };
const HATS = [
  (x: number) => `<path class="y" d="M${x} 1L${x - 5} 1.6L${x - 5.6} 6.8L${x - 12} 9.4Q${x - 6} 8.2 ${x} 8.2z"/><path class="Y" d="M${x} 1L${x + 5} 1.6L${x + 5.6} 6.8L${x + 12} 9.4Q${x + 6} 8.2 ${x} 8.2z"/>`,
  (x: number) => `<path class="t" d="M${x} 2.6Q${x - 7.6} 3 ${x - 7.4} 9.8L${x} 9.4z"/><path class="T" d="M${x} 2.6Q${x + 7.6} 3 ${x + 7.2} 8.6L${x + 12.4} 10.6L${x} 9.4z"/>`,
  (x: number) => `<path class="r" d="M${x} -1.6L${x - 7.2} 10L${x} 9.2z"/><path class="R" d="M${x} -1.6L${x + 7.2} 10L${x} 9.2z"/><circle class="w" cx="${x}" cy="-1.6" r="2"/>`,
];
/** A crew: three paper people cut from one folded strip, hand in hand. The three crews differ in colour, in their hats and in what they carry. */
export const crew = (n: number): string => {
  const [a, b] = [['r', 'R'], ['y', 'Y'], ['n', 'N']][n], at = [28, 67.6, 107.2], tool = [
    '<path class="S" d="M6.6 20h2.4V61h-2.4z"/><path class="n" d="M7.8 5.6L12 9.6V18.4Q7.8 22 3.6 18.4V9.6z"/><path class="N" d="M7.8 5.6L12 9.6V18.4Q10 20.4 7.8 20.6z"/>',
    '<path class="S" d="M6.6 9h2.4V61h-2.4z"/><path class="K" d="M0 6.6Q7.8 2.4 15.6 6.6L15 10.4Q7.8 7.6 .6 10.4z"/>',
    '<path class="S" d="M6.6 14h2.4V61h-2.4z"/><path class="K" d="M9 12.4L15.4 9.6Q17.6 15 15.4 20.6L9 18.2z"/><path class="S" d="M5.6 12h4.4v7H5.6z"/>',
  ][n];
  return `<svg class="fig crew" viewBox="0 -4 135 68" aria-hidden="true"><g filter="url(#paper-cast)">${tool}${at.map((x) => half(x, -1, a) + half(x, 1, b) + HATS[n](x)).join('')}</g></svg>`;
};

/** A sheet that reaches up from the lower edge of the window. Behind the part from x0 to x1 a second one rises, for what stands between the two. front, back: how high their edges lie; wide: it runs on past the window on both sides. */
export function stand(w: number, h: number, front: number, back: number, x0: number, x1: number, seed: number, wide: boolean): Record<string, Sheet[]> {
  const near: Pt[] = wide ? [[-60, h + 60], [-60, front], [w * 0.36, front + 2], [w * 0.7, front - 1], [w + 60, front + 1], [w + 60, h + 60]] : [[-104, h + 60], [-58, h - 4], [-26, front + 20], [10, front], [w * 0.36, front + 2], [w * 0.68, front - 1], [w - 10, front + 1], [w + 26, front + 19], [w + 58, h - 3], [w + 106, h + 60]];
  const far = (o: number): string => cut([[x0 - 84 - o, front + 60], [x0 - 52 - o, front + 6], [x0 - 22 - o, back + 16 - o], [x0 + 12, back - o], [(x0 + x1) / 2, back + 3 - o], [x1 - 12, back - 1 - o], [x1 + 22 + o, back + 15 - o], [x1 + 52 + o, front + 6], [x1 + 84 + o, front + 60]], seed + o, { r: 30, step: 104, sway: 2 });
  return { under: [{ c: 'half', d: far(6), edge: [0, -1] }, { c: 'back', d: far(0), edge: [0, -1] }], over: [{ c: 'deep', d: cut(near, seed + 12, { r: 34, step: 116, sway: 2.2 }), edge: [0, -1] }] };
}
