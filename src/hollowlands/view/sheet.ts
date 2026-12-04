// The colonist as a character: a level worked out from everything they have learned, the deeds of
// their life counted from their own story, the quests ahead of them, the name they have earned and
// where they stand among their neighbours. Nothing here is kept by the colony: it is all read from
// what the colony already knows, so every browser shows the same sheet. (What a browser remembers
// between visits, like quests once done and personal bests, is kept in that browser alone.)

import { GOALS } from '../sim/create';
import { ITEMS } from '../sim/data/items';
import { PROFS } from '../sim/data/professions';
import { DREAMS } from '../sim/dreams';
import { stage } from '../sim/pawn';
import { SKILL_NAMES, type Colony, type Dead, type Pawn } from '../sim/types';
import { esc } from './words';

/** Skill points to a level. */
const PER_LEVEL = 4;

/** Level, how far through it (0..1), and all skill points together. */
export function levelOf(p: { sk: number[] }): { lv: number; frac: number; total: number } {
  let total = 0;
  for (const v of p.sk) total += Math.max(0, v || 0);
  const lv = 1 + Math.floor(total / PER_LEVEL);
  return { lv, frac: (total % PER_LEVEL) / PER_LEVEL, total };
}

/** A word for how far along a life is, by level. */
export function tierOf(lv: number): string {
  return lv >= 22 ? 'Legend' : lv >= 17 ? 'Paragon' : lv >= 13 ? 'Veteran' : lv >= 9 ? 'Seasoned' : lv >= 5 ? 'Journeyman' : 'Greenhorn';
}

// ---------- Deeds ----------

/** How many times each kind of thing has been written in their story. */
function tally(p: Pawn | Dead): Map<string, number> {
  const n = new Map<string, number>();
  for (const b of p.bio) n.set(b.k, (n.get(b.k) ?? 0) + 1);
  // the colony keeps a count for life once they have a story to trim; the larger of the two is the truth
  const dc = p.dc;
  if (dc) for (const k in dc) if (dc[k] > (n.get(k) ?? 0)) n.set(k, dc[k]);
  return n;
}
const sum = (n: Map<string, number>, keys: string[]): number => { let k = 0; for (const key of keys) k += n.get(key) ?? 0; return k; };
const friendsOf = (p: Pawn): number => { let n = 0; for (const k in p.rel) if (p.rel[k].f === 1) n++; return n; };
const bestOf = (p: Pawn): number => { let m = 0; for (const v of p.sk) if (v > m) m = v; return Math.floor(m); };

/** Deeds counted from the life story: what, the story kinds that count, a word on it, what each is worth in renown. */
const DEEDS: [string, string[], string, number][] = [
  ['Foes slain', ['slew'], 'Raiders and beasts they brought down', 6],
  ['Rescues', ['rescued_someone'], 'People they got out alive', 10],
  ['Relics', ['x_relic'], 'Relics they led a party home with', 12],
  ['Journeys', ['x_led', 'x_went'], 'Expeditions they came home from', 6],
  ['Masterworks', ['masterwork'], 'Things made so well people stop to look', 5],
  ['Discoveries', ['discovery', 'firstbuilt'], 'Things they worked out or built first', 8],
  ['Contests won', ['contest', 'd_tn_won'], 'Festival contests and tournaments', 6],
  ['Fights won', ['brawl_won', 'n_duel_won'], 'Brawls and duels won', 2],
  ['Children', ['birth'], 'Children born to them', 0],
  ['Scars', ['scarred', 'maimed'], 'Marks the world left on them', 0],
];

/** [what, how many, a word on it, renown for each]. */
export function deedsOf(p: Pawn | Dead): [string, number, string, number][] {
  const n = tally(p);
  const out: [string, number, string, number][] = [];
  for (const [label, keys, tip, worth] of DEEDS) {
    const k = sum(n, keys);
    if (k) out.push([label, k, tip, worth]);
  }
  const built = (p as Pawn).built ?? 0;
  if (built) out.push(['Buildings raised', built, 'Buildings they finished with their own hands', 4]);
  const m = (p as Pawn).mastered?.length ?? 0;
  if (m) out.push(['Crafts mastered', m, 'Skills taken to mastery', 12]);
  return out;
}

// ---------- A name earned ----------

/** The name their life has earned them, if any: the first that fits, grandest first. */
export function earnedName(p: Pawn): [string, string] | null {
  const n = tally(p);
  const slew = n.get('slew') ?? 0;
  const trips = sum(n, ['x_led', 'x_went']);
  const fights = sum(n, ['brawl_won', 'n_duel_won']);
  if (slew >= 5) return ['Bane of Raiders', 'Five foes or more have fallen to them'];
  if (n.get('x_relic')) return ['Relic-bearer', 'Led a party home with a relic'];
  if (n.get('rescued_someone')) return ['Lifesaver', 'Got someone out alive'];
  if (p.mastered?.length) return [`Master of ${SKILL_NAMES[p.mastered[0]] ?? 'the craft'}`, 'Took a skill to mastery'];
  if (trips >= 3) return ['Far-walker', 'Three expeditions or more'];
  if ((p.built ?? 0) >= 3) return ['Roofwright', 'Raised three buildings or more'];
  if ((n.get('masterwork') ?? 0) >= 3) return ['Fine-hand', 'Three masterworks or more'];
  if (slew >= 2) return ['the Blooded', 'Has killed to keep the town'];
  if (fights >= 3) return ['the Brawler', 'Three fights won'];
  if ((n.get('wedding') ?? 0) >= 3) return ['Thrice-wed', 'Three weddings'];
  if (n.get('maimed')) return ['the Unbroken', 'Maimed, and still here'];
  if (n.get('odd_oath')) return ['the Doorkeeper', 'Swore to guard a door for life, and kept it'];
  if (friendsOf(p) >= 6) return ['the Well-loved', 'Six friends or more'];
  if (p.coin >= 60) return ['Silver-purse', 'Sixty silver to their name'];
  return null;
}

// ---------- Feats: things that happened once, and how few can say the same ----------

const FEATS: [string, string, string, ((s: string | undefined) => boolean)?][] = [
  ['x_relic', 'Brought home a relic', 'Led an expedition that came back with a relic'],
  ['x_title', 'Triumph abroad', 'Came home from an expedition with a new name'],
  ['d_tn_won', 'Tournament champion', 'Won a tournament'],
  ['rescued_someone', 'Saved a life', 'Got someone out alive'],
  ['n_dragon', 'Unafraid of the dragon', 'Watched a dragon fly over and did not flinch', (s) => s === 'awe'],
  ['n_stariron', 'Found star-iron', 'Found star-iron where a star fell'],
  ['n_haunt_laid', 'Laid a ghost to rest', 'Put a restless spirit to rest'],
  ['n_curse_gone', 'Outlived a curse', 'Was cursed, and is not any more'],
  ['firstbuilt', 'First of its kind', 'Built the first of some building here'],
  ['discovery', 'Worked something out', 'Made a discovery for the town'],
  ['ruler', 'Has ruled', 'Has sat in the seat'],
  ['house_founded', 'Founded a house', 'Founded a noble house'],
  ['master', 'Guild master', 'Named a master by the guild'],
  ['n_duel_won', 'Won a duel', 'Won a duel'],
  ['n_eloped', 'Eloped', 'Ran off to be married'],
  ['acquitted', 'Walked free', 'Stood trial and was acquitted'],
  ['contest', 'Festival winner', 'Won a contest at a festival'],
  ['masterwork', 'Made a masterwork', 'Made something people stop to look at'],
  ['odd_ring', 'The cold ring', 'Dug up a ring that is always cold'],
  ['odd_ghost', 'Saw a face at the window', 'Saw the dead at the window'],
  ['odd_mushroom', 'Saw the shape of everything', 'Ate something from the wood'],
  ['odd_goat', 'Prophet of the goat', 'Declared the goat a sign from the gods'],
  ['odd_oath', 'Kept a drunken oath', 'Swore to guard a door for life, and kept it'],
  ['dream', 'Dream come true', 'Lived to see their dream come true'],
];

function featsHeld(p: Pawn): number[] {
  const out: number[] = [];
  const n = tally(p);
  for (let i = 0; i < FEATS.length; i++) {
    const [k, , , ok] = FEATS[i];
    if (ok ? (p.dc?.[k + '_awe'] ?? 0) > 0 || p.bio.some((b) => b.k === k && ok(b.s)) : n.has(k)) out.push(i);
  }
  return out;
}

// ---------- What is worked out once a tick for the whole town ----------

interface Town { tick: number; order: Pawn[]; renown: Map<number, number>; place: Map<number, number>; feats: Map<number, number[]>; holders: number[] }
const towns = new WeakMap<Colony, Town>();

function town(c: Colony): Town {
  const had = towns.get(c);
  if (had && had.tick === c.tick && had.order.length <= c.pawns.length) return had;
  const renown = new Map<number, number>();
  const feats = new Map<number, number[]>();
  const holders = FEATS.map(() => 0);
  const order: Pawn[] = [];
  for (const p of c.pawns) {
    if (p.gone || stage(c, p) < 3) continue;
    const f = featsHeld(p);
    feats.set(p.id, f);
    for (const i of f) holders[i]++;
    let n = levelOf(p).lv * 6 + f.length * 5;
    for (const [, k, , worth] of deedsOf(p)) n += k * worth;
    if (p.dreamT) n += 30;
    if (c.gov.ruler === p.id) n += 40;
    for (const i of p.items ?? []) n += (ITEMS[i[0]]?.rare ?? 0) * 2;
    renown.set(p.id, n);
    order.push(p);
  }
  order.sort((a, b) => renown.get(b.id)! - renown.get(a.id)! || a.id - b.id);
  const place = new Map<number, number>();
  order.forEach((p, i) => place.set(p.id, i + 1));
  const t = { tick: c.tick, order, renown, place, feats, holders };
  towns.set(c, t);
  return t;
}

/** Everyone grown, by renown. */
export function standings(c: Colony): { order: Pawn[]; renown: Map<number, number> } { return town(c); }

export function rankOf(c: Colony, p: Pawn): { rank: number; of: number; renown: number; above: Pawn | null; gap: number } | null {
  const t = town(c);
  const rank = t.place.get(p.id);
  if (!rank) return null;
  const above = rank > 1 ? t.order[rank - 2] : null;
  const renown = t.renown.get(p.id)!;
  return { rank, of: t.order.length, renown, above, gap: above ? t.renown.get(above.id)! - renown : 0 };
}

export function ordinal(n: number): string {
  const t = n % 100;
  return n + (t >= 11 && t <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th');
}

// ---------- Quests: the dream they carry, and the next rungs of an ordinary life ----------

export interface Quest { name: string; tip: string; note: string; have: number; need: number; main?: boolean }

/** Quests this browser has already seen done, for one colonist: a purse that dips does not undo them. */
let kept: { id: number; names: string[] } | null = null;
export function keepQuests(id: number, names: string[]): void { kept = { id, names }; }

/** Each ladder: what is counted, a word for the count, its rungs [how many, what the quest is called], and a word on it. */
const LADDERS: [(c: Colony, p: Pawn) => number, string, [number, string][], string][] = [
  [(_c, p) => friendsOf(p), 'friends', [[1, 'Make a friend'], [3, 'A circle of three'], [6, 'Known all over town']], 'Friends come from time spent together and getting on.'],
  [(_c, p) => bestOf(p), 'in their best skill', [[6, 'Learn a trade'], [9, 'A hand worth hiring'], [12, 'Master a craft']], 'Skill grows with every day of work at it.'],
  [(_c, p) => Math.floor(p.coin), 'silver', [[10, 'Put ten silver by'], [25, 'A purse of twenty-five'], [60, 'Sixty silver to their name']], 'Silver comes from wages, trade and luck.'],
  [(_c, p) => p.built ?? 0, 'buildings', [[1, 'Raise a building'], [3, 'Three roofs raised']], 'Counted when they finish a building with their own hands.'],
  [(_c, p) => (p.sp ? 1 : 0), 'partner', [[1, 'Find a partner']], 'Somebody to share a roof with.'],
  [(_c, p) => levelOf(p).lv, 'level', [[8, 'Reach level 8'], [12, 'Reach level 12'], [16, 'Reach level 16'], [20, 'Reach level 20'], [25, 'Reach level 25']], 'Level comes from everything they have learned.'],
];

/** How far along a dream is, where it can be counted. One step of one means it comes all at once. */
function dreamCount(c: Colony, p: Pawn): [number, number] {
  switch (p.goal) {
    case 'dynasty': { let n = 0; for (const o of c.pawns) if (!o.gone && (o.mo === p.id || o.fa === p.id)) n++; return [Math.min(n, 3), 3]; }
    case 'craft': return [Math.min(bestOf(p), 11), 12];
    case 'rich': return [Math.min(Math.floor(p.coin), 60), 60];
    case 'build': return [Math.min(p.built ?? 0, 3), 3];
    case 'love': return [!p.sp ? 0 : p.rel[p.sp]?.k === 'spouse' ? 2 : 1, 3];
    case 'faith': return [Math.min(p.dev, 2), 2];
    default: return [0, 1];
  }
}

export function questsOf(c: Colony, p: Pawn): { main: Quest | null; open: Quest[]; done: string[] } {
  const grown = stage(c, p) >= 3;
  let main: Quest | null = null;
  const d = DREAMS[p.goal];
  if (d && GOALS[p.goal]) {
    const [have, need] = p.dreamT ? [1, 1] : dreamCount(c, p);
    main = { name: GOALS[p.goal], tip: 'The dream they carry. The colony hears of it when it comes true.', note: p.dreamT ? 'Dream come true' : d.progress ? d.progress(c, p) : '', have, need, main: true };
  }
  const before = kept && kept.id === p.id ? kept.names : null;
  const open: Quest[] = [];
  const done: string[] = [];
  for (const [count, word, rungs, tip] of LADDERS) {
    if (word === 'partner' && !grown) continue;
    const v = count(c, p);
    let next: [number, string] | null = null;
    for (const r of rungs) { if (v >= r[0] || before?.includes(r[1])) done.push(r[1]); else if (!next) next = r; }
    if (next) open.push({ name: next[1], tip, note: word === 'partner' ? 'still looking' : `${v} of ${next[0]} ${word === 'level' ? '' : word}`.trim(), have: v, need: next[0] });
  }
  // the nearest to done first, and only a handful: a list of twelve is a chore, not a life
  open.sort((a, b) => b.have / b.need - a.have / a.need || (a.name < b.name ? -1 : 1));
  return { main, open: open.slice(0, 3), done };
}

// ---------- The sheet at the top of a colonist's card ----------

export function sheetHtml(c: Colony, p: Pawn): string {
  if (stage(c, p) < 2) return '';
  const { lv, frac, total } = levelOf(p);
  const best = p.sk.map((v, i) => [Math.floor(v || 0), i] as const).filter(([v]) => v > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 3);
  const cls = PROFS[p.prof]?.name ?? (stage(c, p) < 3 ? 'Youth' : 'Commoner');
  const name = p.epi ? null : earnedName(p);
  let h = `<div class="sheet"><div class="lvl" title="Level comes from everything they have learned: ${Math.floor(total)} skill points in all, ${PER_LEVEL} to a level."><small>LEVEL</small><b>${lv}</b></div>`;
  h += `<div class="shd"><div class="cls">${esc(tierOf(lv))} ${esc(cls)}${name ? ` <i class="ename" title="${esc(name[1])}">${esc(name[0])}</i>` : ''}</div><div class="xp" title="${Math.round(frac * 100)}% of the way to level ${lv + 1}"><i style="width:${(frac * 100).toFixed(0)}%"></i></div>`;
  h += `<div class="best">${best.map(([v, i]) => `<span><img class="ico" src="/hollow-lands/icons/sk-${i}.png" width="16" height="16" alt=""> ${SKILL_NAMES[i]} <b>${v}</b></span>`).join('') || '<span>Still finding their feet</span>'}<span class="coin" title="Silver and belongings to their name">${Math.round(p.coin)} silver</span></div></div></div>`;
  const deeds = deedsOf(p);
  if (deeds.length) h += `<div class="deeds">${deeds.map(([label, n, tip]) => `<span title="${esc(tip)}"><b>${n}</b> ${esc(label)}</span>`).join('')}</div>`;
  const t = town(c);
  const feats = t.feats.get(p.id) ?? [];
  if (feats.length) {
    h += `<div class="feats">${feats.map((i) => {
      const n = t.holders[i];
      const rare = n <= 1 ? 'Only one in town' : n <= 3 ? `Only ${n} in town` : `${n} in town`;
      return `<span class="${n <= 1 ? 'r1' : n <= 3 ? 'r2' : ''}" title="${esc(FEATS[i][2])}. ${rare} can say the same.">${n <= 3 ? '◆ ' : ''}${esc(FEATS[i][1])}<small>${n <= 1 ? 'only one' : `${n} in town`}</small></span>`;
    }).join('')}</div>`;
  }
  const r = rankOf(c, p);
  if (r) {
    h += `<div class="renown" title="Renown is level, deeds, feats and a dream come true, weighed against everyone grown in ${esc(c.name)}."><b>${r.renown}</b> renown · ${ordinal(r.rank)} of ${r.of} in ${esc(c.name)}` +
      (r.above ? ` · <b class="gap">${r.gap === 0 ? 'level with' : `${r.gap} behind`}</b> <a data-p="${r.above.id}">${esc(r.above.first)}</a>` : ' · nobody stands higher') + '</div>';
  }
  const q = questsOf(c, p);
  const bar = (x: Quest): string => `<div class="q${x.main ? ' main' : ''}${x.have >= x.need ? ' done' : ''}" title="${esc(x.tip)}"><span>${x.main ? '★ ' : ''}${esc(x.name)}</span><em>${esc(x.note)}</em>${x.need > 1 || x.have >= x.need ? `<div class="xp"><i style="width:${Math.min(100, Math.round((x.have / x.need) * 100))}%"></i></div>` : ''}</div>`;
  if (q.main || q.open.length) {
    h += `<div class="quests"><h4>Milestones${q.done.length ? ` <small title="${esc(q.done.join(' · '))}">${q.done.length} done</small>` : ''}</h4>${q.main ? bar(q.main) : ''}${q.open.map(bar).join('')}</div>`;
  }
  return h;
}

// ---------- Town records: six ladders, six chances to lead something ----------

export function recordsHtml(c: Colony, me: number): string {
  const t = town(c);
  if (t.order.length < 3) return '';
  const slain = new Map<number, number>();
  const made = new Map<number, number>();
  for (const p of t.order) { const n = tally(p); slain.set(p.id, n.get('slew') ?? 0); made.set(p.id, n.get('masterwork') ?? 0); }
  const rows: [string, (p: Pawn) => number, (v: number) => string][] = [
    ['Most renowned', (p) => t.renown.get(p.id)!, (v) => `${v} renown`],
    ['Highest level', (p) => levelOf(p).lv, (v) => `level ${v}`],
    ['Richest', (p) => Math.round(p.coin), (v) => `${v} silver`],
    ['Deadliest', (p) => slain.get(p.id)!, (v) => `${v} slain`],
    ['Best loved', (p) => friendsOf(p), (v) => `${v} ${v === 1 ? 'friend' : 'friends'}`],
    ['Finest maker', (p) => made.get(p.id)!, (v) => `${v} ${v === 1 ? 'masterwork' : 'masterworks'}`],
    ['Master builder', (p) => p.built ?? 0, (v) => `${v} raised`],
    ['Eldest', (p) => -p.born, () => ''],
  ];
  let h = '<h3>Town records <span class="legend">who leads what</span></h3>';
  for (const [label, val, say] of rows) {
    const list = t.order.slice().sort((a, b) => val(b) - val(a) || a.id - b.id);
    const top = list[0];
    if (val(top) === 0) continue;
    const mine = me ? list.findIndex((p) => p.id === me) : -1;
    const you = mine === 0 ? ' <i class="you">yours</i>' : mine > 0 && label !== 'Eldest' && val(list[mine]) > 0 ? ` <i class="you" title="Your colonist">you: ${ordinal(mine + 1)}, ${val(top) - val(list[mine])} short</i>` : '';
    h += `<div class="th"><span>${label}</span><b><a class="who" data-p="${top.id}">${esc(top.first)} ${esc(top.fam)}</a>${say(val(top)) ? ` <small>${say(val(top))}</small>` : ''}${you}</b></div>`;
  }
  return h;
}

// ---------- What changed since last time (kept in this browser) ----------

export interface Snap {
  t: number; lv: number; sk: number[]; coin: number; friends: number; deeds: Record<string, number>;
  q?: string[]; rank?: number; dream?: boolean; name?: string; feats?: string[]; items?: string[];
  /** everyone grown, in order of standing, and what to call them */
  ord?: number[]; nm?: Record<number, string>;
}

export function snapOf(c: Colony, p: Pawn): Snap {
  const deeds: Record<string, number> = {};
  for (const [label, n] of deedsOf(p)) deeds[label] = n;
  const t = town(c);
  const nm: Record<number, string> = {};
  for (const o of t.order) nm[o.id] = o.first;
  return {
    t: c.tick, lv: levelOf(p).lv, sk: p.sk.map((v) => Math.floor(v || 0)), coin: Math.round(p.coin), friends: friendsOf(p), deeds,
    q: questsOf(c, p).done, rank: t.place.get(p.id), dream: !!p.dreamT, name: (p.epi ? null : earnedName(p))?.[0] ?? '',
    feats: (t.feats.get(p.id) ?? []).map((i) => FEATS[i][1]), items: (p.items ?? []).map((i) => ITEMS[i[0]]?.name ?? i[0]), ord: t.order.map((o) => o.id), nm,
  };
}

const names = (l: string[]): string => (l.length <= 2 ? l.join(' and ') : `${l[0]}, ${l[1]} and ${l.length - 2} more`);

/** What they gained between two looks, best first: [text, good or bad]. */
export function gains(a: Snap, b: Snap, id: number): [string, boolean][] {
  const out: [string, boolean][] = [];
  if (b.lv > a.lv) out.push([`Level ${a.lv} → ${b.lv}`, true]);
  if (b.dream && a.dream === false) out.push(['Their dream came true', true]);
  if (b.name && a.name !== undefined && b.name !== a.name) out.push([`Now called ${b.name}`, true]);
  if (a.feats && b.feats) for (const f of b.feats) if (!a.feats.includes(f)) out.push([`Feat: ${f}`, true]);
  if (a.items && b.items) for (const name of b.items) if (!a.items.includes(name)) out.push([`New: ${name}`, true]);
  if (a.q && b.q) for (const name of b.q) if (!a.q.includes(name)) out.push([`Milestone: ${name}`, true]);
  // who they passed, and who passed them: only among those still here both times
  if (a.ord && b.ord && a.rank && b.rank) {
    const was = new Map(a.ord.map((x, i) => [x, i] as const));
    const now = new Map(b.ord.map((x, i) => [x, i] as const));
    const mineWas = was.get(id);
    const mineNow = now.get(id);
    const over: string[] = [];
    const under: string[] = [];
    if (mineWas !== undefined && mineNow !== undefined) {
      for (const [o, i] of now) {
        const j = was.get(o);
        if (o === id || j === undefined) continue;
        if (j < mineWas && i > mineNow) over.push(b.nm?.[o] ?? 'someone');
        else if (j > mineWas && i < mineNow) under.push(b.nm?.[o] ?? 'someone');
      }
    }
    if (over.length) out.push([`Overtook ${names(over)}`, true]);
    if (under.length) out.push([`Passed by ${names(under)}`, false]);
    if (a.rank !== b.rank) out.push([`Standing ${ordinal(a.rank)} → ${ordinal(b.rank)}`, b.rank < a.rank]);
  }
  for (let i = 0; i < b.sk.length; i++) { const d = b.sk[i] - (a.sk[i] ?? 0); if (d > 0) out.push([`${SKILL_NAMES[i]} +${d}`, true]); }
  for (const k in b.deeds) { const d = b.deeds[k] - (a.deeds[k] ?? 0); if (d > 0) out.push([`${k} +${d}`, k !== 'Scars']); }
  const fd = b.friends - a.friends;
  if (fd > 0) out.push([`${fd} new ${fd === 1 ? 'friend' : 'friends'}`, true]);
  else if (fd < 0) out.push([`${-fd} ${fd === -1 ? 'friend' : 'friends'} lost`, false]);
  const cd = b.coin - a.coin;
  if (cd >= 3) out.push([`+${cd} silver`, true]);
  else if (cd <= -3) out.push([`${cd} silver`, false]);
  return out;
}

// ---------- Personal bests and the run of days visited (kept in this browser) ----------

export interface Bests { rank: number; coin: number; lv: number; day: string; streak: number; visits: number }

/** Fold a look into the bests. `day` is the real calendar day (YYYY-MM-DD), `prevDay` the day before it. */
export function bestsAfter(old: Bests | null, s: Snap, day: string, prevDay: string): { best: Bests; news: string[] } {
  const news: string[] = [];
  const rank = s.rank ?? 0;
  const b: Bests = old ? { ...old } : { rank, coin: s.coin, lv: s.lv, day: '', streak: 0, visits: 0 };
  if (old) {
    if (rank && (!old.rank || rank < old.rank)) { b.rank = rank; news.push(`Best standing yet: ${ordinal(rank)}`); }
    if (s.coin > old.coin && s.coin >= 10) { b.coin = s.coin; news.push(`Richest yet: ${s.coin} silver`); }
    if (s.lv > old.lv) b.lv = s.lv;
  }
  if (b.day !== day) { b.streak = b.day === prevDay ? b.streak + 1 : 1; b.day = day; b.visits++; }
  return { best: b, news };
}
