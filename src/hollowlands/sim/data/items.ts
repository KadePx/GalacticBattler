// Things a colonist can own: bought from the pedlar's stock, or come by in the course of a life.
// Small things with small effects: a good tool helps its trade a little, a keepsake cheers its keeper.
// No imports here: the life story (events.ts) reads this to hand out what a deed earns.

export type ItemSlot = 'tool' | 'garb' | 'charm' | 'trophy';

export interface ItemDef {
  k: string;
  name: string;
  slot: ItemSlot;
  /** 1 common, 2 fine, 3 rare, 4 storied */
  rare: 1 | 2 | 3 | 4;
  /** silver at the pedlar's (0: never for sale, only come by) */
  price: number;
  blurb: string;
  /** a skill (by index) learned a little faster while this is theirs */
  sk?: number;
}

const it = (k: string, name: string, slot: ItemSlot, rare: 1 | 2 | 3 | 4, price: number, blurb: string, sk?: number): ItemDef => ({ k, name, slot, rare, price, blurb, sk });

export const ITEM_LIST: ItemDef[] = [
  // tools: each helps one kind of work (skills: 0 melee 1 archery 2 build 3 mine 4 farm 5 cook 6 craft 7 smith 8 medic 9 animal 10 social 11 lore)
  it('whetstone', 'Whetstone', 'tool', 1, 8, 'Keeps an edge keen. Melee comes a little easier.', 0),
  it('fletchkit', "Fletcher's kit", 'tool', 1, 8, 'Glue, feathers and a straight eye. Archery comes a little easier.', 1),
  it('plumbline', 'Plumb line', 'tool', 1, 8, 'A weight on a string, and walls that stand straight. Building comes a little easier.', 2),
  it('lantern', "Miner's lantern", 'tool', 1, 8, 'A safe flame for dark places. Mining comes a little easier.', 3),
  it('seedpouch', 'Seed pouch', 'tool', 1, 8, 'The best of last year, kept dry. Farming comes a little easier.', 4),
  it('spicebox', 'Spice box', 'tool', 2, 14, 'Six little drawers from far away. Cooking comes a little easier.', 5),
  it('bonefold', 'Bone needle case', 'tool', 1, 8, 'Needles that do not snap. Crafting comes a little easier.', 6),
  it('tongs', 'Good tongs', 'tool', 2, 14, 'They never slip. Smithing comes a little easier.', 7),
  it('herbsatchel', 'Herb satchel', 'tool', 2, 14, 'Everything in its own pocket. Medicine comes a little easier.', 8),
  it('whistle', 'Bone whistle', 'tool', 1, 8, 'Every beast in the pens knows it. Animals come a little easier.', 9),
  it('finecloak', 'Fine cloak', 'garb', 2, 16, 'People look twice. Talking comes a little easier.', 10),
  it('chapbook', 'Chapbook', 'tool', 2, 14, 'Cheap print, good reading. Lore comes a little easier.', 11),
  // garb and charms: for the pleasure of having them
  it('feathercap', 'Feathered cap', 'garb', 1, 10, 'A cock pheasant gave his best for it.'),
  it('redscarf', 'Red scarf', 'garb', 1, 6, 'Warm, and seen from across the green.'),
  it('silverpin', 'Silver pin', 'garb', 3, 30, 'Real silver, worked into a running hare.'),
  it('luckycoin', 'Lucky coin', 'charm', 1, 6, 'Worn smooth by a thumb. It has not failed yet.'),
  it('carvedhorse', 'Carved horse', 'charm', 1, 6, 'Whittled from pear wood, small enough for a pocket.'),
  it('amberbead', 'Amber bead', 'charm', 2, 18, 'There is a gnat in it, older than the hills.'),
  it('musicbox', 'Music box', 'charm', 3, 36, 'Turn the handle: eight notes of a tune nobody can place.'),
  // come by, never bought
  it('foetooth', "Foe's tooth", 'trophy', 2, 0, 'Taken from the first thing that tried to kill them.'),
  it('warbanner', 'Torn banner', 'trophy', 3, 0, 'Five have fallen to them. This flew over the last.'),
  it('relicshard', 'Relic shard', 'trophy', 4, 0, 'A piece broken from something very old, carried home.'),
  it('roadstaff', 'Road staff', 'trophy', 2, 0, 'Cut on the way out, worn smooth by the way home.'),
  it('ribbon', 'Festival ribbon', 'trophy', 2, 0, 'Pinned on by the whole town cheering.'),
  it('lance', 'Splintered lance', 'trophy', 4, 0, 'What was left of it when the tournament was won.'),
  it('makersmark', "Maker's mark", 'trophy', 3, 0, 'A stamp of their own, cut the day they made something truly fine.'),
  it('masterbadge', "Master's badge", 'trophy', 3, 0, 'The guild gives one to each master, and takes none back.'),
  it('weddingband', 'Wedding band', 'charm', 2, 0, 'Plain, and never off the hand.'),
  it('stariron', 'Star-iron shard', 'trophy', 4, 0, 'Still cold, from where the star came down.'),
  it('coldring', 'The cold ring', 'charm', 4, 0, 'Dug up, and always cold. They will not say why they keep it.'),
  it('dragonscale', 'Dragon scale', 'trophy', 4, 0, 'It fell as the dragon passed over. They did not run.'),
  it('lifetoken', 'Life-debt token', 'trophy', 3, 0, 'Pressed into their hand by someone who would be dead without them.'),
  it('cornerstone', 'Cornerstone chip', 'trophy', 2, 0, 'A chip of the first stone of something that had never stood here before.'),
  it('notebook', 'Worn notebook', 'trophy', 3, 0, 'The pages where they worked it out.'),
  it('duelglove', "Duellist's glove", 'trophy', 3, 0, 'Thrown down once, and picked up by the one who won.'),
  it('fourleaf', 'Four-leaf clover', 'charm', 2, 0, 'Pressed flat between two bits of bark.'),
  it('riverpearl', 'River pearl', 'charm', 3, 0, 'Small, grey and perfectly round.'),
  it('oldkey', 'Old key', 'charm', 2, 0, 'Fits nothing in town. It must fit something.'),
];

export const ITEMS: Record<string, ItemDef> = {};
export const ITEM_AT: Record<string, number> = {};
ITEM_LIST.forEach((d, i) => { ITEMS[d.k] = d; ITEM_AT[d.k] = i; });

/** What a line in the life story earns, the first time it is written: [kind of line, the item, how many such lines it takes]. */
export const FOUND: [string, string, number][] = [
  ['slew', 'foetooth', 1], ['slew', 'warbanner', 5],
  ['x_relic', 'relicshard', 1], ['x_went', 'roadstaff', 1], ['x_led', 'roadstaff', 1],
  ['contest', 'ribbon', 1], ['d_tn_won', 'lance', 1],
  ['masterwork', 'makersmark', 1], ['master', 'masterbadge', 1], ['wedding', 'weddingband', 1],
  ['n_stariron', 'stariron', 1], ['odd_ring', 'coldring', 1], ['n_dragon_awe', 'dragonscale', 1],
  ['rescued_someone', 'lifetoken', 1], ['firstbuilt', 'cornerstone', 1], ['discovery', 'notebook', 1], ['n_duel_won', 'duelglove', 1],
];

/** What is earned by a deed is theirs for life: it cannot be given away (and so cannot be earned twice). */
export const EARNED: Record<string, true> = {};
for (const f of FOUND) EARNED[f[1]] = true;

/** Small finds that luck (a boon, a quest) can turn up. */
export const LUCKY = ['fourleaf', 'riverpearl', 'oldkey', 'luckycoin', 'carvedhorse', 'redscarf'];

/** Most things one person keeps. */
export const ITEM_CAP = 16;
