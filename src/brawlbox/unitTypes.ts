// Brawlbox: the shape of a unit. Pure data types: no three.js here, the battle rules import this.

export type Cat = 'Kingdom' | 'Wild' | 'Undead' | 'Arcane' | 'Monsters' | 'Machines' | 'Modern' | 'Far Future' | 'Silly' | 'Ancients' | 'Seafarers';
export const CATS: Cat[] = ['Kingdom', 'Wild', 'Undead', 'Arcane', 'Monsters', 'Machines', 'Modern', 'Far Future', 'Silly', 'Ancients', 'Seafarers'];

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

/** One unit as written in a roster file. */
export type Row = [id: string, name: string, icon: string, n: number, hp: number, dmg: number, rate: number, range: number, speed: number, r: number, opts: Opts, look: Look];
