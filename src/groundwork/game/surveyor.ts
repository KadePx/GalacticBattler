// The surveyor who leads through the first visit: a jointed figure of paper, one of the family of the crews. The arms
// hang on brass pins, so another pose is only another turn of the pins (see tour.css), and what is in the hands changes
// with what is being talked about. And the hand that points at what one is to press.
import { drawn } from '../ui-figures';

/** hello: lifts the hat. look: a spyglass at the eye. list: points to the list. plan: holds a plan open. watch: looks at the time. rod: stands with a ranging rod. open: both arms wide. */
export type Pose = 'hello' | 'look' | 'list' | 'plan' | 'watch' | 'rod' | 'open';

const GROUND = 'G6 118V106Q26 97 50 100T92 105V118z|g6 118V109Q28 101 52 104T92 108.5V118z';
const LEGS = 't40 84H47.4L46.8 106H40.8z|T48.6 84H56L55.2 106H49.2z|p40.3 95H47.1L46.8 107.6H37.6Q37.4 103.6 40.6 102.6z|P48.9 95H55.7L55.4 102.6Q58.6 103.6 58.4 107.6H49.2z';
const COAT = 't48 42L39 44.6L33 49.6L36.4 69L29.6 92.6L45.4 88L48 80z|T48 42L57 44.6L63 49.6L59.6 69L66.4 92.6L50.6 88L48 80z|w48 46L43.4 45.4L45.2 65L48 67.6z|W48 46L52.6 45.4L50.8 65L48 67.6z|y47 52.4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0z|y47 57.4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0z|y47 62.4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0z|p37 70.6L48 69.4V72.4L36.4 73.6z|P59 70.6L48 69.4V72.4L59.6 73.6z';
const HEAD = 't48 18.4A11.4 11.4 0 0 0 48 41.2z|T48 18.4A11.4 11.4 0 0 1 48 41.2z', SCARF = 'r48 39.4L39.6 38.6L38.6 44L48 48.4z|R48 39.4L56.4 38.6L57.4 44L48 48.4z|r42.4 44.6L47.4 47L44.6 60L38.4 57.6z|R46 46.6L49.8 47.4L51.4 57.4L46.6 58.6z';
const HAT = 'p32.4 24.4Q40 20.4 48 20.8V25.4Q40 25 34 27z|P63.6 24.4Q56 20.4 48 20.8V25.4Q56 25 62 27z|p38.6 22.4L36.8 3.6Q42 1.8 48 2V22z|P57.4 22.4L59.2 3.6Q54 1.8 48 2V22z|r38 16L48 15.2V20.6L38.6 21.4z|R58 16L48 15.2V20.6L57.4 21.4z';
/** A pole in bands of red and white, as those who measure land put it up to see it from afar. */
const ROD = `s79.4 -4H80.6V0H79.4z|${Array.from({ length: 7 }, (_, i) => `${i % 2 ? 'w' : 'r'}77.6 ${i * 16}H80V${i * 16 + 16}H77.6z|${i % 2 ? 'W' : 'R'}80 ${i * 16}H82.4V${i * 16 + 16}H80z`).join('|')}`;
const SCOPE = 's53 27.4L66 24.6L66.9 29.4L53.8 31.4z|S53.8 31.4L66.9 29.4L66.5 27L53.4 29.4z|y65.4 23.6L82 20L83.4 26.6L66.6 29.8z|Y66.6 29.8L83.4 26.6L82.7 23.3L66 26.7z|p81.4 18.8L85.2 18L87 26.8L83 27.7z';
const PLAN = 'b20.6 61.4L48 64.4V88.4L22.4 85z|B75.4 61.4L48 64.4V88.4L73.6 85z|e25 67.4L36 68.6L37 77L44 77.8V84|e52 70L60 69L63 80L70.4 79.2|e27.6 74.4a3 3 0 1 0 6 .6|r58 73a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z';
/** It hangs from the hand that is held up. */
const WATCH = 'e88.2 52V60|Y79.6 69a8.6 8.6 0 1 0 17.2 0a8.6 8.6 0 1 0 -17.2 0z|y79.6 68.2a8.6 8.6 0 1 0 17.2 0a8.6 8.6 0 1 0 -17.2 0z|n81.6 68.2a6.6 6.6 0 1 0 13.2 0a6.6 6.6 0 1 0 -13.2 0z|p87.5 63.2H88.9V68L92.2 70.2L91.4 71.4L87.5 69z';
const UPPER = (a: string, b: string) => `${a}-4.6 -3.4Q-4 -5.4 0 -5.4V23.4Q-3 23.4 -3.6 21z|${b}4.6 -3.4Q4 -5.4 0 -5.4V23.4Q3 23.4 3.6 21z`, FORE = (a: string, b: string) => `${a}-3.6 -2.4Q-3 -4 0 -4V17H-2.8z|${b}3.6 -2.4Q3 -4 0 -4V17H2.8z|w-3.6 14.6H0V18.4H-3.4z|W3.6 14.6H0V18.4H3.4z|${a}0 18V27Q-4.2 26.6 -4 22T0 18z|${b}0 18V27Q4.2 26.6 4 22T0 18z`;
const PIN = 'Y-1.9 .5a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0z|y-1.9 0a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0z';
const layer = (name: string, pieces: string) => `<g class="${name}" filter="url(#paper-cast)">${drawn(pieces)}</g>`, arm = (s: 'l' | 'r') => `<g class="arm ${s}" filter="url(#paper-cast)">${drawn(UPPER('t', 'T'))}<g class="fore">${drawn(FORE('t', 'T'))}${drawn(PIN)}</g>${drawn(PIN)}</g>`;
/** The whole figure. Everything it can hold is there from the start and only shows when its pose asks for it. */
export const surveyor = (pose: Pose): string => `<svg class="fig doll" viewBox="0 -6 98 124" data-pose="${pose}" aria-hidden="true">${layer('rod', ROD)}${layer('', LEGS)}${layer('', GROUND)}${layer('', COAT)}${layer('', HEAD)}${layer('', SCARF)}${layer('hat', HAT)}${layer('scope', SCOPE)}${layer('sheet', PLAN)}${layer('watch', WATCH)}${arm('l')}${arm('r')}<path class="slit" d="M3 116.4L95 115.4L94 119L4 119.6z"/></svg>`;

/** A hand cut out of paper, as they stood in old print: it points to the left, and its sleeve comes from the right. */
export const pointer = (): string => `<svg class="fig" viewBox="0 0 92 46" aria-hidden="true"><g filter="url(#paper-cast)">${drawn('r64 6.6L92 3V24H64z|R64 24H92V43L64 38.6z|w55 7.4L66 6V24H55z|W55 24H66V39.6L55 38z|w57 10L45 8.4Q38 6.4 33.4 11.4L30.6 14.4L6.4 14.8Q1 15.2 1 19Q1 22.8 6.4 23.2L57 24z|W57 24L26 23.4Q22 24.4 22.4 27.4T26.4 30.6Q23.6 32 24.4 34.8T29 37.2Q28.4 40.6 33 41L47 40.4L57 36.6z|w28.6 24.4H43Q45.4 27 43 29.8L28 30Q24.4 29.6 24.6 27.2T28.6 24.4z|w30.6 31H43.4Q45.6 33.6 43 36.4L30.4 36.6Q26.8 36.2 27 33.8T30.6 31z|w34.4 37.4H43.6Q45 39.4 43 40.4L35 40.6Q31.8 40 34.4 37.4z|w46.4 9.6Q41 3.4 35.4 5Q31.4 6.6 33.8 10.4L42.6 17.6Q48 19 49.4 14.6z|W33.8 10.4L42.6 17.6Q48 19 49.4 14.6Q45 16 41.4 13.4z')}</g></svg>`;

/** How far one has come: a ranging rod is put up for every lesson that has begun, and holes wait for the others. */
export const rods = (up: number, all: number): string => `<svg class="fig rods" viewBox="0 0 ${all * 13} 24" style="width:${all * 13}px" aria-hidden="true">${Array.from({ length: all }, (_, i) => { const x = i * 13 + 6.5; return `<path class="slit" d="M${x - 4.4} 20.4L${x + 4.4} 20V22.4L${x - 4} 22.8z"/>${i < up ? drawn([0, 1, 2, 3].map((k) => `${k % 2 ? 'w' : 'r'}${x - 1.9} ${1 + k * 5}H${x}V${6 + k * 5}H${x - 1.9}z|${k % 2 ? 'W' : 'R'}${x} ${1 + k * 5}H${x + 1.9}V${6 + k * 5}H${x}z`).join('|')) : ''}`; }).join('')}</svg>`;
