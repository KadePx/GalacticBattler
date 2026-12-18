// Brawlbox: the roster. Every unit is a row of numbers plus a few quirks and a look.
// The battle rules (sim.ts) know nothing about any one unit: they only read these fields.
// The rows live in roster/<theme>.ts; this file prices them and builds the list.

import { CATS, type Cat, type Opts, type Row, type UnitDef } from './unitTypes';
import { ROWS as KINGDOM } from './roster/kingdom';
import { ROWS as WILD } from './roster/wild';
import { ROWS as UNDEAD } from './roster/undead';
import { ROWS as ARCANE } from './roster/arcane';
import { ROWS as MONSTERS } from './roster/monsters';
import { ROWS as MACHINES } from './roster/machines';
import { ROWS as MODERN } from './roster/modern';
import { ROWS as FUTURE } from './roster/future';
import { ROWS as SILLY } from './roster/silly';
import { ROWS as ANCIENTS } from './roster/ancients';
import { ROWS as SEAFARERS } from './roster/seafarers';

export * from './unitTypes';

const ROWS: Record<Cat, Row[]> = { 'Kingdom': KINGDOM, 'Wild': WILD, 'Undead': UNDEAD, 'Arcane': ARCANE, 'Monsters': MONSTERS, 'Machines': MACHINES, 'Modern': MODERN, 'Far Future': FUTURE, 'Silly': SILLY, 'Ancients': ANCIENTS, 'Seafarers': SEAFARERS };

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
  // the second batch of units (these multiply any nudge written in the unit's own row)
  pikeman: 0.64, castlegolem: 2.23, bats: 1.88, batswarm: 1.78, horseman: 1.64, bonegiant: 2.21, pegarider: 1.75, meteorcaller: 2.79, cerberus: 1.78, siegetower: 0.73,
  steambike: 0.4, hazmat: 1.78, apc: 0.57, hologram: 0.33, beacon: 1.6, railgun: 0.26, teapot: 2.86, discoball: 2.08, norseraider: 0.48, samurai: 0.64,
  icarus: 1.82, landlongship: 1.46, bronzecolossus: 2.84, powdermonkey: 1.97, parrots: 1.98, deckcannon: 2.76, galleon: 3.0, courtjester: 1.78, mammoth: 1.96, wildscorpion: 0.82,
  coffin: 0.53, plaguecart: 3.0, spectralship: 2.56, obelisk: 0.84, walktower: 3.0, rocktitan: 2.23, steamcolossus: 3.0, teslacart: 2.3, bulldozer: 1.29, mlrs: 1.77,
  jetpack: 1.19, crystal: 1.74, bugqueen: 1.22, hotdogcart: 2.27, hamsterball: 0.8, legionary: 0.62, shinobi: 0.44, towerelephant: 1.39, deckhand: 0.25, diver: 0.87,
  crab: 0.57, seaserpent: 2.49, ghostship: 2.44, griffonknight: 1.6, tortoise: 2.24, porcupine: 0.66, gravedigger: 0.31, tombgolem: 2.2, spellbooks: 1.89, floateye: 2.07,
  manticore: 0.67, greatworm: 2.39, clockspider: 0.6, bombballoon: 1.99, monstertruck: 1.09, bomberplane: 2.62, droppod: 0.7, cubeship: 2.39, hattrex: 1.26, toaster: 0.65,
  gladiator: 0.6, mongol: 0.55, testudo: 0.8, trojanhorse: 2.05, buccaneer: 1.1, bosun: 1.59, landshark: 0.53, giantsquid: 2.99, lighthouse: 0.73, belfry: 0.82,
  stag: 0.45, pterodactyl: 1.6, giantskull: 1.93, grimreaper: 2.44, unicorn: 0.56, genie: 2.42, basilisk: 0.67, gazer: 1.46, landironclad: 3.0, wrecker: 1.58,
  firetruck: 2.04, xenobug: 1.27, gravtank: 1.97, titan: 1.4, tubeman: 1.99, slinger: 0.8, hoplite: 0.69, warchariot: 0.47, pharaoh: 2.93, greatsphinx: 2.5,
  harpooner: 0.83, piratecaptain: 1.78, rowboat: 0.51, whale: 2.29,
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
