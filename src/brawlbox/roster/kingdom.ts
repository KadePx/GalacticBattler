// Brawlbox roster: Kingdom. Stats only (no three.js). Custom models for these ids live in ../looks/kingdom.ts.
// [id, name, icon, bodies per purchase, hp, damage, seconds between attacks, range (0 = melee), speed, radius, quirks, fallback look]
import type { Row } from '../unitTypes';

export const ROWS: Row[] = [
  ['peasant', 'Peasant Mob', '🧑‍🌾', 16, 28, 5, 1.1, 0, 4.2, 0.4, {}, { b: 'man', w: 'fork', h: 'straw' }],
  ['militia', 'Militia', '🪓', 12, 50, 8, 1.1, 0, 4.1, 0.4, {}, { b: 'man', w: 'axe', h: 'cap' }],
  ['spearman', 'Spearmen', '🔱', 10, 70, 11, 1.2, 1.2, 4, 0.4, { armor: 0.15 }, { b: 'man', w: 'spear', h: 'helm' }],
  ['swordsman', 'Swordsmen', '🗡️', 8, 100, 15, 1.0, 0, 4, 0.42, { armor: 0.3 }, { b: 'man', w: 'shield', h: 'helm' }],
  ['archer', 'Archers', '🏹', 10, 40, 11, 1.7, 30, 4.1, 0.4, { shot: 'arrow' }, { b: 'man', w: 'bow', h: 'hood' }],
  ['crossbow', 'Crossbowmen', '🎯', 8, 55, 26, 3.4, 34, 3.9, 0.4, { shot: 'bolt', pierce: 0.7, armor: 0.1 }, { b: 'man', w: 'xbow', h: 'cap' }],
  ['longbow', 'Longbowmen', '🎋', 6, 45, 20, 2.4, 46, 4, 0.4, { shot: 'arrow', antiair: 1.5 }, { b: 'man', w: 'bow', h: 'feather' }],
  ['halberd', 'Halberdiers', '⚔️', 6, 130, 30, 1.6, 1.6, 3.8, 0.44, { armor: 0.3, splash: 1.6 }, { b: 'man', w: 'scythe', h: 'helm' }],
  ['knight', 'Knights', '🛡️', 4, 300, 30, 1.0, 0, 3.7, 0.48, { armor: 0.5 }, { b: 'man', w: 'shield', h: 'helm', s: 1.15, c: 0x8c9095 }],
  ['cavalry', 'Light Horse', '🐎', 5, 150, 20, 1.0, 0, 8, 0.7, { charge: 2.5 }, { b: 'rider', w: 'sword', h: 'cap' }],
  ['lancer', 'Lancers', '🏇', 4, 280, 30, 1.2, 1.2, 7.4, 0.75, { charge: 4, armor: 0.4, knock: 1.5 }, { b: 'rider', w: 'spear', h: 'helm', c: 0x8c9095 }],
  ['horsearcher', 'Horse Archers', '🐴', 5, 110, 12, 1.5, 26, 7.6, 0.7, { shot: 'arrow' }, { b: 'rider', w: 'bow', h: 'hood' }],
  ['paladin', 'Paladin', '✝️', 1, 1200, 60, 0.9, 0, 4.2, 0.6, { armor: 0.5, regen: 12, splash: 1.8 }, { b: 'man', w: 'hammer', h: 'halo', s: 1.5, c: 0xe8d9a0 }],
  ['king', 'The King', '👑', 1, 2200, 90, 0.9, 0, 4, 0.7, { armor: 0.55, splash: 2.2, knock: 1, spawn: ['swordsman', 3, 9] }, { b: 'man', w: 'sword', h: 'crown', s: 1.8, c: 0x8a2be2 }],
  ['monk', 'Healing Monks', '🙏', 4, 60, 0, 1.2, 14, 4, 0.4, { heal: 18, shot: 'magic' }, { b: 'man', w: 'staff', h: 'hood', c: 0xd9c8a0 }],
  ['bannerman', 'Berserkers', '😡', 6, 120, 26, 0.6, 0, 5.4, 0.42, { leech: 0.3 }, { b: 'man', w: 'axe', h: 'mohawk', skin: 0xd99a7a }],
];
