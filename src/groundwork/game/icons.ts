// Small cut paper pictures, drawn as a few flat shapes each. One line per picture; shapes are separated by ;
// r x y w h [round] [turned]   c x y radius   e x y rx ry [turned]   g corners   p path   l width path (a line)
const C: Record<string, string> = {
  w: '#fcfdf8', cr: '#f6eed8', sn: '#dccfa8', sa: '#f3da98', sd: '#d9b76a', wl: '#edc48f', wo: '#d29a5f', wd: '#a56b3b', br: '#e0714f', bd: '#b54d35', bh: '#f49a78', rd: '#ea5a45', re: '#b93a31', pk: '#f8aea6', pd: '#de837c',
  or: '#f59a3f', go: '#ffd04f', gh: '#ffe99a', gd: '#d99f27', lf: '#57b268', ld: '#2b8553', li: '#b2da67', bl: '#4cc6ca', bh2: '#a8ece6', bu: '#1f93a8', bn: '#0f6d84', mi: '#9ff0da', st: '#a9c8cc', sl: '#dcecea', sk: '#6f959c', ir: '#54767f', cl: '#47666f', co: '#2f4d57', ck: '#1b323b', cu: '#e6905a', ch: '#f8bd94', cd: '#b8623a', te: '#2f9c86', th: '#6fd4b8',
};
const DARK = '#04202a';
const shape = (s: string, fill: string): string => {
  const [k, ...a] = s.split(' '), n = a.map(Number), turn = (x: number, y: number, r?: number) => (r ? ` transform="rotate(${r} ${x} ${y})"` : '');
  if (k === 'r') return `<rect x="${n[0]}" y="${n[1]}" width="${n[2]}" height="${n[3]}" rx="${n[4] || 0.8}" fill="${fill}"${turn(n[0] + n[2] / 2, n[1] + n[3] / 2, n[5])}/>`;
  if (k === 'c') return `<circle cx="${n[0]}" cy="${n[1]}" r="${n[2]}" fill="${fill}"/>`;
  if (k === 'e') return `<ellipse cx="${n[0]}" cy="${n[1]}" rx="${n[2]}" ry="${n[3]}" fill="${fill}"${turn(n[0], n[1], n[4])}/>`;
  if (k === 'g') return `<polygon points="${a.join(' ')}" fill="${fill}" stroke="${fill}" stroke-width="1" stroke-linejoin="round"/>`;
  if (k === 'l') return `<path d="${a.slice(1).join(' ')}" fill="none" stroke="${fill}" stroke-width="${a[0]}" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<path d="${a.join(' ')}" fill="${fill}"/>`;
};
/** Every sheet throws a small hard shadow on the one below it. */
export const cut = (src: string, w: number, extra: Record<string, string> = {}, drop = w / 40): string => src.split(';').map((q) => q.trim()).filter(Boolean).map((q) => {
  const i = q.indexOf(' '), c = q.slice(0, i), rest = q.slice(i + 1), fill = extra[c] ?? C[c] ?? c; return `<g opacity=".3" transform="translate(${(drop * 0.35).toFixed(2)} ${drop.toFixed(2)})">${shape(rest, DARK)}</g>${shape(rest, fill)}`;
}).join('');

const rocks = (a: string, b: string, c: string, d: string) => `${a} g 4,41 7,27 17,20 28,26 30,41;${b} g 7,27 17,20 19,30 12,33;${c} g 22,41 25,27 36,22 45,31 44,41;${d} g 25,27 36,22 35,31 29,33;${a} g 14,22 20,10 31,12 33,23 24,27;${b} g 20,10 31,12 27,19 19,20`;
const ingots = (a: string, b: string, c: string) => `${a} g 2,41 6,29 20,29 23,41;${b} g 6,29 20,29 19,32 7,32;${a} g 25,41 28,29 42,29 46,41;${b} g 28,29 42,29 41,32 29,32;${a} g 13,26 17,14 31,14 35,26;${c} g 17,14 31,14 30,17.5 18,17.5`;
const cloth = (a: string, b: string, c: string, d: string) => `${a} r 5 31 38 10.5 4;${b} r 7 20.5 36 10 4;${c} r 5 9.5 37 10.5 4;${d} l 1.7 M10 13L10 17;${d} l 1.7 M16 13L16 17;${d} l 1.7 M22 13L22 17;${d} l 1.7 M28 13L28 17;${d} l 1.7 M34 13L34 17;${a} e 40 14.7 3 4.2`;
const sack = (a: string, b: string, c: string) => `${a} p M12 16Q5 30 8 41Q24 45 40 41Q43 30 36 16Z;${b} p M12 17Q24 22 36 17L34.5 11.5Q24 15 13.5 11.5Z;${c} g 13.5,11.5 9.5,4 24,8 38.5,4 34.5,11.5`;
const crystals = (a: string, b: string, c: string) => `${c} p M3 42Q24 31 45 42Z;${a} g 9,40 8,23 14,16 20,23 19,40;${b} g 14,16 20,23 19,40 14,40;${a} g 21,40 20,13 27,6 34,13 33,40;${b} g 27,6 34,13 33,40 27,40;${a} g 34,40 34,27 38.5,22 43,27 42,40;${b} g 38.5,22 43,27 42,40 38.5,40`;

export const ICONS: Record<string, string> = {
  timber: 'wd c 14 33 9.8;wl c 14 33 7;wo c 14 33 3.4;wd c 34 33 9.8;wl c 34 33 7;wo c 34 33 3.4;wd c 24 16 9.8;wl c 24 16 7;wo c 24 16 3.4',
  stone: 'sk g 4,41 8,23 20,14 33,20 37,41;st g 8,23 20,14 23,27 13,32;sl g 20,14 33,20 23,27;ir g 25,41 29,29 39,25 45,33 44,41;st g 29,29 39,25 38,32 33,34',
  clay: 'bd p M3 41Q6 21 19 16Q35 11 41 26Q45 33 45 41Z;br p M8 30Q13 18 24 17Q34 17 36 26Q27 21 20 27Q14 33 8 30Z;bh p M14 24Q18 19 25 19.5Q20 21 17 25Z;bl p M9 42Q20 33 33 36Q40 38 44 42Z',
  grain: 'gd l 2.6 M24 42L24 14;gd l 2.4 M24 42Q18 30 12 19;gd l 2.4 M24 42Q30 30 36 19;go e 24 7.5 2.9 5.2;go e 19.9 13.5 2.7 5 -28;go e 28.1 13.5 2.7 5 28;go e 19.9 20.5 2.7 5 -28;go e 28.1 20.5 2.7 5 28;gh e 9.6 13 2.7 5 -26;go e 8 20 2.6 4.6 -50;go e 15 18.5 2.6 4.6 5;gh e 38.4 13 2.7 5 26;go e 40 20 2.6 4.6 50;go e 33 18.5 2.6 4.6 -5;br r 16.5 30 15 5 2.2',
  fish: 'bu g 32,24 45,13 42,24 45,35;bu p M17 14Q23 5 30 14Z;bl p M3 24Q13 10 27 13.5Q35 16 37 24Q35 32 27 34.5Q13 38 3 24Z;sl p M5 26.5Q15 36 27 33.5Q34 31.5 36.5 25.5Q22 32 5 26.5Z;w c 11.5 21.5 3;ck c 11.5 21.5 1.7;bu l 1.8 M19 17Q22.5 23 19 29',
  salt: 'st p M3 41L18 16Q24 8 30 16L45 41Z;w p M3 41L18 16Q24 8 28 14L27 26L19 30L15 41Z;sl g 27,27 34,32 31,41 19,41 21,31;w r 34 36 7 7 1 14;w r 7 37 5.5 5.5 1 -10',
  cattle: 'wd e 8 20 6 3.4 25;wd e 40 20 6 3.4 -25;cr l 3.6 M14 14Q8 12 9 5;cr l 3.6 M34 14Q40 12 39 5;wo p M12 13Q24 7 36 13Q37 27 32.5 36Q24 42 15.5 36Q11 27 12 13Z;w p M20.5 10Q24 9 27.5 10L29 30L19 30Z;pk e 24 35.5 9.5 6.2;ck c 17 22 2;ck c 31 22 2;pd c 20.4 35.5 1.5;pd c 27.6 35.5 1.5',
  wool: 'ck r 14.5 33 3.6 10 1.5;ck r 30 33 3.6 10 1.5;cr c 15 23 8;cr c 25 17 9.5;cr c 35 23 8.5;cr c 19 29 8.5;cr c 31 30 8.5;w c 24 24 9;cl e 9 22 5 7 18;w c 7.8 20.6 1.2',
  coal: rocks('#3d5f6a', '#8fb3ba', '#294650', '#6c8f98'),
  ironore: rocks('bd', 'br', '#8c3d2d', 'bh'),
  nitrates: crystals('#f3d9c4', 'w', 'sd'),
  sulphur: crystals('gd', 'go', '#b98a2a'),
  limestone: 'sn r 4 28 40 14 3;cr r 8 16 32 13 3;w r 13 6 21 11 3;sn l 1.9 M13 23Q17 19.5 21 23Q23 26 20 26.5;sd l 1.9 M27 35.5L36 35.5;sd l 1.9 M10 35.5L18 35.5;sn l 1.7 M27 22L34 22',
  sand: 'sd p M2 41Q15 13 25 13Q35 14 46 41Z;sa p M2 41Q15 13 25 13Q30 14 31 20Q22 24 20 41Z;cr p M8 34Q14 21 24 17Q17 26 15 38Z;cr c 31 32 1.5;cr c 36 37 1.3;cr c 27 37 1.3;cr c 33 26 1.1',
  copperore: rocks('te', 'th', 'cd', 'cu'),
  cotton: 'wd l 2.6 M24 43Q25 35 24 29;ld p M24 32Q10 35 7 25Q18 21 24 32Z;ld p M24 32Q38 35 41 25Q30 21 24 32Z;w c 16 19 8.4;w c 32 19 8.4;w c 24 12 8.6;cr c 24 22 7.8',
  cane: 'lf p M23 15Q14 1 3 8Q14 8 21 19Z;lf p M26 15Q34 1 45 7Q34 8 28 19Z;ld p M24 13Q22 4 27 1Q27 7 26 14Z;li r 11 16 7 27 2;ld r 11 23 7 2.2 1;ld r 11 32 7 2.2 1;li r 20.5 11 7 32 2;ld r 20.5 19 7 2.2 1;ld r 20.5 28 7 2.2 1;ld r 20.5 36 7 2.2 1;li r 30 17 7 26 2;ld r 30 25 7 2.2 1;ld r 30 34 7 2.2 1',
  tea: 'ld p M23 42Q3 36 6 15Q24 17 23 42Z;lf p M25 42Q45 36 43 16Q25 18 25 42Z;li p M24 31Q14 16 24 3Q34 16 24 31Z;mi l 1.6 M12 21Q19 28 22 38;mi l 1.6 M37 22Q30 28 26 38;lf l 1.6 M24 9L24 27',
  bark: 'cd r 4 9 39 12 6 -10;cu r 6 10.5 34 4.6 2.3 -10;wl e 41.5 11.6 3.2 5.6 -10;cd e 41.5 11.6 1.4 2.8 -10;cd r 4 26 39 12 6 -10;cu r 6 27.5 34 4.6 2.3 -10;wl e 41.5 28.6 3.2 5.6 -10;cd e 41.5 28.6 1.4 2.8 -10;lf p M10 41Q14 32 25 35Q20 45 10 41Z',
  ice: 'w g 24,5 43,14.5 24,24 5,14.5;bh2 g 5,14.5 24,24 24,44 5,34;bl g 43,14.5 24,24 24,44 43,34;w l 2.2 M10 22.5L17 26;w l 2.2 M10 28L13.5 29.8;bh2 l 1.6 M29 13L35 16',
  rubber: 'wd r 14 3 20 40 2.4;wo r 14 3 8 40 2.4;cr l 2.6 M15 12L33 18;cr l 2.6 M15 19L33 25;w l 2.4 M31 26L31 32;sk p M22 31L40 31L37.5 43L24.5 43Z;w e 31 31.4 9 2.6',
  fruit: 'wd l 2.8 M21 16Q20 10 22.5 5;or c 21 28.5 14.5;#ffbe73 e 16 22 5.4 3.8 -32;br p M31 18Q39 28 30 40Q24 44 18 42.5Q33 38 31 18Z;lf p M22 14Q26 2 42 5Q37 17 22 14Z;ld l 1.5 M25 12.5Q31 10 37 8',
  oil: 'ir r 8 7 32 36 4;sk r 8 7 32 7 3;co r 8 19 32 2.8 1;co r 8 33 32 2.8 1;go p M24 17Q32 26 32 30.5A8 8 0 0 1 16 30.5Q16 26 24 17Z;gh e 21 30 1.8 3.4 15',
  bauxite: rocks('#c4472f', 'or', 'bd', 'ch'),
  uranium: rocks('co', 'cl', 'ck', 'sk') + ';li g 12,40 13,31 17,27 21,31 20,40;gh g 17,27 21,31 20,40 17,40;li g 30,40 30,34 33.5,30 37,34 37,40',
  brine: 'cr e 24 31 21.5 12;bl e 24 31 17 8.4;bh2 e 20 29 9 3.6;w g 32,20 36,10 41,20;w g 7,23 11,15 15,23;w c 36 35 2;w c 12 36 1.6',
  scrap: 'cd r 3 30 34 6 1.4 -14;ir l 7 M13 17A10 10 0 1 1 12.9 17.2Z;sk c 13 27 5.4;ck c 13 27 2.6;st r 24 8 7 32 1.4 24;sl r 24.5 8 2.6 32 1 24;bd r 28 34 17 8 1.6 8',
  planks: 'wd r 3 32 41 8.6 1.6;wo r 4 21.5 41 8.6 1.6 -4;wl r 2.5 11 41 8.6 1.6 3;wo l 1.4 M9 14.5L24 15.2;wo l 1.4 M29 16.4L37 17;wd l 1.3 M11 26.8L28 25.6;wo l 1.4 M10 36.4L30 36.4',
  bricks: 'bd r 2.5 30 20.5 12 1.8;br r 25 30 20.5 12 1.8;bh r 25 30 20.5 3.6 1.5;br r 2.5 30 20.5 3.6 1.5;br r 13.5 16 20.5 12 1.8;bh r 13.5 16 20.5 3.6 1.5',
  iron: ingots('#65878f', '#8fb0b5', 'sl'),
  tools: 'wd r 21.7 13 5 31 2.2 -40;st g 4,15 15,7 23,16 12,28;sl g 4,15 15,7 17,9.4 6,17.6;wo r 21.7 13 5 31 2.2 40;ir r 23 11.5 21 11 2.6 40;sk r 23.4 10.8 21 4 2 40',
  flour: `${sack('cr', 'sn', 'w')};gd l 2 M24 38L24 26;go e 20.2 30.5 2.1 3.8 -30;go e 27.8 30.5 2.1 3.8 30;go e 24 25 2.1 3.8`,
  saltfish: 'bl p M14 25L12 11L6 3L16.5 6L25 3L20 11L21.5 25Z;bu p M26 25L28 12L23 5L32 8L41 4L35 13L34 25Z;wo p M8 21L40 21L37 43L11 43Z;wl p M8 21L18 21L18.5 43L11 43Z;wd r 8.6 26 30.8 3.2 1.2;wd r 10 36 28 3.2 1.2',
  meat: '#cf4c42 p M7 31Q2 16 15 9Q30 3 37 16Q40 26 31 33Q18 41 7 31Z;pk e 18 22 10 7.6 -20;w e 17 21.8 3.6 2.8;w l 5 M32 29L40 37;w c 42 35 3.4;w c 39 40 3.4',
  leather: 'cd p M13 4L20 10L28 10L35 4L42 10L37 17L38 30L45 36L38 43L30 37L18 37L10 43L3 36L10 30L11 17L6 10Z;cu p M18.5 14L29.5 14L32 22L32 32L16 32L16 22Z;ch l 1.7 M20.5 18.5L20.5 28;ch l 1.7 M27.5 18.5L27.5 28',
  woollens: cloth('re', 'rd', '#f58a76', 'w'),
  powder: 'wd p M10 11Q24 7 38 11Q43 26 38 42Q24 46 10 42Q5 26 10 11Z;wo p M10 11Q24 7 30 9Q34 26 30 44Q18 45 10 42Q5 26 10 11Z;ck l 2.8 M8.2 18Q24 22.5 39.8 18;ck l 2.8 M8.2 35Q24 39.5 39.8 35;ck e 24 10.6 13 3.2;or p M24 21Q31 26 28 32Q24 35.5 20 32Q17 28 21.5 26Q21.5 23 24 21Z',
  tar: 'wo p M8 15L40 15L37 43L11 43Z;wl p M8 15L18 15L18.5 43L11 43Z;wd r 9.6 34 29 3.4 1.2;ck e 24 15 16 5.2;ck p M12 16Q12 28 16 28Q20 28 20 17Z;ck p M26 17Q26 36 30.5 36Q35 36 35 16Z;cl e 20 13.6 6 1.6',
  coke: 'or e 24 41 20 3.6;cl g 4,41 8,26 18,20 27,27 28,41;st g 8,26 18,20 19,30 12,33;ir g 22,41 26,26 36,22 45,31 44,41;st g 26,26 36,22 35,30 29,33;cl g 14,22 21,10 32,13 32,24 24,27;sl g 21,10 32,13 27,20 19,20',
  tallow: 'cr r 11 19 12 24 2.2;w r 11 19 5 24 2.2;sn r 27 26 11 17 2.2;cr r 27 26 4.6 17 2.2;wd l 1.8 M17 19L17 15;wd l 1.8 M32.5 26L32.5 22;or p M17 3Q23.5 11 20.4 15.6Q17 18 13.6 15.6Q10.5 11 17 3Z;gh p M17 9Q19.6 13 17 16Q14.4 13 17 9Z;or p M32.5 12Q38 18.6 35.4 22.4Q32.5 24.4 29.6 22.4Q27 18.6 32.5 12Z;gh p M32.5 17Q34.6 20 32.5 22.6Q30.4 20 32.5 17Z',
  rails: 'wd r 3 35 42 6 1.4;wd r 8 25.5 32 5 1.3;wd r 12 17 24 4.2 1.2;wd r 15 9.6 18 3.4 1;sl l 3.8 M19 5L9 44;sl l 3.8 M29 5L39 44;sk l 1.2 M20.8 5L11.4 44;sk l 1.2 M30.8 5L41.2 44',
  engines: 'ir r 4 35 40 8 2;sk r 25 21 18 14 2;cu r 28 14 13 8.6 2.4;ch r 28 14 13 3 1.5;ck r 33 6 3.4 9 1;rd l 4.4 M17 9.6A13 13 0 1 1 16.9 9.6Z;st l 2.4 M17 11L17 34;st l 2.4 M5.4 22.6L28.6 22.6;st l 2 M9 14.6L25 30.6;st l 2 M25 14.6L9 30.6;go c 17 22.6 3.8;sl l 2.8 M17 22.6L34 18',
  cement: `${sack('st', 'sk', 'sl')};ir r 15 27 18 9 1.6;sl r 17.5 29.6 13 1.6 .6;sl r 17.5 32.4 8 1.6 .6`,
  soda: 'bh2 r 9 13 30 30 6;w p M12 27Q24 21 36 27L36 37Q36 40.4 32.6 40.4L15.4 40.4Q12 40.4 12 37Z;bl r 12 9 24 5.6 1.8;wo r 14.5 3.5 19 7 2;w l 2.2 M13.4 18.5L13.4 23',
  glass: 'th r 4 7 24 34 2 -7;bh2 r 6.4 9.6 19.2 28.8 1.4 -7;w l 2.6 M11.5 29L20 14.5;w l 2 M17 31L22 22.5;ld p M31 20L31 9L38 9L38 20Q44 23.5 44 29.5L44 43.4L25 43.4L25 29.5Q25 23.5 31 20Z;lf p M31 20L31 9L34 9L34 21Q30 25 30 31L30 43.4L25 43.4L25 29.5Q25 23.5 31 20Z;wo r 31.4 4.6 6.2 5 1.2',
  soap: 'pd r 4 23 40 19 6;pk r 4 20 40 18 6;w r 12 24.5 24 8.6 3.6;pk r 14 26.5 20 4.6 2;bh2 c 14 11.5 6;w c 12 9.6 1.8;mi c 27 7.4 4.2;w c 25.8 6.2 1.2;bh2 c 36.5 13 3.4',
  cottons: cloth('bn', 'bu', 'bl', 'w'),
  copper: 'cd c 16 28 14.5;cu c 16 28 11.6;cd c 16 28 8.4;ch c 16 28 5.4;ck c 16 28 2.4;cu r 16 34.5 30 8 1.6;ch r 16 34.5 30 2.8 1.2;cd r 26 24 19 8 1.6 -16;cu r 26 24 19 3 1.2 -16',
  paper: 'st r 11 9 28 34 1.8 9;sl r 10 7 28 34 1.8 3;w r 8 5 28 35 1.8 -4;sk l 1.7 M14 14.4L29 13.4;sk l 1.7 M14.5 20.4L29.5 19.4;sk l 1.7 M15 26.4L30 25.4;sk l 1.7 M15.4 32.4L24 31.8',
  sugar: 'w p M24 3Q28 3 29.4 8L38 36L10 36L18.6 8Q20 3 24 3Z;sl p M24 3Q28 3 29.4 8L38 36L28 36Q28 18 24 3Z;bu p M8 27L40 27L43 43L5 43Z;bn p M27 27L40 27L43 43L28 43Z;cr r 14 32 13 6.6 1',
  medicine: 'cd r 10 16 28 27.4 5;cu r 12.4 18.4 5 22.6 2.4;cd r 17.5 9 13 9 1.4;wl r 16 3.6 16 7 1.6;cr r 13 23 22 14.6 1.6;ld r 22 25.4 4.2 9.8 .9;ld r 19.2 28.2 9.8 4.2 .9',
  steel: 'sk g 17,5 44,5 44,12 35,12 35,34 44,34 44,41 17,41 17,34 26,34 26,12 17,12;st g 4,8 31,8 31,15 22,15 22,36 31,36 31,43 4,43 4,36 13,36 13,15 4,15;sl g 4,8 31,8 31,10.6 4,10.6;sl g 4,36 13,36 13,38 4,38',
  cable: 'ck c 22 23 18.6;or l 3 M22 9.6A13.4 13.4 0 1 1 21.9 9.6Z;cl l 2.6 M22 14.2A8.8 8.8 0 1 1 21.9 14.2Z;bn c 22 23 5;ck l 6 M34 36Q38 43 44 41;cu l 3.4 M43 41.4L46.6 39.6;or l 1.6 M35 39Q38 42 41 42',
  motors: 'ir r 4 37 34 6 2;bu r 5 13 31 25 7;bl r 5 13 31 9 6;bn l 2 M11 25L11 34;bn l 2 M16 25L16 34;bn l 2 M30.5 25L30.5 34;ir r 1.5 19 5 13 2;st r 35 21.6 11 6.4 1.8;ir r 13 7 15 8 2;go g 25,16 16,27.4 21.6,27.4 18.4,36.6 28.6,24.6 22.8,24.6',
  lamps: 'go c 24 19 15;gh e 19 13.6 6.4 5 -35;or l 2.2 M18.6 31L20.6 19.6L24 24.4L27.4 19.6L29.4 31;sk r 16.6 31.6 14.8 5 1.8;ir r 17.8 36.8 12.4 4.4 1.6;ck r 20.6 41.2 6.8 3.4 1.4',
  dynamite: 'wd l 2.2 M24 16Q23 7 31 8Q37 9 38.6 5;or c 40 4.6 3.6;gh c 40 4.6 1.8;re r 6 15 11 28.4 3.4;rd r 6 15 5 28.4 2.6;re r 31 15 11 28.4 3.4;rd r 31 15 5 28.4 2.6;re r 18.5 15 11 28.4 3.4;rd r 18.5 15 5 28.4 2.6;cr r 4 25 40 7 1.4;ck l 1.8 M11 28.5L36 28.5',
  tins: 'sk p M8 10L40 10L40 39Q24 47 8 39Z;st p M8 10L20 10L20 43Q13 42 8 39Z;rd p M8 18Q24 25 40 18L40 33.4Q24 41 8 33.4Z;sl e 24 10 16 5;st e 24 10 12 3.4;cr e 22 29.6 7.6 3.8;cr g 28,29.6 35,25.4 35,33.4;ck c 18 28.6 1',
  clothes: 'bu p M16 5L24 10L32 5L46 14L39.6 24L35 21L35 43.4L13 43.4L13 21L8.4 24L2 14Z;bn p M24 10L32 5L46 14L39.6 24L35 21L35 43.4L24 43.4Z;cr g 18.4,6.6 24,19 29.6,6.6 24,10.4;go c 21.4 25 1.6;go c 21.4 31 1.6;go c 21.4 37 1.6;bl r 27.4 28 5.6 5 1',
  fertiliser: `${sack('cr', 'lf', 'w')};ld l 2.2 M24 40L24 29;lf p M24 34Q14 34 13 25Q23 24 24 34Z;li p M24 31Q25 21 35 22Q35 32 24 31Z`,
  fuel: 're p M8 12L27 5L39 13L39 43.4L8 43.4Z;rd p M8 12L27 5L30 7L30 43.4L8 43.4Z;ck r 29.6 5 8 6 1.6 32;re l 2.4 M13 20L25 37;re l 2.4 M25 20L13 37;cr r 12 13.4 11 3 1.4 -18',
  bitumen: 'co p M17 6L31 6L46 43L2 43Z;cl p M17 6L21 6L10 43L2 43Z;go g 23.2,9 24.8,9 25.2,16 22.8,16;go g 22.6,20 25.4,20 26,29 22,29;go g 21.8,33 26.2,33 27,43 21,43',
  concrete: 'sl g 3,17 24,8 45,17 24,26;st g 3,17 24,26 24,44 3,34;sk g 45,17 24,26 24,44 45,34;ir e 16 17 5 2.2;ir e 32 17 5 2.2;sl c 10 28 1;sl c 16 34 1',
  trucks: 'rd r 2.6 12 26 23 2;#f58a76 r 2.6 12 26 6 2;bu p M29.6 18L38 18L45.6 27L45.6 36L29.6 36Z;bh2 g 33,21 37,21 42,27 33,27;ck r 3 34 42 3 1;ck c 12 38 6;st c 12 38 2.6;ck c 36 38 6;st c 36 38 2.6',
  radios: 'st l 2 M33 14L42 3;wd r 3 13 42 30 5;wo r 6 16 36 24 3;ck c 17 28 8.4;cl c 17 28 5.6;ck c 17 28 2;gh r 29 19.4 10 6 1.2;rd l 1.6 M34.6 19.6L34.6 25.2;cr c 31.4 33 3;cr c 38 33 2.2',
  aluminium: ingots('st', 'sl', 'w'),
  aircraft: 're g 2,28 21,17 27,17 46,28 46,32 27,28 21,28 2,32;w e 24 23.6 4.8 19.6;re g 16,42 24,35 32,42 32,45 16,45;sl p M24 4Q28.8 8 28.8 23.6Q28.8 38 24 43.2Z;bu e 24 13 2.6 4;ck l 2.4 M17 4.4L31 4.4',
  plastics: 'go r 4 22 19 21 2.4;gh r 4 22 19 5 2;go r 7 17.6 5 5 1;go r 15 17.6 5 5 1;rd p M31 14L31 6L39 6L39 14Q44 18 44 24L44 40Q44 43.4 40.6 43.4L29.4 43.4Q26 43.4 26 40L26 24Q26 18 31 14Z;#f58a76 l 2.4 M30.4 25L30.4 37;w r 30.4 2.6 9.2 5 1.4',
  chips: 'gd r 5 13 38 3 1;gd r 5 20 38 3 1;gd r 5 27 38 3 1;gd r 5 34 38 3 1;co r 10 8 28 34 3;cl r 13 11 22 28 2;mi r 18 18 12 13 1.6;te r 21 21 6 7 1;w c 16 14 1.4',
  rods: 'sk r 8 8 8 35 2.4;sk r 20 5 8 38 2.4;sk r 32 8 8 35 2.4;li r 9.6 13 4.8 24 2;li r 21.6 11 4.8 26 2;li r 33.6 13 4.8 24 2;st r 5 36.4 38 6 1.6',
  panels: 'ir g 22,34 27,34 29,44 20,44;bn g 9,8 46,8 39,36 2,36;bu g 11,10.4 26.6,10.4 23,21 8.2,21;bu g 29,10.4 43,10.4 40.2,21 25.4,21;bl g 7.4,23.4 22.4,23.4 19,33.6 4.8,33.6;bu g 24.8,23.4 39.6,23.4 37,33.6 21.4,33.6',
  batteries: 'st r 11 6 9 7 1.4;st r 28 6 9 7 1.4;co r 5 11 38 32 4;rd r 5 11 38 9 4;li r 10 25 6 12 1.2;li r 18.6 25 6 12 1.2;li r 27.2 25 6 12 1.2;cl r 35.6 25 3.6 12 1.2',
  turbines: 'sl g 22.6,20 25.4,20 27.4,45 20.6,45;w p M24 18Q18 9 22.6 0Q28 8 24 18Z;w p M24 18Q35 18.6 40.4 28Q30 28 24 18Z;w p M24 18Q18 27.6 7.6 28Q12.6 18.8 24 18Z;or c 24 18 3',
};

/** Buildings where things are made, 120 wide and 84 high. R: the roof, D: its dark side, by what the works belongs to. */
const puff = (x: number, y: number, s = 1) => `sl c ${x + 5 * s} ${y - 7 * s} ${5 * s};w c ${x + 13 * s} ${y - 11 * s} ${7 * s};sl c ${x + 24 * s} ${y - 13 * s} ${6 * s}`;
const HOUSES = {
  wheel: 'lf e 62 78 54 7;bl p M2 80Q18 72 42 76L46 84L2 84Z;wl r 36 42 60 36 1.5;wo r 72 42 24 36 1.5;R g 28,44 60,16 78,16 104,44;D g 78,16 104,44 86,44 64,16;wd r 58 58 11 20 1;go r 42 50 9 9 1;go r 79 50 9 9 1;bd r 84 14 8 18 1;wd l 4 M27 42A17 17 0 1 1 26.9 42Z;wo l 2.6 M27 43L27 75;wo l 2.6 M11 59L43 59;wo l 2.6 M16 48L38 70;wo l 2.6 M38 48L16 70;go c 27 59 3.4',
  kiln: `${puff(44, 14)};lf e 62 78 54 7;cr r 66 50 40 28 1.5;sn r 90 50 16 28 1.5;R g 60,52 72,36 104,36 112,52;D g 90,36 104,36 112,52 96,52;wd r 74 60 10 18 1;go r 92 57 8 8 1;br p M20 78Q14 52 32 38L36 14L52 14L56 38Q74 52 68 78Z;bh p M20 78Q14 52 32 38L36 14L41 14L40 40Q28 54 32 78Z;bd r 34 12 20 5 1.6;bd l 2.6 M27 44Q44 49 61 44;ck p M33 78L33 66Q44 54 55 66L55 78Z;or p M37 78L37 69Q44 61 51 69L51 78Z;gh e 44 76 4.6 3.4`,
  yard: 'lf e 62 78 54 7;cr r 26 44 58 34 1.5;sn r 62 44 22 34 1.5;R g 18,46 34,20 72,20 92,46;D g 60,20 72,20 92,46 72,46;bd r 68 10 8 18 1;wd r 46 56 14 22 1;go r 32 53 9 9 1;go r 68 53 9 9 1;wo r 88 62 16 16 1.6;wl r 88 62 16 5 1.6;wd p M100 78L100 66Q107 63 114 66L114 78Z;wo l 2 M100 71L114 71',
  steam: `${puff(92, 10)};lf e 62 78 56 7;bd r 86 8 11 50 1;br r 86 8 5 50 1;ck r 84.6 6 13.8 5 1.4;br r 14 46 88 32 1.5;bd r 78 46 24 32 1.5;R g 14,48 14,28 36,48;D g 14,28 36,48 30,48 14,33;R g 36,48 36,28 58,48;D g 36,28 58,48 52,48 36,33;R g 58,48 58,28 80,48;D g 58,28 80,48 74,48 58,33;go r 20 54 9 10 1;go r 34 54 9 10 1;go r 62 54 9 10 1;ck r 47 58 12 20 1.4;go r 84 58 11 8 1`,
  current: 'lf e 62 78 56 7;st l 2.2 M104 78L108 14;st l 2.2 M116 78L112 14;st l 2 M100 26L118 26;st l 2 M102 38L118 38;cr r 10 40 84 38 1.5;sn r 70 40 24 38 1.5;R g 6,42 14,28 90,28 98,42;D g 74,28 90,28 98,42 82,42;bh2 r 16 48 50 12 1.2;w l 1.4 M29 48L29 60;w l 1.4 M41 48L41 60;w l 1.4 M54 48L54 60;ck r 22 65 13 13 1.2;go r 74 50 13 9 1;go g 52,62 44,71 49,71 46,79 56,69 51,69',
  ovens: `${puff(90, 10)};lf e 62 78 56 7;bd r 88 8 11 40 1;br r 88 8 5 40 1;ck r 86.6 6 13.8 5 1.4;br p M8 78L12 40L108 40L112 78Z;bd p M88 40L108 40L112 78L90 78Z;bh g 12,40 108,40 108.6,46 11.4,46;ck p M17 78L17 63Q27 49 37 63L37 78Z;or p M20 78L20 65.6Q27 54.6 34 65.6L34 78Z;gh e 27 75.4 5.4 4.6;ck p M45 78L45 63Q55 49 65 63L65 78Z;or p M48 78L48 65.6Q55 54.6 62 65.6L62 78Z;gh e 55 75.4 5.4 4.6;ck p M73 78L73 63Q83 49 93 63L93 78Z;or p M76 78L76 65.6Q83 54.6 90 65.6L90 78Z;gh e 83 75.4 5.4 4.6;ir r 6 35 80 4.6 1;ck g 24,19 60,19 54.6,33 29.4,33;co p M27 20Q34 7 42 10Q52 6 57 20Z;cl c 36 14 3.2;cl c 46 13 2.6;st c 34 34 4;ck c 34 34 1.8;st c 50 34 4;ck c 50 34 1.8`,
  furnace: `${puff(52, 10, 1.1)};lf e 62 78 56 7;wd r 82 30 4 48 1;wd r 105 30 4 48 1;wd l 2.4 M86 74L105 34;wo g 60,25 114,25 114,30.4 60,30.4;sk r 84 13 20 10 1.6;co p M85.4 14Q94 4 102.6 14Z;ck c 89 25 2.8;ck c 99 25 2.8;br p M26 78L35 22L65 22L74 78Z;bd p M55 22L65 22L74 78L60 78Z;bh p M26 78L35 22L39.6 22L32 78Z;ck r 32 33 36.4 3.6 1;ck r 29 48 42.4 3.6 1;or p M39 18Q38 8 45 10Q48 0 55 7Q62 6 61 18Z;gh p M44 18Q44 10 49.4 12Q54 8 56.4 18Z;ck r 33 16.6 34 6.6 1.4;ck p M39 78L39 64Q50 53 61 64L61 78Z;or p M42.6 78L42.6 66Q50 58 57.4 66L57.4 78Z;gh e 50 75.6 5 4.4;or g 44,78 56,78 68,83.4 36,83.4;cr r 3 56 21 22 1.4;R g -1,58 6,45 22,45 27,58;go r 9 63 7 8 1`,
  smelter: `${puff(48, 12)};lf e 62 78 54 7;cu p M14 78Q10 52 30 38L35 12L51 12L56 38Q76 52 72 78Z;cd p M44 12L51 12L56 38Q76 52 72 78L56 78Q59 52 46 40Z;ch p M14 78Q10 52 30 38L35 12L39 12L37 40Q22 54 24 78Z;ck r 32 9.4 22 5.4 1.6;cd l 2.6 M24 45Q43 50 62 45;ck p M31 78L31 65Q43 52 55 65L55 78Z;te p M35 78L35 67.4Q43 58 51 67.4L51 78Z;th p M39 78Q38 69 43 63Q48 69 47 78Z;w e 43 76 2.4 2.6;cr r 74 54 36 24 1.4;sn r 98 54 12 24 1.4;te g 70,56 80,42 104,42 114,56;bn g 94,42 104,42 114,56 99,56;go r 80 60 8 8 1;cu r 82 73 15 6 1.6;ch r 82 73 15 2.2 1;cu r 99 73 15 6 1.6;ch r 99 73 15 2.2 1;cu r 90.6 67 15 6 1.6;ch r 90.6 67 15 2.2 1`,
  rolling: `${puff(16, 10)};lf e 62 78 56 7;bd r 10 8 11 50 1;br r 10 8 5 50 1;ck r 8.6 6 13.8 5 1.4;cr r 6 42 108 36 1.4;sn r 92 42 22 36 1.4;R g 0,45 52,16 72,16 120,45;D g 62,16 72,16 120,45 102,45;ck p M20 78L20 56Q56 46 92 56L92 78Z;ir r 34 53 9 25 1.4;ir r 68 53 9 25 1.4;st c 38.5 59 6.4;sk c 38.5 59 2.4;st c 38.5 73.4 6.4;sk c 38.5 73.4 2.4;st c 72.5 59 6.4;sk c 72.5 59 2.4;st c 72.5 73.4 6.4;sk c 72.5 73.4 2.4;or r 14 64.4 92 4 1;gh r 24 65 62 1.8 .8;gh r 100 52 8 7 1`,
};
const ROOFS: Record<string, [string, string]> = { food: ['#f5b342', '#d08f25'], cloth: ['#e8637c', '#c14862'], wood: ['#7fc05c', '#5a9c44'], kiln: ['#e0714f', '#b54d35'], metal: ['#4f98a8', '#377786'], chem: ['#ffd04f', '#d99f27'], spark: ['#5fd3bf', '#38a996'], motor: ['#f59a3f', '#cf7521'] };
export type House = keyof typeof HOUSES;

/** Larger pictures for things to build, 200 wide and 130 high. */
const row = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join(';');
const home = (x: number, y: number, s: number, wall: string, roof: string, dark: string) => `${wall} r ${x} ${y} ${20 * s} ${24 * s} 1;${roof} g ${x - 3 * s},${y + 1} ${x + 10 * s},${y - 13 * s} ${x + 23 * s},${y + 1};${dark} g ${x + 10 * s},${y - 13 * s} ${x + 23 * s},${y + 1} ${x + 15 * s},${y + 1};go r ${x + 4 * s} ${y + 7 * s} ${5 * s} ${6 * s} .8;go r ${x + 11.5 * s} ${y + 7 * s} ${5 * s} ${6 * s} .8`;
const PICTURES = {
  town: `lf e 100 116 92 13;${home(26, 74, 1.4, 'cr', 'rd', 're')};${home(132, 74, 1.4, 'cr', 'bu', 'bn')};cr r 88 46 22 66 1;sn r 102 46 8 66 1;rd g 84,48 99,14 114,48;re g 99,14 114,48 104,48;go r 94 56 10 12 5;${home(62, 84, 1.2, 'w', 'or', 'br')};${home(112, 88, 1.1, 'w', 'rd', 're')};wd r 15 88 4 24 1;ld c 17 82 12;lf c 14 78 7;wd r 182 90 4 22 1;ld c 184 84 11;lf c 181 80 6`,
  light: `bn e 100 116 92 13;${home(26, 74, 1.4, 'cr', 'rd', 're')};${home(132, 74, 1.4, 'cr', 'bu', 'bn')};cr r 88 46 22 66 1;sn r 102 46 8 66 1;rd g 84,48 99,14 114,48;re g 99,14 114,48 104,48;go r 94 56 10 12 5;${home(62, 84, 1.2, 'w', 'or', 'br')};${home(112, 88, 1.1, 'w', 'rd', 're')};${row(3, (i) => `ck l 3 M${20 + i * 80} 116L${20 + i * 80} 66;gh c ${20 + i * 80} 60 12;w c ${20 + i * 80} 60 6.4`)}`,
  train: `bu p M0 122Q50 112 100 118T200 116L200 130L0 130Z;${row(4, (i) => `st p M${2 + i * 49} 62L${51 + i * 49} 62L${51 + i * 49} 122L${42 + i * 49} 122L${42 + i * 49} 92Q${26.5 + i * 49} 70 ${11 + i * 49} 92L${11 + i * 49} 122L${2 + i * 49} 122Z`)};sl r 0 57 200 8 1;sk r 0 64 200 2.4 .6;${row(2, (i) => `rd r ${14 + i * 42} 30 38 24 2;#f58a76 r ${14 + i * 42} 30 38 6 2;gh r ${19 + i * 42} 38 7 8 1;gh r ${29.5 + i * 42} 38 7 8 1;gh r ${40 + i * 42} 38 7 8 1;ck c ${22 + i * 42} 54 4.4;ck c ${44 + i * 42} 54 4.4`)};ir r 100 26 26 28 2;bh2 r 106 31 13 10 1;ck r 97 22 32 5 2;bu r 126 34 42 18 5;bl r 126 34 42 6 3;ck r 152 18 9 18 1.4;ck c 112 53 6;ck c 134 53 5.4;ck c 156 53 5.4;st l 2.4 M112 53L156 53;go c 170 42 3.4;w c 146 11 7;sl c 133 7 8;w c 117 8 6`,
  bridge: 'bl p M0 104Q50 94 100 100T200 98L200 130L0 130Z;bu p M0 114Q50 106 100 111T200 108L200 130L0 130Z;ld p M0 62L34 62L46 104L44 130L0 130Z;ld p M200 62L166 62L154 104L156 130L200 130Z;lf p M0 56L36 56L42 66L0 66Z;lf p M200 56L164 56L158 66L200 66Z;st p M30 58Q100 38 170 58L170 74L160 74L160 112L148 112Q146 76 124 76Q104 76 104 112L96 112Q96 76 76 76Q54 76 52 112L40 112L40 74L30 74Z;sl p M28 54Q100 34 172 54L172 61Q100 41 28 61Z;wo r 86 26 30 14 2;wl r 86 26 30 4 2;ck c 93 41 4.4;ck c 110 41 4.4;wd e 129 34 9 5;wd g 134,30 139,22 141,31;ck l 2 M124 38L123 44;ck l 2 M133 38L134 44',
  ship: 'bl p M0 96Q50 86 100 92T200 90L200 130L0 130Z;co p M34 78L162 78L148 108L48 108Z;rd p M43 97L153 97L148 108L48 108Z;cr r 66 60 66 19 2;w r 78 46 40 15 2;bu r 82 50 8 6 1;bu r 95 50 8 6 1;bu r 108 50 8 6 1;go c 74 69 3;go c 86 69 3;go c 98 69 3;go c 110 69 3;go c 122 69 3;or r 90 20 13 27 1.4;ck r 90 20 13 7 1.4;w c 110 14 6;sl c 122 10 8;w c 137 10 6;wd l 2.6 M50 78L50 38;rd g 50,38 66,43 50,48;bu p M0 108Q50 98 100 104T200 102L200 130L0 130Z;w l 2 M28 110Q38 106 48 110;w l 2 M150 112Q160 108 170 112',
  poles: `lf e 100 118 94 10;${row(3, (i) => `wd r ${32 + i * 66} 34 5 82 1.2;wo r ${18 + i * 66} 42 33 5 1.4;wo r ${21 + i * 66} 54 27 5 1.4;bh2 c ${22 + i * 66} 39 3.4;bh2 c ${47 + i * 66} 39 3.4;bh2 c ${25 + i * 66} 51 3;bh2 c ${44 + i * 66} 51 3`)};cu l 1.8 M0 30Q11 40 22 38Q55 58 88 38Q121 58 154 38Q180 54 200 44;cu l 1.8 M0 36Q24 48 47 38Q80 58 113 38Q146 58 179 38L200 46;ld c 78 110 8;ld c 142 112 7`,
  dam: 'ld p M0 26L40 34L58 130L0 130Z;ld p M200 26L160 34L142 130L200 130Z;lf p M0 20L38 28L44 40L0 34Z;lf p M200 20L162 28L156 40L200 34Z;bl p M38 32L162 32L160 46L40 46Z;sl p M36 42Q100 58 164 42L146 126Q100 132 54 126Z;st p M100 50Q134 49 164 42L146 126Q124 130 100 129Z;w p M36 39Q100 55 164 39L164 47Q100 63 36 47Z;bh2 p M72 60L82 61L84 128L68 127Z;bh2 p M118 61L128 60L132 127L116 128Z;bh2 p M95 62L105 62L107 129L93 129Z;w e 76 127 15 4.4;w e 100 129 15 4.4;w e 124 127 15 4.4',
  field: 'lf e 100 104 96 26;li g 12,104 58,84 98,98 48,122;lf l 2.4 M24 105L62 89;lf l 2.4 M34 111L74 93;lf l 2.4 M46 116L86 97;go g 92,122 130,98 178,102 150,126;gd l 2.4 M106 120L140 100;gd l 2.4 M122 122L156 102;gd l 2.4 M138 124L170 104;cr r 74 52 48 36 1.4;sn r 106 52 16 36 1.4;rd g 66,54 80,26 114,26 130,54;re g 102,26 114,26 130,54 114,54;wd r 88 64 16 24 1.2;wo r 88 64 7 24 1.2;wd r 150 62 4 30 1;ld c 152 54 14;lf c 148 48 8;wd r 38 58 4 24 1;ld c 40 50 12;lf c 37 45 7',
  hall: `${puff(150, 22, 1.5)};${puff(24, 26, 1.2)};lf e 100 116 94 12;bd r 144 20 15 76 1.4;br r 144 20 7 76 1.4;ck r 142 17 19 7 1.8;bd r 20 28 11 68 1.4;ck r 18.4 25 14 6 1.6;br r 14 68 172 48 1.6;bd r 146 68 40 48 1.6;${row(5, (i) => `bu g ${14 + i * 30},70 ${14 + i * 30},42 ${44 + i * 30},70;bl g ${14 + i * 30},42 ${44 + i * 30},70 ${36 + i * 30},70 ${14 + i * 30},49`)};${row(4, (i) => `go r ${22 + i * 20} 80 12 14 1.2`)};ck p M108 116L108 92Q120 80 132 92L132 116Z;or p M113 116L113 96Q120 88 127 96L127 116Z;go r 154 82 10 12 1.2;go r 169 82 10 12 1.2`,
  plan: 'bn r 30 14 140 104 4 -3;bu r 34 12 134 102 3 1;mi l 1.4 M48 28L154 28;mi l 1.4 M48 100L154 100;mi l 3 M82 38A26 26 0 1 1 81.9 38Z;mi l 2 M82 50A14 14 0 1 1 81.9 50Z;mi l 2.4 M82 64L128 52;mi l 2.4 M118 44L148 44L148 60L118 60Z;mi l 2 M133 60L133 84;mi l 2 M118 84L148 84;mi c 82 64 3;or r 144 86 7 38 2 -38;cr g 162,118 170,122 163,126;cr r 22 8 14 10 1.4 -20;cr r 162 4 14 10 1.4 24',
};
export type Picture = keyof typeof PICTURES;

const svg = (w: number, h: number, body: string, cls: string) => `<svg class="${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${body}</svg>`;
export const icon = (id: string, cls = 'icon'): string => svg(48, 48, cut(ICONS[id] ?? 'sk c 24 24 14', 48), cls);
export const house = (kind: House, fam: string): string => svg(120, 84, cut(HOUSES[kind], 120, { R: ROOFS[fam][0], D: ROOFS[fam][1] }, 1.8), 'house');
export const picture = (k: Picture): string => svg(200, 130, cut(PICTURES[k], 200, {}, 2.4), 'picture');
/** What stands behind the three tabs of the list: goods in a heap, a mill, a town. */
const at = (x: number, y: number, k: number, body: string) => `<g transform="translate(${x} ${y}) scale(${k})">${body}</g>`;
export const KINDS: Record<string, string> = {
  good: svg(88, 52, at(6, 9, 0.8, cut(ICONS.powder, 48)) + at(47, 13, 0.78, cut(ICONS.bricks, 48)) + at(24, 4, 0.98, cut(ICONS.flour, 48)), 'kind'),
  build: svg(88, 52, at(8, 0, 0.63, cut(HOUSES.wheel, 120, { R: ROOFS.metal[0], D: ROOFS.metal[1] }, 1.8)), 'kind'),
  town: svg(88, 52, at(3, -5, 0.41, cut(PICTURES.town, 200, {}, 2.4)), 'kind'),
};
/** The colour a good has as a ribbon on the deep sea: never too dark to see. */
export const TINT: Record<string, string> = {
  timber: '#d29a5f', stone: '#a9c8cc', clay: '#e0714f', grain: '#ffd04f', fish: '#4cc6ca', salt: '#fcfdf8', cattle: '#d29a5f', wool: '#f6eed8', coal: '#7f9fa8', ironore: '#cf6a4c', nitrates: '#f3d9c4', sulphur: '#ffd93b', limestone: '#f0e6c8', sand: '#f3da98', copperore: '#3fb79d', cotton: '#fcfdf8', cane: '#b2da67', tea: '#57b268', bark: '#d17a4b', ice: '#a8ece6', rubber: '#e9e2cf', fruit: '#f59a3f', oil: '#d9b23c', bauxite: '#e8663f', uranium: '#b2da67', brine: '#4cc6ca', scrap: '#a9c8cc',
  planks: '#edc48f', bricks: '#e0714f', iron: '#8fb4bb', tools: '#c5dcdc', flour: '#f6eed8', saltfish: '#4cc6ca', meat: '#f28b80', leather: '#e6905a', woollens: '#ea5a45', powder: '#f59a3f', tar: '#8d7a6a', coke: '#93adb3', tallow: '#f6eed8', rails: '#c5dcdc', engines: '#ea5a45', cement: '#b9cfd0', soda: '#a8ece6', glass: '#6fd4b8', soap: '#f8aea6', cottons: '#4cc6ca', copper: '#e6905a', paper: '#fcfdf8', sugar: '#fcfdf8', medicine: '#6fd49a', steel: '#c9dfe0', cable: '#f59a3f', motors: '#2fb3c4', lamps: '#ffd04f', dynamite: '#ea5a45', tins: '#f28b80', clothes: '#2fb3c4', fertiliser: '#8fce6a',
  fuel: '#ea5a45', bitumen: '#8fa3a8', concrete: '#b9cfd0', trucks: '#ea5a45', radios: '#d29a5f', aluminium: '#e6f1f0', aircraft: '#fcfdf8', plastics: '#ffd04f', chips: '#9ff0da', rods: '#b2da67', panels: '#4cc6ca', batteries: '#b2da67', turbines: '#fcfdf8',
};
export const HOUSE_NAMES = Object.keys(HOUSES) as House[], PICTURE_NAMES = Object.keys(PICTURES) as Picture[];
