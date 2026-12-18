// Brawlbox roster: Modern. Stats only (no three.js). Custom models for these ids live in ../looks/modern.ts.
// [id, name, icon, bodies per purchase, hp, damage, seconds between attacks, range (0 = melee), speed, radius, quirks, fallback look]
import type { Row } from '../unitTypes';

export const ROWS: Row[] = [
  ['rioter', 'Angry Mob', '🪧', 18, 40, 6, 1.0, 0, 4.6, 0.4, {}, { b: 'man', w: 'banner', c: 0x4a6a8a }],
  ['rifle', 'Riflemen', '🔫', 8, 60, 16, 1.1, 36, 4.2, 0.4, { shot: 'bullet', pierce: 0.3 }, { b: 'man', w: 'gun', h: 'helm', c: 0x55633a }],
  ['smg', 'Commandos', '🥷', 5, 90, 7, 0.16, 20, 6, 0.4, { shot: 'bullet' }, { b: 'man', w: 'gun', h: 'hood', c: 0x26262c }],
  ['sniper', 'Snipers', '🔭', 3, 50, 260, 4.5, 80, 3.8, 0.4, { shot: 'bullet', pierce: 0.9 }, { b: 'man', w: 'gun', h: 'cap', c: 0x4a5a3a }],
  ['mg', 'Machine Gunners', '🧰', 3, 130, 9, 0.1, 40, 3.2, 0.5, { shot: 'bullet', pierce: 0.2 }, { b: 'man', w: 'biggun', h: 'helm', c: 0x55633a }],
  ['grenadier', 'Grenadiers', '🧨', 5, 70, 60, 2.8, 22, 4.2, 0.4, { shot: 'bomb', splash: 3.6, knock: 1.5 }, { b: 'man', w: 'bomb', h: 'helm', c: 0x55633a }],
  ['flamer', 'Flamethrowers', '♨️', 4, 110, 9, 0.15, 9, 4, 0.42, { shot: 'fire', splash: 1.8, burn: 16 }, { b: 'man', w: 'biggun', h: 'bucket', c: 0xc2601f }],
  ['bazooka', 'Rocket Troopers', '🚀', 4, 70, 200, 4.2, 46, 4, 0.42, { shot: 'bomb', splash: 3, pierce: 0.8, antiair: 2, siege: 3 }, { b: 'man', w: 'biggun', h: 'helm', c: 0x4a5a3a }],
  ['medic', 'Medics', '⛑️', 4, 70, 0, 0.6, 12, 5, 0.4, { heal: 14, shot: 'magic' }, { b: 'man', h: 'cap', c: 0xf2f2f2 }],
  ['riot', 'Riot Police', '🚓', 8, 170, 9, 0.9, 0, 4, 0.44, { armor: 0.6, knock: 2 }, { b: 'man', w: 'shield', h: 'helm', c: 0x26364f }],
  ['biker', 'Bikers', '🏍️', 5, 180, 22, 0.9, 0, 11, 0.7, { charge: 3, knock: 2 }, { b: 'rider', w: 'club', h: 'helm', c: 0x26262c }],
  ['jeep', 'Gun Trucks', '🛻', 2, 500, 12, 0.12, 34, 9, 1.3, { shot: 'bullet', armor: 0.3 }, { b: 'tank', s: 0.8, c: 0x6a7a4a }],
  ['tank', 'Battle Tank', '🪖', 1, 3400, 320, 3.6, 54, 5, 2, { armor: 0.75, shot: 'bomb', splash: 4.5, knock: 3, siege: 5 }, { b: 'tank', s: 1.3, c: 0x55633a }],
  ['artillery', 'Howitzer', '🎇', 1, 500, 520, 8, 110, 1.8, 1.6, { shot: 'bomb', splash: 8, knock: 3, siege: 8 }, { b: 'cart', w: 'cannon', s: 1.6, c: 0x55633a }],
  ['aagun', 'Flak Guns', '🌂', 2, 400, 60, 0.5, 60, 2.4, 1.1, { shot: 'bullet', antiair: 4, splash: 2 }, { b: 'cart', w: 'ballista', c: 0x55633a }],
  ['heli', 'Attack Chopper', '🚁', 1, 1300, 26, 0.12, 32, 12, 1.6, { fly: true, shot: 'bullet', armor: 0.3 }, { b: 'ufo', s: 1.6, c: 0x3f4a3a }],
  ['jet', 'Strike Jets', '✈️', 2, 500, 240, 4, 26, 22, 1.4, { fly: true, shot: 'bomb', splash: 5, siege: 4 }, { b: 'bird', s: 1.8, c: 0x9aa3a8 }],
  ['hazmat', 'Hazmat Squad', '☣️', 5, 100, 5, 0.2, 9, 4, 0.42, { shot: 'spit', splash: 2.2, slow: 0.5, pierce: 1 }, { b: 'man', w: 'biggun', h: 'bucket', c: 0xf07a20 }],
  ['bulldozer', 'Bulldozer', '🚜', 1, 3000, 70, 1.0, 0, 3.6, 1.9, { armor: 0.7, splash: 3, knock: 5, siege: 4 }, { b: 'tank', w: 'drill', s: 1.3, c: 0xd9772b }],
  ['monstertruck', 'Monster Truck', '🛞', 1, 1600, 120, 1.1, 0, 10, 2, { charge: 3, splash: 2.5, knock: 3, armor: 0.3 }, { b: 'tank', s: 1.4, c: 0x3a3a44 }],
  ['firetruck', 'Fire Engine', '🚒', 1, 1400, 8, 0.15, 22, 7, 1.9, { shot: 'frost', splash: 1.5, knock: 2, slow: 0.6, armor: 0.2 }, { b: 'tank', s: 1.4, c: 0xc8ccd0 }],
  ['apc', 'Troop Carrier', '🚐', 1, 1800, 14, 0.14, 30, 7.5, 1.8, { armor: 0.6, shot: 'bullet', split: ['rifle', 6] }, { b: 'tank', s: 1.3, c: 0x6a7050 }],
  ['mlrs', 'Rocket Artillery', '🚛', 1, 600, 45, 0.5, 90, 5, 1.8, { shot: 'bomb', splash: 3.5, siege: 3 }, { b: 'tank', s: 1.3, c: 0x55633a }],
  ['bomberplane', 'Heavy Bomber', '🛩️', 1, 2600, 360, 2.2, 4, 13, 4, { fly: true, shot: 'bomb', splash: 7, siege: 6, armor: 0.2 }, { b: 'bird', s: 5, c: 0xaab0b4 }],
];
