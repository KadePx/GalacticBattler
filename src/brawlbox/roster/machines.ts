// Brawlbox roster: Machines. Stats only (no three.js). Custom models for these ids live in ../looks/machines.ts.
// [id, name, icon, bodies per purchase, hp, damage, seconds between attacks, range (0 = melee), speed, radius, quirks, fallback look]
import type { Row } from '../unitTypes';

export const ROWS: Row[] = [
  ['ballista', 'Ballistae', '🎯', 2, 220, 140, 4.5, 50, 2.2, 1.0, { shot: 'bolt', pierce: 0.9, antiair: 2 }, { b: 'cart', w: 'ballista' }],
  ['catapult', 'Catapults', '☄️', 2, 260, 130, 6, 60, 2, 1.1, { shot: 'rock', splash: 5, siege: 5 }, { b: 'cart', w: 'catapult' }],
  ['trebuchet', 'Trebuchet', '🏗️', 1, 500, 420, 9, 90, 1.4, 1.6, { shot: 'rock', splash: 7, siege: 8 }, { b: 'cart', w: 'catapult', s: 1.7 }],
  ['cannon', 'Cannons', '💥', 2, 300, 170, 5, 48, 2, 1.0, { shot: 'bomb', splash: 4, knock: 2, siege: 4 }, { b: 'cart', w: 'cannon' }],
  ['ram', 'Battering Ram', '🐏', 1, 1800, 90, 2.4, 0, 3.4, 1.6, { armor: 0.5, siege: 12 }, { b: 'cart', w: 'drill', s: 1.4 }],
  ['firecart', 'Fire Throwers', '🛢️', 2, 320, 16, 0.25, 9, 3, 1.0, { shot: 'fire', splash: 2.2, burn: 14 }, { b: 'cart', w: 'cannon', c: 0xc2401f }],
  ['hwacha', 'Rocket Cart', '🎆', 1, 240, 22, 0.22, 44, 2.2, 1.1, { shot: 'arrow', splash: 1.6, antiair: 1.5 }, { b: 'cart', w: 'ballista', s: 1.2, c: 0xb2302a }],
  ['bombard', 'Great Bombard', '🧨', 1, 700, 600, 10, 80, 1.2, 1.8, { shot: 'bomb', splash: 8, knock: 4, siege: 10 }, { b: 'cart', w: 'cannon', s: 1.9 }],
  ['clockwork', 'Clockwork Men', '⚙️', 8, 110, 13, 0.9, 0, 4, 0.42, { armor: 0.5 }, { b: 'bot', s: 1, c: 0xb08a3c }],
  ['sawbot', 'Saw Bots', '🪚', 4, 260, 12, 0.2, 0, 5.6, 0.6, { armor: 0.4, splash: 1.2 }, { b: 'bot', w: 'saw', s: 1.1, c: 0x8c9095 }],
  ['steamtank', 'Steam Tank', '🚂', 1, 2600, 150, 3.4, 36, 3.2, 1.9, { armor: 0.7, shot: 'bomb', splash: 4, siege: 3 }, { b: 'tank', c: 0x6a5a3a }],
  ['gyro', 'Gyrocopters', '🚁', 3, 180, 9, 0.2, 18, 9.5, 0.8, { fly: true, shot: 'bullet' }, { b: 'ufo', s: 0.9, c: 0xb08a3c }],
  ['zeppelin', 'Bomber Zeppelin', '🎈', 1, 1400, 160, 2.6, 4, 4.2, 2.2, { fly: true, shot: 'bomb', splash: 5.5, siege: 6 }, { b: 'ufo', s: 2.6, c: 0x8a6a4a }],
  ['driller', 'Siege Drill', '🔩', 1, 1500, 40, 0.3, 0, 4.4, 1.5, { armor: 0.6, siege: 8, pierce: 0.8 }, { b: 'tank', w: 'drill', c: 0x8c9095 }],
  ['siegetower', 'Siege Tower', '🗼', 1, 3200, 14, 0.3, 32, 2.2, 2.2, { shot: 'arrow', armor: 0.5, siege: 3, antiair: 1.5, split: ['clockwork', 6] }, { b: 'cart', w: 'drill', s: 2.4 }],
  ['steamcolossus', 'Steam Colossus', '🤖', 1, 9000, 420, 2.6, 0, 3, 3.2, { armor: 0.6, splash: 5, knock: 5, siege: 6 }, { b: 'bot', s: 5.5, c: 0x8a5a3a }],
  ['clockspider', 'Clockwork Spiders', '🕷️', 3, 420, 30, 0.7, 0, 8, 1.1, { armor: 0.4, slow: 0.5 }, { b: 'spider', s: 1.8, c: 0xb08a3c }],
  ['landironclad', 'Land Ironclad', '⚓', 1, 6500, 110, 0.9, 42, 2.2, 3.4, { armor: 0.75, shot: 'bomb', splash: 3, siege: 3 }, { b: 'tank', s: 2.6, c: 0x5a5f66 }],
  ['steambike', 'Steam Bikes', '🚲', 5, 150, 20, 0.8, 0, 12, 0.7, { charge: 3, knock: 1.5 }, { b: 'rider', w: 'spear', h: 'tophat', c: 0x3a3a44 }],
  ['teslacart', 'Tesla Cart', '⚡', 1, 600, 40, 0.45, 22, 2.6, 1.3, { shot: 'laser', splash: 3, pierce: 1 }, { b: 'cart', c: 0xb06a3a }],
  ['bombballoon', 'Bomb Balloons', '🧺', 3, 320, 110, 3.2, 3, 3.4, 1.5, { fly: true, shot: 'bomb', splash: 4, knock: 2 }, { b: 'ufo', s: 1.6, c: 0xd9c8a0 }],
  ['wrecker', 'Wrecking Crane', '⛓️', 1, 2200, 380, 3.2, 0, 2.6, 2, { armor: 0.4, splash: 4.5, knock: 6, siege: 9 }, { b: 'tank', w: 'drill', s: 1.5, c: 0x7a4a3a }],
  ['engineer', 'Repair Engineers', '🔧', 4, 80, 0, 0.6, 10, 4.6, 0.4, { heal: 16, shot: 'magic', adj: 1.4 }, { b: 'man', w: 'hammer', h: 'cap', c: 0x5b4636 }],
];
