// The cards in the right-hand drawer: a colonist, a memorial for someone dead or gone, and
// a building. Each function returns HTML text; panels.ts puts it on the page and handles
// clicks through data- attributes (data-p person, data-b building, data-act action).

import { SEASON_NAMES, when } from '../config';
import { BACKS } from '../sim/data/backstories';
import { CROPS, PURPOSE, TPL, WALL_KINDS } from '../sim/data/buildings';
import { wallName } from '../sim/walls';
import { tradeSlots } from '../sim/planner';
import { MASTER_LEVEL, MASTER_TITLES } from '../sim/guild';
import { DREAMS } from '../sim/dreams';
import { championOf } from '../sim/festivals';
import { TOOL_FOR, TOOL_NAMES } from '../sim/jobs';
import { PROFS, PROF_LIST } from '../sim/data/professions';
import { TH } from '../sim/data/thoughts';
import { TRAITS } from '../sim/data/traits';
import { RANK_NAMES, rulerTitle } from '../sim/gov';
import { breakLine, moodTarget } from '../sim/mood';
import { NUDGES, RESOLVE_CAP, resolveOf, resolveWait } from '../sim/player';
import { ASKS } from '../sim/ask';
import { ageYears, awayById, fullName, person, posAt, stage, stat } from '../sim/pawn';
import { opinion } from '../sim/social';
import { SKILL_INFO, SKILL_LEVELS } from '../sim/data/skills';
import { SKILL_NAMES, type Bio, type Bld, type Colony, type Dead, type Id, type Pawn } from '../sim/types';
import { dateText, raceName, thoughtText, whyText } from '../text';
import { stageOfAge, yearsAt } from './look';
import { bustSvg, portraitKey, portraitSvg } from './portrait';
import { VIS_INFO, partyOfId } from '../sim/visit';
import type { Visitor } from '../sim/types';
import { NB_INFO } from '../sim/neigh';
import { clockText, evText } from '../text';
import { lookBlock, type LookInfo } from './asks';
import { sheetHtml } from './sheet';
import { ITEM_TOTAL, handHtml, interactHtml, packHtml } from './gearView';
import { petHtml, petLine } from './petView';
import { liftButton, thiefHtml } from './thiefView';
import { DEVOTION, ILL_NAMES, PART_NAMES, STAGE_NAMES, actText, bioText, causeText, esc, faithName, moodColor, moodWord, pretty, qualityWord } from './words';

type Who = Pawn | Dead;

/** What the card remembers between redraws (which rows are open, and so on). */
export interface CardUi { open: Set<string>; /** which page of a colonist's card is showing */ tab?: string; allRel: boolean; following: boolean; mine?: boolean; /** my own colonist's id, when I have one here */ meId?: number; /** how many kinds of item my colonists have ever held */ seen?: number; /** my look prompt, live world only (undefined: not shown) */ look?: LookInfo | null }

// Portrait SVG text is cached per person and size; it only changes when their looks do.
const faces = new Map<string, { key: string; svg: string }>();
/** The pixel view's portraits (view/iso/faces.ts), when that is the look. */
let pixel: ((c: Colony, p: Who | Visitor, size: number) => string | null) | null = null;
export const usePixelFaces = (f: (c: Colony, p: Who | Visitor, size: number) => string | null): void => { pixel = f; };
export function face(c: Colony, p: Who, size: number): string {
  const px = pixel?.(c, p, size);
  if (px) return px;
  const id = p.id + ':' + size;
  const key = portraitKey(c, p);
  const hit = faces.get(id);
  if (hit && hit.key === key) return hit.svg;
  const svg = portraitSvg(c, p, size);
  faces.set(id, { key, svg });
  return svg;
}

/** A date for lists, in two short lines: "Autumn, day 13" over "Year 3". Returns HTML. */
export function shortDate(tick: number): string {
  const w = when(tick);
  return `<span class="sd">${SEASON_NAMES[w.season]}, day ${w.day}<small>Year ${w.year}</small></span>`;
}

const sign = (v: number): string => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v));
const tone = (v: number): string => (v > 0 ? 'up' : v < 0 ? 'down' : '');

function replaceWord(s: string, word: string, to: string): string {
  let out = '';
  let from = 0;
  for (;;) {
    const i = s.indexOf(word, from);
    if (i < 0) break;
    const before = i > 0 ? s[i - 1] : ' ';
    const after = i + word.length < s.length ? s[i + word.length] : ' ';
    const whole = !/[\p{L}\d\u0001]/u.test(before) && !/[\p{L}\d]/u.test(after);
    out += s.slice(from, i) + (whole ? to : word);
    from = i + word.length;
  }
  return out + s.slice(from);
}

/** Escape a sentence and turn the names of the given people into links to their cards. */
export function linkNames(c: Colony, text: string, ids: (Id | undefined)[]): string {
  let s = esc(text);
  const links: string[] = [];
  const seen = new Set<Id>();
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const p = person(c, id);
    if (!p) continue;
    const mark = (label: string): string => {
      links.push(`<a class="who" data-p="${id}">${label}</a>`);
      return `\u0001${links.length - 1}\u0002`;
    };
    const full = esc(`${p.first} ${p.fam}`);
    const first = esc(p.first);
    if (s.includes(full)) s = s.split(full).join(mark(full));
    s = replaceWord(s, first, mark(first));
  }
  return s.replace(/\u0001(\d+)\u0002/g, (_, n: string) => links[Number(n)]);
}

const whoLink = (c: Colony, id: Id): string => {
  const p = person(c, id);
  return p ? `<a class="who" data-p="${id}">${esc(p.first)}</a>` : 'someone';
};

function bar(v: number, color: string, marks: number[] = []): string {
  const w = Math.max(0, Math.min(100, v));
  return `<div class="bar"><i style="width:${w.toFixed(1)}%;background:${color}"></i>${marks.map((m) => `<s style="left:${Math.max(0, Math.min(100, m)).toFixed(1)}%"></s>`).join('')}</div>`;
}

const needColor = (v: number): string => (v < 20 ? 'var(--bad)' : v < 45 ? '#fbbf24' : 'var(--accent)');

function chips(keys: string[], open: Set<string>): string {
  if (!keys.length) return '<div class="hint">None of note.</div>';
  let out = '<div class="chips">';
  let desc = '';
  for (const k of keys) {
    const t = TRAITS[k];
    const on = open.has('trait:' + k);
    out += `<button class="chip${on ? ' on' : ''}" data-open="trait:${esc(k)}" title="${esc(t?.desc ?? '')}">${esc(t?.name ?? k)}</button>`;
    if (on && t) desc += `<div class="note"><b>${esc(t.name)}.</b> ${esc(t.desc)}</div>`;
  }
  return out + '</div>' + desc;
}

function backs(p: Who): string {
  let out = '';
  for (const [label, k] of [['Childhood', p.bc], ['Adult life', p.ba]] as const) {
    const b = BACKS[k];
    if (b) out += `<div class="note"><span class="lbl">${label}</span> <b>${esc(b.name)}.</b> ${esc(b.desc)}</div>`;
  }
  return out || '<div class="hint">Still too young to have one.</div>';
}

function story(c: Colony, p: Who, end?: string): string {
  let out = `<div class="ln"><span class="y wide">${p.born < 0 ? 'Before' : shortDate(p.born)}</span><span class="t">${p.born < 0 ? 'Born before the colony kept records.' : 'Born in the colony.'}</span></div>`;
  for (const b of p.bio as Bio[]) {
    out += `<div class="ln" title="${esc(dateText(b.t, true))}"><span class="y">${shortDate(b.t)}</span><span class="t">${linkNames(c, bioText(c, b), [b.o])}</span></div>`;
  }
  return out + (end ?? '');
}

/** A few lines as they might write them tonight: built from what is on their mind. Display only. */
function diary(c: Colony, p: Pawn, th: [string, number][]): string {
  const st = stage(c, p);
  if (st < 1) return '<div class="hint">Too young to have much to say.</div>';
  const open = p.brk ? 'I am not myself. I know it and cannot stop.' : p.mood >= 75 ? 'A good day. I should remember there are days like this.' : p.mood >= 55 ? 'Things are well enough.' : p.mood >= 38 ? 'Getting by. No more than that.' : p.mood >= 22 ? 'A hard day, after a run of them.' : 'I do not know how much more of this I can take.';
  const lines: string[] = [open];
  // thoughts that open with someone's name keep their capital; stack counts are dropped
  const low = (s: string): string => { const t = s.replace(/ ×\d+$/, ''); return /^[A-Z][\p{L}'-]+ (was|is|made|said|has|did|told|gave|looked|saved|stole|took|tried|accused|punished|will|would|plotted|mocked|stood|cheated|lied|came|left|spread|prays|watches|preached)/u.test(t) || /^[A-Z][\p{L}'-]+'s /u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1); };
  const bad = th.filter((x) => x[1] < 0).slice(0, 2);
  const good = th.filter((x) => x[1] > 0).slice(0, 2);
  if (bad[0]) lines.push(`I keep coming back to it: ${low(bad[0][0])}.`);
  if (bad[1]) lines.push(`And ${low(bad[1][0])}.`);
  if (good[0]) lines.push(`${bad.length ? 'Still' : 'I will say this'}: ${low(good[0][0])}${good[1] ? ', and ' + low(good[1][0]) : ''}.`);
  const partner = p.sp ? person(c, p.sp) : undefined;
  const crush = p.crush ? person(c, p.crush) : undefined;
  if (partner && p.rel[p.sp]?.k === 'spouse' && bad.length > good.length) lines.push(`I have not told ${partner.first} how bad it is.`);
  else if (crush && !p.sp) lines.push(`${crush.first} was there today. I said nothing worth saying.`);
  if (p.ask) lines.push('There is a choice in front of me and I have been putting it off.');
  if (p.cult) lines.push('She is patient. She is empty, and she waits.');
  else if (c.plot?.mem.includes(p.id)) lines.push('We are more than we were. It will not be long now.');
  if (p.thrall) lines.push('I count the guards. I count the days.');
  return `<div class="diary"><span class="y">${esc(dateText(c.tick))}</span>${lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>`;
}

const BREAK_NOW: Record<string, string> = { sulk: 'shut away, speaking to no one', bingefood: 'eating everything in sight', bingedrink: 'drinking without stopping', wander: 'wandering in a daze', rave: 'raging at everyone', tantrum: 'smashing things' };
const INSPIRED: Record<string, string> = { frenzy: 'working like someone possessed', insight: 'seeing everything clearly', create: 'struck by an idea for something beautiful' };
const GOALS: Record<string, string> = {
  love: 'a great love', dynasty: 'a large family', rule: 'being in charge', craft: 'mastering a craft', faith: 'serving the gods', rich: 'getting rich',
  wander: 'seeing the world', protect: 'keeping others safe', build: 'building something that lasts', remembered: 'being remembered',
};

/** What o is to p, in the words p would use. */
function ties(p: Pawn, o: Who): [string, string][] {
  const out: [string, string][] = [];
  const rel = p.rel[o.id];
  if (rel?.k === 'spouse') out.push(['Spouse', 'love']);
  else if (rel?.k === 'lover') out.push(['Lover', 'love']);
  else if (rel?.k === 'betrothed') out.push(['Betrothed', 'love']);
  else if (rel?.k === 'ex') out.push(['Ex', 'dim']);
  if (p.mo === o.id) out.push(['Mother', 'kin']);
  else if (p.fa === o.id) out.push(['Father', 'kin']);
  else if (o.mo === p.id || o.fa === p.id) out.push([o.sex ? 'Son' : 'Daughter', 'kin']);
  else if ((p.mo && p.mo === o.mo) || (p.fa && p.fa === o.fa)) out.push([o.sex ? 'Brother' : 'Sister', 'kin']);
  if (rel?.f === 1) out.push(['Friend', 'good']);
  else if (rel?.f === -1) out.push(['Rival', 'bad']);
  if (p.crush === o.id) out.push(['Crush', 'love']);
  return out;
}

const tieChips = (list: [string, string][]): string => list.map(([t, cl]) => `<span class="tie ${cl}">${t}</span>`).join('');

function relations(c: Colony, p: Pawn, ui: CardUi): string {
  const rows: { o: Pawn; op: number; t: [string, string][] }[] = [];
  let hidden = 0;
  for (const o of c.pawns) {
    if (o === p) continue;
    const t = ties(p, o);
    if (!t.length && !p.rel[o.id] && !ui.allRel) { hidden++; continue; }
    rows.push({ o, op: opinion(c, p, o), t });
  }
  rows.sort((a, b) => b.op - a.op || a.o.id - b.o.id);
  let out = '';
  for (const r of rows) {
    const key = 'rel:' + r.o.id;
    const open = ui.open.has(key);
    out += `<div class="rel${open ? ' open' : ''}"><div class="relh" data-open="${key}">${face(c, r.o, 30)}<span class="n"><a class="who" data-p="${r.o.id}">${esc(fullName(r.o))}</a>${tieChips(r.t)}</span><b class="${tone(r.op)}">${sign(r.op)}</b><span class="chev">${open ? '−' : '+'}</span></div>`;
    if (open) {
      const parts: [string, number][] = [];
      opinion(c, p, r.o, parts);
      parts.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
      out += '<div class="relb">';
      for (const [k, v] of parts) if (v) out += `<div class="th"><span>${esc(k)}</span><b class="${tone(v)}">${sign(v)}</b></div>`;
      const back = opinion(c, r.o, p);
      out += `<div class="th dimrow"><span>What ${esc(r.o.first)} thinks of ${esc(p.first)}</span><b class="${tone(back)}">${sign(back)}</b></div>`;
      if (ui.mine) {
        const can = resolveOf(c, p) >= 1;
        out += '<div class="nudges">' + ['befriend', 'court', 'peace', 'confront'].map((k) => `<button class="btn sm" data-act="nudge" data-k="${k}" data-v="${r.o.id}" title="${esc(NUDGES[k].blurb)} Costs 1 Resolve."${can ? '' : ' disabled'}>${esc(NUDGES[k].name)}</button>`).join('') + '</div>';
      }
      out += '</div>';
    }
    out += '</div>';
  }
  // family and partners who are dead or gone
  for (const d of c.dead) {
    const t = ties(p, d);
    if (d.sp === p.id && !t.some((x) => x[1] === 'love')) t.unshift([d.left ? 'Left them' : 'Late partner', 'dim']);
    if (!t.length) continue;
    out += `<div class="rel gone"><div class="relh" data-p="${d.id}">${face(c, d, 30)}<span class="n"><a class="who" data-p="${d.id}">${esc(fullName(d))}</a>${tieChips(t)}</span><span class="v">${d.left ? 'gone' : 'dead'}</span></div></div>`;
  }
  if (!out) out = '<div class="hint">Has not got to know anyone yet.</div>';
  if (hidden || ui.allRel) out += `<button class="btn sm" data-act="allrel">${ui.allRel ? 'Only people they know' : `Show everyone (${hidden} more)`}</button>`;
  return out;
}

/** Wounds and sickness, if the sim tracks them (these fields are newer than this card). */
function health(p: Pawn): string {
  const x = p as unknown as { inj?: { p: string; k: string; sev: number }[]; ill?: { k: string; sev: number }; perm?: string[] };
  let out = '';
  for (const i of x.inj ?? []) out += `<div class="th"><span>${esc(pretty(i.k))}${i.p ? ', ' + esc(PART_NAMES[i.p] ?? i.p) : ''}</span><b class="down">${Math.round(i.sev)}</b></div>`;
  if (x.ill) out += `<div class="th"><span>Sick with ${esc(ILL_NAMES[x.ill.k] ?? x.ill.k)}</span><b class="down">${Math.round(x.ill.sev)}</b></div>`;
  // 'had_...' entries only record an illness survived; they are not something to show
  for (const k of x.perm ?? []) if (!k.startsWith('had_')) out += `<div class="th"><span>${esc(pretty(k))}</span><b></b></div>`;
  return out ? `<div class="hurts">${out}</div>` : '';
}

export function pawnCard(c: Colony, p: Pawn, ui: CardUi): string {
  const st = stage(c, p);
  const age = Math.floor(ageYears(c, p));
  const prof = PROFS[p.prof];
  const bl = breakLine(p);
  const target = moodTarget(c, p);
  const home = p.home ? c.blds.find((b) => b.id === p.home) : undefined;
  let h = '';

  h += `<div class="head">${face(c, p, 88)}<div class="hd"><div class="nm">${esc(fullName(p))}</div>`;
  h += `<div class="sub">${esc(raceName(p.race))} · ${p.sex ? 'Male' : 'Female'} · ${age} ${age === 1 ? 'year' : 'years'} · ${STAGE_NAMES[st]}</div>`;
  h += `<div class="sub">${prof ? `<span title="${esc(prof.blurb)}">${esc(prof.name)}</span>` : st < 3 ? 'Too young for a trade' : 'No trade'} · <span title="Faith: ${DEVOTION[p.dev] ?? ''}">${esc(faithName(p.faith))}</span></div>`;
  // standing: the ruler's title, an office held, or a rank worth mentioning
  const office = Object.entries(c.gov.titles).find(([, id]) => id === p.id)?.[0];
  const standing = p.id === c.gov.ruler ? `${rulerTitle(c, p)} of ${c.name}` : p.id === c.gov.regent ? 'Regent' : office ? office[0].toUpperCase() + office.slice(1) : p.rank !== 2 && st >= 3 ? RANK_NAMES[p.rank] : '';
  if (standing) h += `<div class="sub"><span class="tie kin">${esc(standing)}</span></div>`;
  if (p.owner) h += `<div class="sub"><span class="tie player" title="Someone made this colonist and follows their life. Everyone else here was born to the colony or wandered in.">◆ ${ui.mine ? 'Your colonist' : 'Made by a player'}</span></div>`;
  const titles = (p.mastered ?? []).map((s) => MASTER_TITLES[s]);
  if (titles.length) h += `<div class="sub">${titles.map((t) => `<span class="tie good" title="Reached level ${MASTER_LEVEL}">${esc(t)}</span>`).join(' ')}</div>`;
  if (p.appr) h += `<div class="sub">Apprentice to ${whoLink(c, p.appr[0])}, learning ${esc(SKILL_NAMES[p.appr[1]].toLowerCase())}</div>`;
  const pupil = c.pawns.find((o) => o.appr && o.appr[0] === p.id);
  if (pupil) h += `<div class="sub">Teaching ${whoLink(c, pupil.id)} as their apprentice</div>`;
  const champ = championOf(c);
  if (champ && champ.id === p.id) h += `<div class="sub"><span class="tie good">Champion of ${esc(champ.name.replace(/^the /, ''))}</span></div>`;
  h += petLine(c, p);
  if (p.tool) {
    const fit = p.act.k === 'work' && p.act.w && TOOL_FOR[p.act.w] ? (TOOL_FOR[p.act.w] === p.tool[0] ? '' : ' (not the right tool for this work)') : '';
    h += `<div class="sub" title="The right tool makes work go faster; without one it goes slower. Tools wear out with use.">Carries ${esc(TOOL_NAMES[p.tool[0]] ?? p.tool[0])}, ${p.tool[1] > 66 ? 'in good shape' : p.tool[1] > 33 ? 'well used' : 'nearly worn out'}${fit}</div>`;
  }
  // (nobody away with an expedition is on the map to be followed or found)
  h += `${awayById(c, p.id) ? '' : `<div class="btns"><button class="btn sm${ui.following ? ' on' : ''}" data-act="follow">${ui.following ? 'Following' : 'Follow'}</button><button class="btn sm" data-act="find">Show on map</button></div>`}</div></div>`;

  let flags = '';
  if (p.brk) flags += `<span class="tie bad">Broken: ${BREAK_NOW[p.brk.k] ?? p.brk.k}</span>`;
  if (p.insp && p.insp[1] > c.tick) flags += `<span class="tie kin">Inspired: ${INSPIRED[p.insp[0]] ?? p.insp[0]}</span>`;
  if (p.preg) flags += '<span class="tie love">Expecting a child</span>';
  if (p.thrall) flags += '<span class="tie bad">In chains</span>';
  if (c.plot?.mem.includes(p.id)) flags += `<span class="tie dim" title="Nobody in the colony is meant to know">${c.plot.lead === p.id ? 'Leading a plot' : 'In the plot'}</span>`;
  if (p.cult) flags += '<span class="tie dim" title="Nobody in the colony is meant to know">Sworn to the Hollow Mother</span>';
  if (p.ill) flags += '<span class="tie bad">Sick</span>';
  if (p.drunk > 60) flags += '<span class="tie dim">Drunk</span>';
  else if (p.drunk > 30) flags += '<span class="tie dim">Tipsy</span>';
  if (p.hp < 60) flags += '<span class="tie bad">Badly hurt</span>';
  if (flags) h += `<div class="flags">${flags}</div>`;
  // the card is paged: the head stays, and one of these pages shows under it
  const top = h;
  let ask = '';
  h = sheetHtml(c, p);
  h += packHtml(p);
  // someone else, while my own colonist is here: what mine can do about them
  const mineP = !ui.mine && ui.meId ? c.pawns.find((x) => x.id === ui.meId && !x.gone) : undefined;
  if (mineP && stage(c, p) >= 2) h += interactHtml(c, mineP, p) + liftButton(c, mineP, p);

  const gone = !!awayById(c, p.id);
  if (ui.mine && gone) h += `<div class="note">${esc(p.first)} is away with an expedition. You can lean on them again when they are home.</div>`;
  const sheet = h;
  h = '';
  if (ui.mine && !gone) {
    // the player's hand: Resolve, and what they have already leaned on
    if (p.ask && ASKS[p.ask.k]) {
      // a question only the player can answer (or leave to the colonist)
      const def = ASKS[p.ask.k];
      const hours = Math.max(1, Math.round((p.ask.x - c.tick) / 10));
      const who = p.ask.o ? person(c, p.ask.o) : undefined;
      ask += `<div class="askbox"><b>${esc(def.title)}</b><span>${esc(def.text).replace('{o}', who ? whoLink(c, who.id) : 'Someone')}</span><div class="nudges">${def.opts.map(([v, label]) => `<button class="btn sm go" data-act="answer" data-v="${v}">${esc(label)}</button>`).join('')}</div><span class="hint">If you do not choose within ${hours} game ${hours === 1 ? 'hour' : 'hours'}, ${esc(p.first)} decides alone.</span></div>`;
    }
    if (st >= 2) h += handHtml(c, p, ui.seen ?? 0, ITEM_TOTAL);
    const res = resolveOf(c, p);
    const wait = resolveWait(c, p);
    const mins = Math.ceil((wait * 6) / 60);
    h += `<h3>Your hand <span class="legend">Resolve ${res} of ${RESOLVE_CAP} · <a class="who" data-act="recap">what happened lately?</a></span></h3>`;
    h += `<div class="pips">${'<i class="on"></i>'.repeat(res)}${'<i></i>'.repeat(RESOLVE_CAP - res)}<span class="hint">${wait ? `next in about ${mins >= 120 ? Math.round(mins / 60) + ' game hours' : mins + ' game minutes'}` : 'full'}</span></div>`;
    const lean: string[] = [];
    if (p.urge && p.urge[2] > c.tick) lean.push(`${esc(NUDGES[p.urge[0]]?.name ?? p.urge[0])}: ${whoLink(c, p.urge[1])}`);
    if (p.focus && p.focus[1] > c.tick) lean.push(`Focused on ${esc(SKILL_NAMES[p.focus[0]].toLowerCase())}`);
    h += `<div class="hint">${lean.length ? lean.join(' · ') + '. ' : ''}You cannot command them, only lean on them. Open anyone's card to reach out, court, train together, ask to be taught, give a gift, make peace or confront; or pick work to focus on:</div>`;
    h += `<div class="nudges"><button class="btn sm${p.roots === -1 ? ' on' : ''}" data-act="nudge" data-k="yearn" data-v="0" title="${esc(NUDGES.yearn.blurb)} Costs 1 Resolve."${res >= 1 && p.roots !== -1 ? '' : ' disabled'}>${esc(NUDGES.yearn.name)}</button><button class="btn sm${p.vol !== undefined && p.vol > c.tick ? ' on' : ''}" data-act="nudge" data-k="venture" data-v="0" title="${esc(NUDGES.venture.blurb)} Costs 1 Resolve."${res >= 1 && !(p.vol !== undefined && p.vol > c.tick) && stage(c, p) === 3 ? '' : ' disabled'}>${esc(NUDGES.venture.name)}</button><button class="btn sm${p.roots === 1 ? ' on' : ''}" data-act="nudge" data-k="stay" data-v="0" title="${esc(NUDGES.stay.blurb)} Costs 1 Resolve."${res >= 1 && p.roots !== 1 ? '' : ' disabled'}>${esc(NUDGES.stay.name)}</button></div>`;
    if (p.roots === -1) {
      const talk = c.settle ?? 0;
      const days = p.leaveT !== undefined ? Math.max(0, 15 - Math.floor((c.tick - p.leaveT) / 240)) : 15;
      h += `<div class="note">${esc(p.first)} wants to leave. They will go with the next settler party: ${talk >= 40 ? '<b>talk of leaving is loud, a party will set out any day</b>' : talk >= 20 ? 'people are talking about it' : 'nobody else is talking of leaving yet'}.${talk < 40 ? ` If no party forms, they will set out alone for a neighbouring colony ${days ? `in about ${days} ${days === 1 ? 'day' : 'days'}` : 'soon'}.` : ''} Put down roots to stay after all.</div>`;
    }
    // asking for a trade: the ones this colony has room for, with how good they would be at it
    const room = tradeSlots(c);
    const offered = PROF_LIST.map((d, i) => [d, i] as const).filter(([d]) => (room[d.k] ?? 0) > 0).sort((x, y) => (p.sk[y[0].skill] + p.pas[y[0].skill] * 3) - (p.sk[x[0].skill] + p.pas[x[0].skill] * 3));
    h += `<div class="hint">Ask for a trade. They get it if there is a place; whoever holds it is found other work. ${p.wantProf ? `Asked for: <b>${esc(PROFS[p.wantProf]?.name ?? p.wantProf)}</b>${p.prof === p.wantProf ? ' (granted)' : ' (it is theirs from tomorrow)'}.` : 'Otherwise trades go to whoever is best, sorted each week, players first.'}</div>`;
    h += '<div class="nudges">' + offered.map(([d, i]) => `<button class="btn sm${p.wantProf === d.k ? ' on' : ''}" data-act="nudge" data-k="trade" data-v="${i}" title="${esc(d.blurb)} Uses ${esc(SKILL_NAMES[d.skill])} (theirs: ${Math.floor(p.sk[d.skill])}). Costs 1 Resolve."${res >= 1 && p.wantProf !== d.k ? '' : ' disabled'}>${esc(d.name)} <small>${Math.floor(p.sk[d.skill])}</small></button>`).join('') + (p.wantProf ? `<button class="btn sm" data-act="nudge" data-k="trade" data-v="-1"${res >= 1 ? '' : ' disabled'} title="Let the colony decide again. Costs 1 Resolve.">Any trade</button>` : '') + '</div>';
    h += '<div class="nudges">' + SKILL_NAMES.map((n, i) => { const held = !!p.focus && p.focus[0] === i && p.focus[1] > c.tick; return `<button class="btn sm${held ? ' on held' : ''}" data-act="nudge" data-k="focus" data-v="${i}"${res >= 1 && !held ? '' : ' disabled'}>${esc(n)}${held ? ` · ${Math.max(1, Math.ceil((p.focus![1] - c.tick) / 240))}d left` : ''}</button>`; }).join('') + '</div>';
  }
  if (ui.mine && !gone && st >= 2) h += petHtml(c, p, resolveOf(c, p)) + thiefHtml(c, p, resolveOf(c, p));
  if (ui.mine) h += lookBlock(p.first, p.id, ui.look);
  const hand = h;
  h = '';
  h += `<h3>Mood <span class="legend">${moodWord(p)}</span></h3>`;
  h += `<div class="moodrow"><b style="color:${moodColor(p)}">${Math.round(p.mood)}</b>${bar(p.mood, moodColor(p), [bl.minor, bl.major, bl.extreme])}</div>`;
  h += `<div class="hint">Heading ${target > p.mood + 0.5 ? 'up' : target < p.mood - 0.5 ? 'down' : 'steady'} towards ${Math.round(target)}. Breaks below ${Math.round(bl.minor)}, worse below ${Math.round(bl.major)} and ${Math.round(bl.extreme)}.</div>`;

  h += '<h3>Right now</h3>';
  h += `<div class="now"><b>${esc(actText(c, p))}</b><span>${esc(whyText(p.act.why))}</span></div>`;
  const facts: string[] = [];
  if (home) facts.push(`Lives in <a class="who" data-b="${home.id}">${esc((home.name ?? TPL[home.k]?.name ?? 'a home').toLowerCase())}</a>`);
  else if (st >= 2) facts.push('Has no bed of their own');
  const dream = DREAMS[p.goal];
  if (p.dreamT && dream) facts.push(`Lived their dream: ${esc(dream.done)} ✓`);
  else if (GOALS[p.goal]) facts.push(`Dreams of ${GOALS[p.goal].toLowerCase()}${dream?.progress ? ` <span class="hint" style="display:inline">(${esc(dream.progress(c, p))})</span>` : ''}`);
  if (p.coin > 0) facts.push(`${Math.round(p.coin)} silver to their name`);
  if (p.heirloom) facts.push(`Keeps ${esc(p.heirloom)}`);
  if (p.prev) facts.push(`Their player lived before as ${whoLink(c, p.prev)}`);
  if (facts.length) h += `<div class="hint">${facts.join(' · ')}</div>`;

  h += '<h3>Needs</h3><div class="needs">';
  for (const [label, v] of [['Food', p.food], ['Rest', p.rest], ['Joy', p.joy], ['Company', p.soc], ['Health', p.hp]] as const) {
    h += `<span>${label}</span>${bar(v, needColor(v))}<b>${Math.round(v)}</b>`;
  }
  h += '</div>' + health(p);

  // Thoughts: lasting memories and how things are right now, biggest first.
  const th: [string, number][] = [];
  const nature = stat(p, 'moodBase');
  if (nature) th.push(['Their nature', nature]);
  for (const t of p.th) {
    if (t.x <= c.tick) continue;
    const d = TH[t.k];
    if (!d || !d.m) continue;
    const n = t.n ?? 1;
    th.push([thoughtText(c, t.k, t.o) + (n > 1 ? ` ×${n}` : ''), d.m * (1 + 0.5 * Math.min(3, n - 1))]);
  }
  for (const s of p.sit) if (s[1]) th.push([thoughtText(c, s[0], s[2]), s[1]]);
  th.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  h += `<h3>Thoughts <span class="legend">${th.length}</span></h3>`;
  h += th.length ? th.map(([t, v]) => `<div class="th"><span>${esc(t)}</span><b class="${tone(v)}">${sign(v)}</b></div>`).join('') : '<div class="hint">Nothing much on their mind.</div>';

  const now = h;
  h = '<h3>Traits</h3>' + chips(p.traits, ui.open);
  h += '<h3>Backstory</h3>' + backs(p);

  h += `<h3>Skills <span class="legend"><span class="pas">◆</span> interested <span class="pas">◆◆</span> burning passion · <a class="who" data-open="skillhelp">${ui.open.has('skillhelp') ? 'hide what they do' : 'what do they do?'}</a></span></h3>${ui.open.has('skillhelp') ? `<div class="hint">${esc(SKILL_LEVELS)}</div>` : ''}<div class="skills">`;
  let any = false;
  for (let s = 0; s < SKILL_NAMES.length; s++) {
    const lv = Math.floor(p.sk[s] ?? 0);
    const pas = p.pas[s] ?? 0;
    if (!lv && !pas) continue;
    any = true;
    h += `<span title="${esc(SKILL_INFO[s])}">${SKILL_NAMES[s]}</span>${bar((lv / 20) * 100, pas ? 'var(--accent)' : 'var(--faint)')}<b>${lv}<span class="pas">${pas === 2 ? ' ◆◆' : pas === 1 ? ' ◆' : ''}</span></b>`;
    if (ui.open.has('skillhelp')) h += `<small class="skdo">${esc(SKILL_INFO[s])}</small>`;
  }
  h += '</div>';
  if (!any) h += '<div class="hint">No skills to speak of yet.</div>';

  h += '<h3>In their own words</h3>' + diary(c, p, th);
  const pages: [string, string, string][] = [['sheet', 'Sheet', sheet]];
  if (ui.mine) pages.push(['hand', 'Hand', hand]);
  pages.push(['now', 'Now', now], ['self', 'Self', h], ['ties', 'Ties', '<h3>Relationships</h3>' + relations(c, p, ui)]);
  pages.push(['story', 'Story', '<h3>Life story</h3>' + story(c, p) + '<div class="btns"><button class="btn sm" data-act="share">Copy a link to this page</button></div>']);
  // (a baby has no sheet yet: a page with nothing on it is left out)
  for (let i = pages.length - 1; i >= 0; i--) if (!pages[i][2].trim()) pages.splice(i, 1);
  const on = pages.find((x) => x[0] === ui.tab) ?? pages[0];
  const tabs = `<div class="ctabs" role="tablist" aria-label="${esc(p.first)}'s card">${pages.map(([k, n]) => `<button role="tab" aria-selected="${k === on[0]}" class="${k === on[0] ? 'on' : ''}" data-ctab="${k}">${n}</button>`).join('')}</div>`;
  return top + ask + tabs + `<div class="cpage" role="tabpanel">${on[2]}</div>`;
}

export function deadCard(c: Colony, d: Dead): string {
  const age = Math.floor(yearsAt(d.born, d.died));
  const prof = PROFS[d.prof];
  let h = `<div class="head gone">${face(c, d, 88)}<div class="hd"><div class="nm">${esc(fullName(d))}</div>`;
  h += `<div class="sub">${esc(raceName(d.race))} · ${d.sex ? 'Male' : 'Female'} · ${STAGE_NAMES[stageOfAge(d.race, age)]}</div>`;
  h += `<div class="sub">${prof ? esc(prof.name) + ' · ' : ''}${esc(faithName(d.faith))}</div></div></div>`;
  h += `<div class="epitaph"><b>${esc(causeText(c, d))}</b><span>${dateText(d.died)}, aged ${age}</span>`;
  h += `<span>${d.born < 0 ? 'Born before the colony kept records' : 'Born ' + dateText(d.born)}</span>`;
  if (d.grave >= 0) h += `<button class="btn sm" data-tile="${d.grave}">Show the grave</button>`;
  else if (!d.left) h += '<span>No grave yet</span>';
  h += '</div>';

  // the people they left behind
  let kin = '';
  const add = (id: Id, label: string): void => { if (id && person(c, id)) kin += `<div class="th"><span>${label}</span><b>${whoLink(c, id)}</b></div>`; };
  add(d.sp, 'Partner');
  add(d.mo, 'Mother');
  add(d.fa, 'Father');
  for (const o of [...c.pawns, ...c.dead]) if (o.mo === d.id || o.fa === d.id) add(o.id, o.sex ? 'Son' : 'Daughter');
  if (kin) h += '<h3>Family</h3>' + kin;

  h += '<h3>Traits</h3>' + chips(d.traits, new Set(d.traits.map((k) => 'trait:' + k)));
  h += '<h3>Backstory</h3>' + backs(d);
  const last = `<div class="ln"><span class="y">${shortDate(d.died)}</span><span class="t"><b>${esc(causeText(c, d))}.</b></span></div>`;
  h += '<h3>Life story</h3>' + story(c, d, last);
  return h;
}

export function bldCard(c: Colony, b: Bld): string {
  const t = TPL[b.k];
  const wall = WALL_KINDS.has(b.k);
  let h = `<div class="head"><div class="hd"><div class="nm">${esc(wall ? wallName(b) : b.name ?? t?.name ?? b.k)}</div>`;
  h += `<div class="sub">${b.k === 'field' ? 'Farmland' : b.mat ? 'Stone-built' : 'Timber-built'} · ${b.built ? 'Raised ' + dateText(b.made) : 'Planned ' + dateText(b.made)}</div>`;
  h += `<div class="btns"><button class="btn sm" data-tile="${(b.y + Math.floor(b.h / 2)) * c.w + b.x + Math.floor(b.w / 2)}">Show on map</button></div></div></div>`;

  if (!b.built) {
    h += `<h3>Under construction</h3><div class="needs"><span>Built</span>${bar(b.prog * 100, 'var(--accent)')}<b>${Math.round(b.prog * 100)}%</b></div>`;
    const need: string[] = [];
    if (b.need.wood > 0.01) need.push(`${Math.ceil(b.need.wood)} wood`);
    if (b.need.stone > 0.01) need.push(`${Math.ceil(b.need.stone)} stone`);
    h += `<div class="hint">${need.length ? 'Still needs ' + need.join(' and ') + '.' : 'All materials are on site.'}</div>`;
  } else if (b.k !== 'field') {
    h += '<h3>Condition</h3><div class="needs">';
    h += `<span>Quality</span>${bar(b.q, 'var(--accent)')}<b>${Math.round(b.q)}</b>`;
    h += `<span>Damage</span>${bar(b.dmg, b.dmg > 40 ? 'var(--bad)' : '#fbbf24')}<b>${Math.round(b.dmg)}</b></div>`;
    h += `<div class="hint">${qualityWord(b.q)} work${b.dmg > 60 ? ', and falling apart' : b.dmg > 25 ? ', in need of repair' : ''}.</div>`;
  }
  if (PURPOSE[b.k]) h += `<div class="hint">${esc(PURPOSE[b.k])}</div>`;
  if (wall) {
    // the wall's own state: a breach, the gates, the stage the whole wall has reached
    const w = c.walls;
    const lines: string[] = [];
    if (b.br) lines.push('<b>Breached.</b> The gap lies in rubble until the builders close it.');
    if (b.k === 'tgate') lines.push(w?.shut ? (c.siege && c.siege.phase < 2 ? 'Shut and barred against the host outside.' : c.alarm ? 'Shut: the alarm is up.' : "Shut for the night. The gatekeepers open it for the colony's own people.") : 'Open for the day.');
    if (b.k === 'twall' && !b.mat && b.built) lines.push('A ditch in front, and sharpened stakes behind it.');
    if (w) lines.push(w.done >= 2 ? 'The whole town wall stands in stone.' : w.stage >= 2 ? 'The wall is being rebuilt in stone, stretch by stretch.' : w.done >= 1 ? 'The palisade runs all the way round the town.' : 'The palisade is still going up round the town.');
    h += `<div class="hint">${lines.join(' ')}</div>`;
  }
  if (b.own) {
    const o = c.pawns.find((p) => p.id === b.own);
    if (o && (b.k === 'keep' || b.k === 'motte')) h += `<div class="hint">Seat of ${esc(rulerTitle(c, o))} ${esc(o.first)} ${esc(o.fam)}, and home of their family.</div>`;
    else if (o) h += `<div class="hint">Home of the ${esc(o.fam)} family (${esc(o.first)} ${esc(o.fam)}).</div>`;
  }

  if (b.k === 'field') {
    const crop = CROPS[b.crop ?? ''];
    let sum = 0;
    let n = 0;
    let ripe = 0;
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) {
        const v = c.crop[y * c.w + x];
        n++;
        if (v >= 200) { ripe++; sum += 1; } else sum += v / 200;
      }
    }
    h += `<h3>Crop</h3><div class="now"><b>${esc(crop?.name ?? 'Nothing sown')}</b><span>${ripe ? `${ripe} of ${n} plots ripe` : sum > 0 ? 'Growing' : 'Bare soil'}</span></div>`;
    h += '<div class="needs">';
    h += `<span>Growth</span>${bar(n ? (sum / n) * 100 : 0, '#4ade80')}<b>${Math.round(n ? (sum / n) * 100 : 0)}%</b>`;
    h += `<span>Care</span>${bar(b.tend ?? 0, needColor(b.tend ?? 0))}<b>${Math.round(b.tend ?? 0)}</b></div>`;
    if (crop) h += `<div class="hint">${esc(crop.note)} Ripens in about ${crop.days} days.${crop.hardy ? ' Hardy.' : ''} When it is in, the farmers choose what to sow next.</div>`;
  }

  if (b.beds.length) {
    h += `<h3>Who lives here <span class="legend">${b.beds.filter((x) => x).length} of ${b.beds.length} beds</span></h3>`;
    for (const id of b.beds) {
      const o = id ? c.pawns.find((p) => p.id === id) : undefined;
      h += o
        ? `<div class="row" data-p="${o.id}">${face(c, o, 34)}<div class="n"><b>${esc(fullName(o))}</b><small>${esc(raceName(o.race))}${o.prof && PROFS[o.prof] ? ' · ' + esc(PROFS[o.prof].name) : ''}</small></div></div>`
        : '<div class="row empty"><div class="n"><small>A free bed</small></div></div>';
    }
  }

  // who is under this roof at the moment
  const inside = c.pawns.filter((p) => c.sb[posAt(c, p, c.tick - 1)] === b.id);
  if (inside.length) {
    h += `<h3>Here now <span class="legend">${inside.length}</span></h3>`;
    for (const o of inside) h += `<div class="row" data-p="${o.id}">${face(c, o, 34)}<div class="n"><b>${esc(fullName(o))}</b><small class="plain">${esc(actText(c, o))}</small></div></div>`;
  }
  return h;
}

// ---------- A visitor ----------

const FAITH_OF: Record<string, string> = { hearth: 'the Hearth', iron: 'the Iron Ancestors', pale: 'the Pale Lady', green: 'the Green Choir', teeth: 'the Old Teeth', hollow: 'the Hollow Mother' };

/** A small portrait of a visitor (a bust, like a colonist's). */
export function guestFace(c: Colony, v: Visitor, size: number): string {
  if (v.k === 'mule') return `<div class="face" style="width:${size}px;height:${size}px"></div>`;
  return pixel?.(c, v, size) ?? bustSvg(v, yearsAt(v.born, c.tick), size);
}

/** Who a visitor is, what they are here for, and what they have done so far. */
export function guestCard(c: Colony, v: Visitor): string {
  const info = VIS_INFO[v.k] ?? NB_INFO[v.k] ?? { name: 'Visitor', why: '' };
  const years = Math.floor(yearsAt(v.born, c.tick));
  let h = `<div class="head">${guestFace(c, v, 88)}<div class="hd"><div class="nm">${esc(v.first + (v.fam ? ' ' + v.fam : ''))}</div>`;
  h += `<div class="sub">${esc(raceName(v.race))} · ${v.sex ? 'Male' : 'Female'} · ${years} ${years === 1 ? 'year' : 'years'}</div>`;
  h += `<div class="sub"><span class="tie guest">✦ Guest · ${esc(info.name)}</span></div></div></div>`;
  h += `<div class="why">${esc(info.why)}</div>`;
  const q = v.o ? person(c, v.o) : undefined;
  const detail = v.k === 'merchant' ? `Come from ${v.f}.` : v.k === 'minstrel' ? `Plays the ${v.f}.` : v.k === 'pilgrim' ? `A pilgrim of ${FAITH_OF[v.f] ?? v.f}.` : v.k === 'refugee' ? `Fled ${v.f}.`
    : v.k === 'taxman' ? `Sent by ${v.f}, for ${v.n} silver.` : v.k === 'hunter' ? `After a ${v.f}${v.n ? `, for a bounty of ${v.n} silver` : ''}.`
    : v.k === 'trader' ? (v.d === 1 ? `Loading what we have to spare, for ${v.f}.` : v.d === 2 ? `In from ${v.f} with goods to trade.` : `Back from ${v.f} with what our goods fetched there.`)
    : v.k === 'carter' ? (v.d === 1 ? `Carrying our tribute to ${v.f}.` : `Brought the season's tribute from ${v.f}.`)
    : v.k === 'envoy' ? `Sent by the ruler of ${v.f}${v.d === 1 ? ', to make a trade agreement' : v.d === 2 ? ', to make an alliance' : ', to name the price of peace'}.`
    : v.k === 'knight' ? (v.d === 9 ? `One of the riders ${v.f} sent to our aid.` : `Rides for ${v.f}.`) : v.k === 'escort' ? `Rode with the bridal party from ${v.f}.` : '';
  if (detail) h += `<div class="sub" style="margin:6px 0">${esc(detail)}</div>`;
  const doing = v.m === 0 ? 'On the road into the colony' : v.m === 2 ? 'Leaving by the road' : (v.b & 1024) && c.alarm ? 'Sheltering from the fighting' : c.tick < v.ta ? 'Walking through the colony' : 'Staying in the colony';
  h += `<div class="th"><span>Now</span><b>${esc(doing)}</b></div>`;
  h += `<div class="th"><span>Came</span><b>${dateText(v.arr, true)}</b></div>`;
  if (v.m !== 2) h += `<div class="th"><span>Means to leave</span><b>${dateText(v.dep)}</b></div>`;
  if (v.k === 'merchant' && v.d) h += `<div class="th"><span>Sold</span><b>${v.d} ${v.d === 1 ? 'thing' : 'things'}, ${v.n} silver</b></div>`;
  if (v.k === 'minstrel' && v.n) h += `<div class="th"><span>Tips so far</span><b>${v.n} silver</b></div>`;
  if (q && v.k === 'hunter') h += `<div class="th"><span>Asking after</span><b>${whoLink(c, q.id)}</b></div>`;
  const party = partyOfId(c, v.g).filter((x) => x.id !== v.id);
  if (party.length) h += `<div class="th"><span>With them</span><b>${party.map((x) => esc(x.k === 'mule' ? 'a pack mule' : x.k === 'cart' ? x.first : x.k === 'guard' ? `${x.first} (guard)` : x.k === 'herald' ? `${x.first} (herald)` : x.first)).join(', ')}</b></div>`;
  // what they have done here, newest first
  const lines: string[] = [];
  for (let i = c.log.length - 1; i >= 0 && lines.length < 12; i--) {
    const e = c.log[i];
    if (!e.s || !((e.k.startsWith('v_') && e.s.startsWith(v.g + '|')) || (e.k.startsWith('d_') && e.s.endsWith('|' + v.g)))) continue;
    lines.push(`<div class="ln"><span class="y">${clockText(e.t)}</span><span class="t">${esc(evText(c, e))}</span></div>`);
    if (e.t < v.arr) break;
  }
  if (lines.length) h += `<h3>Here so far</h3>${lines.join('')}`;
  h += `<div class="btns"><button class="btn sm" data-act="findguest">Show on map</button></div>`;
  return h;
}
