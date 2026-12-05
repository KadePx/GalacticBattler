// World state. Everything here is plain data so it can be saved, hashed and sent to a browser.
// Rule for all of src/commonworld/sim: no Math.random, Date, DOM, or Math.sin/exp/pow
// (those can differ between JS engines); only + - * / sqrt floor on numbers.

export const SIM_V = 8;
export const TICKS_PER_YEAR = 12; // one tick = one game month

export const VALUES = [
  'curious', 'devout', 'martial', 'mercantile', 'seafaring', 'stubborn',
  'artistic', 'expansionist', 'isolationist', 'egalitarian', 'ancestral', 'pragmatic',
] as const;
export type ValueId = (typeof VALUES)[number];

export const GOALS = ['grow', 'expand', 'fortify', 'worship', 'build', 'trade'] as const;
export type Goal = (typeof GOALS)[number];

export const BUILDINGS = ['fields', 'granary', 'walls', 'temple', 'market', 'workshop', 'monument'] as const;
export type BKey = (typeof BUILDINGS)[number];

export const TIER_NAMES = ['hamlet', 'village', 'town', 'city', 'metropolis'];

export interface Tiles {
  h: Int16Array; // height, 0 = sea level
  temp: Int8Array; // average °C
  moist: Uint8Array; // 0..100
  biome: Uint8Array;
  river: Uint16Array; // river id, 0 = none
  flow: Uint16Array; // how many river branches pass through
  down: Int32Array; // the tile this river flows into, -1 = none
  res: Uint8Array; // resource
  owner: Int16Array; // civ id, -1 = unclaimed
  work: Int32Array; // settlement working this tile, -1 = none
  city: Int32Array; // settlement centred on this tile, -1 = none
}

export interface River {
  id: number;
  src: number;
  mouth: number;
  len: number;
  name: string | null;
  namedBy: number; // civ id, -1
  pn?: 1; // named by a founder (naming rights are used)
  g?: string; // what the name means in its namers' tongue ("slow water")
}

export interface Ruler {
  name: string;
  born: number; // tick
  dies: number; // tick
  since: number; // tick
  founded: number; // settlements founded during the reign
  famines: number;
  built: number;
  won: number; // battles won during the reign
  trait: RulerTrait;
  house: string; // dynasty
  regent?: string; // who rules for a child ruler, until they come of age
  wed?: number; // the people this ruler married into (civ id)
}

export const RULER_TRAITS = ['bold', 'cautious', 'pious', 'greedy', 'wise', 'cruel', 'builder', 'just'] as const;
export type RulerTrait = (typeof RULER_TRAITS)[number];

export type Post = 'heir' | 'general' | 'steward' | 'priest';
/** Someone at court. Skill 1..5; loyalty and ambition 0..100. */
export interface Courtier {
  post: Post;
  name: string;
  born: number; // tick
  dies: number; // tick
  since: number; // tick they took the post
  skill: number;
  loyal: number;
  amb: number;
  trait: RulerTrait;
}

export const GREAT_KINDS = ['general', 'scholar', 'builder', 'merchant', 'prophet'] as const;
export type GreatKind = (typeof GREAT_KINDS)[number];

export interface Great {
  name: string;
  kind: GreatKind;
  born: number; // tick they came to prominence
  dies: number; // tick
  deeds: number;
  pn?: 1; // named by a founder
}

export interface Civ {
  id: number;
  name: string; // "Ashkari"
  horde?: number; // a horde's strength multiple (set only by the owner's hand)
  idle?: number; // tick it became leaderless: passive, and any player without a people may claim it
  seen?: number; // tick its player last visited or gave an order
  ord: Orders; // the player's standing orders
  sat: number[]; // how well each good's need was met last year, 0..1 (see goods.ts)
  net: number[]; // made minus needed, per good, before trade
  trade: number[]; // bought (+) or sold (-) last year, per good
  court: Courtier[]; // the people around the ruler, at most one per post
  courtN: number; // courtiers so far (for name keys)
  honor: number; // 0..100: how well this people keeps its word (70 to start; broken treaties cost it)
  phon: number; // sound of the language (shared with daughter civs)
  lex: number; // the words themselves
  hue: number; // 0..359
  values: ValueId[];
  born: number;
  died: number; // -1 while alive
  capital: number; // settlement id
  founder: string | null; // hash of the founding player's id, null for AI civs
  byName: string; // the founder's chosen display name ('' if none)
  banner: number[] | null; // [hue, second, metal, division, charge] chosen at founding
  protectedUntil: number; // tick; a young player civ can't be attacked before this
  parent: number; // civ it broke away from, -1
  motto: string;
  goal: Goal;
  ruler: Ruler;
  rulers: number; // count so far
  lore: number; // research points toward the current tech
  techs: number[]; // tech ids, in order learned
  research: number; // tech being studied, -1
  access: number; // bitmask of resources reachable (own land or trade), refreshed yearly
  wealth: number;
  army: number; // soldiers under arms
  weary: number; // war weariness, 0..100
  houses: number; // dynasties so far (for name keys)
  greats: Great[];
  greatN: number; // great people so far (for name keys)
  contacts: number[];
  peakPop: number;
  peakSetts: number;
  named: number; // settlements named so far (for name keys)
  // Milestone 6: a founder's small nudges.
  inf: number; // influence banked at infT (player civs only)
  infT: number; // tick of the last spend
  edict: Edict | ''; // the founder's priority, '' = none
  edictUntil: number; // tick
  // Milestone 7.
  faith: number; // faith id, -1 = none
  culture: number; // prestige from great works, temples, wonders and great people
  work: WonderWork | null; // a wonder under construction
  lord: number; // the people this one pays tribute to, -1
  lordSince: number; // tick
  era: '' | 'golden' | 'dark';
  eraSince: number; // tick
  eraUntil: number; // tick it fades on its own
  eraName: string; // "the Golden Age of Gina"
  lastCollapse?: number; // tick the realm last broke apart
}

/** A golden or dark age, kept for the world's history. */
export interface Era { civ: number; k: 'golden' | 'dark'; name: string; start: number; end: number }

export type ClimateK = 'cold' | 'warm' | 'dry' | 'wet';
/** A long swing of the climate. The last entry is the current one while end > tick. */
export interface Climate { k: ClimateK; name: string; start: number; end: number }

/** The terms of a treaty. Which fields matter depends on its kind (see treaty.ts). */
export interface Terms {
  years?: number;
  g?: number; q?: number; // trade: the proposer sends q loads of good g each year
  g2?: number; q2?: number; // ... for q2 loads of good g2 in return,
  coin?: number; // ... or for this much coin a year. Tribute: coin a year. Peace: + the proposer pays, - is paid
  s?: number; // peace: a town changes hands (whoever holds it gives it up)
}
export type TreatyKind = 'nap' | 'ally' | 'trade' | 'tribute' | 'marriage' | 'border' | 'peace';
/** A proposal from one people to another, waiting for an answer. */
export interface Offer { id: number; from: number; to: number; k: TreatyKind; t: number; due: number; terms: Terms; note?: string }
/** An agreement in force. `a` proposed it. */
export interface Pact { id: number; k: TreatyKind; a: number; b: number; t: number; until: number; terms: Terms }

/** Standing orders: a player's lasting instructions. The people carry them out between visits. */
export interface Orders {
  tax: number; // 0 light, 1 fair, 2 heavy
  pri: number[]; // effort, 0..4 each, for [grow, build, learn, army, faith]
  settle: number; // 0 hold, 1 steady, 2 eager
  dir: number; // where to settle: -1 anywhere, 0 north, 1 east, 2 south, 3 west
  queue: number[]; // techs to learn next, in order
  stance: [number, number][]; // [civ, 0 friend | 2 rival | 3 target]; unlisted = 1 wary
  army: number; // 0 small, 1 standing, 2 large
  bold: number; // 0 defend what we hold, 1 press our rivals
  war: number; // what to fight for in wars we start: 0 take a town, 1 raid for plunder, 2 conquer, 3 hold
}

export const EDICTS = ['grow', 'expand', 'fortify', 'worship', 'build', 'trade', 'research'] as const;
export type Edict = (typeof EDICTS)[number];

export interface WonderWork { id: number; s: number; prog: number }

export interface Sett {
  id: number;
  civ: number;
  name: string;
  tile: number;
  born: number;
  died: number; // -1 while alive
  pop: number;
  food: number;
  mat: number;
  tier: number;
  maxTier: number;
  stab: number; // 0..100
  cap: number; // people the land can feed in an average month (cached yearly)
  matBase: number; // materials the land gives (cached yearly)
  b: Record<BKey, number>;
  starve: number; // deaths from hunger this year
  lastFamine: number; // tick, -1
  plague: number; // months of sickness left
  plagueId: number;
  immune: number; // tick until which plague can't return
  silt: number; // tick until which flood silt boosts food
  monument: string | null;
  parent: number; // settlement that sent its founders, -1
  noSites: number; // tick; skip settler searches until then
  siege: number; // progress of an enemy siege
  siegeBy: number; // civ besieging, -1
  conq: number; // tick of the last conquest, -1
  o: number; // the people who first founded it
  offers?: number; // pilgrim offerings left here
  g?: string; // what the name means in its founders' tongue ("high ford")
  was?: string; // its name before its rulers' tongue renamed it
  pn?: 1; // named by a founder
}

export type RelState = 'peace' | 'pact' | 'ally' | 'war';
export interface Rel {
  a: number; // lower civ id
  b: number;
  op: number; // -100..100
  st: RelState;
  since: number; // tick the state began
  truce: number; // no war before this tick
  grudge: number; // memory of wrongs, decays
}

export interface War {
  id: number;
  name: string;
  atk: number; // the civ that declared
  def: number;
  atkAllies: number[];
  defAllies: number[];
  cause: 'land' | 'grudge' | 'succession' | 'plunder' | 'faith' | 'independence';
  start: number;
  end: number; // -1 while ongoing
  score: number; // positive favours the attacker
  battles: number;
  deaths: number;
  taken: number[]; // settlements captured by the attacker side
  lost: number[]; // settlements the defender took back or captured
  result: '' | 'victory' | 'defeat' | 'stalemate' | 'conquered' | 'submitted';
  aims: [number, number, number][]; // [civ, aim (0 take, 1 raid, 2 conquer, 3 hold), town or -1], set by players
}

/** Soldiers in the field (see campaign.ts). Their number is part of their people's `army`. */
export interface Army {
  id: number;
  civ: number;
  war: number;
  tile: number;
  n: number; // soldiers
  goal: number; // the enemy town it is marching on or besieging, -1
  sup: number; // supply, 0..100
  rout?: number; // tick until which it is falling back after a defeat
  rest?: number; // tick until which it re-forms after a victory
  raids?: number; // towns raided on this campaign
  last?: number; // the town it raided last
}

export interface Route {
  a: number; // settlement
  b: number; // settlement
  start: number;
  sea: boolean;
}

export interface Spell {
  k: 'drought' | 'bounty' | 'winter' | 'locusts';
  tile: number;
  r: number;
  start: number;
  end: number;
  mult: number; // per mille food multiplier
}

export interface Plague {
  id: number;
  name: string;
  start: number;
  end: number; // -1 while spreading
  deaths: number;
  origin: number; // settlement id
  civs: number[];
}

/** One line of history. Text is written from these at read time (see chronicle.ts). */
export interface Ev {
  t: number;
  k: string;
  a?: number; // civ
  b?: number; // other civ
  s?: number; // settlement
  n?: number; // a number (people, years, ...)
  x?: string; // a name
  y?: string; // a second name
  z?: string; // a third name
}

export interface World {
  v: number;
  seed: number;
  tick: number;
  W: number;
  H: number;
  t: Tiles;
  rivers: River[];
  civs: Civ[];
  setts: Sett[];
  spells: Spell[];
  plagues: Plague[];
  rels: Rel[];
  wars: War[];
  routes: Route[];
  age: number; // world age, 0 = Dawn
  log: Ev[];
  logBase: number; // global id of log[0]; the server moves old events out to storage
  reserves: number[]; // frontier tiles held open for players to found on; AI settlers keep clear
  omens: Omen[]; // open questions waiting on a founder
  omenN: number; // omens so far (ids)
  faiths: Faith[];
  wonders: Wonder[];
  eras: Era[];
  climates: Climate[];
  armies: Army[];
  armyN: number;
  offers: Offer[]; // treaty proposals waiting for an answer
  offerN: number;
  pacts: Pact[]; // agreements in force
  pactN: number;
  price: number[]; // this year's price of each good, in coin
  ai?: 1; // peoples without a player run themselves (worlds before version 8, and test worlds)
  fill?: number; // AI peoples arrive over the first years until this many peoples live (worlds that begin empty)
}

/** A question put to a founder ("your people await a sign"). If nobody answers by `due`, the AI decides. */
export interface Omen {
  id: number;
  civ: number;
  k: 'claim' | 'war' | 'sign' | 'pact' | 'appoint' | 'plot';
  p?: Post; // appoint: the empty seat
  c?: Courtier[]; // appoint: the candidates
  t: number; // tick it appeared
  due: number; // tick
  b?: number; // other civ (pact: who proposes; war: the enemy)
  n?: number; // war id
  x?: string; // claim: the heir
  y?: string; // claim: the rival claimant
  z?: string; // claim: the rival's house
}

export interface Faith {
  id: number;
  name: string;
  civ: number; // the people who founded it
  holy: number; // settlement id of the holy city
  born: number;
  died: number; // -1 while anyone keeps it
  hue: number;
  parent: number; // faith it split from, -1
  prophet: string;
}

/** A finished world wonder. Whoever holds the settlement holds the wonder. */
export interface Wonder {
  id: number; // index into WONDERS
  name: string;
  s: number; // settlement
  civ: number; // the people who built it
  t: number; // tick finished
  by: string; // founder's name for it ('' = none)
}

/** Intents from players, applied at the start of the next tick. */
export interface FoundInput {
  k: 'found';
  founder: string; // hash of the player's id (the raw id never enters the world)
  tile: number;
  values: ValueId[];
  name?: string; // people name
  capital?: string; // capital name
  motto?: string;
  byName?: string;
  banner?: number[];
  phon?: number; // language chosen from suggestions
  lex?: number;
}

/** A founder's nudge. `founder` is the hash of their private id; the sim checks it owns `civ`. */
export type ActInput =
  | { k: 'edict'; founder: string; edict: Edict }
  | { k: 'omen'; founder: string; id: number; pick: number }
  | { k: 'name'; founder: string; what: 'sett' | 'river' | 'great' | 'wonder'; id: number; name: string }
  | { k: 'gift'; founder: string; to: number }
  | { k: 'propose'; founder: string; to: number }
  | { k: 'orders'; founder: string; ord: Partial<Orders> }
  | { k: 'seen'; founder: string }
  | { k: 'treat'; founder: string; to: number; what: TreatyKind; terms?: Terms; note?: string }
  | { k: 'answer'; founder: string; id: number; yes: boolean }
  | { k: 'break'; founder: string; id: number }
  | { k: 'dismiss'; founder: string; post: Post }
  | { k: 'aim'; founder: string; war: number; aim: number; town: number };
/** A player without a living people takes up a leaderless one. */
export interface ClaimInput { k: 'claim'; founder: string; civ: number; byName?: string }
/** A pilgrim's offering at a settlement (anyone without a living people, once a day; the server checks). */
export interface OfferInput { k: 'offer'; s: number }
/** The owner's hand (admin only; the server checks the key). */
export interface GodInput {
  k: 'god';
  what: 'say' | 'plague' | 'quake' | 'eruption' | 'fire' | 'flood' | 'tsunami' | 'famine' | 'bless' | 'war' | 'peace' | 'revolt' | 'collapse' | 'horde' | 'calm';
  s?: number; // settlement
  a?: number; // civ
  b?: number; // other civ
  tile?: number;
  text?: string;
  name?: string;
  power?: number;
}
export type Input = FoundInput | ActInput | OfferInput | GodInput | ClaimInput;
