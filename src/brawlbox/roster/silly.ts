// Brawlbox roster: Silly. Stats only (no three.js). Custom models for these ids live in ../looks/silly.ts.
// [id, name, icon, bodies per purchase, hp, damage, seconds between attacks, range (0 = melee), speed, radius, quirks, fallback look]
import type { Row } from '../unitTypes';

export const ROWS: Row[] = [
  ['chicken', 'Chickens', '🐔', 40, 5, 2, 0.6, 0, 6, 0.2, {}, { b: 'bird', s: 0.25, c: 0xf2f2e8 }],
  ['clown', 'Clowns', '🤡', 8, 80, 10, 0.8, 0, 5.6, 0.4, { knock: 3 }, { b: 'man', w: 'hammer', h: 'mohawk', c: 0xe84a8a, skin: 0xf2f2f2 }],
  ['chef', 'Angry Chefs', '👨‍🍳', 6, 90, 18, 0.8, 14, 4.6, 0.42, { shot: 'rock' }, { b: 'man', w: 'dagger', h: 'chef', c: 0xf2f2f2 }],
  ['bard', 'Bards', '🎸', 3, 80, 0, 0.8, 16, 4.4, 0.4, { heal: 10, splash: 4, shot: 'magic' }, { b: 'man', w: 'lute', h: 'feather', c: 0x8a2be2 }],
  ['grandma', 'Grandmas', '👵', 10, 60, 9, 1.0, 0, 2.6, 0.38, { knock: 2, armor: 0.3 }, { b: 'man', s: 0.85, w: 'club', h: 'hood', c: 0xc8a2c8 }],
  ['snowman', 'Snowmen', '⛄', 5, 160, 14, 1.4, 22, 2.6, 0.55, { shot: 'frost', slow: 0.5 }, { b: 'blob', s: 1, c: 0xf2f6fa, h: 'tophat' }],
  ['pumpkin', 'Pumpkin Bombs', '🎃', 10, 30, 0, 1, 0, 6.6, 0.4, { kamikaze: true, boom: 70, splash: 3, burn: 8 }, { b: 'ball', s: 0.5, c: 0xf2902a }],
  ['duck', 'Rubber Duck', '🦆', 1, 2400, 60, 1.2, 0, 4.6, 1.6, { knock: 6, splash: 2.6, armor: 0.5 }, { b: 'bird', s: 2.4, c: 0xf2d531 }],
  ['wizardcat', 'Wizard Cats', '🐈', 6, 50, 22, 1.6, 24, 6.4, 0.36, { shot: 'magic', splash: 1.5 }, { b: 'beast', s: 0.5, c: 0x3a3a40, h: 'wizard' }],
  ['penguin', 'Penguin Platoon', '🐧', 14, 40, 7, 0.9, 0, 5, 0.32, { slow: 0.7 }, { b: 'bird', s: 0.5, c: 0x26262c }],
  ['boulder', 'Rolling Boulder', '🪨', 1, 1500, 80, 0.4, 0, 9, 1.5, { splash: 2, knock: 3, armor: 0.7, siege: 4 }, { b: 'ball', s: 1.5, c: 0x7d756a }],
  ['mime', 'Mimes', '🫥', 6, 90, 12, 0.9, 0, 5, 0.4, { armor: 0.75 }, { b: 'man', h: 'cap', c: 0x1f1f26, skin: 0xf2f2f2 }],
  ['cow', 'Stampede', '🐄', 8, 200, 16, 1.2, 0, 8.5, 0.75, { charge: 3, knock: 2.5 }, { b: 'beast', s: 1.1, c: 0xf2f2f2, h: 'horns' }],
  ['goose', 'The Goose', '🪿', 1, 600, 45, 0.35, 0, 9.5, 0.5, { knock: 2, leech: 0.4 }, { b: 'bird', s: 0.9, c: 0xf2f2f2 }],
  ['santa', 'Santa', '🎅', 1, 1500, 70, 1.4, 26, 4, 0.8, { shot: 'bomb', splash: 4, spawn: ['snowman', 2, 8], regen: 10 }, { b: 'man', s: 1.7, h: 'cap', c: 0xc2202a }],
  ['baby', 'Giant Baby', '👶', 1, 4200, 110, 1.4, 0, 3.2, 2, { splash: 3.2, knock: 5 }, { b: 'man', s: 3.6, c: 0xf2f2f2, skin: 0xf2c8a8 }],
  ['banana', 'Banana Men', '🍌', 12, 45, 8, 0.9, 0, 6, 0.36, { slow: 0.6 }, { b: 'man', c: 0xf2d531, skin: 0xf2d531 }],
  ['teapot', 'Giant Teapot', '🫖', 1, 2200, 26, 0.5, 12, 3, 1.8, { shot: 'fire', burn: 14, splash: 3, armor: 0.4 }, { b: 'ball', s: 1.8, c: 0xf4efe2 }],
  ['hotdogcart', 'Hot Dog Cart', '🌭', 1, 500, 85, 2.8, 42, 3.4, 1.2, { shot: 'bomb', splash: 3.5, burn: 6 }, { b: 'cart', w: 'cannon', c: 0xd8dce0 }],
  ['hattrex', 'T. rex in a Tiny Hat', '🦖', 1, 3800, 220, 1.7, 0, 7, 2.2, { splash: 2.2, knock: 3, charge: 2 }, { b: 'drake', s: 2.4, c: 0x9a5ab8 }],
  ['tubeman', 'Wacky Tube Men', '🎏', 3, 260, 14, 0.35, 4, 2.2, 0.6, { knock: 4, splash: 2 }, { b: 'man', s: 2.5, c: 0xf2f2f2 }],
  ['discoball', 'Disco Ball', '🪩', 1, 700, 8, 0.4, 16, 5, 1.1, { fly: true, shot: 'laser', slow: 0.35, splash: 5 }, { b: 'ball', s: 1.2, c: 0xc8d0da }],
  ['hamsterball', 'Hamster Ball', '🐹', 1, 1800, 50, 0.5, 0, 12, 1.7, { knock: 4, charge: 4, splash: 1.8, armor: 0.3 }, { b: 'ball', s: 1.7, c: 0xd88a4a }],
  ['toaster', 'Toasters', '🍞', 2, 380, 45, 1.3, 28, 3.5, 0.9, { shot: 'rock', antiair: 3 }, { b: 'bot', s: 1.2, c: 0xc8ccd2 }],
];
