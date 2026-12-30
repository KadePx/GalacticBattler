// What Groundwork is made of: every good, who makes it from what, and everything that asks for it.
// One table for all: the checks, the test players and the chain map read this file, and the game will too.
// Amounts are loads. A works runs two batches an hour on a waterwheel, four on steam, six on electric current.

export type Climate = 'cold' | 'mild' | 'dry' | 'hot';
export type Family = 'food' | 'cloth' | 'wood' | 'kiln' | 'metal' | 'chem' | 'spark' | 'motor';
export type Parts = Record<string, number>;

export interface Good {
  name: string; age: number;
  /** dug, grown or caught; made goods have none. */
  raw?: 'dug' | 'grown' | 'caught';
  fam: Family;
  /** 3 heavy (coal, ore, stone), 2 normal, 1 light (tea, cloth). Heavy goods fill a road twice as fast. */
  w: 1 | 2 | 3;
  /** Spoils on the way. */
  fresh?: true;
  /** Loads an hour from one field, pit or boat. */
  rate?: number;
  /** Which climates have it (hills: the young, high mountains). */
  from?: (Climate | 'hills')[];
  /** Where it gives less than elsewhere, and how much of the full rate. */
  poor?: Partial<Record<Climate, number>>;
  where?: string;
  /** The works stop when so many lie at a place: more than that nobody makes ahead. */
  most?: number;
}

export const GOODS: Record<string, Good> = {
  // ---- found on the land
  timber: { name: 'Timber', age: 1, raw: 'grown', fam: 'wood', w: 3, rate: 7, from: ['cold', 'mild'], poor: { mild: 0.6 }, where: 'Best in the great northern forests. The woods of the middle have been cut for centuries, and jungle trees are no good for planks' },
  stone: { name: 'Stone', age: 1, raw: 'dug', fam: 'kiln', w: 3, rate: 7, from: ['cold', 'mild', 'dry', 'hot'], where: 'Hills everywhere' },
  clay: { name: 'Clay', age: 1, raw: 'dug', fam: 'kiln', w: 3, rate: 7, from: ['mild', 'hot', 'cold'], where: 'River plains' },
  grain: { name: 'Grain', age: 1, raw: 'grown', fam: 'food', w: 2, rate: 7, from: ['mild', 'hot'], where: 'Wheat in the middle, rice in the south' },
  fish: { name: 'Fish', age: 1, raw: 'caught', fam: 'food', w: 2, fresh: true, rate: 5, from: ['cold', 'mild'], poor: { mild: 0.6 }, where: 'Cold seas are the richest' },
  salt: { name: 'Salt', age: 1, raw: 'dug', fam: 'chem', w: 2, rate: 5, from: ['dry', 'mild', 'hot'], where: 'Warm, dry coasts' },
  cattle: { name: 'Cattle', age: 1, raw: 'grown', fam: 'food', w: 1, rate: 4, from: ['mild', 'hot'], where: 'Grassland and savanna. They walk to market' },
  wool: { name: 'Wool', age: 1, raw: 'grown', fam: 'cloth', w: 1, rate: 4, from: ['cold', 'mild', 'dry'], where: 'Steppe and northern pasture' },
  coal: { name: 'Coal', age: 1, raw: 'dug', fam: 'metal', w: 3, rate: 8, from: ['mild', 'cold', 'dry'], where: 'Lowlands beside mountain ranges, half of it in the middle' },
  ironore: { name: 'Iron ore', age: 1, raw: 'dug', fam: 'metal', w: 3, rate: 7, from: ['mild', 'hot', 'dry'], where: 'Old, worn-down ranges' },
  nitrates: { name: 'Nitrates', age: 1, raw: 'dug', fam: 'chem', w: 2, rate: 5, from: ['dry'], where: 'Deserts only' },
  sulphur: { name: 'Sulphur', age: 1, raw: 'dug', fam: 'chem', w: 2, rate: 5, from: ['hills'], where: 'Hot springs in the young mountains' },
  limestone: { name: 'Limestone', age: 2, raw: 'dug', fam: 'kiln', w: 3, rate: 7, from: ['mild', 'hot', 'dry'], where: 'Lowlands near the coast' },
  sand: { name: 'Sand', age: 2, raw: 'dug', fam: 'kiln', w: 3, rate: 7, from: ['hot', 'mild', 'cold', 'dry'], where: 'Beaches and dunes' },
  copperore: { name: 'Copper ore', age: 2, raw: 'dug', fam: 'metal', w: 3, rate: 7, from: ['hills'], where: 'Young, high mountains' },
  cotton: { name: 'Cotton', age: 2, raw: 'grown', fam: 'cloth', w: 1, rate: 5, from: ['hot'], where: 'The warm south' },
  cane: { name: 'Sugar cane', age: 2, raw: 'grown', fam: 'food', w: 3, rate: 7, from: ['hot'], where: 'The hot, wet south. From 1870 also sugar beet in the middle' },
  tea: { name: 'Tea', age: 2, raw: 'grown', fam: 'food', w: 1, rate: 3, from: ['hot'], where: 'Misty southern hills' },
  bark: { name: 'Fever bark', age: 2, raw: 'grown', fam: 'chem', w: 1, rate: 3, from: ['hills', 'hot'], where: 'Cool, wet mountain forests' },
  ice: { name: 'Ice', age: 2, raw: 'caught', fam: 'food', w: 2, rate: 7, from: ['cold'], where: 'Northern lakes, cut in winter' },
  rubber: { name: 'Rubber', age: 3, raw: 'grown', fam: 'spark', w: 1, rate: 4, from: ['hot'], where: 'Rainforest only' },
  fruit: { name: 'Fruit', age: 3, raw: 'grown', fam: 'food', w: 2, fresh: true, rate: 5, from: ['hot', 'mild'], where: 'Orchards in the south' },
  oil: { name: 'Oil', age: 4, raw: 'dug', fam: 'motor', w: 3, rate: 8, from: ['dry', 'cold'], where: 'Desert and shallow northern sea' },
  bauxite: { name: 'Bauxite', age: 4, raw: 'dug', fam: 'metal', w: 3, rate: 7, from: ['hot'], where: 'Red soil in the hot south' },
  uranium: { name: 'Uranium ore', age: 5, raw: 'dug', fam: 'spark', w: 2, rate: 3, from: ['mild', 'cold'], where: 'Two places in the old ranges' },
  brine: { name: 'Lithium brine', age: 6, raw: 'dug', fam: 'spark', w: 2, rate: 4, from: ['dry'], where: 'The old salt pans' },
  scrap: { name: 'Scrap', age: 6, raw: 'caught', fam: 'metal', w: 3, rate: 8, from: ['cold', 'mild', 'dry', 'hot'], where: 'Old works, rails and ships you take down' },
  // ---- made, 1800 to 1830
  planks: { name: 'Planks', age: 1, fam: 'wood', w: 2 },
  bricks: { name: 'Bricks', age: 1, fam: 'kiln', w: 3 },
  iron: { name: 'Iron', age: 1, fam: 'metal', w: 2 },
  tools: { name: 'Tools', age: 1, fam: 'metal', w: 1 },
  flour: { name: 'Flour', age: 1, fam: 'food', w: 2 },
  saltfish: { name: 'Salt fish', age: 1, fam: 'food', w: 2 },
  meat: { name: 'Salt meat', age: 1, fam: 'food', w: 2 },
  leather: { name: 'Leather', age: 1, fam: 'cloth', w: 1 },
  woollens: { name: 'Wool cloth', age: 1, fam: 'cloth', w: 1 },
  powder: { name: 'Blasting powder', age: 1, fam: 'chem', w: 1 },
  // ---- 1830 to 1870
  tar: { name: 'Tar', age: 1, fam: 'chem', w: 2 },
  coke: { name: 'Coke', age: 2, fam: 'metal', w: 3 },
  tallow: { name: 'Tallow', age: 2, fam: 'chem', w: 2 },
  rails: { name: 'Rails', age: 2, fam: 'metal', w: 2 },
  engines: { name: 'Engines', age: 2, fam: 'metal', w: 2, most: 12 },
  cement: { name: 'Cement', age: 2, fam: 'kiln', w: 3 },
  soda: { name: 'Soda', age: 2, fam: 'chem', w: 2 },
  glass: { name: 'Glass', age: 2, fam: 'kiln', w: 2 },
  soap: { name: 'Soap', age: 2, fam: 'chem', w: 1 },
  cottons: { name: 'Cotton cloth', age: 2, fam: 'cloth', w: 1 },
  copper: { name: 'Copper', age: 2, fam: 'metal', w: 2 },
  paper: { name: 'Paper', age: 2, fam: 'wood', w: 1 },
  sugar: { name: 'Sugar', age: 2, fam: 'food', w: 1 },
  medicine: { name: 'Medicine', age: 2, fam: 'chem', w: 1 },
  // ---- 1870 to 1910
  steel: { name: 'Steel', age: 3, fam: 'metal', w: 2 },
  cable: { name: 'Cable', age: 3, fam: 'spark', w: 2 },
  motors: { name: 'Electric motors', age: 3, fam: 'spark', w: 2 },
  lamps: { name: 'Lamps', age: 3, fam: 'spark', w: 1 },
  dynamite: { name: 'Dynamite', age: 3, fam: 'chem', w: 1 },
  tins: { name: 'Tinned food', age: 3, fam: 'food', w: 2 },
  clothes: { name: 'Clothes', age: 3, fam: 'cloth', w: 1 },
  fertiliser: { name: 'Fertiliser', age: 3, fam: 'chem', w: 2 },
  // ---- 1910 on, drafted only
  fuel: { name: 'Fuel', age: 4, fam: 'motor', w: 2 },
  bitumen: { name: 'Bitumen', age: 4, fam: 'motor', w: 3 },
  concrete: { name: 'Concrete', age: 4, fam: 'kiln', w: 3 },
  trucks: { name: 'Trucks', age: 4, fam: 'motor', w: 2 },
  radios: { name: 'Radios', age: 4, fam: 'spark', w: 1 },
  aluminium: { name: 'Aluminium', age: 4, fam: 'metal', w: 1 },
  aircraft: { name: 'Aircraft', age: 4, fam: 'motor', w: 1 },
  plastics: { name: 'Plastics', age: 5, fam: 'motor', w: 1 },
  chips: { name: 'Electronics', age: 5, fam: 'spark', w: 1 },
  rods: { name: 'Fuel rods', age: 5, fam: 'spark', w: 1 },
  panels: { name: 'Solar panels', age: 6, fam: 'spark', w: 1 },
  batteries: { name: 'Batteries', age: 6, fam: 'spark', w: 2 },
  turbines: { name: 'Wind turbines', age: 6, fam: 'spark', w: 2 },
};

/** fire: one load of coal, or two of timber where there is no coal. */
export const FIRE = 'fire';

export interface Works {
  id: string; name: string; age: number; fam: Family;
  /** What turns it. wheel: water or wind, later steam or current. fire: needs no wheel. current: only runs on electricity. */
  drive: 'fire' | 'wheel' | 'steam' | 'current';
  in: Parts; out: Parts; hands: number;
  /** Extra outputs nobody has to use. They never block the works. */
  by?: string[];
  /** Burns coal in the town and makes it dirty. */
  smoke?: true;
  /** Only works in this climate. */
  only?: Climate[];
  /** Another building than usual. */
  built?: string;
  note?: string;
}

export const WORKS: Works[] = [
  // 1800
  { id: 'sawmill', name: 'Sawmill', age: 1, fam: 'wood', drive: 'wheel', in: { timber: 3 }, out: { planks: 3 }, hands: 2 },
  { id: 'brickworks', name: 'Brickworks', age: 1, fam: 'kiln', drive: 'fire', in: { clay: 3, fire: 1 }, out: { bricks: 4 }, hands: 2, smoke: true },
  { id: 'forge', name: 'Forge', age: 1, fam: 'metal', drive: 'wheel', in: { ironore: 2, timber: 4 }, out: { iron: 2 }, hands: 2, note: 'Burns charcoal, so it belongs in a forest' },
  { id: 'smithy', name: 'Smithy', age: 1, fam: 'metal', drive: 'fire', in: { iron: 1, planks: 1, fire: 1 }, out: { tools: 3 }, hands: 2 },
  { id: 'grainmill', name: 'Grain mill', age: 1, fam: 'food', drive: 'wheel', in: { grain: 4 }, out: { flour: 4 }, hands: 1 },
  { id: 'saltery', name: 'Saltery', age: 1, fam: 'food', drive: 'fire', in: { fish: 4, salt: 1 }, out: { saltfish: 4 }, hands: 1, note: 'Fish spoils, so it belongs at the harbour' },
  { id: 'stockyard', name: 'Stockyard', age: 1, fam: 'food', drive: 'fire', in: { cattle: 3, salt: 1 }, out: { meat: 4, leather: 1, tallow: 1 }, by: ['leather', 'tallow'], hands: 2 },
  { id: 'woolmill', name: 'Wool mill', age: 1, fam: 'cloth', drive: 'wheel', in: { wool: 2 }, out: { woollens: 2 }, hands: 2 },
  { id: 'powdermill', name: 'Powder mill', age: 1, fam: 'chem', drive: 'wheel', in: { nitrates: 2, sulphur: 1, timber: 1 }, out: { powder: 4 }, hands: 1, note: 'Has to stand well away from houses' },
  { id: 'tarkiln', name: 'Tar kiln', age: 1, fam: 'chem', drive: 'fire', in: { timber: 4 }, out: { tar: 3 }, hands: 1, only: ['cold'], note: 'Only northern pine gives tar. Later the coke ovens do too' },
  // 1830
  { id: 'cokeovens', name: 'Coke ovens', age: 2, fam: 'metal', drive: 'fire', in: { coal: 5 }, out: { coke: 4, tar: 2 }, by: ['tar'], hands: 2, smoke: true, note: 'The gas lights the streets of the town it stands in' },
  { id: 'blastfurnace', name: 'Blast furnace', age: 2, fam: 'metal', drive: 'steam', in: { ironore: 3, coke: 2, limestone: 1 }, out: { iron: 5 }, hands: 3, smoke: true },
  { id: 'rollingmill', name: 'Rolling mill', age: 2, fam: 'metal', drive: 'steam', in: { iron: 3, fire: 1 }, out: { rails: 4 }, hands: 3, smoke: true },
  { id: 'engineworks', name: 'Engine works', age: 2, fam: 'metal', drive: 'steam', in: { iron: 3, copper: 1, leather: 1 }, out: { engines: 2 }, hands: 3, built: 'bigkiln', note: 'Makes the engine that drives it' },
  { id: 'cementworks', name: 'Cement works', age: 2, fam: 'kiln', drive: 'fire', in: { limestone: 3, clay: 1, fire: 1 }, out: { cement: 4 }, hands: 2, smoke: true },
  { id: 'sodaworks', name: 'Soda works', age: 2, fam: 'chem', drive: 'fire', in: { salt: 3, limestone: 1, fire: 1 }, out: { soda: 3 }, hands: 2, smoke: true },
  { id: 'glassworks', name: 'Glassworks', age: 2, fam: 'kiln', drive: 'fire', in: { sand: 2, soda: 1, fire: 1 }, out: { glass: 3 }, hands: 2 },
  { id: 'soapworks', name: 'Soapworks', age: 2, fam: 'chem', drive: 'fire', in: { tallow: 1, soda: 1 }, out: { soap: 3 }, hands: 1 },
  { id: 'cottonmill', name: 'Cotton mill', age: 2, fam: 'cloth', drive: 'wheel', in: { cotton: 3 }, out: { cottons: 3 }, hands: 3 },
  { id: 'coppersmelter', name: 'Copper smelter', age: 2, fam: 'metal', drive: 'fire', in: { copperore: 3, fire: 2 }, out: { copper: 2 }, hands: 2, smoke: true, note: 'Wood will do where the ore lies far from any coal' },
  { id: 'ragpaper', name: 'Paper mill', age: 2, fam: 'wood', drive: 'wheel', in: { cottons: 1, soda: 1 }, out: { paper: 4 }, hands: 2, note: 'Makes paper from rags' },
  { id: 'sugarmill', name: 'Sugar mill', age: 2, fam: 'food', drive: 'wheel', in: { cane: 4 }, out: { sugar: 2 }, hands: 2 },
  { id: 'apothecary', name: 'Apothecary', age: 2, fam: 'chem', drive: 'fire', in: { bark: 2, soda: 1 }, out: { medicine: 4 }, hands: 1 },
  // 1870
  { id: 'steelworks', name: 'Steelworks', age: 3, fam: 'metal', drive: 'steam', in: { iron: 4, coke: 1, limestone: 1 }, out: { steel: 5 }, hands: 4, smoke: true },
  { id: 'steelrails', name: 'Steel rolling mill', age: 3, fam: 'metal', drive: 'steam', in: { steel: 2, fire: 1 }, out: { rails: 4 }, hands: 3, smoke: true, note: 'Steel rails carry twice as much' },
  { id: 'cableworks', name: 'Cable works', age: 3, fam: 'spark', drive: 'steam', in: { copper: 3, rubber: 1 }, out: { cable: 4 }, hands: 3 },
  { id: 'motorworks', name: 'Motor works', age: 3, fam: 'spark', drive: 'steam', in: { steel: 2, copper: 2 }, out: { motors: 2 }, hands: 4 },
  { id: 'lampworks', name: 'Lamp works', age: 3, fam: 'spark', drive: 'steam', in: { glass: 1, copper: 1 }, out: { lamps: 5 }, hands: 2 },
  { id: 'dynamiteworks', name: 'Dynamite works', age: 3, fam: 'chem', drive: 'fire', in: { nitrates: 2, tallow: 1, sulphur: 1 }, out: { dynamite: 4 }, hands: 2, note: 'Cattle fat is what makes it' },
  { id: 'cannery', name: 'Cannery', age: 3, fam: 'food', drive: 'steam', in: { steel: 1, 'fish|cattle|fruit': 4 }, out: { tins: 5 }, hands: 2 },
  { id: 'clothingworks', name: 'Clothing works', age: 3, fam: 'cloth', drive: 'steam', in: { 'cottons|woollens': 3, tar: 1 }, out: { clothes: 4 }, hands: 3, note: 'The dyes come from coal tar' },
  { id: 'fertiliserworks', name: 'Fertiliser works', age: 3, fam: 'chem', drive: 'fire', in: { nitrates: 2, sulphur: 1, limestone: 1 }, out: { fertiliser: 5 }, hands: 2 },
  { id: 'pulpmill', name: 'Wood paper mill', age: 3, fam: 'wood', drive: 'steam', in: { timber: 3, sulphur: 1 }, out: { paper: 6 }, hands: 2, note: 'Makes paper from wood' },
  { id: 'iceworks', name: 'Ice works', age: 3, fam: 'food', drive: 'steam', in: { fire: 1 }, out: { ice: 5 }, hands: 1, note: 'Ice by machine, in any climate' },
  { id: 'tarmedicine', name: 'Medicine works', age: 3, fam: 'chem', drive: 'fire', in: { tar: 1, soda: 1 }, out: { medicine: 4 }, hands: 2, note: 'Medicine from coal tar, no bark needed' },
  // 1910 on, drafted only
  { id: 'refinery', name: 'Refinery', age: 4, fam: 'motor', drive: 'current', in: { oil: 4 }, out: { fuel: 4, bitumen: 1 }, by: ['bitumen'], hands: 3, smoke: true },
  { id: 'concreteworks', name: 'Concrete works', age: 4, fam: 'kiln', drive: 'current', in: { cement: 1, sand: 2, steel: 1 }, out: { concrete: 5 }, hands: 2 },
  { id: 'truckworks', name: 'Truck works', age: 4, fam: 'motor', drive: 'current', in: { steel: 3, rubber: 1, glass: 1 }, out: { trucks: 2 }, hands: 5 },
  { id: 'radioworks', name: 'Radio works', age: 4, fam: 'spark', drive: 'current', in: { copper: 1, lamps: 1, planks: 1 }, out: { radios: 4 }, hands: 3 },
  { id: 'nitrogenworks', name: 'Nitrogen works', age: 4, fam: 'chem', drive: 'current', in: { fuel: 1, limestone: 1 }, out: { fertiliser: 6 }, hands: 3, note: 'Fertiliser out of the air, no desert needed' },
  { id: 'aluminiumworks', name: 'Aluminium works', age: 4, fam: 'metal', drive: 'current', in: { bauxite: 4 }, out: { aluminium: 2 }, hands: 3, note: 'Eats so much current that it belongs beside a dam' },
  { id: 'aircraftworks', name: 'Aircraft works', age: 4, fam: 'motor', drive: 'current', in: { aluminium: 3, rubber: 1, radios: 1 }, out: { aircraft: 1 }, hands: 5 },
  { id: 'plasticsworks', name: 'Plastics works', age: 5, fam: 'motor', drive: 'current', in: { fuel: 2, salt: 1 }, out: { plastics: 4 }, hands: 3 },
  { id: 'chipfactory', name: 'Electronics works', age: 5, fam: 'spark', drive: 'current', in: { sand: 1, copper: 1, plastics: 1 }, out: { chips: 4 }, hands: 4 },
  { id: 'rodworks', name: 'Fuel rod works', age: 5, fam: 'spark', drive: 'current', in: { uranium: 2, steel: 1 }, out: { rods: 1 }, hands: 4 },
  { id: 'penicillin', name: 'Penicillin works', age: 5, fam: 'chem', drive: 'current', in: { sugar: 2, glass: 1 }, out: { medicine: 6 }, hands: 3 },
  { id: 'panelworks', name: 'Solar works', age: 6, fam: 'spark', drive: 'current', in: { sand: 1, glass: 1, aluminium: 1 }, out: { panels: 2 }, hands: 4 },
  { id: 'batteryworks', name: 'Battery works', age: 6, fam: 'spark', drive: 'current', in: { brine: 2, copper: 1, plastics: 1 }, out: { batteries: 2 }, hands: 4 },
  { id: 'turbineworks', name: 'Turbine works', age: 6, fam: 'spark', drive: 'current', in: { steel: 2, copper: 1, plastics: 1 }, out: { turbines: 1 }, hands: 5 },
  { id: 'arcfurnace', name: 'Electric steelworks', age: 6, fam: 'metal', drive: 'current', in: { scrap: 5 }, out: { steel: 5 }, hands: 3, note: 'Steel without coal or ore' },
];

/** What people live on. any: one of these will do, and `kinds` of them are asked for at once. */
/** basic: comes before everything else. The rest waits until the projects have theirs. */
/** idea: nobody asks for it before this has been invented; lacking it, people are only half as content, not miserable. where: only a place that has this asks for it. */
export interface Need { basic?: true; id: string; name: string; any: string[]; size: number; age: number; per: number; kinds?: number[]; only?: Climate[]; idea?: string; where?: Civic; note?: string }
/** Loads an hour for one unit of need, by size: village, small town, town, city, great city. */
export const SIZES = [
  { name: 'Village', eats: 0.4, hands: 6, needs: '' }, { name: 'Small town', eats: 0.8, hands: 10, needs: '' }, { name: 'Town', eats: 1.6, hands: 16, needs: '' },
  { name: 'City', eats: 3.2, hands: 25, needs: '' }, { name: 'Great city', eats: 6, hands: 38, needs: '' },
];
export const NEEDS: Need[] = [
  { id: 'food', basic: true, name: 'Food', any: ['flour', 'saltfish', 'meat', 'tins'], size: 1, age: 1, per: 1, kinds: [1, 1, 2, 3, 3], note: 'A town wants two kinds, a city three' },
  { id: 'warmth', basic: true, name: 'Warmth', any: ['coal', 'timber'], size: 1, age: 1, per: 0.6, note: 'Half as much again in the cold north, a third in the south' },
  { id: 'woolcloth', basic: true, name: 'Warm cloth', any: ['woollens', 'clothes'], size: 1, age: 1, per: 0.2, only: ['cold'] },
  { id: 'coolcloth', name: 'Light cloth', any: ['cottons', 'clothes'], size: 3, age: 2, per: 0.2, only: ['hot', 'dry'], idea: 'sodainv' },
  { id: 'cloth', name: 'Cloth', any: ['woollens', 'cottons', 'clothes'], size: 2, age: 1, per: 0.2, only: ['mild'] },
  { id: 'tools', name: 'Tools', any: ['tools'], size: 2, age: 1, per: 0.06 },
  { id: 'soap', name: 'Soap', any: ['soap'], size: 3, age: 2, per: 0.1, idea: 'sodainv' },
  { id: 'comforts', name: 'Comforts', any: ['tea', 'sugar', 'fruit', 'ice'], size: 3, age: 2, per: 0.2, kinds: [0, 0, 1, 2, 3], note: 'Tea, sugar, fruit, or ice in the hot south' },
  { id: 'paper', name: 'Paper', any: ['paper'], size: 3, age: 2, per: 0.08, idea: 'sodainv' },
  { id: 'pumping', basic: true, name: 'Coal for the pumps', any: ['coal'], size: 3, age: 2, per: 0.15, where: 'pumped', note: 'Where the water is pumped up by steam' },
  { id: 'gaslight', basic: true, name: 'Coal for the street lamps', any: ['coal'], size: 3, age: 2, per: 0.15, where: 'gas', note: 'Where a gasworks makes the light' },
  { id: 'fever', basic: true, name: 'Fever medicine', any: ['medicine'], size: 2, age: 2, per: 0.05, only: ['hot'] },
  { id: 'medicine', basic: true, name: 'Medicine', any: ['medicine'], size: 4, age: 3, per: 0.05 },
  { id: 'clothes', name: 'Clothes', any: ['clothes'], size: 4, age: 3, per: 0.12 },
  { id: 'lamps', name: 'Lamps', any: ['lamps'], size: 3, age: 3, per: 0.05 },
  { id: 'fuel', name: 'Fuel', any: ['fuel'], size: 3, age: 4, per: 0.4 },
  { id: 'radios', name: 'Radios', any: ['radios', 'chips'], size: 3, age: 4, per: 0.05 },
  { id: 'trucks', name: 'Trucks', any: ['trucks'], size: 3, age: 4, per: 0.05 },
  { id: 'plastics', name: 'Everyday plastics', any: ['plastics'], size: 3, age: 5, per: 0.1 },
];

/** Houses, streets and shops go up by themselves once the goods arrive. to: the size it becomes. */
export const GROWTH: { to: number; parts: Parts; hours: number; first: string[] }[] = [
  { to: 2, parts: { planks: 50, stone: 40, tools: 8 }, hours: 24, first: ['a well', 'a road or harbour'] },
  { to: 3, parts: { bricks: 160, planks: 80, tools: 16, leather: 8 }, hours: 48, first: ['a storehouse'] },
  { to: 4, parts: { bricks: 340, glass: 65, cement: 100, iron: 50 }, hours: 96, first: ['running water', 'sewers', 'street light', 'a school'] },
  { to: 5, parts: { bricks: 500, steel: 210, glass: 130, cement: 210 }, hours: 192, first: ['trams', 'a hospital', 'current'] },
];

/** Everything crews build. h: crew-hours. per: what one of them is. */
export interface Build { id: string; name: string; age: number; h: number; per?: string; parts: Parts; kind: 'land' | 'link' | 'town' | 'works' | 'power' | 'big'; note?: string; climates?: (Climate | 'hills')[] }
export const BUILD: Build[] = [
  { id: 'well', name: 'Well', age: 1, h: 0.15, parts: { stone: 1 }, kind: 'town' },
  { id: 'field', name: 'Farm, pasture or forest camp', age: 1, h: 0.6, parts: { planks: 2, tools: 1 }, kind: 'land' },
  { id: 'pit', name: 'Pit or mine', age: 1, h: 3, parts: { planks: 8, tools: 4 }, kind: 'land' },
  { id: 'track', name: 'Track', age: 1, h: 0.3, per: '10 km', parts: {}, kind: 'link' },
  { id: 'road', name: 'Road', age: 1, h: 0.7, per: '10 km', parts: { stone: 4 }, kind: 'link' },
  { id: 'bridge', name: 'Bridge', age: 1, h: 2, parts: { planks: 14, stone: 6, tar: 1 }, kind: 'link' },
  { id: 'passroad', name: 'Mountain road', age: 1, h: 2.4, per: '10 km', parts: { stone: 6, powder: 4 }, kind: 'link', climates: ['hills'] },
  { id: 'harbour', name: 'Small harbour', age: 1, h: 6, parts: { planks: 30, stone: 40, tar: 5 }, kind: 'link' },
  { id: 'wheelworks', name: 'Works with a waterwheel', age: 1, h: 4, parts: { planks: 15, stone: 10, tools: 3, tar: 1 }, kind: 'works' },
  { id: 'kilnworks', name: 'Kiln or yard', age: 1, h: 3, parts: { stone: 15, planks: 8, tools: 2 }, kind: 'works' },
  { id: 'storehouse', name: 'Storehouse', age: 1, h: 4, parts: { planks: 25, bricks: 20 }, kind: 'town' },
  { id: 'village', name: 'New village', age: 1, h: 6, parts: { planks: 40, tools: 8, flour: 12, 'saltfish|meat|tins': 12 }, kind: 'town' },
  { id: 'firstengine', name: 'The first engine works', age: 1, h: 60, parts: { bricks: 160, iron: 80, planks: 80, tools: 40, leather: 30, woollens: 20, tar: 15, coal: 60, powder: 20, flour: 25, 'saltfish|meat|tins': 25 }, kind: 'big', note: 'Ends the first age' },

  { id: 'railway', name: 'Railway', age: 2, h: 22, per: '100 km', parts: { rails: 65, planks: 40, stone: 65, tar: 6 }, kind: 'link' },
  { id: 'hillrailway', name: 'Railway through hills', age: 2, h: 42, per: '100 km', parts: { rails: 70, planks: 45, stone: 80, tar: 6, powder: 50, bricks: 80, iron: 25 }, kind: 'link', climates: ['hills'] },
  { id: 'canal', name: 'Canal', age: 2, h: 8, per: '10 km', parts: { bricks: 16, planks: 8, powder: 4 }, kind: 'link' },
  { id: 'telegraph', name: 'Telegraph', age: 2, h: 3, per: '100 km', parts: { copper: 8, timber: 25, glass: 3 }, kind: 'link' },
  { id: 'station', name: 'Station', age: 2, h: 5, parts: { bricks: 50, iron: 13, glass: 13 }, kind: 'town' },
  { id: 'steamworks', name: 'Works with a steam engine', age: 2, h: 18, parts: { bricks: 50, iron: 16, engines: 1, leather: 4 }, kind: 'works' },
  { id: 'bigkiln', name: 'Furnace or big kiln', age: 2, h: 14, parts: { bricks: 65, stone: 25, tools: 5 }, kind: 'works' },
  { id: 'tosteam', name: 'Steam engine for an old works', age: 2, h: 5, parts: { engines: 1, bricks: 20, leather: 3 }, kind: 'works' },
  { id: 'waterworks', name: 'Waterworks', age: 2, h: 12, parts: { iron: 50, engines: 2, bricks: 50, cement: 25 }, kind: 'town', note: 'Steam pumps the water up a tower, and wants coal for it' },
  { id: 'springwater', name: 'Waterworks fed from the hills', age: 2, h: 8, parts: { bricks: 50, stone: 20, cement: 20 }, kind: 'town', note: 'Comes by an aqueduct, and needs no engine and no coal' },
  { id: 'aqueduct', name: 'Aqueduct', age: 2, h: 4, per: '10 km', parts: { bricks: 45, stone: 35, cement: 8 }, kind: 'link' },
  { id: 'sewers', name: 'Sewers', age: 2, h: 10, parts: { bricks: 100, cement: 50 }, kind: 'town' },
  { id: 'gasworks', name: 'Gasworks', age: 2, h: 8, parts: { bricks: 60, iron: 30, glass: 12 }, kind: 'town', note: 'Street light. A town with coke ovens has gas already' },
  { id: 'school', name: 'School', age: 2, h: 5, parts: { bricks: 50, glass: 16, paper: 25 }, kind: 'town' },
  { id: 'deepmine', name: 'Steam pump for a mine', age: 2, h: 6, parts: { engines: 1, planks: 20, bricks: 10 }, kind: 'land', note: 'Half as much again, and brings a tired mine back' },
  { id: 'cranes', name: 'Steam cranes', age: 2, h: 8, parts: { engines: 1, iron: 20, planks: 30, stone: 30 }, kind: 'link', note: 'Three times as many ships at a harbour' },
  { id: 'steamharbour', name: 'Steam harbour and ships', age: 2, h: 24, parts: { cement: 80, stone: 100, iron: 65, engines: 5, planks: 50, tar: 13, flour: 15, 'saltfish|meat|tins': 15 }, kind: 'link' },
  { id: 'feverstation', name: 'Fever station', age: 2, h: 5, parts: { planks: 25, medicine: 16, soap: 8 }, kind: 'town', climates: ['hot'] },
  { id: 'greatline', name: 'The great line, with its tunnel', age: 2, h: 420, parts: { rails: 440, planks: 300, stone: 440, tar: 40, powder: 300, bricks: 580, cement: 330, engines: 14, copper: 25, tools: 80, woollens: 55, medicine: 55, flour: 120, 'saltfish|meat|tins': 120, 'tea|sugar|fruit': 55 }, kind: 'big', note: 'Joins the cold north to the hot south' },

  { id: 'bigfarm', name: 'Farm machines', age: 3, h: 8, parts: { engines: 1, tools: 10, fertiliser: 20 }, kind: 'land', note: 'All fields of a place need only half the hands' },
  { id: 'powerstation', name: 'Power station', age: 3, h: 36, parts: { bricks: 100, steel: 65, engines: 4, motors: 5, cable: 13 }, kind: 'power' },
  { id: 'dam', name: 'Dam', age: 3, h: 100, parts: { cement: 340, stone: 310, steel: 80, dynamite: 65, motors: 7, cable: 25, flour: 45, tins: 45, 'tea|sugar|fruit': 25 }, kind: 'power', climates: ['hills'] },
  { id: 'powerline', name: 'Power line', age: 3, h: 9, per: '100 km', parts: { cable: 25, steel: 20, glass: 4 }, kind: 'power' },
  { id: 'steelplant', name: 'Steelworks', age: 3, h: 36, parts: { bricks: 160, iron: 80, engines: 3, cement: 50 }, kind: 'works' },
  { id: 'factory', name: 'Factory', age: 3, h: 36, parts: { bricks: 120, steel: 40, glass: 30, engines: 2 }, kind: 'works' },
  { id: 'tocurrent', name: 'Electric motors for an old works', age: 3, h: 8, parts: { motors: 1, cable: 4 }, kind: 'works', note: 'Half as fast again, and no smoke' },
  { id: 'steelrailway', name: 'Second track', age: 3, h: 16, per: '100 km', parts: { rails: 65, planks: 40, stone: 50, tar: 6 }, kind: 'link' },
  { id: 'steelbridge', name: 'Great steel bridge', age: 3, h: 60, parts: { steel: 210, cement: 80, stone: 80 }, kind: 'link' },
  { id: 'trams', name: 'Trams', age: 3, h: 16, parts: { rails: 40, motors: 5, cable: 16, steel: 25, glass: 10 }, kind: 'town' },
  { id: 'telephones', name: 'Telephones', age: 3, h: 7, parts: { cable: 20, copper: 10, paper: 13 }, kind: 'town' },
  { id: 'hospital', name: 'Hospital', age: 3, h: 16, parts: { bricks: 100, glass: 30, soap: 25, medicine: 30, cottons: 20, lamps: 13, ice: 13 }, kind: 'town' },
  { id: 'coldstore', name: 'Cold store and cold ships', age: 3, h: 30, parts: { steel: 80, engines: 4, planks: 50, cable: 10 }, kind: 'link', note: 'Fresh food travels as well as anything else' },
  { id: 'lightall', name: 'Electric light in every town', age: 3, h: 800, parts: { lamps: 1220, cable: 440, motors: 50, copper: 160, steel: 350, cement: 160, dynamite: 80, flour: 140, tins: 140, 'tea|sugar|fruit': 80, clothes: 80 }, kind: 'big', note: 'Ends the third age' },

  { id: 'motorroad', name: 'Motor road', age: 4, h: 30, per: '100 km', parts: { bitumen: 40, stone: 60, concrete: 20 }, kind: 'link' },
  { id: 'airfield', name: 'Airfield', age: 4, h: 60, parts: { concrete: 120, bitumen: 40, radios: 10, aircraft: 3, fuel: 40 }, kind: 'link' },
  { id: 'nuclear', name: 'Nuclear power station', age: 5, h: 400, parts: { concrete: 600, steel: 300, rods: 20, chips: 40, cable: 60 }, kind: 'power' },
  { id: 'fasttrain', name: 'Fast railway', age: 5, h: 60, per: '100 km', parts: { rails: 60, concrete: 80, cable: 40, chips: 10, aluminium: 10 }, kind: 'link' },
  { id: 'solarfield', name: 'Solar field', age: 6, h: 80, parts: { panels: 60, batteries: 30, cable: 20, chips: 10 }, kind: 'power', climates: ['dry'] },
  { id: 'windfarm', name: 'Wind farm', age: 6, h: 90, parts: { turbines: 20, concrete: 60, cable: 20 }, kind: 'power' },
];

/** Inventions want something to try them on. opens: what can be made or built afterwards. */
export interface Invention { id: string; name: string; age: number; key: boolean; h: number; days: number; parts: Parts; opens: string[] }
export const INVENT: Invention[] = [
  { id: 'fourfield', name: 'Crop rotation', age: 1, key: false, h: 15, days: 1, parts: { grain: 25, tools: 8 }, opens: ['Farms give half as much again'] },
  { id: 'blasting', name: 'Blasting', age: 1, key: true, h: 20, days: 1, parts: { nitrates: 10, sulphur: 5, timber: 5 }, opens: ['Powder mill', 'Mountain road'] },
  { id: 'steamengine', name: 'The steam engine', age: 1, key: true, h: 40, days: 1.5, parts: { iron: 30, coal: 30, leather: 6, bricks: 15 }, opens: ['The first engine works'] },
  { id: 'cokeiron', name: 'Iron with coke', age: 2, key: true, h: 60, days: 1, parts: { coal: 60, ironore: 40, limestone: 20 }, opens: ['Coke ovens', 'Blast furnace', 'Gasworks'] },
  { id: 'railways', name: 'Railways', age: 2, key: true, h: 100, days: 1.5, parts: { iron: 80, engines: 2, stone: 40 }, opens: ['Rolling mill', 'Railway'] },
  { id: 'cementinv', name: 'Cement', age: 2, key: true, h: 50, days: 1, parts: { limestone: 40, clay: 20, coal: 20 }, opens: ['Cement works', 'Waterworks', 'Sewers', 'Steam harbour'] },
  { id: 'sodainv', name: 'Soda from salt', age: 2, key: true, h: 50, days: 1, parts: { salt: 40, limestone: 15, coal: 15 }, opens: ['Soda works', 'Glassworks', 'Soapworks', 'Cotton mill', 'Paper mill'] },
  { id: 'telegraphy', name: 'The telegraph', age: 2, key: false, h: 60, days: 1, parts: { copper: 12, glass: 6, paper: 10 }, opens: ['Telegraph'] },
  { id: 'feverbark', name: 'A cure for fever', age: 2, key: false, h: 40, days: 1, parts: { bark: 12, soda: 6 }, opens: ['Apothecary', 'Fever station'] },
  { id: 'converter', name: 'Cheap steel', age: 3, key: true, h: 150, days: 2, parts: { iron: 120, coke: 50, limestone: 30 }, opens: ['Steelworks', 'Steel rails'] },
  { id: 'dynamo', name: 'The dynamo', age: 3, key: true, h: 180, days: 2, parts: { copper: 50, steel: 30, engines: 3 }, opens: ['Motor works', 'Power station'] },
  { id: 'cabling', name: 'Rubber cable', age: 3, key: true, h: 100, days: 1.5, parts: { copper: 30, rubber: 20, sulphur: 6 }, opens: ['Cable works', 'Power line', 'Telephones'] },
  { id: 'lampinv', name: 'The lamp', age: 3, key: true, h: 120, days: 2, parts: { glass: 30, copper: 10, paper: 20 }, opens: ['Lamp works'] },
  { id: 'dynamiteinv', name: 'Dynamite', age: 3, key: false, h: 80, days: 1, parts: { nitrates: 24, tallow: 12, sulphur: 12 }, opens: ['Dynamite works', 'Dam'] },
  { id: 'tardye', name: 'Colours from coal', age: 3, key: false, h: 70, days: 1, parts: { tar: 20, soda: 10, cottons: 20 }, opens: ['Clothing works', 'Medicine works'] },
];

/** Goods that make fields, pits and ways give more, used up a little at a time. per: loads of it for each load made or moved. */
export interface Boost { id: string; name: string; age: number; good: string; per: number; /** goods, or 'ships' */ on: string[]; gain: number; note: string }
export const BOOSTS: Boost[] = [
  { id: 'blasted', name: 'Blasting in quarries and mines', age: 1, good: 'powder|dynamite', per: 0.04, on: ['stone', 'limestone', 'ironore', 'copperore'], gain: 0.5, note: 'Half as much again' },
  { id: 'tarred', name: 'Ships kept tight with tar', age: 1, good: 'tar', per: 0.03, on: ['ships'], gain: 0.4, note: 'They sail nearly half as far again' },
  { id: 'iced', name: 'Fish and fruit on ice', age: 2, good: 'ice', per: 0.15, on: ['fish', 'fruit'], gain: 0, note: 'They travel three times as far' },
  { id: 'fertilised', name: 'Fertilised fields', age: 3, good: 'fertiliser', per: 0.08, on: ['grain', 'cotton', 'cane', 'fruit'], gain: 1, note: 'Twice the harvest' },
];

/** How far a load gets before half of it is used up on the way, in kilometres, and how much a link carries in an hour. */
export const WAYS = {
  track: { half: 50, room: 14 }, road: { half: 140, room: 40 }, canal: { half: 600, room: 160 }, rail: { half: 700, room: 130 }, rail2: { half: 1200, room: 320 }, sail: { half: 700, room: 80 }, steam: { half: 1500, room: 260 },
} as const;
/** However long and bad the way, this much always arrives, so no place is ever cut off. */
export const LEAST = 0.08;
/** Heavy goods wear away faster and fill a road sooner; light ones hardly do. */
export const WEAR = { 1: 0.4, 2: 1, 3: 1.7 } as const, ROOM = { 1: 0.4, 2: 1, 3: 1.8 } as const, SPOIL = 4;
export const DRIVES = { fire: 1, wheel: 1, steam: 2, current: 3 } as const;
/** Batches an hour at speed 1. */
export const RATE = 2;
/** What of the second age is in the game so far. Whatever comes next is put at the end of its list, never in between: saved lands count their goods in this order. */
export const SOFAR = {
  goods: ['limestone', 'copperore', 'coke', 'copper', 'engines', 'rails', 'sand', 'cotton', 'tallow', 'cement', 'soda', 'glass', 'soap', 'cottons', 'paper'],
  works: ['cokeovens', 'blastfurnace', 'rollingmill', 'engineworks', 'coppersmelter', 'cementworks', 'sodaworks', 'glassworks', 'soapworks', 'cottonmill', 'ragpaper'], inventions: ['cokeiron', 'railways', 'cementinv', 'sodainv'],
};
/** What is dug and grown since when. Each part of the game looks for ground after everything the parts before it brought along, so on a land that is being played nothing has to move. */
export const GROUNDS = [['limestone', 'copperore'], ['sand', 'cotton']];
/** What a town builds for everybody, each with its own bit in one number. pumped: steam lifts the water. lit: the gas lamps burn, because there is coal for them. */
export const CIVIC = { water: 1, sewers: 2, gas: 4, school: 8, pumped: 16, lit: 32 } as const; export type Civic = keyof typeof CIVIC;
/** Hands that clean water from the tap keeps on their feet, and as many the sewers; how much faster works run where the streets are lit, and crews work where there is a school. */
export const HEALTH = 2, LIGHT = 0.1, SCHOOLED = 0.25;
/** What kind of building a works needs. */
export const builtAs = (w: Works, steam = w.drive === 'steam'): string => w.built ?? (w.age === 1 ? (w.drive === 'wheel' ? (steam ? 'steamworks' : 'wheelworks') : 'kilnworks') : w.age === 2 ? (steam ? 'steamworks' : w.drive === 'wheel' ? 'wheelworks' : 'bigkiln') : w.fam === 'metal' ? 'steelplant' : 'factory');
/** Who gets a scarce thing first. Basics: what towns and building sites live on. The world can put one invention or project first. */
export const ORDER = ['basics', 'works, and the one project put first', 'what makes more of a short thing', 'projects in line', 'comforts', 'new houses', 'extras'] as const;
/** Smoking works a place puts up with, and how much of its contentment every further one costs. Running water and sewers make up for one more each; electric motors end the smoke. */
export const SMOKE = { fine: 2, each: 0.15 } as const;
/** So many villages can be founded besides those that are on the land from the start. The drawing has no room for more. */
export const NEWCOMERS = 22;
/** What a crew that waits for goods makes by hand in an hour, so nothing can ever get stuck. */
export const BYHAND: Parts = { planks: 1, stone: 1.5, bricks: 0.7, tools: 0.4 };
