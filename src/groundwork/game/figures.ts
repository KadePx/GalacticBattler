// Pictures only the game needs: the folded figures along the lower edge, and small ones for what can be built.
import { drawn, figure } from '../ui-figures';
import { cut, house, icon, picture } from './icons';
import { works } from './world';

const wheel = (x: number, y: number, r: number, a: string, b: string) => `${a}${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z|${b}${x - r * 0.4} ${y}a${r * 0.4} ${r * 0.4} 0 1 0 ${r * 0.8} 0a${r * 0.4} ${r * 0.4} 0 1 0 ${-r * 0.8} 0z`;
/** Cut like the sights of the land, so the light of the hour falls on them too: see ui-figures.ts for how they are written. */
const MINE: Record<string, string> = {
  wagon: `D0 50V38Q12 30 26 33T60 29V50z|g0 50V42Q14 36 30 38T60 36V50z|S0 50V45.6Q16 42 32 43.4T60 42V50z|s0 50V47Q16 43.6 32 45T60 43.8V50z|S45 34.4L57 37.4V39L45 36.6z|w9 31Q8.6 12 26 10V31z|W26 31V10Q43 12 42.6 31z|e17.4 31Q17 14 26 10|r7 30.6H45L42.6 38H9.4z|R26 30.6H45L42.6 38H26z|${wheel(15, 39.4, 6.2, 'p', 'y')}|${wheel(37, 39.4, 6.2, 'p', 'y')}`,
  mill: `G2 50V43Q16 37 32 39.6T58 41V50z|R39 22V4H44.4V24z|r39 22V4H41.4V22z|n42 3.4Q41 -1.6 45.6 -2Q48.6 -5.6 52.4 -2.6Q57 -2 56 1.8Q50.6 5.4 47 3Q44.6 5 42 3.4z|w17 45V25H38V45z|W38 45V25H50V45z|y13.6 26L20.6 12.6H44L38 26z|Y44 12.6L53 26H38z|o23 34.6V29H27V34.6z|o30.4 34.6V29H34.4V34.6z|T41.4 45V35.6Q44 33 46.6 35.6V45z|${wheel(14, 36, 11, 'S', 's')}|p13.2 25.6h1.6V46.4h-1.6z|p3.6 35.2V36.8H24.4V35.2z|p6.4 29.4L7.6 28.2L21.6 42.6L20.4 43.8z|p20.4 28.2L21.6 29.4L7.6 43.8L6.4 42.6z|b0 50V46Q8 43.6 16 46T30 46.4V50z`,
  crates: 'G2 50V44Q16 38 32 40.6T58 42V50z|s4 46V28H22V46z|S22 46V28L27.4 25.4V42.4z|n4 28L10 25.4H27.4L22 28z|p4 35.4H22V37.4H4z|w30 46Q25.6 34 32 27.6L30.4 23H41.6L40 27.6Q46.6 34 42 46z|W36 46V23H41.6L40 27.6Q46.6 34 42 46z|r32 27.6H40L40.4 29.4H31.6z|s12 26V12H27V26z|S27 26V12L31.4 10V23.4z|n12 12L17 10H31.4L27 12z|p12 18.4H27V20.2H12z|t44 46V33Q50 30 56 33V46Q50 48.4 44 46z|T50 47.2V31.4Q53 31.6 56 33V46Q53 47.2 50 47.2z|y44 36.4Q50 34 56 36.4V38Q50 35.6 44 38z|y44 42Q50 39.6 56 42V43.6Q50 41.2 44 43.6z',
  lamp: 'G6 50V46Q18 41 31 43T54 46V50z|p20 47L23 41H37L40 47z|P30 47V41H37L40 47z|y24 41Q24 36.6 27.6 35H32.4Q36 36.6 36 41z|Y30 41V35H32.4Q36 36.6 36 41z|l22.6 26Q22.4 17 30 8.6Q37.6 17 37.4 26Q37 32.4 33.4 35H26.6Q23 32.4 22.6 26z|y25.6 28Q25.6 21.4 30 14.6Q34.4 21.4 34.4 28Q34 33 30 34Q26 33 25.6 28z|r27.6 30Q27.6 25.6 30 21.4Q32.4 25.6 32.4 30Q32 33.4 30 33.6Q28 33.4 27.6 30z|e22.6 26Q22.4 17 30 8.6Q37.6 17 37.4 26|p27.6 8.6V2.6H32.4V8.6z|l7 12L10 14.4L9 11z|l52 11L49 13.6L52.6 14z|l4.6 26h4v1.6h-4z|l51.4 26h4v1.6h-4z',
};
const DRAWN = new Map<string, string>();
export const sight = (name: string): string => { let s = DRAWN.get(name); if (!s) DRAWN.set(name, (s = MINE[name] ? `<svg class="fig" viewBox="0 0 60 50" aria-hidden="true"><g filter="url(#paper-cast)">${drawn(MINE[name])}</g></svg>` : figure(name))); return s; };

/** What is built, 48 by 48 like the goods: see icons.ts for how they are written. */
const SMALL: Record<string, string> = {
  well: 'lf e 24 42 21 5;sk p M9 30L39 30L38 41Q24 47 10 41Z;st p M9 30L22 30L22 44Q14 43.4 10 41Z;sl e 24 30 15 5;bn e 24 30 11 3.2;wd r 9.6 12 3.6 19 1;wd r 34.8 12 3.6 19 1;wo l 1.8 M24 12L24 21;wl r 20 20 8 7 1.4;rd g 4,15 24,2.6 44,15;re g 24,2.6 44,15 33,15',
  road: 'ld e 24 33 22.6 13;lf e 23 32 21 11;sd p M9 47Q19 38 28 33Q34 29 26 24L31.6 22.6Q42 28 34 35Q28 40 28.6 47Z;sa p M12 47Q22 38 30 33Q35 29 28 24L31.6 22.6Q42 28 34 35Q28 40 28.6 47Z;w r 9 21 7 12 2.6;st r 12.6 21 3.4 12 1.6;wd r 37.4 14 3 15 1;ld c 39 11 7.4;lf c 37 9 5',
  store: 'lf e 24 42 22 4.6;cr r 6 21 36 21 1;sn r 31 21 11 21 1;rd g 2.6,23 12,8 36,8 45.4,23;re g 29,8 36,8 45.4,23 33,23;wd r 13 27 14 15 1;wl l 1.8 M13.6 28L26.4 41.4;wl l 1.8 M26.4 28L13.6 41.4;go r 34 27 5 6 .8',
  harbour: 'bl p M0 33Q12 30 24 32T48 31L48 48L0 48Z;w g 35.6,5 35.6,29 24,29;cr g 37.4,9 37.4,29 45.6,29;wd r 35.4 4 2 28 .6;rd p M24 31L47.4 31L43.6 39L28 39Z;re p M36 31L47.4 31L43.6 39L36 39Z;wo r 0 25 22 4 1;wd r 3 28 3 15 1;wd r 14.6 28 3 15 1;or r 5 18 7 7 1;go r 13 20 5 5 1;bu p M0 41Q12 38 24 40T48 39L48 48L0 48Z',
  village: 'lf e 24 41 22.4 6;cr r 5 27 15 15 1;rd g 2,28 12.5,16 23,28;re g 12.5,16 23,28 16.6,28;go r 9 32 5 6 .8;w r 25 22 17 20 1;sn r 36 22 6 20 1;bu g 21.6,24 33.5,9 45.4,24;bn g 33.5,9 45.4,24 37.6,24;go r 28.4 28 5 6 .8;wd r 30 35 5 7 1',
};
export const small = (id: string): string => (SMALL[id] ? `<svg class="icon" viewBox="0 0 48 48" aria-hidden="true">${cut(SMALL[id], 48)}</svg>` : icon(id));
/** Works as a picture: the wheel, the oven, the yard or the shed that drives them, in the colour of their trade. */
export const mill = (id: string): string => { const w = works(id); return house(w.drive === 'wheel' ? 'wheel' : w.smoke ? 'kiln' : 'yard', w.fam); };
/** A beam engine: the cylinder on the left lifts one end of the beam, the other end turns the wheel. */
const BEAM = 'lf e 100 118 95 10;bd r 12 106 176 13 1.6;br r 12 101 176 10 1.6;w c 15 50 8;sl c 25 38 9;w c 14 28 6;ck r 25 96 42 7 1.6;ir r 30 60 32 38 2;st r 30 60 11 38 2;ck r 25 55 42 8 1.8;sl r 44 30 4.6 27 1;bn l 7 M160 45A29 29 0 1 1 159.9 45Z;ir l 3.4 M160 46L160 102;ir l 3.4 M132 74L188 74;ir l 3.4 M140 54L180 94;ir l 3.4 M180 54L140 94;go c 160 74 6;bu g 80,102 99,34 108,34 93,102;bn g 121,102 104,34 114,34 134,102;bn r 91 74 32 6 1;sl l 4 M171 40L172 84;rd g 35,28 106,16 177,36 177,44 106,42 35,38;re g 106,34 177,41 177,44 106,42 35,38 35,35;go c 107 30 5.4';
/** The first engine works, and what nobody has done before: fields in turn, powder, the steam engine. */
export const engine = (): string => house('steam', 'metal'), sketch = (id: string): string => (id === 'fourfield' ? picture('field') : id === 'blasting' ? icon('powder') : `<svg class="picture" viewBox="0 0 200 130" aria-hidden="true">${cut(BEAM, 200, {}, 2.4)}</svg>`);

/** One paper person: a hand that works, or one that is free. */
export const hand = (busy: boolean): string => `<svg class="hand${busy ? ' at' : ''}" viewBox="0 0 24 44" aria-hidden="true"><path d="M12 1.6a5 5 0 0 1 0 10a5 5 0 0 1 0-10zM12 12L18.4 14.4L22.6 25.4L19.4 26.6L17 21V42.4H13.2L12 30L10.8 42.4H7V21L4.6 26.6L1.4 25.4L5.6 14.4z"/></svg>`;
/** Signs on buttons: stop, go, go fast, close, sound on and off. Cut straight, like everything one presses. */
export const sign = (k: 'stop' | 'go' | 'fast' | 'shut' | 'loud' | 'mute' | 'open'): string => `<svg class="sign" viewBox="0 0 20 20" aria-hidden="true"><path d="${{ stop: 'M4.6 3.4L8.4 3L8.6 17L4.4 16.6zM11.6 3L15.4 3.4L15.6 16.6L11.4 17z', go: 'M5.4 2.8L16.6 10L5 17.2z', fast: 'M2 4L10 9.6V4L18.6 10L10 16.2V10.6L1.8 16z', shut: 'M4.8 3L10 8L15.2 3L17 4.8L12 10L17 15.2L15.2 17L10 12L4.8 17L3 15.2L8 10L3 4.8z', loud: 'M2.4 7.4H6L11 3V17L6 12.6H2.4zM13 6.4L14.4 5.2Q17.6 10 14.4 14.8L13 13.6Q15.4 10 13 6.4z', mute: 'M2.4 7.4H6L11 3V17L6 12.6H2.4zM12.8 8L14 6.8L15.6 8.6L17.2 6.8L18.4 8L16.7 10L18.4 12L17.2 13.2L15.6 11.4L14 13.2L12.8 12L14.5 10z', open: 'M3 6.4L5 4.8L10 10.6L15 4.8L17 6.4L10 15z' }[k]}"/></svg>`;
