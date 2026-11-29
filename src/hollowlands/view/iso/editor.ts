// The pixel view's colonist creator: a pixel editor. The heart of it is the colonist themself, big, on a
// patch of real ground, walking a little square and repainted live as the player picks their people, sex,
// body and the colours of skin, hair, top and legs (bodies.ts: the colour-key bodies repainted in the
// browser). The rest of who they are (age, past, traits, skills, passions, faith, heart) is one short
// second step with "randomise the rest". The rules are the sim's (checkSpec), the spec is the same
// PawnSpec the classic creator sends (plus the optional look.top / legs / kb), so the server is unchanged.
// ?look=classic keeps the old creator (view/creator.ts).

import { FREE_SKILL, GARB_OF_TOP, GOALS, LOOK_PAINT, LOOK_RANGE, MAX_TRAITS, MIN_TRAITS, PHOBIAS, PT, SECRETS, baseSkills, checkSpec, type PawnSpec } from '../../sim/create';
import { ADULTHOODS, BACKS, CHILDHOODS, type BackDef } from '../../sim/data/backstories';
import { PLAYABLE, RACES } from '../../sim/data/races';
import { SKILL_INFO } from '../../sim/data/skills';
import { TRAITS, TRAIT_LIST } from '../../sim/data/traits';
import { FAITHS } from '../../sim/faith';
import { familyName, givenName } from '../../sim/names';
import { SKILLS, SKILL_NAMES, type Colony, type RaceK } from '../../sim/types';
import {
  BEARD_NAMES, BODY_NAMES, DEV_NAMES, EPITHETS, GROUPS, HAIR_NAMES, MARK_NAMES, ORIENT_NAMES, WORK_NAMES, ageRange, backsFor, beardless, blocked,
  face, faithsOpen, forcedTraits, fullOf, pick, randomLook, randomSpec, rnd, skillList, tidy, type CreatorHooks,
} from '../creator';
import { EYES, HAIR, SKIN, css } from '../look';
import { esc } from '../words';
import { CLOTH, CLOTH_NAMES, paintOf } from './bodies';
import { BodyStage, TownStrip, likelyTrade, loadSheet, paintedBody, sheetBody, skillOf, thumb, tradeName, type Sheet } from './creatorIso';

const PEOPLE_COL = ['Skin', 'Hair', 'Top', 'Legs'] as const;

/** A pixel look for a stranger: the classic random look plus cloth colours and (half the time) another body. */
function pxLook(race: RaceK, sex: 0 | 1, age: number, bodies: number): PawnSpec['look'] {
  const L = randomLook(race, sex, age);
  const top = rnd.int(LOOK_PAINT.top);
  // trousers mostly in the plainer colours
  const legs = rnd.chance(0.7) ? pick([3, 7, 11, 0, 2, 1]) : rnd.int(LOOK_PAINT.legs);
  return { ...L, top, legs, garb: GARB_OF_TOP[top] ?? L.garb, kb: bodies > 1 && rnd.chance(0.5) ? rnd.int(Math.min(bodies, LOOK_PAINT.kb)) : 0 };
}

export class PixelCreator {
  private el: HTMLElement;
  private spec: PawnSpec;
  private step = 0;
  /** Fields the player set by hand, which a change of people must not overwrite. */
  private touched = new Set<string>();
  private fresh = false;
  private colonyName = 'the colony';
  private room = '';
  private full = false;
  private back: HTMLElement | null = null;
  private sheet: Sheet | null = null;
  private stage = new BodyStage();
  private strip = new TownStrip();

  constructor(private hooks: CreatorHooks) {
    this.spec = this.stranger();
    const el = (this.el = document.createElement('div'));
    el.id = 'creator';
    el.className = 'pe hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Make your colonist');
    el.innerHTML =
      '<div class="pew"><header class="pehead"><div class="pet">Make your colonist</div><nav class="petabs"></nav><button class="icon" data-cr="close" title="Close" aria-label="Close">&times;</button></header>' +
      '<div class="pebody"><section class="pelook"><div class="pefig"><div class="pewho"></div></div><div class="pectl"></div></section><section class="pelife"><div class="pestriphost"></div><div class="pelifebody"></div></section></div>' +
      '<footer class="pefoot"></footer></div>';
    document.body.appendChild(el);
    this.part('pefig').prepend(this.stage.el);
    el.addEventListener('click', (e) => this.click(e));
    el.addEventListener('input', (e) => this.input(e));
    el.addEventListener('change', (e) => this.change(e));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
      else if (e.key === 'Tab') this.trap(e);
      e.stopPropagation();
    });
    document.addEventListener('focusin', (e) => {
      if (this.isOpen && !this.el.contains(e.target as Node)) this.focusables()[0]?.focus({ preventScroll: true });
    });
    style();
    void loadSheet().then((s) => {
      this.sheet = s;
      // a stranger rolled before the art came gets a body choice now
      if (!this.touched.has('look')) this.spec.look.kb = pxLook(this.spec.race, this.spec.sex, this.spec.age, this.bodies()).kb;
      if (this.isOpen) this.draw(false);
    }).catch(() => {});
  }

  get isOpen(): boolean {
    return !this.el.classList.contains('hidden');
  }

  open(colonyName?: string, room = '', full = false): void {
    if (!this.isOpen) this.back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (colonyName) this.colonyName = colonyName;
    this.room = room;
    this.full = full;
    if (this.fresh) {
      this.fresh = false;
      this.spec = this.stranger();
      this.touched.clear();
      this.step = 0;
    }
    this.el.classList.remove('hidden');
    this.draw(true);
    this.stage.start();
    this.strip.start();
    (this.el.querySelector('.petabs button.on') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.el.classList.add('hidden');
    this.stage.stop();
    this.strip.stop();
    const b = this.back;
    this.back = null;
    if (b?.isConnected) b.focus({ preventScroll: true });
  }

  private focusables(): HTMLElement[] {
    return Array.from(this.el.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, a[href], [tabindex]')).filter(
      (x) => !(x as HTMLButtonElement).disabled && x.tabIndex >= 0 && x.getClientRects().length > 0,
    );
  }

  private trap(e: KeyboardEvent): void {
    const list = this.focusables();
    if (!list.length) { e.preventDefault(); return; }
    const first = list[0];
    const last = list[list.length - 1];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || !this.el.contains(at))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (at === last || !this.el.contains(at))) { e.preventDefault(); first.focus(); }
  }

  private part(cls: string): HTMLElement {
    return this.el.querySelector('.' + cls) as HTMLElement;
  }

  /** How many body pictures this people and sex have (the outfit choice). */
  private bodies(race = this.spec.race, sex = this.spec.sex): number {
    return this.sheet ? sheetBody(this.sheet, race, sex, 0)?.count ?? 1 : 1;
  }

  private stranger(race?: RaceK): PawnSpec {
    const s = randomSpec(race);
    s.look = pxLook(s.race, s.sex, s.age, this.bodies(s.race, s.sex));
    return s;
  }

  // ---------- Input ----------

  private click(e: MouseEvent): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-cr]');
    if (!t || (t as HTMLButtonElement).disabled || t.classList.contains('off')) return;
    const s = this.spec;
    const L = s.look;
    const v = t.dataset.v ?? '';
    const n = Number(v);
    let top = false;
    switch (t.dataset.cr) {
      case 'close': this.close(); return;
      case 'step': this.step = n ? 1 : 0; top = true; break;
      case 'send': this.send(); return;
      case 'roll': this.spec = this.stranger(); this.touched.clear(); top = true; break;
      case 'race': this.setRace(v as RaceK); break;
      case 'sex':
        if ((n ? 1 : 0) === s.sex) return;
        s.sex = n ? 1 : 0;
        L.kb = 0;
        if (!this.touched.has('first')) s.first = givenName(rnd, s.race, s.sex);
        break;
      case 'kb': L.kb = Math.max(0, Math.min(LOOK_PAINT.kb - 1, n)); this.touched.add('look'); break;
      case 'col': {
        const k = t.dataset.k as 'skin' | 'hairCol' | 'top' | 'legs' | 'eyes';
        L[k] = n;
        if (k === 'top') L.garb = GARB_OF_TOP[n] ?? L.garb;
        this.touched.add('look');
        break;
      }
      case 'look': {
        const k = t.dataset.k as 'hair' | 'beard' | 'body' | 'face';
        const size = LOOK_RANGE[k];
        L[k] = v === '+' ? (L[k] + 1) % size : (L[k] + size - 1) % size;
        break;
      }
      case 'mark':
        if (L.marks.includes(n)) L.marks = L.marks.filter((m) => m !== n);
        else if (L.marks.length < 3) L.marks.push(n);
        break;
      case 'randlook': s.look = pxLook(s.race, s.sex, s.age, this.bodies()); break;
      case 'name':
        if (!this.touched.has('fam') || v === 'both') s.fam = familyName(rnd, s.race);
        s.first = givenName(rnd, s.race, s.sex);
        this.touched.delete('first');
        this.touched.delete('fam');
        break;
      case 'epi': s.epi = pick(EPITHETS.filter((x) => x !== s.epi)); break;
      case 'rest': this.randomRest(); break;
      case 'trait':
        if (s.traits.includes(v)) s.traits = s.traits.filter((k) => k !== v);
        else if (!blocked(s, v)) s.traits.push(v);
        break;
      case 'sk': {
        const i = Number(t.dataset.k);
        const base = baseSkills(s);
        if (v === '+' && s.sk[i] < 4 && base[i] + s.sk[i] < 14) s.sk[i]++;
        else if (v === '-' && s.sk[i] > 0) s.sk[i]--;
        break;
      }
      case 'pas': {
        const cur = s.pas[n];
        const count = s.pas.filter((x) => x > 0).length;
        const burning = s.pas.includes(2);
        s.pas[n] = cur === 0 ? (count < 3 ? 1 : 0) : cur === 1 ? (burning ? 0 : 2) : 0;
        break;
      }
      case 'dev': s.dev = Math.max(0, Math.min(3, n)); break;
      case 'orient': s.orient = n === 1 ? 1 : n === 2 ? 2 : 0; break;
      default: return;
    }
    tidy(this.spec);
    this.draw(top);
  }

  /** Typing and dragging: update the spec and the lines that show it, leaving the control itself alone. */
  private input(e: Event): void {
    const t = e.target as HTMLInputElement;
    const f = t.dataset.f;
    if (!f || t.tagName === 'SELECT') return;
    const s = this.spec;
    if (f === 'age') {
      s.age = Number(t.value);
      tidy(s);
      const out = this.el.querySelector('[data-out="age"]');
      if (out) out.textContent = this.ageLine();
      this.paintBody();
    } else {
      const v = t.value.trim();
      if (f === 'first') s.first = v;
      else if (f === 'fam') s.fam = v;
      else if (f === 'epi') s.epi = v || undefined;
      else if (f === 'heirloom') s.heirloom = v || undefined;
      this.touched.add(f);
    }
    this.drawWho();
    this.drawFoot();
    this.drawBudget();
  }

  /** Dropdowns (the past, faith, goal, fear, secret) and the age slider let go: the whole step follows. */
  private change(e: Event): void {
    const t = e.target as HTMLSelectElement | HTMLInputElement;
    const f = t.dataset.f;
    if (!f) return;
    const s = this.spec;
    if (t.tagName !== 'SELECT') { if (f === 'age') this.draw(false); return; }
    const v = t.value;
    if (f === 'bc') s.bc = v;
    else if (f === 'ba') s.ba = v;
    else if (f === 'faith') { s.faith = v; this.touched.add('faith'); }
    else if (f === 'goal') s.goal = v;
    else if (f === 'phobia') s.phobia = v || undefined;
    else if (f === 'secret') s.secret = v || undefined;
    else return;
    tidy(s);
    this.draw(false);
    (this.el.querySelector(`select[data-f="${f}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private setRace(race: RaceK): void {
    const s = this.spec;
    if (!RACES[race] || race === s.race) return;
    const [lo, hi] = ageRange(s.race);
    const f = hi > lo ? (s.age - lo) / (hi - lo) : 0;
    s.race = race;
    const [a, b] = ageRange(race);
    s.age = Math.round(a + Math.max(0, Math.min(1, f)) * (b - a));
    s.look.kb = 0;
    if (!backsFor(CHILDHOODS, race).some((x) => x.k === s.bc)) s.bc = pick(backsFor(CHILDHOODS, race)).k;
    if (!backsFor(ADULTHOODS, race).some((x) => x.k === s.ba)) s.ba = pick(backsFor(ADULTHOODS, race)).k;
    if (!this.touched.has('first')) s.first = givenName(rnd, race, s.sex);
    if (!this.touched.has('fam')) s.fam = familyName(rnd, race);
    if (!this.touched.has('faith')) s.faith = RACES[race].faiths.find((k) => FAITHS[k] && !FAITHS[k].cult) ?? s.faith;
  }

  /** Everything but the looks, the name, the people, sex and age rolled again (valid, within budget). */
  private randomRest(): void {
    const s = this.spec;
    for (let tries = 0; tries < 60; tries++) {
      const r = randomSpec(s.race);
      const next: PawnSpec = { ...r, first: s.first, fam: s.fam, epi: s.epi, race: s.race, sex: s.sex, age: s.age, look: s.look, heirloom: s.heirloom };
      tidy(next);
      if (checkSpec(next).ok) { this.spec = next; this.touched.delete('faith'); return; }
    }
  }

  private send(): void {
    const s = this.spec;
    const spec: PawnSpec = { ...s, look: { ...s.look, marks: s.look.marks.slice() }, traits: s.traits.slice(), sk: s.sk.slice(), pas: s.pas.slice(), epi: s.epi || undefined, heirloom: s.heirloom || undefined };
    // a body choice past what this people has is the same picture as its remainder: send that
    spec.look.kb = (spec.look.kb ?? 0) % Math.max(1, this.bodies());
    if (!checkSpec(spec).ok || this.full) { this.step = 1; this.draw(true); return; }
    this.fresh = true;
    this.close();
    this.hooks.send(spec);
  }

  // ---------- Drawing ----------

  private draw(top: boolean): void {
    const body = this.part('pebody');
    const y = body.scrollTop;
    this.el.classList.toggle('s1', this.step === 1);
    this.part('petabs').innerHTML = ['Looks', 'Their life'].map((name, i) => `<button class="${i === this.step ? 'on' : ''}" data-cr="step" data-v="${i}"${i === this.step ? ' aria-current="step"' : ''}>${i + 1}. ${name}</button>`).join('');
    if (this.step === 0) {
      this.part('pectl').innerHTML = this.looks();
      this.part('pefig').append(this.strip.el);
      this.thumbs();
    } else {
      this.part('pelifebody').innerHTML = this.life();
      this.part('pestriphost').append(this.strip.el);
    }
    this.paintBody();
    this.drawWho();
    this.drawTrade();
    this.drawFoot();
    body.scrollTop = top ? 0 : y;
  }

  /** The body on the stage and in the strip, painted as chosen. */
  private paintBody(): void {
    if (!this.sheet) return;
    const s = this.spec;
    const b = paintedBody(this.sheet, s.race, s.sex, s.look.kb ?? 0, paintOf(s.race, s.look, s.age));
    this.stage.setBody(b);
    this.strip.setBody(b);
  }

  /** Small standing figures on the people and body buttons, in the chosen colours. */
  private thumbs(): void {
    const sh = this.sheet;
    if (!sh) return;
    const s = this.spec;
    for (const cv of Array.from(this.el.querySelectorAll<HTMLCanvasElement>('canvas[data-thumb]'))) {
      const [k, v] = (cv.dataset.thumb ?? '').split(':');
      if (k === 'race') {
        const r = v as RaceK;
        thumb(cv, paintedBody(sh, r, s.sex, 0, paintOf(r, s.look, RACES[r].adult)), 2);
      } else thumb(cv, paintedBody(sh, s.race, s.sex, Number(v), paintOf(s.race, s.look, s.age)), 2);
    }
  }

  private drawWho(): void {
    const s = this.spec;
    this.part('pewho').innerHTML = `<b>${esc(fullOf(s))}</b><span>${esc(RACES[s.race].name)} ${s.sex ? 'man' : 'woman'}, ${s.age}</span><small>Tap the picture: walk, stand, sit.</small>`;
  }

  /** The line under the town strip: which trade they will likely have (a player's colonist keeps their own look at any trade). */
  private drawTrade(): void {
    const s = this.spec;
    const col = this.hooks.colony?.() ?? null;
    const g = likelyTrade(col, s);
    const why = (k: string): string => { const i = skillOf(k); return `${esc(tradeName(k))} (${SKILL_NAMES[i]} ${baseSkills(s)[i] + s.sk[i]})`; };
    let cap = 'At game size, among townsfolk. ';
    if (!col) cap += '<b>Unskilled</b> until the colony gives them a trade.';
    else if (g.prof && g.soon) cap += `Will work as a <b>${esc(tradeName(g.prof))}</b> from their first day.`;
    else if (g.prof) cap += `Likely trade: <b>${esc(tradeName(g.prof))}</b>, from the weekly re-sort in ${g.days} ${g.days === 1 ? 'day' : 'days'}.`;
    else cap += `<b>Unskilled</b> at first: every trade here has someone better.${g.best ? ` Best suited to ${why(g.best)}.` : ''}`;
    this.strip.caption(cap, s.race.length * 7 + s.sex, s.race);
  }

  private drawFoot(): void {
    const ok = checkSpec(this.spec).ok;
    const f = this.part('pefoot');
    if (this.step === 0) {
      f.innerHTML = `<button class="btn" data-cr="roll">Roll a stranger</button><span class="grow"></span><button class="btn go" data-cr="step" data-v="1">Their life &rsaquo;</button>`;
    } else {
      const chk = checkSpec(this.spec);
      f.innerHTML = `<button class="btn" data-cr="step" data-v="0">&lsaquo; Looks</button><span class="grow hint">${ok ? (this.full ? 'The colony is full.' : 'Ready to send.') : `${chk.errors.length} ${chk.errors.length === 1 ? 'thing' : 'things'} to fix`}</span><button class="btn go" data-cr="send"${ok && !this.full ? '' : ' disabled'}>Send them in</button>`;
    }
  }

  private ageLine(): string {
    const s = this.spec;
    const [lo, hi] = ageRange(s.race);
    const f = hi > lo ? (s.age - lo) / (hi - lo) : 0;
    return `${s.age} years: ${f < 0.25 ? 'barely grown' : f < 0.6 ? 'in their prime' : f < 0.85 ? 'getting on' : 'close to old'}`;
  }

  // ---------- Step 1: looks ----------

  private looks(): string {
    const s = this.spec;
    const L = s.look;
    const sw = (k: string, cols: number[], cur: number, names?: string[]): string =>
      `<div class="sw" role="group">${cols.map((col, i) => `<button class="${cur === i ? 'on' : ''}" style="background:${css(col)}" data-cr="col" data-k="${k}" data-v="${i}" aria-pressed="${cur === i}" aria-label="${k === 'hairCol' ? 'hair' : k} ${names?.[i] ?? i + 1}" title="${names?.[i] ?? ''}"></button>`).join('')}</div>`;
    const stepper = (k: string, label: string): string => `<div class="stepper"><button class="icon" data-cr="look" data-k="${k}" data-v="-" aria-label="Previous ${k}">&lsaquo;</button><span>${esc(label)}</span><button class="icon" data-cr="look" data-k="${k}" data-v="+" aria-label="Next ${k}">&rsaquo;</button></div>`;
    const grey = s.age >= RACES[s.race].old * 0.85;
    let h = this.full || this.room ? `<div class="crroom${this.full ? ' full' : ''}">${this.room}</div>` : '';
    h += `<h3>Name</h3><div class="pename"><input type="text" data-f="first" value="${esc(s.first)}" maxlength="16" placeholder="First name" aria-label="First name" autocomplete="off" spellcheck="false" /><input type="text" data-f="fam" value="${esc(s.fam)}" maxlength="16" placeholder="Family name" aria-label="Family name" autocomplete="off" spellcheck="false" /><button class="icon" data-cr="name" data-v="both" title="Suggest a name" aria-label="Suggest a name">&#9860;</button></div>`;
    h += '<h3>People</h3><div class="pepeople">';
    for (const k of PLAYABLE) h += `<button class="${k === s.race ? 'on' : ''}" data-cr="race" data-v="${k}" aria-pressed="${k === s.race}" title="${esc(RACES[k].blurb)}"><canvas width="48" height="64" data-thumb="race:${k}" aria-hidden="true"></canvas><span>${esc(RACES[k].name)}</span></button>`;
    h += `</div><div class="hint">${esc(RACES[s.race].blurb)} ${esc(skillList(RACES[s.race].sk) || '')}</div>`;
    h += '<div class="pesex seg fit">' + ['Woman', 'Man'].map((name, i) => `<button class="${s.sex === i ? 'on' : ''}" data-cr="sex" data-v="${i}" aria-pressed="${s.sex === i}">${name}</button>`).join('') + '</div>';
    const nb = this.bodies();
    if (nb > 1) {
      h += `<h3>Outfit <span class="legend">${nb} to choose from</span></h3><div class="pebodies">`;
      for (let i = 0; i < nb; i++) h += `<button class="${(L.kb ?? 0) % nb === i ? 'on' : ''}" data-cr="kb" data-v="${i}" aria-pressed="${(L.kb ?? 0) % nb === i}" aria-label="Outfit ${i + 1}"><canvas width="48" height="64" data-thumb="kb:${i}" aria-hidden="true"></canvas></button>`;
      h += '</div>';
    }
    const skins = SKIN[s.race] ?? SKIN.human;
    h += `<div class="pecols"><div><h3>${PEOPLE_COL[0]}</h3>${sw('skin', skins, L.skin % skins.length)}</div>`;
    h += `<div><h3>${PEOPLE_COL[1]}${grey ? ' <span class="legend">grey at this age</span>' : ''}</h3>${sw('hairCol', HAIR, L.hairCol)}</div>`;
    h += `<div><h3>${PEOPLE_COL[2]}</h3>${sw('top', CLOTH, L.top ?? 0, CLOTH_NAMES)}</div>`;
    h += `<div><h3>${PEOPLE_COL[3]}</h3>${sw('legs', CLOTH, L.legs ?? 0, CLOTH_NAMES)}</div></div>`;
    h += `<div class="perow"><button class="btn sm" data-cr="randlook">Shuffle the looks</button></div>`;
    // what the pixel body does not show yet: the face on their card
    h += `<details class="pedet"><summary>Face and card portrait</summary><div class="pedetin"><div class="pebust">${face(s, 96)}</div><div class="pedetc">`;
    h += `<div class="field"><span class="l">Eyes</span>${sw('eyes', EYES, L.eyes)}</div>`;
    h += `<div class="field"><span class="l">Hair</span>${stepper('hair', HAIR_NAMES[L.hair] ?? `Style ${L.hair + 1}`)}</div>`;
    if (!beardless(s)) h += `<div class="field"><span class="l">Beard</span>${stepper('beard', BEARD_NAMES[L.beard] ?? '')}</div>`;
    h += `<div class="field"><span class="l">Build</span>${stepper('body', BODY_NAMES[L.body] ?? '')}</div>`;
    h += `<div class="field"><span class="l">Face</span>${stepper('face', `Face ${L.face + 1} of ${LOOK_RANGE.face}`)}</div>`;
    h += `<div class="field"><span class="l">Marks</span><div class="chips">${MARK_NAMES.map((name, i) => (i ? `<button class="chip${L.marks.includes(i) ? ' on' : ''}" data-cr="mark" data-v="${i}"${!L.marks.includes(i) && L.marks.length >= 3 ? ' disabled' : ''}>${name}</button>` : '')).join('')}</div></div>`;
    h += '</div></div></details>';
    return h;
  }

  // ---------- Step 2: their life ----------

  private budget(): string {
    const chk = checkSpec(this.spec);
    const left = chk.budget - chk.spent;
    const over = left < 0;
    const free = Math.max(0, FREE_SKILL - chk.skillSpent);
    return `<div class="meter${over ? ' over' : ''}"><b>${over ? `${-left} over` : `${left} ${left === 1 ? 'point' : 'points'} left`}</b><span>${over ? 'drop a strength or a skill, or take a flaw' : 'strengths cost, flaws give back'}</span></div>` +
      `<div class="meter"><b>${free} free skill ${free === 1 ? 'point' : 'points'}</b><span>${free ? 'to place below' : 'all placed'}</span></div>`;
  }

  private drawBudget(): void {
    const b = this.el.querySelector('.pebudget .pemeters');
    if (b) b.innerHTML = this.budget();
  }

  private backSel(kind: 'bc' | 'ba', list: BackDef[]): string {
    const s = this.spec;
    const cur = BACKS[s[kind]];
    const tag = (b: BackDef): string => (b.pts ? ` (${b.pts > 0 ? 'costs' : 'gives'} ${Math.abs(b.pts * PT)})` : '');
    const bits: string[] = [];
    if (cur) {
      const sk = skillList(cur.sk);
      if (sk) bits.push(sk);
      if (cur.no?.length) bits.push(`Will not ${cur.no.map((w) => WORK_NAMES[w] ?? w).join(' or ')}`);
      if (cur.trait) bits.push(`Always ${TRAITS[cur.trait]?.name.toLowerCase() ?? cur.trait}`);
    }
    return `<select data-f="${kind}" aria-label="${kind === 'bc' ? 'Childhood' : 'Adult life'}">${list.map((b) => `<option value="${b.k}"${b.k === s[kind] ? ' selected' : ''}>${esc(b.name + tag(b))}</option>`).join('')}</select>` +
      (cur ? `<small>${esc(cur.desc)}${bits.length ? ` <i>${esc(bits.join(' · '))}</i>` : ''}</small>` : '');
  }

  private life(): string {
    const s = this.spec;
    const chk = checkSpec(s);
    const [lo, hi] = ageRange(s.race);
    const opt = (v: string, label: string, cur: string | undefined): string => `<option value="${v}"${v === (cur ?? '') ? ' selected' : ''}>${esc(label)}</option>`;
    let h = `<div class="pebudget"><div class="pemeters">${this.budget()}</div><button class="btn" data-cr="rest" title="Everything on this step rolled again, valid and within the points">Randomise the rest</button></div>`;
    if (this.room) h += `<div class="crroom${this.full ? ' full' : ''}">${this.room}</div>`;
    h += '<div class="pecols2"><div>';
    h += `<div class="pef"><label>Age <span class="legend" data-out="age">${this.ageLine()}</span></label><input type="range" min="${lo}" max="${hi}" step="1" value="${s.age}" data-f="age" aria-label="Age" /></div>`;
    h += `<div class="pef"><label>Childhood</label>${this.backSel('bc', backsFor(CHILDHOODS, s.race))}</div>`;
    h += `<div class="pef"><label>Adult life</label>${this.backSel('ba', backsFor(ADULTHOODS, s.race))}</div>`;
    h += `<div class="pef"><label>Faith</label><select data-f="faith" aria-label="Faith">${faithsOpen().map((k) => opt(k, FAITHS[k].name + (k === RACES[s.race].faiths[0] ? ' (usual)' : ''), s.faith)).join('')}</select>`;
    h += '<div class="seg fit">' + DEV_NAMES.map((name, i) => `<button class="${s.dev === i ? 'on' : ''}" data-cr="dev" data-v="${i}" aria-pressed="${s.dev === i}">${name}</button>`).join('') + '</div></div>';
    h += `<div class="pef"><label>Life goal</label><select data-f="goal" aria-label="Life goal">${Object.entries(GOALS).map(([k, name]) => opt(k, name, s.goal)).join('')}</select></div>`;
    h += '<div class="pef"><label>Drawn to</label><div class="seg fit">' + ORIENT_NAMES.map((name, i) => `<button class="${s.orient === i ? 'on' : ''}" data-cr="orient" data-v="${i}" aria-pressed="${s.orient === i}">${name}</button>`).join('') + '</div></div>';
    h += `<div class="pef"><label>A fear <span class="legend">gives ${PT}</span></label><select data-f="phobia" aria-label="A fear">${opt('', 'None', s.phobia)}${Object.entries(PHOBIAS).map(([k, name]) => opt(k, name, s.phobia)).join('')}</select></div>`;
    h += `<div class="pef"><label>A secret <span class="legend">gives ${PT}</span></label><select data-f="secret" aria-label="A secret">${opt('', 'Nothing to hide', s.secret)}${Object.entries(SECRETS).map(([k, d]) => opt(k, d.name, s.secret)).join('')}</select>${s.secret ? `<small>${esc(SECRETS[s.secret]?.blurb ?? '')}</small>` : ''}</div>`;
    h += `<div class="pef"><label>Epithet <span class="legend">optional</span></label><div class="inrow"><input type="text" data-f="epi" value="${esc(s.epi ?? '')}" maxlength="24" placeholder="e.g. the Bold" autocomplete="off" /><button class="icon" data-cr="epi" title="Suggest one" aria-label="Suggest an epithet">&#9860;</button></div></div>`;
    h += `<div class="pef"><label>A keepsake <span class="legend">optional</span></label><input type="text" data-f="heirloom" value="${esc(s.heirloom ?? '')}" maxlength="32" placeholder="e.g. a mother's ring" autocomplete="off" /></div>`;
    h += '</div><div>';
    // traits, as chips in their groups; what the past forces comes first
    const forced = forcedTraits(s);
    h += `<h3>Traits <span class="legend">${MIN_TRAITS} to ${MAX_TRAITS}; ${s.traits.length} chosen</span></h3>`;
    if (forced.length) h += `<div class="hint">From their past: ${forced.map((k) => esc(TRAITS[k]?.name ?? k)).join(', ')}.</div>`;
    h += '<div class="petraits">';
    for (const [g, label] of GROUPS) {
      const list = TRAIT_LIST.filter((t) => t.group === g);
      if (!list.length) continue;
      h += `<span class="pegrp">${label}</span>`;
      for (const t of list) {
        const on = s.traits.includes(t.k);
        const why = on ? '' : blocked(s, t.k);
        const cost = t.pts ? `<small class="${t.pts > 0 ? 'pay' : 'gain'}">${t.pts > 0 ? '−' : '+'}${Math.abs(t.pts * PT)}</small>` : '';
        h += `<button class="chip${on ? ' on' : ''}${why ? ' off' : ''}" data-cr="trait" data-v="${t.k}" aria-pressed="${on}"${why ? ' aria-disabled="true"' : ''} title="${esc(t.desc + (why ? ` (${why})` : ''))}">${esc(t.name)}${cost}</button>`;
      }
    }
    h += '</div>';
    const picked = s.traits.map((k) => TRAITS[k]).filter(Boolean);
    if (picked.length) h += `<div class="pedesc">${picked.map((t) => `<div><b>${esc(t.name)}</b> ${esc(t.desc)}</div>`).join('')}</div>`;
    // skills: a compact row each, with the passion toggle
    const base = baseSkills(s);
    const count = s.pas.filter((x) => x > 0).length;
    h += `<h3>Skills <span class="legend">first ${FREE_SKILL} points free; ◆ passion (up to 3, one burning ◆◆)</span></h3><div class="pesk">`;
    for (let i = 0; i < SKILLS.length; i++) {
      const canAdd = s.sk[i] < 4 && base[i] + s.sk[i] < 14;
      const p = s.pas[i];
      h += `<div title="${esc(SKILL_INFO[i])}"><span>${SKILL_NAMES[i]}</span><b>${base[i] + s.sk[i]}${s.sk[i] ? `<small> +${s.sk[i]}</small>` : ''}</b>` +
        `<span class="pm"><button class="icon" data-cr="sk" data-k="${i}" data-v="-"${s.sk[i] ? '' : ' disabled'} aria-label="Less ${SKILL_NAMES[i]}">&minus;</button><button class="icon" data-cr="sk" data-k="${i}" data-v="+"${canAdd ? '' : ' disabled'} aria-label="More ${SKILL_NAMES[i]}">+</button></span>` +
        `<button class="pas${p ? ' on' : ''}" data-cr="pas" data-v="${i}"${p > 0 || count < 3 ? '' : ' disabled'} aria-label="Passion for ${SKILL_NAMES[i]}: ${['none', 'interested', 'burning'][p]}">${p === 2 ? '◆◆' : p === 1 ? '◆' : '◇'}</button></div>`;
    }
    h += '</div></div></div>';
    h += chk.ok ? '' : `<div class="errs">${chk.errors.map((e) => `<div>${esc(e)}</div>`).join('')}</div>`;
    return h;
  }
}

let styled = false;
/** The editor's styling, added once; everything is scoped under #creator.pe. */
function style(): void {
  if (styled) return;
  styled = true;
  const st = document.createElement('style');
  st.id = 'creator-pe';
  st.textContent = CSS;
  document.head.appendChild(st);
}

// Hard edges in the game's own colours: pixel frames are 2px lines with a dropped shadow, nothing is rounded.
const CSS = `
#creator.pe { --pxl2: rgba(255,255,255,0.2); --pxsh: #05070c; background: rgba(6, 8, 13, 0.92); padding: 16px; }
#creator.pe .pew { width: min(1080px, 100%); height: 100%; min-height: 0; display: flex; flex-direction: column; background: var(--solid); box-shadow: 0 -2px 0 0 var(--pxl2), 0 2px 0 0 var(--pxl2), -2px 0 0 0 var(--pxl2), 2px 0 0 0 var(--pxl2), 4px 4px 0 0 var(--pxsh); }
#creator.pe .btn, #creator.pe .icon, #creator.pe .chip, #creator.pe .seg, #creator.pe .seg button, #creator.pe .sw button, #creator.pe input[type='text'], #creator.pe select, #creator.pe .meter, #creator.pe .crroom { border-radius: 0 !important; }
#creator.pe .btn, #creator.pe .icon { box-shadow: inset 0 -2px 0 0 rgba(0,0,0,0.35); }
#creator.pe .btn:active:not(:disabled), #creator.pe .icon:active:not(:disabled) { transform: translateY(1px); box-shadow: none; }
#creator.pe .btn.go { background: var(--accent); border-color: var(--accent); color: var(--accentInk); font-weight: 600; box-shadow: inset 0 -2px 0 0 rgba(0,0,0,0.3), 2px 2px 0 0 var(--pxsh); }
#creator.pe .btn.go:disabled { opacity: 0.45; }
#creator.pe .btn.sm { height: 28px; padding: 0 10px; font-size: 12.5px; }
#creator.pe :focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
#creator.pe h3 { margin: 14px 0 6px; letter-spacing: 0.12em; }
.pehead { display: flex; align-items: center; gap: 12px; padding: 8px 10px 8px 18px; border-bottom: 1px solid var(--line); }
.pet { font-size: 17px; font-weight: 700; white-space: nowrap; }
.petabs { flex: 1; display: flex; gap: 2px; justify-content: center; }
.petabs button { height: 34px; padding: 0 14px; font-size: 13px; font-weight: 600; color: var(--faint); border-bottom: 3px solid transparent; white-space: nowrap; }
.petabs button.on { color: var(--ink); border-color: var(--accent); }
.pebody { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
#creator.pe .pelife { display: none; }
#creator.pe.s1 .pelook { display: none; }
#creator.pe.s1 .pelife { display: block; }
.pelook { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 20px; padding: 16px 18px 24px; align-items: start; }
.pefig { position: sticky; top: 16px; display: flex; flex-direction: column; gap: 10px; }
.pestage { height: min(46vh, 400px); display: grid; place-items: center; background: #80b48d; cursor: pointer; overflow: hidden; touch-action: manipulation; box-shadow: 0 -2px 0 0 #2a3a33, 0 2px 0 0 #2a3a33, -2px 0 0 0 #2a3a33, 2px 0 0 0 #2a3a33, 3px 4px 0 0 var(--pxsh); }
.pestage canvas, .pestripwin canvas, .pepeople canvas, .pebodies canvas { display: block; image-rendering: pixelated; image-rendering: crisp-edges; }
.pestage.noart, .pestrip.noart .pestripwin { display: none; }
.pewho { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.pewho b { font-size: 18px; font-weight: 700; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.pewho span { color: var(--dim); font-size: 13px; }
.pewho small { flex-basis: 100%; color: var(--faint); font-size: 11.5px; }
.pestrip { display: flex; flex-direction: column; gap: 6px; }
.pestripwin { width: 100%; line-height: 0; background: #80b48d; overflow: hidden; box-shadow: 0 -2px 0 0 #2a3a33, 0 2px 0 0 #2a3a33, -2px 0 0 0 #2a3a33, 2px 0 0 0 #2a3a33; }
.pestripcap { font-size: 12px; line-height: 1.4; color: var(--dim); }
.pestripcap b { color: var(--ink); font-weight: 600; }
.pectl h3:first-child, .pectl .crroom + h3 { margin-top: 0; }
.pename { display: flex; gap: 6px; }
.pename input { flex: 1; min-width: 0; }
#creator.pe input[type='text'] { height: 38px; padding: 0 10px; background: var(--raise); border: 1px solid var(--line); font: inherit; font-size: 14.5px; color: var(--ink); width: 100%; min-width: 0; }
#creator.pe input[type='text']:focus { outline: none; border-color: var(--accent); }
#creator.pe input[type='range'] { width: 100%; accent-color: var(--accent); }
#creator.pe .icon { width: 38px; height: 38px; font-size: 18px; }
.pepeople { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
.pepeople button, .pebodies button { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px 2px 5px; background: var(--raise); border: 2px solid var(--line); font-size: 11.5px; font-weight: 600; color: var(--dim); min-width: 0; }
.pepeople button.on, .pebodies button.on { border-color: var(--accent); color: var(--ink); background: var(--accentSoft); box-shadow: 2px 2px 0 0 var(--pxsh); }
.pepeople canvas { width: 48px; height: 64px; }
.pepeople span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pebodies { display: flex; flex-wrap: wrap; gap: 6px; }
.pebodies canvas { width: 36px; height: 48px; }
.pesex { margin-top: 10px; }
#creator.pe .seg.fit { display: flex; }
#creator.pe .seg.fit button { flex: 1; height: 34px; }
.pecols { display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; }
#creator.pe .sw { display: flex; flex-wrap: wrap; gap: 5px; }
#creator.pe .sw button { width: 34px; height: 34px; border: 3px solid transparent; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.16); }
#creator.pe .sw button.on { border-color: #fff; box-shadow: 0 0 0 2px var(--pxsh); }
.perow { margin-top: 12px; }
.pedet { margin-top: 14px; border-top: 1px solid var(--line); padding-top: 8px; }
.pedet summary { cursor: pointer; color: var(--dim); font-size: 13px; font-weight: 600; padding: 6px 0; }
.pedetin { display: flex; gap: 14px; align-items: flex-start; margin-top: 6px; }
.pebust svg { width: 96px; height: 96px; }
.pedetc { flex: 1; min-width: 0; }
#creator.pe .field { grid-template-columns: 56px minmax(0, 1fr); margin-bottom: 8px; }
#creator.pe .stepper span { min-width: 104px; }
#creator.pe .stepper .icon { width: 32px; height: 32px; }
.pelife { padding: 0 18px 24px; }
.pestriphost { padding-top: 14px; }
.pebudget { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 10px 0; background: var(--solid); border-bottom: 1px solid var(--line); }
.pemeters { flex: 1; display: flex; gap: 8px; min-width: 0; }
#creator.pe .pemeters .meter { flex: 1; padding: 5px 10px; min-width: 0; }
#creator.pe .pemeters .meter b { font-size: 13.5px; display: block; }
#creator.pe .pemeters .meter span { margin: 0; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; }
.pecols2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); gap: 0 26px; }
.pef { display: flex; flex-direction: column; gap: 5px; margin: 12px 0 0; }
.pef > label { color: var(--dim); font-size: 12.5px; font-weight: 600; }
.pef small { color: var(--faint); font-size: 12px; line-height: 1.4; }
.pef small i { font-style: normal; color: var(--dim); }
.pef .inrow { display: flex; gap: 6px; }
#creator.pe select { height: 38px; width: 100%; padding: 0 8px; background: var(--raise); color: var(--ink); border: 1px solid var(--line); font: inherit; font-size: 14px; }
#creator.pe select option { background: #141822; color: #eef1f7; }
.petraits { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.petraits .pegrp { flex-basis: 100%; color: var(--faint); font-size: 11px; margin-top: 4px; }
#creator.pe .petraits .chip { padding: 4px 9px; font-size: 12.5px; }
#creator.pe .petraits .chip.off { opacity: 0.4; }
.petraits .chip small { margin-left: 5px; font-weight: 600; }
.petraits .chip small.pay { color: var(--bad); } .petraits .chip small.gain { color: var(--good); }
.pedesc { margin-top: 8px; font-size: 12px; color: var(--dim); line-height: 1.45; }
.pedesc b { color: var(--ink); }
.pesk { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 18px; }
.pesk > div { display: grid; grid-template-columns: minmax(0, 1fr) 40px auto 34px; gap: 6px; align-items: center; padding: 3px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
.pesk > div > span:first-child { color: var(--dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pesk b { text-align: right; font-variant-numeric: tabular-nums; }
.pesk b small { color: var(--accent2); font-weight: 500; }
.pesk .pm { display: flex; gap: 3px; }
#creator.pe .pesk .icon { width: 30px; height: 30px; font-size: 15px; }
.pesk .pas { height: 30px; color: var(--faint); font-size: 13px; }
.pesk .pas.on { color: var(--accent2); }
.pesk .pas:disabled { opacity: 0.3; }
#creator.pe .errs { margin-top: 16px; }
.pefoot { display: flex; align-items: center; gap: 10px; padding: 10px 14px calc(10px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--line); }
.pefoot .grow { flex: 1; margin: 0; text-align: center; }
@media (max-width: 760px) {
  #creator.pe { padding: 0; }
  #creator.pe .pew { box-shadow: none; }
  .pehead { padding: 6px 6px 6px 12px; gap: 6px; }
  .pet { display: none; }
  .petabs { justify-content: flex-start; }
  .petabs button { padding: 0 10px; }
  .pelook { grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 0 12px 18px; }
  .pefig { top: 0; z-index: 3; margin: 0 -12px; padding: 8px 12px 6px; background: var(--solid); border-bottom: 1px solid var(--line); gap: 6px; }
  .pestage { height: 190px; }
  .pefig .pestrip { display: none; }
  .pewho b { font-size: 15px; }
  .pewho small { display: none; }
  .pepeople { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pecols, .pecols2, .pesk { grid-template-columns: minmax(0, 1fr); }
  .pelife { padding: 0 12px 18px; }
  .pemeters { flex-basis: 100%; }
  .pebudget .btn { flex: 1; justify-content: center; }
}
`;
