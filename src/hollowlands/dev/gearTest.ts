// A player's colonist is walked through everything the hand can now do: a boon, a quest, the pedlar,
// a gift, an afternoon's practice and a lesson. Run with: npm run hl:gear
import { ITEM_AT, ITEMS } from '../sim/data/items';
import { boonOffers, boonReady, owns, questOffers, questProgress, stockOf } from '../sim/gear';
import { colonyHash, createColony, deserialize, runDays, serialize, step, type Colony } from '../sim/index';
import { fillPaint } from '../sim/create';
import { grantResolve, nudgeOk, resolveOf } from '../sim/player';
import { STAGE, stage } from '../sim/pawn';

declare const process: { exit(code: number): never };
let bad = 0;
const ok = (what: string, pass: boolean, extra = ''): void => { if (!pass) bad++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${what}${extra ? '  ' + extra : ''}`); };
const send = (c: Colony, kind: string, v = 0, o = 0): void => { c.inq.push({ t: c.tick + 1, k: 'nudge', owner: 'tester', kind, o, v }); };

const c = createColony({ seed: 7, pop: 30 });
runDays(c, 6);
const me = c.pawns.find((p) => stage(c, p) === STAGE.ADULT && !p.thrall)!;
me.owner = 'tester';
fillPaint(me.look, me.id); // as a real join does
grantResolve(c, me);
me.coin = 80;

// a boon
ok('boon is ready for a new colonist', boonReady(c, me));
const offers = boonOffers(c, me).map((b) => b.k);
const coin0 = me.coin; const sk0 = me.sk.reduce((a, b) => a + b, 0); const res0 = resolveOf(c, me); const items0 = me.items?.length ?? 0;
send(c, 'boon', 0);
step(c); step(c);
const changed = me.coin !== coin0 || me.sk.reduce((a, b) => a + b, 0) > sk0 + 0.3 || resolveOf(c, me) !== res0 || (me.items?.length ?? 0) > items0 || me.th.some((t) => t.k.startsWith('boon_'));
ok(`boon "${offers[0]}" did something`, changed);
ok('boon is not ready again straight away', !boonReady(c, me));
send(c, 'boon', 1); step(c); step(c);
ok('a second boon is refused', me.boonT !== undefined && c.tick - me.boonT <= 4);

// the pedlar
const stock = stockOf(c);
ok('pedlar has four things', stock.length === 4, stock.map((d) => d.name).join(', '));
const want = stock[0];
const coin1 = me.coin;
send(c, 'buy', ITEM_AT[want.k]); step(c); step(c);
ok(`bought ${want.name}`, !!me.items?.some((i) => i[0] === want.k) && Math.abs(coin1 - want.price - me.coin) < 2, `silver ${coin1.toFixed(1)} -> ${me.coin.toFixed(1)}`);
const notStocked = Object.values(ITEMS).find((d) => d.price > 0 && !stock.some((x) => x.k === d.k))!;
send(c, 'buy', ITEM_AT[notStocked.k]); step(c); step(c);
ok('cannot buy what is not out today', !me.items?.some((i) => i[0] === notStocked.k));
send(c, 'buy', ITEM_AT.relicshard); step(c); step(c);
ok('cannot buy a trophy', !me.items?.some((i) => i[0] === 'relicshard'));

// a quest
const board = questOffers(c, me);
send(c, 'quest', 0); step(c); step(c);
ok(`took quest "${board[0].name}"`, me.quest?.[0] === board[0].k, JSON.stringify(questProgress(c, me)));
send(c, 'quest', 1); step(c); step(c);
ok('a second quest is refused while one is open', me.quest?.[0] === board[0].k);

// a gift, practice and a lesson
const friend = c.pawns.find((p) => p !== me && stage(c, p) === STAGE.ADULT && !p.gone)!;
me.res = 6; me.resT = c.tick;
send(c, 'gift', ITEM_AT[want.k], friend.id); step(c); step(c);
ok('gift is on their mind', me.urge?.[0] === 'gift' && me.giftK === want.k);
let days = 0;
while (days < 6 && me.items?.some((i) => i[0] === want.k)) { runDays(c, 1); days++; }
ok(`gift handed over within ${days} days`, !!friend.items?.some((i) => i[0] === want.k) && !me.items?.some((i) => i[0] === want.k), `their opinion thought: ${friend.th.some((t) => t.k === 'gifted')}`);
ok('gift is written in both stories', me.bio.some((b) => b.k === 'gave') && friend.bio.some((b) => b.k === 'given'));

me.res = 6; me.resT = c.tick;
send(c, 'spar', 0, friend.id); step(c); step(c);
days = 0;
while (days < 6 && !me.bio.some((b) => b.k === 'sparred')) { runDays(c, 1); days++; }
ok(`trained together within ${days} days`, me.bio.some((b) => b.k === 'sparred'));

const rank = c.pawns.filter((p) => p !== me && !p.gone && stage(c, p) >= STAGE.ADULT).sort((a, b) => Math.max(...b.sk) - Math.max(...a.sk));
// (how often does a lesson asked for actually happen? try the five most skilled, on copies)
let lessons = 0;
for (const t of rank.slice(0, 5)) {
  const k = deserialize(serialize(c));
  const m = k.pawns.find((p) => p.id === me.id)!;
  m.res = 6; m.resT = k.tick;
  k.inq.push({ t: k.tick + 1, k: 'nudge', owner: 'tester', kind: 'learn', o: t.id, v: 0 });
  runDays(k, 6);
  const got = m.bio.some((b) => b.k === 'taught');
  if (got) lessons++;
  console.log(`     lesson from ${t.first} (${Math.max(...t.sk).toFixed(1)}): ${got ? 'yes' : 'no'}; me doing ${m.act.k}/${m.act.why}; urge ${JSON.stringify(m.urge)}`);
}
ok('lessons asked for mostly happen', lessons >= 3, `${lessons} of 5`);

// what a deed earned cannot be given away (it would only be earned again the next day)
(me.items ??= []).push(['foetooth', c.tick]);
me.res = 6; me.resT = c.tick;
send(c, 'gift', ITEM_AT.foetooth, friend.id); step(c); step(c);
ok('a trophy cannot be given away', me.urge?.[0] !== 'gift' && owns(me, 'foetooth') && resolveOf(c, me) === 6);
ok('the host would refuse it too', nudgeOk(c, me, 'gift', friend.id, ITEM_AT.foetooth) !== null && nudgeOk(c, me, 'boon', 0, 0) !== null);
me.items = me.items!.filter((i) => i[0] !== 'foetooth');

// the thief's path: in, a purse lifted (or tried for), once a day, lying low, and out again
ok('cannot lift a purse off the path', nudgeOk(c, me, 'lift', friend.id, 0) !== null);
me.res = 6; me.resT = c.tick;
send(c, 'shadow'); step(c); step(c);
ok('took to the shadows for 1 Resolve', !!me.thf && me.thf.ok === 0 && resolveOf(c, me) === 5);
friend.coin = 20;
const coinF = friend.coin; const coinM = me.coin;
send(c, 'lift', 0, friend.id); step(c); step(c);
const took = coinF - friend.coin;
ok('a lift either took a few silver or was seen', me.thf!.at >= 0 && ((took >= 1 && took <= 5 && Math.abs(me.coin - coinM - took) < 0.01 && me.thf!.ok === 1) || (took === 0 && me.thf!.h >= 15)), `took ${took}, heat ${me.thf!.h}`);
ok('one job a day', nudgeOk(c, me, 'lift', 0, 0) !== null);
const kid = c.pawns.find((p) => stage(c, p) < STAGE.TEEN);
if (kid) ok('not from a child', nudgeOk(c, me, 'lift', kid.id, 0) !== null);
friend.coin = 2;
runDays(c, 1);
ok('not from a purse that is nearly empty', nudgeOk(c, me, 'lift', friend.id, 0) !== null);
send(c, 'lowlie'); step(c); step(c);
ok('lying low', me.thf!.lo > 0 && nudgeOk(c, me, 'lowlie', 0, 0) !== null);
send(c, 'straight'); step(c); step(c);
ok('went straight', !me.thf);

// quests pay out, items are earned by deeds, nothing breaks over a long run, and a save comes back the same
runDays(c, 60);
const withItems = c.pawns.filter((p) => p.items?.length).length;
ok('colonists come by things over time', withItems > 0, `${withItems} of ${c.pawns.length} own something; ${c.stats.items ?? 0} items in all; quests done ${c.stats.quests ?? 0}`);
ok('nobody holds more than the cap', c.pawns.every((p) => (p.items?.length ?? 0) <= 16));
ok('no item is held twice by one person', c.pawns.every((p) => new Set((p.items ?? []).map((i) => i[0])).size === (p.items ?? []).length));
ok('silver never goes negative', c.pawns.every((p) => p.coin >= 0));
const twin = deserialize(serialize(c));
ok('save and load come back the same', colonyHash(twin) === colonyHash(c));
runDays(c, 5); runDays(twin, 5);
ok('and run on the same for five more days', colonyHash(twin) === colonyHash(c));
console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
