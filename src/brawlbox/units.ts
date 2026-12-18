// Brawlbox: the roster. Every unit is a row of numbers plus a few quirks and a look.
// The battle rules (sim.ts) know nothing about any one unit: they only read these fields.

export type Cat = 'Kingdom' | 'Wild' | 'Undead' | 'Arcane' | 'Monsters' | 'Machines' | 'Modern' | 'Far Future' | 'Silly';
export const CATS: Cat[] = ['Kingdom', 'Wild', 'Undead', 'Arcane', 'Monsters', 'Machines', 'Modern', 'Far Future', 'Silly'];

export type ShotKind = 'arrow' | 'bolt' | 'bullet' | 'fire' | 'rock' | 'magic' | 'laser' | 'bomb' | 'frost' | 'spit';
export type Body = 'man' | 'rider' | 'beast' | 'bird' | 'blob' | 'cart' | 'bot' | 'drake' | 'tree' | 'ghost' | 'spider' | 'ball' | 'ufo' | 'tank' | 'snake';
export type Weapon = 'sword' | 'axe' | 'spear' | 'club' | 'hammer' | 'bow' | 'xbow' | 'staff' | 'gun' | 'biggun' | 'shield' | 'dagger' | 'scythe' | 'fork' | 'bomb' | 'banner' | 'lute' | 'catapult' | 'cannon' | 'ballista' | 'drill' | 'saw';
export type Hat = 'helm' | 'hood' | 'crown' | 'wizard' | 'horns' | 'cap' | 'tophat' | 'skull' | 'bucket' | 'feather' | 'halo' | 'mohawk' | 'antenna' | 'straw' | 'chef';

export interface Look { b: Body; w?: Weapon; h?: Hat; c?: number; s?: number; skin?: number }

export interface Opts {
  splash?: number;     // radius of the blast (ranged) or the sweep (melee)
  shot?: ShotKind;
  fly?: boolean;       // only shooters and other fliers can reach it
  heal?: number;       // mends friends for this much instead of fighting
  boom?: number;       // blows up when it dies, for this much, over `splash`
  kamikaze?: boolean;  // runs in and blows itself up
  spawn?: [string, number, number]; // raises [unit, how many, every n seconds]
  split?: [string, number];         // leaves [unit, how many] behind when it dies
  burn?: number;       // sets alight: damage a second for 3 seconds
  slow?: number;       // chills: target moves at this fraction for 2 seconds
  knock?: number;      // throws the target back this far
  charge?: number;     // first blow after a run hits this many times harder
  siege?: number;      // times harder against a base
  pierce?: number;     // ignores this share of armour
  regen?: number;      // mends itself, hit points a second
  armor?: number;      // shrugs off this share of damage
  antiair?: number;    // times harder against fliers
  leech?: number;      // heals itself for this share of damage dealt
  adj?: number;        // price nudge after testing (times)
}

export interface UnitDef extends Opts {
  i: number; id: string; name: string; icon: string; cat: Cat;
  cost: number; n: number; hp: number; dmg: number; rate: number; range: number; speed: number; r: number;
  look: Look; hidden?: boolean;
}

type Row = [id: string, name: string, icon: string, n: number, hp: number, dmg: number, rate: number, range: number, speed: number, r: number, opts: Opts, look: Look];

const ROWS: Record<Cat, Row[]> = {
  Kingdom: [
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
  ],
  Wild: [
    ['rat', 'Rat Swarm', '🐀', 30, 10, 3, 0.7, 0, 6.5, 0.22, {}, { b: 'beast', s: 0.3, c: 0x6b5d52 }],
    ['wolf', 'Wolf Pack', '🐺', 8, 70, 13, 0.8, 0, 8, 0.5, {}, { b: 'beast', s: 0.7, c: 0x7c7f86 }],
    ['boar', 'War Boars', '🐗', 5, 190, 22, 1.2, 0, 7, 0.65, { charge: 3, knock: 1.5 }, { b: 'beast', s: 0.9, c: 0x5b4636, h: 'horns' }],
    ['bear', 'Bears', '🐻', 2, 700, 55, 1.2, 0, 5.4, 0.95, { splash: 1.6 }, { b: 'beast', s: 1.5, c: 0x6a4a2c }],
    ['eagle', 'Eagles', '🦅', 6, 60, 14, 1.0, 0, 10, 0.5, { fly: true }, { b: 'bird', s: 0.8, c: 0x7a5a36 }],
    ['bees', 'Bee Swarm', '🐝', 24, 6, 3, 0.5, 0, 9, 0.18, { fly: true }, { b: 'bird', s: 0.22, c: 0xf2c531 }],
    ['snake', 'Vipers', '🐍', 8, 45, 6, 1.0, 0, 5.5, 0.35, { burn: 8 }, { b: 'snake', s: 0.7, c: 0x5c9a3c }],
    ['elephant', 'War Elephant', '🐘', 1, 2600, 90, 1.6, 0, 4.6, 1.8, { splash: 2.8, knock: 3, armor: 0.3, siege: 3 }, { b: 'beast', s: 3, c: 0x8d8f96, h: 'horns' }],
    ['rhino', 'Rhinos', '🦏', 2, 900, 70, 1.6, 0, 7.5, 1.2, { charge: 4, knock: 3, armor: 0.4, siege: 2 }, { b: 'beast', s: 1.9, c: 0x77797f, h: 'horns' }],
    ['gorilla', 'Gorillas', '🦍', 3, 420, 40, 1.0, 0, 5.6, 0.8, { knock: 2.5 }, { b: 'man', s: 1.5, c: 0x2e2e33, skin: 0x3a3a40 }],
    ['croc', 'Crocodiles', '🐊', 4, 300, 38, 1.4, 0, 4.4, 0.8, { armor: 0.4 }, { b: 'snake', s: 1.5, c: 0x3f6b3a }],
    ['spider', 'Giant Spiders', '🕷️', 6, 110, 14, 1.0, 0, 6.4, 0.6, { slow: 0.5 }, { b: 'spider', s: 0.9, c: 0x2c2530 }],
    ['raptor', 'Raptors', '🦖', 5, 180, 26, 0.8, 0, 9, 0.6, {}, { b: 'beast', s: 1.0, c: 0x4f8a45 }],
    ['trex', 'T. Rex', '🦕', 1, 3600, 160, 1.5, 0, 6.4, 2, { splash: 2.6, knock: 2 }, { b: 'drake', s: 2.2, c: 0x5d7a3a }],
    ['druid', 'Druids', '🌿', 3, 90, 0, 3, 16, 4, 0.4, { heal: 30, shot: 'magic', spawn: ['wolf', 1, 10] }, { b: 'man', w: 'staff', h: 'horns', c: 0x4f7a3a }],
    ['treant', 'Treant', '🌳', 1, 3000, 110, 2, 0, 2.6, 1.6, { splash: 2.6, regen: 20, siege: 3, armor: 0.3 }, { b: 'tree', s: 2.4, c: 0x4f8a45 }],
  ],
  Undead: [
    ['zombie', 'Zombie Horde', '🧟', 20, 55, 6, 1.4, 0, 2.4, 0.4, {}, { b: 'man', w: undefined, skin: 0x7fa06a, c: 0x55604a }],
    ['skeleton', 'Skeletons', '💀', 14, 30, 9, 1.0, 0, 4.4, 0.38, {}, { b: 'man', w: 'sword', h: 'skull', skin: 0xe8e2d0, c: 0xd8d2c0 }],
    ['bonearcher', 'Bone Archers', '☠️', 12, 22, 10, 1.8, 28, 4.2, 0.38, { shot: 'arrow' }, { b: 'man', w: 'bow', h: 'skull', skin: 0xe8e2d0, c: 0xd8d2c0 }],
    ['ghoul', 'Ghouls', '👹', 8, 90, 14, 0.6, 0, 7, 0.42, { leech: 0.5 }, { b: 'man', skin: 0x9aa3a8, c: 0x3d4347 }],
    ['ghost', 'Ghosts', '👻', 6, 70, 16, 1.2, 0, 5, 0.45, { fly: true, armor: 0.6 }, { b: 'ghost', c: 0xdfe9f2 }],
    ['wraith', 'Wraiths', '🌫️', 3, 200, 34, 1.0, 0, 7, 0.5, { fly: true, leech: 0.6, armor: 0.3 }, { b: 'ghost', c: 0x3a2c4f, w: 'scythe' }],
    ['necro', 'Necromancer', '🧙‍♂️', 1, 260, 20, 2.0, 22, 3.8, 0.45, { shot: 'magic', spawn: ['skeleton', 5, 6] }, { b: 'man', w: 'staff', h: 'hood', c: 0x3a2c4f, skin: 0xb8c4a8 }],
    ['vampire', 'Vampires', '🧛', 3, 320, 36, 0.8, 0, 7, 0.44, { leech: 0.8, regen: 6 }, { b: 'man', w: 'dagger', h: 'tophat', c: 0x2a1220, skin: 0xe4dcd6 }],
    ['mummy', 'Mummies', '🩹', 5, 260, 20, 1.5, 0, 2.8, 0.45, { armor: 0.3, slow: 0.6 }, { b: 'man', skin: 0xd6cba6, c: 0xc8bd96 }],
    ['deathknight', 'Death Knights', '🪦', 3, 520, 48, 1.1, 0, 6.6, 0.8, { armor: 0.5, charge: 2.5, leech: 0.3 }, { b: 'rider', w: 'scythe', h: 'skull', c: 0x26262c, skin: 0xe8e2d0 }],
    ['banshee', 'Banshees', '😱', 3, 110, 22, 2.2, 14, 6, 0.45, { fly: true, splash: 3.5, shot: 'magic', slow: 0.6 }, { b: 'ghost', c: 0x9fd6c6 }],
    ['abomination', 'Abomination', '🧌', 1, 3200, 100, 1.6, 0, 3.4, 1.6, { splash: 2.6, boom: 260, split: ['zombie', 10] }, { b: 'man', s: 2.8, skin: 0x8fa77a, c: 0x6a5a4a, w: 'club' }],
    ['lich', 'Lich', '🔮', 1, 900, 70, 2.2, 30, 3.6, 0.55, { shot: 'frost', splash: 4, slow: 0.4, spawn: ['ghost', 2, 10] }, { b: 'man', w: 'staff', h: 'crown', s: 1.4, c: 0x2c3f5f, skin: 0xe8e2d0 }],
    ['bonedragon', 'Bone Dragon', '🦴', 1, 2800, 110, 2.0, 16, 8, 2, { fly: true, shot: 'frost', splash: 4, slow: 0.5 }, { b: 'drake', s: 2, c: 0xe8e2d0 }],
  ],
  Arcane: [
    ['apprentice', 'Apprentices', '🪄', 8, 35, 14, 1.8, 22, 4, 0.4, { shot: 'magic' }, { b: 'man', w: 'staff', h: 'wizard', c: 0x4a5aa8 }],
    ['firemage', 'Fire Mages', '🔥', 3, 80, 40, 2.6, 26, 3.9, 0.42, { shot: 'fire', splash: 3, burn: 10 }, { b: 'man', w: 'staff', h: 'wizard', c: 0xc2401f }],
    ['icemage', 'Ice Mages', '❄️', 3, 80, 24, 2.2, 26, 3.9, 0.42, { shot: 'frost', splash: 3.4, slow: 0.35 }, { b: 'man', w: 'staff', h: 'wizard', c: 0x7fc4e8 }],
    ['stormmage', 'Storm Mages', '⚡', 2, 90, 120, 3.2, 34, 3.9, 0.42, { shot: 'laser', pierce: 0.8, antiair: 1.5 }, { b: 'man', w: 'staff', h: 'wizard', c: 0xe8d84a }],
    ['priest', 'High Priests', '⛪', 2, 120, 0, 1.0, 18, 4, 0.42, { heal: 45, shot: 'magic', splash: 3 }, { b: 'man', w: 'staff', h: 'halo', c: 0xf2ecd8 }],
    ['fireelem', 'Fire Elementals', '🌋', 3, 320, 34, 1.0, 0, 5.4, 0.7, { burn: 14, splash: 1.8, boom: 90 }, { b: 'blob', s: 1.1, c: 0xf2702a }],
    ['waterelem', 'Water Elementals', '🌊', 3, 420, 24, 1.2, 8, 5, 0.7, { shot: 'frost', knock: 2.5, regen: 14 }, { b: 'blob', s: 1.1, c: 0x3f8fd8 }],
    ['earthelem', 'Stone Golems', '🪨', 2, 1100, 60, 1.8, 0, 3, 1.0, { armor: 0.6, splash: 2, siege: 3 }, { b: 'bot', s: 1.7, c: 0x7d756a }],
    ['airelem', 'Wind Spirits', '🌪️', 4, 150, 16, 0.7, 8, 9, 0.6, { fly: true, shot: 'magic', knock: 3 }, { b: 'ghost', c: 0xcfe8ee }],
    ['golem', 'Iron Golem', '🗿', 1, 4200, 130, 1.8, 0, 3, 1.5, { armor: 0.65, splash: 2.4, knock: 3, siege: 4 }, { b: 'bot', s: 2.6, c: 0x55585c }],
    ['witch', 'Witches', '🧹', 3, 100, 12, 1.6, 20, 7.5, 0.42, { fly: true, shot: 'spit', burn: 12, splash: 2 }, { b: 'man', w: 'staff', h: 'wizard', c: 0x3f2a4f, skin: 0x9fc48a }],
    ['summoner', 'Imp Summoner', '😈', 1, 240, 0, 1, 0, 3.6, 0.45, { spawn: ['imp', 6, 5] }, { b: 'man', w: 'staff', h: 'horns', c: 0x7a1f2a }],
    ['imp', 'Imps', '👿', 12, 26, 8, 0.7, 0, 7.4, 0.3, { burn: 4 }, { b: 'man', s: 0.6, h: 'horns', skin: 0xc2401f, c: 0x7a1f2a }],
    ['archmage', 'Archmage', '🌟', 1, 700, 220, 3, 40, 3.8, 0.5, { shot: 'fire', splash: 6, burn: 16 }, { b: 'man', w: 'staff', h: 'wizard', s: 1.4, c: 0x8a2be2 }],
    ['phoenix', 'Phoenix', '🐦‍🔥', 1, 900, 60, 1.2, 12, 11, 1.1, { fly: true, shot: 'fire', splash: 3.5, burn: 16, split: ['fireelem', 2] }, { b: 'bird', s: 2, c: 0xf2902a }],
  ],
  Monsters: [
    ['goblin', 'Goblin Gang', '👺', 18, 24, 6, 0.8, 0, 5.6, 0.32, {}, { b: 'man', s: 0.7, w: 'dagger', skin: 0x7fb04a, c: 0x5b4636 }],
    ['gobarcher', 'Goblin Slingers', '🪃', 14, 20, 7, 1.5, 20, 5.4, 0.32, { shot: 'rock' }, { b: 'man', s: 0.7, w: 'bow', skin: 0x7fb04a, c: 0x5b4636 }],
    ['orc', 'Orc Warriors', '💪', 7, 150, 20, 1.1, 0, 4.4, 0.48, { armor: 0.15 }, { b: 'man', s: 1.2, w: 'axe', h: 'horns', skin: 0x5f8a3c, c: 0x4a3b2c }],
    ['kobold', 'Bomb Goblins', '💣', 8, 30, 0, 1, 0, 7.5, 0.34, { kamikaze: true, boom: 110, splash: 4, siege: 3 }, { b: 'man', s: 0.7, w: 'bomb', skin: 0x7fb04a, c: 0x8a2a2a }],
    ['troll', 'Trolls', '🧟‍♂️', 2, 1100, 70, 1.6, 0, 4, 1.1, { regen: 40, splash: 2.2, knock: 2 }, { b: 'man', s: 2.1, w: 'club', skin: 0x6f9a8a, c: 0x4a3b2c }],
    ['ogre', 'Ogres', '🍖', 2, 900, 90, 1.8, 0, 4.2, 1.1, { splash: 2.4, knock: 3, siege: 2 }, { b: 'man', s: 2.2, w: 'hammer', skin: 0xc49a6a, c: 0x6a4a2c }],
    ['minotaur', 'Minotaurs', '🐂', 2, 800, 75, 1.2, 0, 6.6, 1.0, { charge: 3, knock: 3, splash: 1.8 }, { b: 'man', s: 1.9, w: 'axe', h: 'horns', skin: 0x7a4a2c, c: 0x5a3a2c }],
    ['harpy', 'Harpies', '🪶', 8, 50, 11, 0.8, 0, 10, 0.45, { fly: true }, { b: 'bird', s: 0.8, c: 0xb07ac2 }],
    ['cyclops', 'Cyclops', '👁️', 1, 2400, 200, 3.2, 36, 3.6, 1.6, { shot: 'rock', splash: 4.5, knock: 2, siege: 4 }, { b: 'man', s: 3, w: 'club', skin: 0xb8a48a, c: 0x6a4a2c }],
    ['hydra', 'Hydra', '🐉', 1, 3200, 70, 0.6, 3, 3.6, 1.8, { splash: 3, regen: 50, burn: 8 }, { b: 'drake', s: 1.9, c: 0x3f7a5a }],
    ['wyvern', 'Wyverns', '🦎', 3, 380, 34, 1.3, 14, 10, 1.0, { fly: true, shot: 'spit', burn: 12, splash: 2 }, { b: 'drake', s: 1.0, c: 0x6a8a3a }],
    ['dragon', 'Dragon', '🐲', 1, 4200, 150, 1.6, 20, 9.5, 2.2, { fly: true, shot: 'fire', splash: 5.5, burn: 22, armor: 0.4, siege: 2 }, { b: 'drake', s: 2.6, c: 0xb2302a }],
    ['giant', 'Giant', '🦶', 1, 5200, 180, 2.0, 0, 3.8, 2.2, { splash: 3.4, knock: 4, siege: 5 }, { b: 'man', s: 4.2, w: 'club', c: 0x6a4a2c }],
    ['slime', 'Great Slime', '🟢', 1, 900, 30, 1.0, 0, 3.6, 1.3, { split: ['slimelet', 4], regen: 8 }, { b: 'blob', s: 2, c: 0x6fd65a }],
    ['slimelet', 'Slimes', '🫧', 8, 110, 12, 1.0, 0, 4.6, 0.55, { split: ['slimeling', 2] }, { b: 'blob', s: 0.9, c: 0x6fd65a }],
    ['slimeling', 'Slimelings', '💧', 20, 24, 5, 0.8, 0, 5.4, 0.28, {}, { b: 'blob', s: 0.45, c: 0x8fe67a }],
    ['kraken', 'Kraken', '🐙', 1, 6000, 120, 0.8, 5, 2.2, 2.6, { splash: 5, knock: 4, regen: 30, slow: 0.6 }, { b: 'spider', s: 3.6, c: 0x8a3f6a }],
  ],
  Machines: [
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
  ],
  Modern: [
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
  ],
  'Far Future': [
    ['drone', 'Drone Swarm', '🛸', 16, 28, 5, 0.4, 14, 9, 0.3, { fly: true, shot: 'laser' }, { b: 'ufo', s: 0.35, c: 0x9aa3a8 }],
    ['trooper', 'Laser Troopers', '🧑‍🚀', 8, 90, 20, 1.0, 38, 4.4, 0.4, { shot: 'laser', pierce: 0.5, armor: 0.3 }, { b: 'man', w: 'gun', h: 'bucket', c: 0xe8e8ee }],
    ['robot', 'War Robots', '🤖', 5, 260, 24, 0.8, 0, 4.6, 0.5, { armor: 0.55 }, { b: 'bot', s: 1.2, c: 0x9aa3a8, h: 'antenna' }],
    ['plasma', 'Plasma Gunners', '🟣', 3, 140, 90, 2.4, 34, 4, 0.45, { shot: 'magic', splash: 3.2, pierce: 0.6, burn: 8 }, { b: 'man', w: 'biggun', h: 'bucket', c: 0x8a2be2 }],
    ['shieldbot', 'Bulwark Bots', '🧱', 3, 900, 14, 1.0, 0, 3.6, 0.8, { armor: 0.8, regen: 10, knock: 2 }, { b: 'bot', w: 'shield', s: 1.6, c: 0x4a6a8a }],
    ['mech', 'Battle Mech', '🦿', 1, 3800, 60, 0.3, 40, 5, 1.8, { armor: 0.6, shot: 'laser', pierce: 0.5, antiair: 1.5 }, { b: 'bot', w: 'biggun', s: 3, c: 0x6a7a8a, h: 'antenna' }],
    ['hovertank', 'Hover Tank', '🛰️', 1, 2400, 260, 2.4, 50, 8, 1.8, { armor: 0.6, shot: 'laser', splash: 3, pierce: 0.7 }, { b: 'tank', s: 1.2, c: 0x9ab8d8 }],
    ['nanite', 'Nanite Cloud', '🌫️', 30, 8, 2, 0.3, 0, 8, 0.2, { fly: true, leech: 1, pierce: 1 }, { b: 'ball', s: 0.18, c: 0xb8c4c8 }],
    ['teslacoil', 'Tesla Walker', '🔋', 1, 1200, 50, 0.5, 18, 3.6, 1.3, { shot: 'laser', splash: 3.5, pierce: 0.8, antiair: 2 }, { b: 'spider', s: 1.8, c: 0x4a8ad8 }],
    ['cyborg', 'Cyber Ninjas', '🗾', 4, 220, 50, 0.5, 0, 9, 0.42, { pierce: 0.6, leech: 0.2 }, { b: 'man', w: 'sword', h: 'hood', c: 0x1f1f26 }],
    ['alien', 'Grey Aliens', '👽', 6, 70, 30, 1.6, 30, 4.6, 0.36, { shot: 'laser', slow: 0.5 }, { b: 'man', s: 0.85, w: 'gun', skin: 0x9aa89a, c: 0x6a7a6a }],
    ['saucer', 'Flying Saucer', '🛸', 1, 2200, 90, 0.7, 16, 9, 2, { fly: true, shot: 'laser', splash: 2.5, pierce: 0.7, armor: 0.4 }, { b: 'ufo', s: 2.4, c: 0xc8d2d8 }],
    ['mothership', 'Mothership', '🌌', 1, 9000, 400, 3, 30, 3, 4, { fly: true, shot: 'laser', splash: 7, pierce: 0.8, armor: 0.5, spawn: ['drone', 6, 6], siege: 3 }, { b: 'ufo', s: 5, c: 0x7a8a9a }],
    ['blackhole', 'Singularity Bomb', '🕳️', 1, 400, 0, 1, 0, 5, 0.9, { kamikaze: true, boom: 1500, splash: 12, siege: 6 }, { b: 'ball', s: 1.2, c: 0x1a1020 }],
  ],
  Silly: [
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
  ],
};

/** Price nudges from testing: each unit fought a spread of others at equal gold, and its price moved until it
 *  came out about even. Healers and summoners can't win alone, so theirs are set by hand. */
const ADJ: Record<string, number> = {
  peasant: 0.3, militia: 0.3, spearman: 0.56, swordsman: 0.58, archer: 0.81, halberd: 1.12, knight: 0.77, cavalry: 0.46, lancer: 0.54, horsearcher: 0.64,
  paladin: 2.14, king: 1.66, bannerman: 0.66, rat: 0.3, wolf: 0.4, boar: 0.44, bear: 1.54, eagle: 1.7, bees: 2.49, snake: 0.3,
  elephant: 1.57, rhino: 0.62, gorilla: 0.43, croc: 0.69, spider: 0.33, raptor: 0.54, trex: 2.34, treant: 2.6, zombie: 0.3, skeleton: 0.3,
  ghoul: 0.46, ghost: 1.91, wraith: 2.2, necro: 3, vampire: 0.87, mummy: 0.76, deathknight: 0.7, banshee: 2.18, abomination: 1.73, lich: 2.6,
  bonedragon: 2.26, apprentice: 0.77, firemage: 1.91, icemage: 2.33, stormmage: 1.23, fireelem: 1.54, waterelem: 0.65, earthelem: 1.38, airelem: 1.85, golem: 1.81,
  witch: 2.18, summoner: 12, archmage: 2.6, phoenix: 2.4, goblin: 0.3, gobarcher: 0.8, orc: 0.61, kobold: 2.27, troll: 1.35, ogre: 1.45,
  minotaur: 1.17, harpy: 1.8, cyclops: 2.49, hydra: 2.43, wyvern: 2.28, dragon: 2.6, giant: 2.17, slime: 0.69, kraken: 2.6, catapult: 2.36,
  trebuchet: 2.41, cannon: 2.6, ram: 0.75, firecart: 1.79, hwacha: 2.6, bombard: 2.53, clockwork: 0.66, sawbot: 1.18, steamtank: 2.6, gyro: 1.73,
  zeppelin: 2.48, driller: 0.8, rioter: 0.3, rifle: 1.17, smg: 0.75, sniper: 0.88, grenadier: 2.4, flamer: 1.7, bazooka: 2.6, riot: 0.52,
  biker: 0.36, jeep: 0.54, tank: 2.6, artillery: 2.05, aagun: 2.6, heli: 1.36, jet: 2.17, drone: 2.18, trooper: 1.18, robot: 0.76,
  plasma: 2.6, hovertank: 2.6, nanite: 1.7, teslacoil: 2.16, cyborg: 0.74, alien: 1.16, saucer: 2.6, mothership: 2.6, blackhole: 1.14, chicken: 0.3,
  clown: 0.3, chef: 0.66, grandma: 0.3, snowman: 0.71, pumpkin: 1.87, wizardcat: 1.75, penguin: 0.3, boulder: 1.12, mime: 0.55, cow: 0.38,
  goose: 0.5, santa: 1.67, baby: 1.49, banana: 0.3, monk: 1.6, medic: 1.4, priest: 1.3, bard: 1.4, druid: 2.0,
};

/** A fair price from the numbers: how long it lasts times how hard it hits, with the quirks priced in. */
function price(u: Omit<UnitDef, 'cost' | 'i'>): number {
  const toughness = (u.hp / (1 - (u.armor ?? 0))) * (1 + (u.regen ?? 0) * 12 / u.hp) * (u.fly ? 1.5 : 1);
  let hit = u.dmg / u.rate;
  if (u.heal) hit = (u.heal / u.rate) * 0.9 * (1 + (u.splash ?? 0) * 0.4);
  else {
    hit *= 1 + (u.splash ?? 0) * (u.range > 2 ? 0.45 : 0.3);
    hit += (u.burn ?? 0) * 0.8;
    hit *= 1 + (u.pierce ?? 0) * 0.25 + (u.leech ?? 0) * 0.3 + (u.knock ?? 0) * 0.05 + (u.charge ? 0.2 : 0) + (u.slow ? 0.15 : 0);
  }
  const reach = 1 + Math.min(u.range, 60) / 22 + Math.max(0, u.range - 60) / 80;
  const pace = 0.75 + Math.min(u.speed, 12) / 16;
  const power = Math.sqrt(toughness * Math.max(hit, 1) * reach) * pace;
  // n to the 7/8, by square roots alone: every browser gets the same answer to the last bit
  let total = power * Math.sqrt(Math.sqrt(Math.sqrt(u.n * u.n * u.n * u.n * u.n * u.n * u.n)));
  if (u.boom) total += u.n * u.boom * (1 + (u.splash ?? 2) * 0.35) * (u.kamikaze ? 0.09 : 0.03);
  if (u.spawn) total *= 1.5;
  if (u.split) total *= 1.25;
  total *= (u.adj ?? 1) * (ADJ[u.id] ?? 1);
  const raw = total * 0.42;
  const step = raw < 100 ? 5 : raw < 400 ? 10 : raw < 1000 ? 25 : 50;
  return Math.max(10, Math.round(raw / step) * step);
}

export const UNITS: UnitDef[] = [];
for (const cat of CATS) for (const [id, name, icon, n, hp, dmg, rate, range, speed, r, opts, look] of ROWS[cat]) {
  const u = { id, name, icon, cat, n, hp, dmg, rate, range, speed, r, look, ...opts };
  UNITS.push({ ...u, i: UNITS.length, cost: price(u) });
}
/** Raised or left behind by other units, never bought. */
for (const id of ['imp', 'slimelet', 'slimeling']) UNITS.find((u) => u.id === id)!.hidden = true;
/** A team's base: a unit like any other that never moves. */
export const BASE: UnitDef = {
  i: UNITS.length, id: 'base', name: 'Base', icon: '🏰', cat: 'Kingdom', cost: 0, n: 1, hp: 1, dmg: 30, rate: 1.2, range: 30, speed: 0, r: 4,
  shot: 'arrow', armor: 0.3, antiair: 1.5, look: { b: 'cart' }, hidden: true,
};
UNITS.push(BASE);
export const UNIT_BY_ID = new Map(UNITS.map((u) => [u.id, u]));
