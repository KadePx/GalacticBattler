// What the game says: what things are called, why something is missing, what would help, and what that takes.
import { BYHAND, FIRE, GOODS, GROWTH, INVENT, RATE, type Parts } from './rules';
import type { CITY, Link, Offer, Want } from './think';
import { G, GI, IDS, mains, opts, PUMPED, ROMAN, works, type Action, type Job, type Quote, type Step, type World } from './world';

/** What is dug, grown or caught: the place where that happens, its article, and what one does to have one. many: it is more than one thing. */
const SITES: Record<string, { name: string; a: string; start: string; more: string; many?: boolean; gives: string }> = {
  timber: { name: 'forest camp', a: 'a ', start: 'Set up', more: 'Make', gives: 'cuts' }, stone: { name: 'quarry', a: 'a ', start: 'Open', more: 'Make', gives: 'breaks' }, clay: { name: 'clay pit', a: 'a ', start: 'Open', more: 'Make', gives: 'digs' }, grain: { name: 'farm', a: 'a ', start: 'Lay out', more: 'Make', gives: 'grows' },
  fish: { name: 'fishing boats', a: '', start: 'Send out', more: 'Send out', many: true, gives: 'catch' }, salt: { name: 'salt pans', a: '', start: 'Lay out', more: 'Lay out', many: true, gives: 'give' }, cattle: { name: 'cattle pasture', a: 'a ', start: 'Fence in', more: 'Make', gives: 'feeds' }, wool: { name: 'sheep pasture', a: 'a ', start: 'Fence in', more: 'Make', gives: 'gives' },
  coal: { name: 'coal mine', a: 'a ', start: 'Sink', more: 'Make', gives: 'digs' }, ironore: { name: 'iron mine', a: 'an ', start: 'Open', more: 'Make', gives: 'digs' }, nitrates: { name: 'nitrate pit', a: 'a ', start: 'Open', more: 'Make', gives: 'digs' }, sulphur: { name: 'sulphur pit', a: 'a ', start: 'Open', more: 'Make', gives: 'digs' },
  limestone: { name: 'limestone quarry', a: 'a ', start: 'Open', more: 'Make', gives: 'breaks' }, copperore: { name: 'copper mine', a: 'a ', start: 'Sink', more: 'Make', gives: 'digs' }, sand: { name: 'sand pit', a: 'a ', start: 'Open', more: 'Make', gives: 'digs' }, cotton: { name: 'cotton farm', a: 'a ', start: 'Lay out', more: 'Make', gives: 'grows' },
};
/** Names for villages that nobody has founded yet, by what their people come for. */
const FRESH: Record<string, string[]> = {
  timber: ['Firholt', 'Axewick', 'Pinegarth'], stone: ['Greyledge', 'Stonehythe', 'Chiselby'], clay: ['Potterby', 'Kilnbrook', 'Umberside'], grain: ['Sheafton', 'Goldacre', 'Harvest End'], fish: ['Netherhaven', 'Gullrock', 'Herringhythe'], salt: ['Brinewell', 'Whitepans', 'Saltersea'], cattle: ['Drovers End', 'Hornfield', 'Oxmead'], wool: ['Fleecemoor', 'Shearwick', 'Lambsgate'],
  coal: ['Blackhollow', 'Cinderby', 'Colliers Rest'], ironore: ['Redscar', 'Rustwick', 'Orefell'], nitrates: ['Paleflats', 'Dustbourne', 'Drywell'], sulphur: ['Smokewell', 'Yellowrock', 'Hotspring'], limestone: ['Chalkney', 'Whitcliff', 'Limehurst'], copperore: ['Greenlode', 'Copperby', 'Verdigill'], sand: ['Sandwick', 'Dunmere', 'Shoalby'], cotton: ['Lintwick', 'Bollham', 'Whitefurrow'], '': ['Farhaven', 'Newstart', 'Lastbridge', 'Longlook', 'Outer End', 'Windgap', 'Hopestead', 'Turnstone', 'Fairhold', 'Wayside'],
};
const MANY = new Set(['nitrates', 'planks', 'bricks', 'tools', 'cattle', 'engines', 'rails']), WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const word = (n: number): string => WORDS[n] ?? String(n), up = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const list = (l: string[], and = 'and'): string => (l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} ${and} ${l[l.length - 1]}`);
/** One good, or "coal or timber" where several will do. */
export const noun = (k: string): string => (k === FIRE ? 'coal or timber' : list([...new Set(opts(k).map((g) => GOODS[g].name.toLowerCase()))], 'or'));
const single = (t: string): string => t.replace(/\b(plank|brick|tool|engine|rail|nitrate)s\b/g, '$1');
/** The same behind a number: one tool, two tools. */
export const nounOf = (n: number, k: string): string => (n === 1 ? single(noun(k)) : noun(k));
const loads = (n: number): string => (n === 1 ? '1 load' : `${n} loads`);
/** So much of a good: 1 plank, 2 planks, 1 stone. */
export const amount = (v: number, k: string): string => `${v} ${nounOf(v, k)}`;
/** Whether a good is spoken of as many things: planks are, stone is. */
const many = (name: string): boolean => MANY.has(name);
/** Works that are spoken of as many things: coke ovens are, a forge is not. */
export const several = (w: string): boolean => w === 'cokeovens';
/** Works with what goes before it: a forge, another forge, an engine works, coke ovens, more coke ovens. */
export const aWorks = (w: string, another = false): string => { const n = works(w).name.toLowerCase(); return several(w) ? `${another ? 'more ' : ''}${n}` : `${another ? 'another' : /^[aeiou]/.test(n) ? 'an' : 'a'} ${n}`; };
/** What somebody does who has a good to give. */
const DOES: Record<string, string> = { timber: 'cuts', cattle: 'keeps', wool: 'shears', fish: 'catches' }, does = (good: string): string => DOES[good] ?? (GOODS[good].raw === 'dug' ? 'digs' : GOODS[good].raw ? 'grows' : 'makes');
/** Whole loads, as people would count them: small numbers as they are, larger ones round. */
export const about = (n: number): number => (n < 20 ? Math.round(n) : n < 100 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10);

export class Say {
  /** How fast the clock runs: hours of the big clock in a second of the player's. */
  speed = 1 / 12;
  /** Crews that would go to something new at once. */
  free = (): number => this.w.crews() - this.w.busy();
  constructor(private w: World, /** By the number of the place; empty where nobody lives yet. */ readonly names: string[]) {}
  /** Finds a name for a village that is about to be founded. */
  christen(n: number, good = ''): string { const { s, b } = this.w; good ||= s.jobs.find((j) => j.what === 'found' && j.i === n)?.w || (b.sites.find((q, i) => q.node === n && s.level[i] + s.coming[i] > 0)?.good ?? ''); if (!this.names[n]) this.names[n] = [...(FRESH[good] ?? []), ...FRESH['']].find((q) => !this.names.includes(q)) ?? `Village ${n}`; return this.names[n]; }
  name(n: number): string { return this.names[n] || (this.w.s.size[n] || this.w.s.jobs.some((j) => j.what === 'found' && j.i === n) ? this.christen(n) : 'a new village'); }

  // ---------- time and numbers ----------
  /** So many hours of the big clock as the player will feel them. */
  time(h: number): string { const s = h / this.speed; if (s < 8) return 'a moment'; if (s < 25) return `${s < 13 ? 10 : s < 18 ? 15 : 20} seconds`; if (s < 45) return 'half a minute'; if (s < 80) return 'a minute'; if (s < 105) return 'a minute and a half'; const m = Math.round(s / 60); if (m < 16) return `${m < 13 ? word(m) : m} minutes`; if (!this.w.many) return 'a long time'; if (m < 55) return `${Math.round(m / 5) * 5} minutes`; const q = s / 3600, d = Math.round(q / 24); return q < 1.25 ? 'an hour' : q < 1.75 ? 'an hour and a half' : q < 21 ? `${word(Math.round(q))} hours` : d < 2 ? 'a day' : d < 15 ? `${word(d)} days` : 'a long time'; }
  year(h: number): string { return `${loads(about(h * 10))} a year`; }
  /** How long until something is ready: the work with the crews that are free or will be soon, and what has to be brought
      or made by hand for it, after the others who wait for the same and part of what growing towns still ask for.
      Measured against 2500 jobs of test players: right on average, and for half of them within one and a half times.
      What is built once the rest has its goods takes longer than that, and so do roads, from which crews are called away. */
  eta(q: Quote, /** Hears of what is made so slowly that it takes ages to come together. */ slow?: string[]): number {
    const { w } = this, { s } = w; if (this.none(q).length) return NaN; const free = Math.max(1, this.free(), Math.floor(w.crews() / 4)), bit = w.many ? 1 / 60 : 0.25, work = Math.max(q.least, q.h / Math.min(q.most, free), bit), late = !w.quick(q); let way = 0;
    for (const k in q.parts) {
      const g = GI[w.best(q.n, k)], i = q.n * G + g, need = q.parts[k]; let here = s.stock[i], all = 0, ahead = 0; for (let n = 0; n < w.P; n++) all += s.stock[n * G + g] + w.onWay[n * G + g]; for (const j of s.jobs) if (late || w.quick(j)) for (const p of j.parts) if (p.got < p.need && GI[w.best(j.n, p.k)] === g) { ahead += (p.need - p.got) * (late ? 1 : 0.5); if (j.n === q.n) here -= p.need - p.got; } if (late) for (const u of s.grow) if (u) ahead += Math.max(0, (GROWTH[u.to - 2].parts[k] ?? 0) - (u.got[k] ?? 0)) * 0.7;
      const miss = need - Math.max(0, here); if (miss < 0.5) continue; const left = all - ahead, hand = (BYHAND[k] ?? 0) * Math.min(2, free), comes = w.reach[i] > 0.05 ? Math.max(w.lead[i] + 0.4, left > need ? 0 : (need - left) / Math.max(s.pace[g] * 0.7, this.supply(g, true) * 0.5, 0.05)) : 1e9; const t = hand ? Math.min(miss / hand, comes) : comes; if (t > 50) slow?.push(k); way = Math.max(way, t);
    }
    return (Math.max(work, way) + Math.min(work, way) * 0.6) * (LATE[q.what] ?? 1) + Math.min(bit, 0.05);
  }

  /** What it needs that nobody makes, and that no crew can make by hand. */
  none(q: Quote): string[] { const { w } = this; return Object.keys(q.parts).filter((k) => { if (BYHAND[k]) return false; let has = 0; for (const o of opts(k)) { const g = GI[o], i = q.n * G + g, near = w.reach[i] > 0.05 || w.makes[i] > 0; if (near && this.supply(g) > 0 && this.able(g)) return false; has += w.s.stock[i]; if (near) for (let n = 0; n < w.P; n++) if (n !== q.n) has += w.s.stock[n * G + g] * w.reach[i]; } return has < q.parts[k] - 0.5; }); }
  /** Loads an hour that everybody who makes a good now would make if nothing held them up. now: those who lack something count only for what they still get done. */
  private supply(g: number, now = false): number { const { w } = this, id = IDS[g]; let v = 0; for (const q of w.s.shops) v += (works(q.w).out[id] ?? 0) * RATE * w.fast(q) * (now && q.lack ? Math.min(1, q.util + 0.05) : 1); w.b.sites.forEach((q, i) => { if (q.good === id && w.s.level[i]) v += w.rate(i) * w.s.level[i] * w.boost(id); }); return v; }
  /** Which goods can be had at all: they are dug somewhere, or somebody makes them who can get everything for it. */
  private had: boolean[] = []; private hadAt = '';
  private able(g: number): boolean {
    const { s, b } = this.w, mark = `${s.hour} ${s.shops.length}`; if (mark !== this.hadAt) {
      this.hadAt = mark; const had = (this.had = IDS.map(() => false)), kinds = [...new Set(s.shops.map((q) => q.w))]; b.sites.forEach((q, i) => { if (s.level[i]) had[GI[q.good]] = true; });
      for (let more = true; more; ) { more = false; for (const id of kinds) { const w = works(id); if (Object.keys(w.in).every((k) => opts(k).some((o) => had[GI[o]]))) for (const k in w.out) if (k in GI && !had[GI[k]]) had[GI[k]] = more = true; } }
    } return this.had[g];
  }
  /** What is missing at the beginning of a chain, where somebody would make this good and cannot. */
  private root(id: string): string { const seen = new Set<string>(); let at = id; while (!seen.has(at)) { seen.add(at); const q = this.w.s.shops.find((x) => at in works(x.w).out), k = q && Object.keys(works(q.w).in).find((x) => !opts(x).some((o) => this.able(GI[o]))); if (!k) break; at = opts(k)[0]; } return at; }
  /** How long a move takes, in words. */
  long(q: Quote): string { const l = this.none(q); return l.length ? `Has to wait for ${list(l.map(noun))}` : up(this.time(this.eta(q))); }

  // ---------- where things are ----------
  /** Who works at a site or in works, as a name with its place. */
  maker(l: { good: string; w: string; n: number }, the = true): string { const t = l.w ? works(l.w).name.toLowerCase() : SITES[l.good].name; return `${the ? 'the ' : ''}${t}${l.n >= 0 && this.names[l.n] ? ` at ${this.names[l.n]}` : ''}`; }
  /** The nearest thing with a name to an end of a way: a village, or a farm or pit of one. */
  end(v: number): string { const { s, b, P } = this.w; if (v < P && this.names[v]) return this.names[v]; const i = s.door.indexOf(v); if (i >= 0) return `the ${SITES[b.sites[i].good].name}`; let n = -1, d = 1e9; for (let k = 0; k < P; k++) if (s.size[k] && this.w.D[k * this.w.V + v] < d) { d = this.w.D[k * this.w.V + v]; n = k; } return n < 0 ? '' : this.names[n]; }
  /** Where a way leads from and to. */
  ends(steps: Step[]): [string, string] {
    const { s } = this.w, at = (q: Step, last: boolean): string => { if ('line' in q) { const to = last ? q.s1 : q.s0; let b = -1, d = 1e9; for (const e of s.edges) if (e.line === q.line) for (const [m, v] of [[e.s0, e.a], [e.s1, e.b]]) if (Math.abs(m - to) < d) { d = Math.abs(m - to); b = v; } return b < 0 ? '' : this.end(b); } const e = last ? q.b : q.a; return 'v' in e ? this.end(e.v) : 'site' in e ? `the ${SITES[this.w.b.sites[e.site].good].name}` : 'line' in e ? at({ line: e.line, s0: e.s, s1: e.s }, false) : ''; };
    const all = steps.length ? [at(steps[0], false), at(steps[steps.length - 1], true)] : ['', '']; if (all[0] !== all[1]) return all as [string, string];
    for (const q of steps) for (const last of [false, true]) { const m = at(q, last); if (m && m !== all[0]) return [all[0], m]; } return [all[0], ''];
  }
  private site(good: string): (typeof SITES)[string] { return SITES[good]; }

  // ---------- what one can do ----------
  /** A move in a few words. here: the place that is being talked about, which then goes without saying. */
  what(a: Action, here = -1): string {
    const { s, b } = this.w, at = (n: number) => (n === here ? '' : ` at ${this.name(n)}`);
    if (a.do === 'well') return `Dig a well${at(a.n)}`; if (a.do === 'store') return `Build a storehouse${at(a.n)}`; if (a.do === 'harbour') return `Build a harbour${at(a.n)}`; if (a.do === 'cranes') return `Put steam cranes in the harbour${at(a.n)}`; if (a.do === 'big') return `Build the first engine works${at(a.n)}`;
    if (a.do === 'water') return a.hill ? `Bring water from the hills${a.n === here ? '' : ` to ${this.name(a.n)}`}` : `Build a waterworks${at(a.n)}`; if (a.do === 'sewers') return `Dig sewers${a.n === here ? '' : ` under ${this.name(a.n)}`}`; if (a.do === 'gas') return `Build a gasworks${at(a.n)}`; if (a.do === 'school') return `Build a school${at(a.n)}`;
    if (a.do === 'works') { const w = works(a.w), one = s.shops.some((q) => q.w === w.id) || s.jobs.some((j) => j.w === w.id && j.what === 'works'); return `Build ${aWorks(a.w, one)}${at(a.n)}`; }
    if (a.do === 'steam') { const q = s.shops.find((x) => x.id === a.id); return q ? `Give the ${works(q.w).name.toLowerCase()}${at(q.n)} a steam engine` : 'Put a steam engine in an old works'; } if (a.do === 'pump') { const { good, node } = b.sites[a.i]; return `Give the ${this.site(good).name}${at(node)} a steam pump`; }
    if (a.do === 'site') { const { good, node } = b.sites[a.i], q = this.site(good), l = s.level[a.i] + s.coming[a.i]; if (!l) return `${q.start} ${q.a}${q.name}${q.many && good === 'fish' ? ` from ${this.name(node)}` : at(node)}`; return q.many ? `${q.more} more ${q.name}${good === 'fish' ? ` from ${this.name(node)}` : at(node)}` : `Make the ${q.name}${at(node)} bigger`; }
    if (a.do === 'found') return a.good ? `Found a village for ${noun(a.good)}` : 'Found a new village';
    if (a.do === 'invent') return `Work out ${INVENT.find((v) => v.id === a.id)!.name.toLowerCase()}${at(a.n)}`;
    if (a.do === 'first') { const j = s.jobs.find((x) => x.id === a.id); return !j ? 'Do it first' : j.what === 'invent' ? `Put ${this.job(j)} first` : `Bring everything to ${this.job(j)} first`; }
    if (a.do !== 'road') return ''; const [x, y] = this.ends(a.steps), old = a.to === 'road' && a.steps.every((q) => 'line' in q), w = a.to === 'rail' ? 'railway' : a.to; if (a.wide) return `Make the road ${y ? `from ${x} to ${y}` : `near ${x}`} wider`; return y && here >= 0 && (x === this.names[here] || y === this.names[here]) ? `Lay a ${w} to ${x === this.names[here] ? y : x}` : y ? `${old ? 'Make the track' : `Lay a ${w}`} from ${x} to ${y}${old ? ' a road' : ''}` : `Lay a ${w} near ${x}`;
  }
  /** What it will change, in one sentence. */
  gives(a: Action, q: Quote, gain?: Offer['gain'], /** Next to another way of doing the same: only what is different. */ brief = false): string {
    const { w } = this, { b } = w; const f = (v: number) => Math.round(v * 10); if (gain && f(gain.after) > f(gain.before)) { const v = f(gain.before); return `Of 10 loads of ${noun(gain.good)} ${v || 'none'} ${v === 1 ? 'reaches' : 'reach'} ${this.name(gain.b)} now, with the ${a.do === 'road' && a.to === 'rail' ? 'railway' : 'road'} ${f(gain.after)}.`; }
    if (a.do === 'well') return 'One more pair of hands stays healthy, and the village can begin to grow.'; if (a.do === 'store') return 'It holds more of everything, and a small town needs one to become a town.'; if (a.do === 'harbour') return 'Three times as many boats can land.'; if (a.do === 'cranes') return 'They unload three times as many ships.'; if (a.do === 'water') return `${a.hill ? `${Math.round(q.km ?? 0)} km of canal and arches. It runs by itself and needs no coal.` : 'Steam pumps raise it from the river, and they burn coal all year.'}${brief ? '' : ` ${HEALTHY}`}`; if (a.do === 'sewers') return HEALTHY; if (a.do === 'gas') return 'Works there get a tenth more done once the lamps burn. They need a little coal all year.'; if (a.do === 'school') return 'Crews that can read a plan build a quarter faster there.'; if (a.do === 'big') return 'It ends the first age.'; if (a.do === 'steam') return 'Twice as much with the same hands, and its stream can turn another wheel.'; if (a.do === 'pump') return `Half as much again: ${this.year(w.rate(a.i) * PUMPED * w.s.level[a.i] * w.boost(b.sites[a.i].good))} more.`; if (a.do === 'first') return 'Everything else waits a little.';
    if (a.do === 'site') return `${up(this.year(w.rate(a.i) * w.boost(b.sites[a.i].good)))} more.`; if (a.do === 'invent') return this.idea(a.id);
    if (a.do === 'works') { const m = works(a.w), o = Object.keys(m.out).filter((k) => k in GI); return `Up to ${list(o.map((k) => `${about(m.out[k] * RATE * w.fast({ w: a.w }) * 10)} ${o.length > 1 || MANY.has(k) ? '' : 'loads of '}${noun(k)}`.replace('  ', ' ')))} a year.`; }
    if (a.do === 'found') { const i = b.sites.findIndex((x) => x.node === a.n && x.good === a.good); return `${q.km ? `${Math.round(q.km)} km by a new track. ` : 'Settlers come by boat. '}${i >= 0 ? `Its people start with ${SITES[a.good!].a}${SITES[a.good!].name}.` : ''}`; }
    const km = Math.max(1, Math.round(q.km ?? 0)), all = Math.round(q.all ?? km), far = all > km + 2 ? `${km} of its ${all} km ${km === 1 ? 'is' : 'are'} still missing.` : `${km} km.`; if (a.do === 'road' && a.wide) return `${far} Twice as many carts fit on it.`; if (a.do === 'road' && a.to === 'rail') return `${far} Trains are faster than carts, lose little on the way, and carry three times as much as a road does.`;
    return a.do === 'road' && a.to === 'track' ? `${far} It costs little, but fewer carts fit on it than on a road, and they lose more on the way.` : `${far} Carts go faster, lose less, and nearly three times as many fit on it.`;
  }
  idea(id: string): string { return { fourfield: 'Farms and pastures give half as much again.', blasting: 'Powder breaks rock: quarries and mines give half as much again, and mountain roads get easier. The engine works needs powder too.', steamengine: 'Fire that turns a wheel. Without it there is no engine works.', cokeiron: 'A blast furnace makes five times as much iron as a forge, and burns coke instead of timber. The gas from the coal can light streets.', railways: 'Trains take goods from town to town, five times as far as carts before half is lost. They run on rails from a rolling mill.', cementinv: 'Grey powder that turns to stone, even under water. Waterworks, aqueducts and sewers are built with it, and with those a town can become a city.', sodainv: 'Soda is made from salt and limestone, and with it come glass, soap and paper. From then on towns ask for soap and paper, and the warm south for light cloth.' }[id] ?? ''; }
  /** Where the goods for something come from, or what stands in the way. */
  brings(q: Quote): string {
    const { w } = this, far = new Map<string, string[]>(), none: string[] = [], cut: string[] = [], idle: string[] = [], hand: string[] = [], all = Object.keys(q.parts).length, lacks = this.none(q), from = (n: number, g: string) => { const m = this.name(n); far.set(m, [...(far.get(m) ?? []), noun(g)]); }; let here = 0;
    for (const k in q.parts) {
      const g = w.best(q.n, k) || opts(k)[0], i = q.n * G + GI[g]; if (w.s.stock[i] >= q.parts[k] - 0.5) here++; else if (lacks.includes(k)) { const made = opts(k).filter((o) => this.supply(GI[o]) > 0); if (made.length && !made.some((o) => this.able(GI[o]))) idle.push(made[0]); else (made.length ? cut : none).push(noun(k)); } else if (w.reach[i] > 0.05 && w.from[i] !== q.n) from(w.from[i], g); else if (w.makes[i]) here++; else if (BYHAND[k]) hand.push(noun(k));
      else { let m = -1; for (let n = 0; n < w.P; n++) if (n !== q.n && w.s.stock[n * G + GI[g]] > (m < 0 ? 0.5 : w.s.stock[m * G + GI[g]])) m = n; if (m < 0) here++; else from(m, g); } // nobody makes it, but enough lies about
    }
    const at = this.name(q.n), out: string[] = []; if (!all) return ''; if (none.length) out.push(`Nobody makes ${list(none, 'or')} yet.`); if (cut.length) out.push(`No ${list(cut, 'or')} can get here yet.`); for (const k of idle.slice(0, 2)) { const r = this.root(k); out.push(`${up(noun(k))} ${many(k) ? 'wait' : 'waits'} for ${noun(r)}, which nobody ${does(r)} yet.`); } if (hand.length) out.push(`The crew ${hand.join() === noun('stone') ? 'breaks' : 'makes'} the ${list(hand)} by hand, and that takes longer.`); const slow: string[] = []; this.eta(q, slow); if (slow.length) out.push(`There is hardly any ${list(slow.map(noun), 'or')} yet.`);
    const l = [...far.values()].flat(), rest = none.length + cut.length + idle.length + hand.length + here > 0; if (far.size) out.push(l.length > 3 ? `${rest ? 'The rest' : 'All of it'} comes from ${list([...far.keys()].slice(0, 3))}.` : far.size === 1 ? `The ${list(l)} ${l.length > 1 || many(l[0]) ? 'come' : 'comes'} from ${[...far.keys()][0]}.` : `${up(list([...far].slice(0, 3).map(([m, g], i) => `the ${list(g)} ${i ? '' : g.length > 1 || many(g[0]) ? 'come ' : 'comes '}from ${m}`)))}.`); else if (!none.length && !cut.length && !idle.length && !hand.length) out.push(here > 1 ? `All of it lies ready at ${at}.` : `${many(noun(Object.keys(q.parts)[0])) ? 'They lie' : 'It lies'} ready at ${at}.`); return out.join(' ');
  }

  // ---------- jobs ----------
  /** What a job is called when one talks about it. */
  job(j: Job): string { const n = this.names[j.n]; if (j.what === 'found') return `the new village ${this.name(j.i)}`; if (j.what === 'road') { const [x, y] = this.ends(j.edges.map((e) => { const q = this.w.s.edges[e]; return { line: q.line, s0: q.s0, s1: q.s1 }; })); return `the ${j.wide ? 'wider ' : j.to === 'track' ? 'new ' : ''}${j.to === 'rail' ? 'railway' : j.to} ${y ? `from ${x} to ${y}` : `near ${x}`}`; } if (j.what === 'invent') return j.name.toLowerCase(); if (j.what === 'big') return 'the first engine works'; if (j.what === 'steam') return `the steam engine for the ${works(j.w).name.toLowerCase()} at ${n}`; if (j.what === 'pump') return `the steam pump for the ${SITES[this.w.b.sites[j.i].good].name} at ${n}`; if (j.what === 'site') return `the ${SITES[this.w.b.sites[j.i].good].name} at ${n}`; return `the ${j.name.toLowerCase()} ${this.by(j)} ${n}`; }
  /** Whether a job is called something of which there are several: the cranes wait, the harbour waits. */
  private they(j: Job): boolean { return j.what === 'cranes' || j.what === 'sewers' || (j.what === 'works' && several(j.w)) || (j.what === 'site' && !!SITES[this.w.b.sites[j.i].good].many); }
  /** How a job lies to its place: water from the hills comes to a town, and sewers run under it. */
  by(j: Job): string { return j.what === 'water' && j.i ? 'to' : j.what === 'sewers' ? 'under' : 'at'; }
  /** The same at the start of a line. */
  called(j: Job): string { return up(this.job(j).replace(/^the /, '')); }
  /** The same as a heading: the thing, and where. */
  head(j: Job): [string, string] { const n = this.names[j.n]; if (j.what === 'found') return [this.name(j.i), 'A new village']; if (j.what === 'road') { const [x, y] = this.ends(j.edges.map((e) => { const q = this.w.s.edges[e]; return { line: q.line, s0: q.s0, s1: q.s1 }; })); return [j.wide ? 'Wider road' : j.to === 'rail' ? 'Railway' : j.to === 'road' ? 'Road' : 'Track', y ? `${x} to ${y}` : `near ${x}`]; } return [j.name, n]; }
  /** Begun a moment ago: its goods and crews are only just being sent, so nothing is wrong yet. */
  fresh(j: Job): boolean { return !j.did && !j.crews && this.w.s.hour - j.born < 0.05; }
  /** How it goes. */
  state(j: Job): string {
    if (this.fresh(j)) return 'Just begun';
    const { w } = this, [share, lack] = w.ready(j), left = j.h - j.did; if (j.crews && j.hand) return `The crew${j.crews > 1 ? 's' : ''} ${j.hand === 'stone' ? 'break' : 'make'}${j.crews > 1 ? '' : 's'} ${noun(j.hand)} by hand`; if (j.crews) return `${j.crews === 1 ? 'One crew' : `${up(word(j.crews))} crews`}, ${this.time(Math.max(left / j.crews, j.least - (w.s.hour - j.born)))} left`;
    if (share < 0.999 && lack && j.did >= j.h * share - 0.05) { const on = opts(lack).reduce((t, g) => t + w.onWay[j.n * G + GI[g]], 0); return `Waits for ${noun(lack)}${on > 0.5 ? ', which is on the way' : ''}`.replace(/(planks|bricks|tools|nitrates|engines|rails), which is/, '$1, which are'); } if (j.did >= j.h - 0.02) return 'Nearly ready'; return 'Waits for a crew';
  }

  // ---------- the wanted list ----------
  /** What is wanted, as a heading. */
  title(q: Want): string {
    const at = this.name(q.n), g = q.good ? noun(q.good) : '', { s } = this.w; if (q.sort === 'water') return `Bad water at ${at}`; if (q.sort === 'way') return `No road out of ${at}`; if (q.sort === 'store') return `No storehouse at ${at}`; if (q.sort === 'harbour') return `The ${s.port[q.n] > 1 ? 'harbour' : 'landing'} at ${at} is full`; if (q.sort === 'big') return 'The first engine works'; if (q.sort === 'city') return `${{ water: 'Running water', sewers: 'Sewers', gas: 'Street light', school: 'A school' }[cityOf(q)]} for ${at}`;
    if (q.sort === 'engine') { let l = 0; for (let n = 0; n < this.w.P; n++) l += s.stock[n * G + GI.engines]; l = Math.floor(l + 0.05); return l > 1 ? `${up(word(l))} engines stand ready` : 'An engine stands ready'; } if (q.sort === 'rail') { const a = q.offers[0]?.act; if (q.id === 'rail' || !a || a.do !== 'road') return 'The first railway'; const [x, y] = this.ends(a.steps); return `A railway from ${x} to ${y}`; }
    if (q.sort === 'idea') return `An idea: ${INVENT.find((v) => `idea:${v.id}` === q.id)!.name.toLowerCase()}`; if (q.sort === 'first') { const j = s.jobs.find((x) => `first:${x.id}` === q.id); return j ? `${up(this.job(j))} ${this.they(j) ? 'wait' : 'waits'}` : ''; }
    if (q.sort === 'worn') { const a = q.offers[0]?.act; if (!a || a.do !== 'road') return 'A track is worn out'; const [x, y] = this.ends(a.steps); return y ? `The track from ${x} to ${y} is worn out` : `A track near ${x} is worn out`; }
    if (q.sort === 'full') { const a = q.offers[0]?.act; if (!a || a.do !== 'road') return 'A road is full'; const [x, y] = this.ends(a.steps); return y ? `The road from ${x} to ${y} is full` : `The road near ${x} is full`; }
    if (q.why === 'now') return s.stock[q.n * G + GI[q.good]] < 0.6 ? `No ${g} at ${at}` : `Too few ${g} at ${at}`.replace(/few (?!planks|bricks|tools|nitrates|cattle|engines|rails)/, 'little '); return this.w.someone(GI[q.good]) ? `${up(g)} will run short` : `${up(g)} will be needed`;
  }
  /** The same in a row of a list: what is wanted, and what would be done about it. */
  brief(q: Want, o: Offer): [string, string] {
    if ((q.sort === 'worn' || q.sort === 'full' || q.id.startsWith('rail:')) && o.act.do === 'road') { const [x, y] = this.ends(o.act.steps), t = this.long(o.q); return [`${q.sort === 'full' ? 'Full road' : q.sort === 'rail' ? 'Railway' : 'Worn track'}${y ? `: ${x} to ${y}` : ` near ${x}`}`, `${Math.max(1, Math.round(o.q.km ?? 0))} km, ${t.charAt(0).toLowerCase()}${t.slice(1)}`]; } return [this.title(q), this.what(o.act)];
  }
  /** Why that is so. */
  because(q: Want): string {
    const { w } = this, at = this.name(q.n); if (q.sort === 'water') return 'The river makes people ill. Nothing grows here before there is clean water.'; if (q.sort === 'way') return `${at} grows once ${w.b.places[q.n].coast ? 'a road or a harbour' : 'a road'} joins it to others. On the old tracks half of every load is used up on the way.`; if (q.sort === 'store') return 'A small town needs one before it can become a town. It holds more of everything.';
    if (q.sort === 'city') return `${at} could become a city. ${{ water: 'Its wells cannot give enough for so many people.', sewers: 'What people throw away still runs down its streets.', gas: 'Its streets are dark at night.', school: 'Its children have nowhere to learn to read and reckon.' }[cityOf(q)]}`; if (q.sort === 'harbour') return 'Boats lie outside and wait to be unloaded.'; if (q.sort === 'big') return q.coming.length ? 'Everything else can wait for it now.' : 'All that has to be known for it is known. It takes a great deal of nearly everything, and ends the first age.'; if (q.sort === 'idea') return this.idea(q.id.slice(5));
    if (q.sort === 'engine') return 'An old works does twice as much with one, and a mine that is kept dry gives half as much again.'; if (q.sort === 'rail') return q.why === 'last' ? 'It saves little on the way, but people there would like a train, too.' : q.id !== 'rail' ? `Carts take ${q.good ? `${noun(q.good)} and much else` : 'a great deal'} this way. Trains are faster and lose far less of it.` : q.coming.length ? 'Once it is finished the first train of the land sets off.' : 'Rails are being made. Lay them from one village to another, and the first train of the land sets off.';
    if (q.sort === 'full') return `${q.good ? `Carts with ${noun(q.good)} and much else` : 'Carts'} wait at both ends until there is room on it.`; if (q.sort === 'worn') return q.good ? `Carts with ${noun(q.good)} go over it all day long, and much of it never arrives.` : 'Carts go over it all day long, and much of what they carry never arrives.'; if (q.sort === 'first') { const j = w.s.jobs.find((x) => `first:${x.id}` === q.id); const g = noun(j?.waits || q.good || 'stone'); return `There ${many(g) ? 'are' : 'is'} enough ${g}, but ${many(g) ? 'they go' : 'it goes'} to others.`; }
    return this.chain(q.chain, q.n, q.offers.flatMap((o) => (o.act.do === 'works' ? [o.act.w] : [])));
  }
  /** A shortage followed back to its cause. more: the works of which another one is offered. */
  private chain(c: Link[], n: number, more: string[]): string {
    const { w } = this, { s, b } = w, out: string[] = []; let to = n;
    for (let i = 0; i < c.length; i++) {
      const l = c[i], many = l.w ? several(l.w) : !!SITES[l.good].many, m = this.maker(l), next = c[i + 1], g = noun(l.good);
      if (l.state === 'none') { let j = i; while (c[j + 1]?.state === 'none') j++; const run = c.slice(i, j + 1).map((q, k) => `no ${q.w ? works(q.w).name.toLowerCase() : SITES[q.good].name}${k ? ` for its ${noun(q.good)}` : ' yet'}`); out.push(`There ${many ? 'are' : 'is'} ${run.length > 2 ? `${run.slice(0, -1).join(', ')} and ${run[run.length - 1]}` : run.join(', and ')}.`); i = j; }
      else if (l.state === 'lacks') out.push(`${up(m)} waits for ${next ? noun(next.good) : 'something'}.`);
      else if (l.state === 'busy') { const k = l.w ? s.shops.filter((q) => q.w === l.w).length : s.level.filter((v, x) => v && b.sites[x].good === l.good).length, t = l.w ? works(l.w).name.toLowerCase() : SITES[l.good].name; out.push(k > 1 && (l.w || !many) ? `${k === 2 ? 'Both' : `All ${word(k)}`} ${t.endsWith('y') ? `${t.slice(0, -1)}ies` : /s$/.test(t) ? t : `${t}s`} give all they can.` : `${up(m)} ${many ? 'give' : 'gives'} all ${many ? 'they' : 'it'} can.`); }
      else if (l.state === 'full') out.push(l.site >= 0 ? `Much of the ${g} waits at the ${SITES[l.good].name}, because the road to ${this.name(l.n)} is full.` : `Much of the ${g} waits at ${this.name(l.n)}, because ${l.dock === undefined || l.dock < 0 ? 'the road is full' : `the ${s.port[l.dock] > 1 ? 'harbour' : 'landing'} ${l.dock === l.n ? 'there' : `at ${this.name(l.dock)}`} is full`}.`);
      else if (l.state === 'far') { const f = l.n >= 0 && l.n !== to ? Math.round(w.arrives(l.n, to, GI[l.good]) * 10) : -1; out.push(f >= 0 && f < 9 ? `Of 10 loads of ${g} from ${this.name(l.n)} only ${f || 'one'} ${f > 1 ? 'reach' : 'reaches'} ${this.name(to)}.` : `Much of the ${g} is lost on the way from ${SITES[l.good] ? `the ${SITES[l.good].name}` : this.name(l.n)}.`); }
      else if (l.state === 'coming') out.push(l.w ? `${up(aWorks(l.w))} ${many ? 'are' : 'is'} being built${l.n >= 0 ? ` at ${this.name(l.n)}` : ''}.` : `${up(SITES[l.good].a + SITES[l.good].name)} ${many ? 'are' : 'is'} on ${many ? 'their' : 'its'} way${l.n >= 0 && this.names[l.n] ? ` at ${this.names[l.n]}` : ''}.`);
      else if (l.state === 'slow') out.push(`${up(m)} ${many ? 'give' : 'gives'} enough, but ${l.n === to || to < 0 ? 'others get it first' : `it takes time to get to ${this.name(to)}`}.`);
      else out.push(`${up(m)} ${many ? 'have' : 'has'} only just ${!l.w && s.level[l.site] > 1 ? 'grown' : 'started'}${l.w && more.includes(l.w) ? `, and ${word(s.shops.filter((q) => q.w === l.w).length)} will not be enough` : ''}.`); if (l.n >= 0) to = l.n;
    }
    return out.join(' ');
  }
  /** What people in a village are called, by its size. */
  size(n: number): string { return ROMAN[this.w.s.size[n] - 1] ?? 'Nobody lives here yet'; }
}
export const siteOf = (good: string): string => SITES[good].name;
/** Which of the things that make a city of a town somebody asks for. */
export const cityOf = (q: Want): (typeof CITY)[number] => q.id.split(':')[1] as (typeof CITY)[number];
/** How much longer or shorter than reckoned it took on test lands: some things get their goods after the rest, and for others more is made by the time they need it. */
const LATE: Partial<Record<string, number>> = { road: 1.25, harbour: 1.4, store: 1.45, found: 1.2, water: 0.95, sewers: 0.95, gas: 0.95, school: 0.9 };
const HEALTHY = 'Two more pairs of hands stay healthy, and one more works can smoke there without harm.';
export const partsOf = (p: Parts): [string, number][] => Object.entries(p);
export { loads, mains, many };
