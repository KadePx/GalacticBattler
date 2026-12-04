// The words of Daily Descent: what each room looks like, how it lies, how things turn out. Picked by
// seeded numbers (a room's variant, an event's flavor roll), so a reload tells the same story.
// Outcome lines name what happened; line() adds any number a line leaves out (wounds, gold, healing,
// the boss's weakness), so the words can never disagree with what the run actually did.
import type { Kind } from './sim';

const pick = <T,>(a: T[], f: number) => a[Math.min(a.length - 1, Math.floor(f * a.length))];

export const KIND_ICON: Record<Kind, string> = {
  monster: '👹', chest: '🧰', trap: '⚙️', spring: '💧', shrine: '🛐', merchant: '🧙', boss: '💀',
};
export const KIND_NAME: Record<Kind, string> = {
  monster: 'Monster', chest: 'A chest', trap: 'A trapped hall', spring: 'A spring', shrine: 'A shrine', merchant: 'A merchant', boss: 'The boss',
};

const ROOM_DESC: Partial<Record<Kind, string[]>> = {
  chest: [
    'An iron-bound chest, half buried in rubble.',
    'A chest on a stone pedestal, lit from above. Too easy?',
    'A sea chest, a long way from any sea.',
    'A little chest wrapped in chains. Someone already cut them.',
  ],
  trap: [
    'Blades in the walls. Bones on the floor.',
    'A long hall with holes down both walls. Arrow-sized holes.',
    'The ceiling is lower at the far end. It wasn\'t a moment ago.',
    'Scorch marks on every stone. Something in the walls breathes fire.',
  ],
  spring: [
    'Clear water runs from a crack in the stone. Coins glint in the pool below.',
    'A pool so still it looks like glass. Coins wink on the bottom.',
    'Glowing moss rings a little spring. It smells like rain, and the bottom is silver with coins.',
    'Water drips into a basin carved by someone long gone. Their coins are still in it.',
  ],
  shrine: [
    'A shrine to a god nobody remembers.',
    'Candles, still burning. Who lit them?',
    'A stone face with a bowl at its feet. The bowl is empty.',
    'Offerings rot on the altar: old bread, old coins, an old sword.',
  ],
  merchant: [
    '"Strange place for a shop, I know."',
    'A merchant with a lantern and a very big backpack.',
    '"Customers! Down here! Come in, come in."',
    'Someone has set up a stall on a dead troll. "Business is business."',
  ],
};

const BEAST_DESC: Record<string, string[]> = {
  'Cave Rat': ['A rat the size of a dog, gnawing on what used to be a boot.', 'Red eyes in the dark. Then more red eyes.', 'Its tail alone is longer than your arm.'],
  'Gloom Bat': ['Leathery wings fold and unfold on the ceiling.', 'It hangs over the doorway, ears twitching.', 'Wings like wet umbrellas, teeth like needles.'],
  'Mossy Slime': ['A green slime quivers on the floor. Bones float in it.', 'The floor is wet. The floor is moving.', 'It burbles, which might be hunger.'],
  'Tunnel Goblin': ['A goblin with a rusty knife and big plans.', 'Too many teeth, too few friends.', 'A goblin wearing at least three stolen hats.'],
  'Bone Rattler': ['A skeleton that pulled itself together, one bone at a time.', 'Empty eyes, a notched sword, all the time in the world.', 'Clack. Clack. It knows this room better than you.'],
  'Ash Hound': ['A hound of soot and embers.', 'Its breath leaves scorch marks on the stone.', 'It growls low, like a fire catching.'],
  'Bog Lurker': ['Something in the black water has eyes on stalks.', 'A frog the size of a cart.', 'The pool bubbles. Then it blinks.'],
  'Spore Shambler': ['A walking mushroom, shedding spores with every sway.', 'The air is thick and sweet. Don\'t breathe deep.', 'Its gills twitch like it\'s listening.'],
  'Rust Knight': ['A suit of armor with nobody inside, still on duty.', 'It carries a shield older than the town above.', 'Rust flakes fall like snow when it turns its head.'],
  'Cinder Wraith': ['A shape of smoke and coals, drifting.', 'The torches gutter when it moves.', 'It whispers your name. Wrongly, but close.'],
  'Deep Troll': ['A troll picking its teeth with a femur.', 'It is enormous, and it is between you and the stairs.', 'Its club is a whole tree.'],
  'Crypt Spider': ['Webs from wall to wall, thick as rope.', 'Eight eyes catch your torchlight.', 'Something big shifts in the web above.'],
};

const BOSS_DESC: Record<string, string[]> = {
  'The Gravewyrm': ['Coils of black scale fill the cavern. One eye opens.', 'It has slept on the dead for a hundred years. It wakes for you.', 'Heat rolls off it. Smoke curls between its teeth.'],
  'The Sunken King': ['A drowned king on a throne of wet stone, water still running from his crown.', 'He rises, and the floor floods ankle-deep.', 'Barnacles on his armor. Nothing in his eyes.'],
  'The Pale Warden': ['A statue taller than a house turns its head to look at you.', 'Stone grinds on stone. The Warden steps down from its plinth.', 'Runes crawl across its chest, bright as fire.'],
  'The Many-Eyed': ['Eyes on the walls, the floor, the ceiling. All of them open.', 'It has no body you can find, only a stare.', 'Every eye turns to you at once.'],
  'The Hollow Saint': ['A saint of candle wax and old bones, haloed in cold fire.', 'It hums a hymn with no words.', 'Its robes are full of moths, and nothing else.'],
};

export function describe(kind: Kind, name: string, v: number): string {
  const f = v / 4 + 0.01;
  if (kind === 'monster') return pick(BEAST_DESC[name] ?? ['It hasn\'t seen you yet.'], f);
  if (kind === 'boss') return pick(BOSS_DESC[name] ?? ['It guards the way out.'], f);
  return pick(ROOM_DESC[kind] ?? [''], f);
}

/** How the room lies, once you're inside (see situations in sim.ts). */
export function situationText(kind: Kind, sa: number, sb: number): string {
  if (kind === 'monster') {
    return [['It\'s asleep.', 'It\'s restless, sniffing the air.', 'It\'s wide awake, watching the door. Watching you.'][sa],
      ['A few coins lie scattered around it.', 'A fat purse lies at its feet.', 'It\'s sitting on a hoard of coin.'][sb]].join(' ');
  }
  if (kind === 'chest') {
    return [['The lock is clean.', 'Scratches around the keyhole.', 'The lock is slick with oil. Someone set this.'][sa],
      ['It feels light.', 'It\'s heavy. Coins shift inside.'][sb]].join(' ');
  }
  if (kind === 'trap') return ['The trigger plate is in plain sight.', 'The whole floor is plates. Which one?'][sa];
  return '';
}

/** Where the boss's weakness is, in a room that holds it. */
export function itemHere(kind: Kind, item: string, itemName: string): string {
  if (kind === 'monster') return `In the muck behind it: the ${itemName} ${item}.`;
  if (kind === 'chest') return `Through the slats: the ${itemName} ${item}.`;
  if (kind === 'merchant') return `On the counter, priced to hurt: the ${itemName} ${item}.`;
  return '';
}

export const shrineMood = (bless: number) =>
  bless >= 0.75 ? 'The god here feels kind.' : bless >= 0.55 ? 'The god here feels fickle.' : 'The god here feels cruel.';

// ---------- odds in words ----------
export function chanceWord(p: number): string {
  return p >= 0.85 ? 'almost sure' : p >= 0.6 ? 'likely' : p >= 0.4 ? 'a coin flip' : p >= 0.2 ? 'risky' : 'a long shot';
}
export function woundWord(avg: number): string {
  return avg <= 0.05 ? 'no harm' : avg < 1.5 ? 'a scratch' : avg < 3.5 ? 'a few wounds' : avg < 6 ? 'a mauling' : 'brutal wounds';
}
export function deathWord(p: number): string {
  return p <= 0 ? '' : p >= 0.75 ? '☠ almost sure death' : p >= 0.5 ? '☠ likely death' : p >= 0.25 ? '☠ risky: could kill you' : '☠ could kill you';
}
/** Same cut-offs as woundWord: a fair fight costs a few wounds, a tough one a mauling. */
export function threatWord(avg: number): string {
  return avg < 1.5 ? 'easy' : avg < 3.5 ? 'fair fight' : avg < 6 ? 'tough' : 'deadly';
}

// ---------- how things turn out ----------
export interface Said {
  name: string; boss: string; item: string; itemName: string;
  dmg: number; gold: number; heal: number; hp: number; short: number; ware: string; got: boolean;
}
const fill = (s: string, x: Said) => s
  .replace(/\{name\}/g, x.name).replace(/\{boss\}/g, x.boss).replace(/\{item\}/g, x.item).replace(/\{itemName\}/g, x.itemName)
  .replace(/\{dmg\}/g, String(x.dmg)).replace(/\{gold\}/g, String(Math.abs(x.gold))).replace(/\{heal\}/g, String(x.heal))
  .replace(/\{hp\}/g, String(x.hp)).replace(/\{ware\}/g, x.ware);

const LINES: Record<string, string[]> = {
  'fight-clean': ['You cut the {name} down without a scratch.', 'Clean kill. The {name} never touched you.', 'One swing. That\'s all it took.'],
  'fight-hurt': [
    'You beat the {name}, but it costs you.', 'Blood on the floor, some of it yours.',
    'The {name} goes down swinging.', 'It bites before it dies.',
    'A long, ugly fight. You win it.', 'You stand over the {name}, breathing hard.',
  ],
  'fight-dead': ['The {name} lands the last blow.', 'You swing. The {name} swings harder.', 'The {name} drags you down with it.'],
  slip: ['You slip past the {name}. It never knew.', 'Not a sound. The {name} stays where it is.', 'Heel, toe, heel, toe. You\'re through.'],
  seen: ['The {name} sees you. You get out, bleeding.', 'A loose stone. The {name} turns.', 'You almost make it. Almost.'],
  'seen-dead': ['The {name} sees you. It is over quickly.', 'A loose stone, a turn of the head, and that\'s that.'],
  safe: ['Click. No trap.', 'The lid swings open.', 'Nothing bites.'],
  trapped: ['A needle in the lock!', 'Gas hisses from the keyhole.', 'A blade snaps out of the lid.'],
  'trapped-dead': ['A needle in the lock. Poisoned.', 'The gas is sweet, and then it is everything.'],
  'leave-chest': ['You leave it shut. Some boxes should stay that way.', 'You walk past. It doesn\'t follow. Probably.'],
  dash: ['Head down, run. The hall gets a piece of you.', 'You make it across, mostly.', 'Fast, but not fast enough to be clean.'],
  'dash-bad': ['You trip halfway. The trap doesn\'t.', 'You stop to dodge one. Another finds you.'],
  'dash-dead': ['The trap was faster.', 'Halfway across, your legs give out.'],
  found: ['You jam the trigger. Behind it, a dead man\'s purse.', 'Found it. The hall goes quiet, and pays.'],
  sprung: ['Wrong stone. The whole hall goes off.', 'Click. Oh no.'],
  'sprung-dead': ['Your hand slips on the trigger.', 'Wrong stone. The last one you\'ll pick.'],
  drink: ['Cold, clean water.', 'You drink deep.'],
  bottle: ['You fill a flask for later. +1 🧪', 'A flask of spring water, corked tight. +1 🧪'],
  dive: ['You dive for the coins on the bottom.', 'Cold, but worth it.'],
  leeches: ['Coins, and leeches.', 'Something bites as you surface.'],
  'leeches-dead': ['The leeches were hungrier than you were lucky.'],
  vigor: ['Warm light fills you. +3 max ❤️', 'You feel bigger inside. +3 max ❤️'],
  might: ['Your blade hums. +1 ⚔️', 'Your arm feels like iron. +1 ⚔️'],
  fortune: ['Coins rain into the bowl, then into your pocket.', 'The god tips you.'],
  ward: ['Your skin goes cold and hard as stone. +1 🛡️', 'Something invisible settles on your shoulders. +1 🛡️'],
  wound: ['The god is not pleased.', 'Something cold reaches through you.'],
  'wound-dead': ['The god takes what is left of you.'],
  tithe: ['The god takes its cut: half your gold. −{gold} 🪙', 'Your purse is lighter. Much lighter. −{gold} 🪙'],
  'tithe-none': ['The god looks for gold, finds none, and loses interest.'],
  weak: ['Your arm goes numb. −1 ⚔️', 'Your sword feels heavy now. −1 ⚔️'],
  offer: ['The coins vanish. You feel whole.', 'The bowl takes your gold and gives back warmth.'],
  'leave-shrine': ['You keep walking. Gods can wait.', 'You bow, and move on.'],
  buy: ['"Pleasure doing business." {ware}', '"A fine choice." {ware}', '"No refunds." {ware}'],
  'leave-merchant': ['"Suit yourself," says the merchant.', '"Come back alive, then."'],
  'boss-hit': ['The {boss} strikes, and keeps standing.', 'You trade blows. It is wounded, and angry.'],
  'boss-item': ['You raise the {itemName}. The {boss} recoils!', 'The {itemName} bites deep. The {boss} screams.'],
  'boss-dead': ['The {boss} is too much.', 'The {boss} ends it.', 'The last thing you see is the {boss}.'],
  'boss-win': ['The {boss} falls. The way out opens behind it.', 'It\'s dead. It\'s really dead.'],
  flee: ['You run for the stairs and don\'t look back.', 'Not today. You run.'],
  escape: ['You climb back to daylight with {gold} 🪙 and {hp} ❤️.'],
  potion: ['You drink a potion.', 'Bitter, red, and welcome.'],
};

export function line(key: string, f: number, x: Said): string {
  const tpl = pick(LINES[key] ?? [''], f);
  let s = fill(tpl, x);
  if (key.endsWith('-dead')) {
    if (x.short > 0) s += x.short === 1 ? ' One more heartbeat would have done it.' : x.short <= 3 ? ` ${x.short} ❤️ short.` : '';
    return s;
  }
  // whatever the line didn't say, say it now
  const extra: string[] = [];
  if (x.dmg > 0 && !tpl.includes('{dmg}')) extra.push(`−${x.dmg} ❤️`);
  if (x.gold > 0 && !tpl.includes('{gold}')) extra.push(`+${x.gold} 🪙`);
  if (x.heal > 0 && !tpl.includes('{heal}')) extra.push(`+${x.heal} ❤️`);
  if (extra.length) s += ' ' + extra.join(', ');
  if (x.got && key !== 'buy') s += ` You take the ${x.itemName} ${x.item}.`;
  if (x.hp === 1 && x.dmg > 0) s += ' One heartbeat left.';
  return s;
}
