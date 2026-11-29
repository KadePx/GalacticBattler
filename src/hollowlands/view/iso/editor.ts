// The pixel view's colonist creator, kept small on purpose: pick a people, woman or man, a name, and go. The
// figure shown is the very one that will walk the town. Anyone who wants to look like something of their own
// says so in words, and it is drawn for them later (the look request, view/asks.ts). Who they are is rolled, and
// can be changed on a second, optional page. The rules are the sim's (checkSpec) and the spec is the same
// PawnSpec the classic creator sends. ?look=classic keeps the old creator (view/creator.ts).

import { FREE_SKILL, GOALS, MAX_TRAITS, MIN_TRAITS, PHOBIAS, PT, SECRETS, baseSkills, checkSpec, type PawnSpec } from '../../sim/create';
import { ADULTHOODS, BACKS, CHILDHOODS, type BackDef } from '../../sim/data/backstories';
import { PLAYABLE, RACES } from '../../sim/data/races';
import { SKILL_INFO } from '../../sim/data/skills';
import { TRAITS, TRAIT_LIST } from '../../sim/data/traits';
import { FAITHS } from '../../sim/faith';
import { familyName, givenName } from '../../sim/names';
import { SKILLS, SKILL_NAMES, type Colony, type RaceK } from '../../sim/types';
import { LOOK_MAX, LOOK_MIN } from '../asks';
import {
  DEV_NAMES, EPITHETS, GROUPS, ORIENT_NAMES, WORK_NAMES, ageRange, backsFor, blocked,
  faithsOpen, forcedTraits, fullOf, pick, randomLook, randomSpec, rnd, skillList, tidy, type CreatorHooks,
} from '../creator';
import { esc } from '../words';
import { FigStage, likelyTrade, loadSheet, newcomerFig, thumb, tradeName, type Sheet } from './creatorIso';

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
  private stage = new FigStage();
  /** what the player wrote about how they should look */
  private want = '';

  constructor(private hooks: CreatorHooks) {
    this.spec = randomSpec();
    const el = (this.el = document.createElement('div'));
    el.id = 'creator';
    el.className = 'pe hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Make your colonist');
    el.innerHTML =
      '<div class="pew"><header class="pehead"><div class="pet">Make your colonist</div><button class="icon" data-cr="close" title="Close" aria-label="Close">&times;</button></header>' +
      '<div class="pebody"><section class="pelook"><div class="pefig"><div class="pewho"></div></div><div class="pectl"></div></section><section class="pelife"></section></div>' +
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
      if (this.isOpen) this.drawFig();
    }).catch(() => this.el.classList.add('noart'));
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
      this.spec = randomSpec();
      this.touched.clear();
      this.want = '';
      this.step = 0;
    }
    this.el.classList.remove('hidden');
    this.draw(true);
    this.stage.start();
    (this.el.querySelector('.pepeople button.on') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.el.classList.add('hidden');
    this.stage.stop();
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

  // ---------- Input ----------

  private click(e: MouseEvent): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-cr]');
    if (!t || (t as HTMLButtonElement).disabled || t.classList.contains('off')) return;
    const s = this.spec;
    const v = t.dataset.v ?? '';
    const n = Number(v);
    let top = false;
    switch (t.dataset.cr) {
      case 'close': this.close(); return;
      case 'step': this.step = n ? 1 : 0; top = true; break;
      case 'send': this.send(); return;
      case 'roll': this.spec = randomSpec(); this.touched.clear(); break;
      case 'race': this.setRace(v as RaceK); break;
      case 'sex':
        if ((n ? 1 : 0) === s.sex) return;
        s.sex = n ? 1 : 0;
        s.look = randomLook(s.race, s.sex, s.age);
        if (!this.touched.has('first')) s.first = givenName(rnd, s.race, s.sex);
        break;
      case 'name':
        s.fam = familyName(rnd, s.race);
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
    } else if (f === 'want') {
      this.want = t.value;
      this.drawCount();
      this.drawFoot();
      return;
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
  }

  private setRace(race: RaceK): void {
    const s = this.spec;
    if (!RACES[race] || race === s.race) return;
    const [lo, hi] = ageRange(s.race);
    const f = hi > lo ? (s.age - lo) / (hi - lo) : 0;
    s.race = race;
    const [a, b] = ageRange(race);
    s.age = Math.round(a + Math.max(0, Math.min(1, f)) * (b - a));
    s.look = randomLook(race, s.sex, s.age);
    if (!backsFor(CHILDHOODS, race).some((x) => x.k === s.bc)) s.bc = pick(backsFor(CHILDHOODS, race)).k;
    if (!backsFor(ADULTHOODS, race).some((x) => x.k === s.ba)) s.ba = pick(backsFor(ADULTHOODS, race)).k;
    if (!this.touched.has('first')) s.first = givenName(rnd, race, s.sex);
    if (!this.touched.has('fam')) s.fam = familyName(rnd, race);
    if (!this.touched.has('faith')) s.faith = RACES[race].faiths.find((k) => FAITHS[k] && !FAITHS[k].cult) ?? s.faith;
  }

  /** Everything but the name, the people, sex and age rolled again (valid, within budget). */
  private randomRest(): void {
    const s = this.spec;
    for (let tries = 0; tries < 60; tries++) {
      const r = randomSpec(s.race);
      const next: PawnSpec = { ...r, first: s.first, fam: s.fam, epi: s.epi, race: s.race, sex: s.sex, age: s.age, look: s.look, heirloom: s.heirloom };
      tidy(next);
      if (checkSpec(next).ok) { this.spec = next; this.touched.delete('faith'); return; }
    }
  }

  /** What still stops them being sent, or ''. */
  private stops(): string {
    if (this.full) return 'The colony is full.';
    const chk = checkSpec(this.spec);
    if (!chk.ok) return chk.errors[0] ?? 'Something does not fit.';
    const n = this.wantText().length;
    if (n && n < LOOK_MIN) return `Say a little more about their look (${LOOK_MIN} letters), or leave it empty.`;
    return '';
  }

  private wantText(): string {
    return this.hooks.looks?.() ? this.want.trim().replace(/\s+/g, ' ') : '';
  }

  private send(): void {
    const s = this.spec;
    if (this.stops()) { this.draw(false); return; }
    const spec: PawnSpec = { ...s, look: { ...s.look, marks: s.look.marks.slice() }, traits: s.traits.slice(), sk: s.sk.slice(), pas: s.pas.slice(), epi: s.epi || undefined, heirloom: s.heirloom || undefined };
    this.close();
    // the next visit starts from a new stranger, unless these were turned away: then they are still here to try again
    void Promise.resolve(this.hooks.send(spec, this.wantText())).then((err) => { this.fresh = !err; });
  }

  // ---------- Drawing ----------

  private draw(top: boolean): void {
    const body = this.part('pebody');
    const y = body.scrollTop;
    // the controls are drawn again below: remember which one was in use, and give it back
    const at = document.activeElement as HTMLElement | null;
    const d = at && this.el.contains(at) ? at.dataset : undefined;
    const sel = d?.f ? `[data-f="${d.f}"]` : d?.cr ? `[data-cr="${d.cr}"]${d.k !== undefined ? `[data-k="${d.k}"]` : ''}${d.v !== undefined ? `[data-v="${d.v}"]` : ''}` : '';
    this.el.classList.toggle('s1', this.step === 1);
    this.part('pectl').innerHTML = this.step === 0 ? this.looks() : '';
    this.part('pelife').innerHTML = this.step === 1 ? this.life() : '';
    this.drawFig();
    this.drawWho();
    this.drawCount();
    this.drawFoot();
    body.scrollTop = top ? 0 : y;
    if (sel) ((this.el.querySelector(sel) ?? this.el.querySelector('.pefoot .go')) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  /** The figure on the stage, and the small ones on the people buttons. */
  private drawFig(): void {
    const sh = this.sheet;
    if (!sh) return;
    const s = this.spec;
    this.stage.show(sh, newcomerFig(sh, s.race, s.sex));
    for (const cv of Array.from(this.el.querySelectorAll<HTMLCanvasElement>('canvas[data-race]'))) thumb(cv, sh, newcomerFig(sh, cv.dataset.race as RaceK, s.sex));
  }

  private drawWho(): void {
    const s = this.spec;
    this.part('pewho').innerHTML = `<b>${esc(fullOf(s))}</b><span>${esc(RACES[s.race].name)} ${s.sex ? 'man' : 'woman'}, ${s.age}</span>`;
  }

  private drawCount(): void {
    const out = this.el.querySelector('.pecount');
    if (!out) return;
    const n = this.wantText().length;
    out.textContent = `${n} of ${LOOK_MAX}`;
  }

  /** "Will work as a farmer ...": from the colony they would join. */
  private tradeLine(): string {
    const col = this.hooks.colony?.() ?? null;
    if (!col) return '';
    const g = likelyTrade(col, this.spec);
    if (g.prof) return `Likely trade: ${tradeName(g.prof)}.`;
    return g.best ? `No trade at first; best suited to ${tradeName(g.best)}.` : 'No trade at first.';
  }

  private drawFoot(): void {
    const why = this.stops();
    const f = this.part('pefoot');
    const html = (this.step === 0 ? '<button class="btn" data-cr="roll">Roll a stranger</button>' : '<button class="btn" data-cr="step" data-v="0">&lsaquo; Back</button>') +
      `<span class="grow hint">${esc(why)}</span><button class="btn go" data-cr="send"${why ? ' disabled' : ''}>Send them in</button>`;
    if (html !== this.foot) { this.foot = html; f.innerHTML = html; }
  }
  private foot = '';

  private ageLine(): string {
    const s = this.spec;
    const [lo, hi] = ageRange(s.race);
    const f = hi > lo ? (s.age - lo) / (hi - lo) : 0;
    return `${s.age} years: ${f < 0.25 ? 'barely grown' : f < 0.6 ? 'in their prime' : f < 0.85 ? 'getting on' : 'close to old'}`;
  }

  // ---------- The one page that matters ----------

  private looks(): string {
    const s = this.spec;
    let h = this.full || this.room ? `<div class="crroom${this.full ? ' full' : ''}">${this.room}</div>` : '';
    h += '<h3>People</h3><div class="pepeople">';
    for (const k of PLAYABLE) h += `<button class="${k === s.race ? 'on' : ''}" data-cr="race" data-v="${k}" aria-pressed="${k === s.race}" title="${esc(RACES[k].blurb)}"><canvas width="26" height="36" data-race="${k}" aria-hidden="true"></canvas><span>${esc(RACES[k].name)}</span></button>`;
    h += `</div><div class="hint">${esc(RACES[s.race].blurb)}</div>`;
    h += '<div class="pesex seg fit">' + ['Woman', 'Man'].map((name, i) => `<button class="${s.sex === i ? 'on' : ''}" data-cr="sex" data-v="${i}" aria-pressed="${s.sex === i}">${name}</button>`).join('') + '</div>';
    h += `<h3>Name</h3><div class="pename"><input type="text" data-f="first" value="${esc(s.first)}" maxlength="16" placeholder="First name" aria-label="First name" autocomplete="off" spellcheck="false" /><input type="text" data-f="fam" value="${esc(s.fam)}" maxlength="16" placeholder="Family name" aria-label="Family name" autocomplete="off" spellcheck="false" /><button class="icon" data-cr="name" title="Suggest a name" aria-label="Suggest a name">&#9860;</button></div>`;
    if (this.hooks.looks?.()) {
      h += `<h3>Their own look <span class="legend">optional</span></h3><div class="pewant"><p>Everyone starts in plain clothes. Describe how you want them to look, and we may draw it for you later.</p><textarea data-f="want" maxlength="${LOOK_MAX}" rows="3" aria-label="How they should look" placeholder="e.g. Wild red hair in two braids, a soot-stained apron, a burn scar on one cheek, always has a pipe.">${esc(this.want)}</textarea><div class="pewantf"><span>Read by a person. Nothing sexual or hateful, no known characters.</span><span class="pecount"></span></div></div>`;
    }
    const traits = [...forcedTraits(s), ...s.traits].map((k) => TRAITS[k]?.name ?? k);
    const trade = this.tradeLine();
    h += `<h3>Who they are</h3><div class="pesum"><p>${esc([BACKS[s.bc]?.name, BACKS[s.ba]?.name].filter(Boolean).join(', then '))}. ${esc(traits.join(', '))}. ${esc(trade)}</p><div class="perow"><button class="btn sm" data-cr="rest">Roll again</button><button class="btn sm" data-cr="step" data-v="1">Change the details</button></div></div>`;
    return h;
  }

  // ---------- Optional: their life ----------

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
    let h = `<div class="pebudget"><div class="pemeters">${this.budget()}</div><button class="btn" data-cr="rest" title="Everything on this page rolled again, within the points">Roll again</button></div>`;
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
.pet { flex: 1; font-size: 17px; font-weight: 700; white-space: nowrap; }
.pebody { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
#creator.pe .pelife { display: none; }
#creator.pe.s1 .pelook { display: none; }
#creator.pe.s1 .pelife { display: block; }
.pelook { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 20px; padding: 16px 18px 24px; align-items: start; }
.pefig { position: sticky; top: 16px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pestage { position: relative; height: min(46vh, 380px); background: #80b48d; overflow: hidden; box-shadow: 0 -2px 0 0 #2a3a33, 0 2px 0 0 #2a3a33, -2px 0 0 0 #2a3a33, 2px 0 0 0 #2a3a33, 3px 4px 0 0 var(--pxsh); }
.pestage canvas { position: absolute; left: 0; top: 0; display: block; max-width: none; image-rendering: pixelated; }
.pepeople canvas { display: block; image-rendering: pixelated; }
#creator.pe.noart .pestage, #creator.pe.noart .pepeople canvas { display: none; }
.pewho { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.pewho b { font-size: 18px; font-weight: 700; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.pewho span { color: var(--dim); font-size: 13px; }
.pectl h3:first-child, .pectl .crroom + h3 { margin-top: 0; }
.pename { display: flex; gap: 6px; }
.pename input { flex: 1; min-width: 0; }
#creator.pe input[type='text'] { height: 38px; padding: 0 10px; background: var(--raise); border: 1px solid var(--line); font: inherit; font-size: 14.5px; color: var(--ink); width: 100%; min-width: 0; }
#creator.pe input[type='text']:focus { outline: none; border-color: var(--accent); }
#creator.pe input[type='range'] { width: 100%; accent-color: var(--accent); }
#creator.pe .icon { width: 38px; height: 38px; font-size: 18px; }
.pepeople { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
.pepeople button { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px 2px 5px; background: var(--raise); border: 2px solid var(--line); font-size: 11.5px; font-weight: 600; color: var(--dim); min-width: 0; }
.pepeople button.on { border-color: var(--accent); color: var(--ink); background: var(--accentSoft); box-shadow: 2px 2px 0 0 var(--pxsh); }
.pepeople canvas { width: 52px; height: 72px; }
.pepeople span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pewant p, .pesum p { margin: 0 0 8px; color: var(--dim); font-size: 13px; line-height: 1.5; }
.pewant textarea { display: block; box-sizing: border-box; width: 100%; resize: vertical; min-height: 76px; padding: 9px 10px; background: var(--raise); border: 1px solid var(--line); border-radius: 0; color: var(--ink); font: inherit; font-size: 14.5px; line-height: 1.45; }
.pewant textarea:focus { outline: none; border-color: var(--accent); }
.pewantf { display: flex; justify-content: space-between; gap: 12px; margin-top: 5px; color: var(--faint); font-size: 11.5px; }
.pecount { white-space: nowrap; font-variant-numeric: tabular-nums; }
.pesex { margin-top: 10px; }
#creator.pe .seg.fit { display: flex; }
#creator.pe .seg.fit button { flex: 1; height: 34px; }
.perow { display: flex; flex-wrap: wrap; gap: 6px; }
.pelife { padding: 0 18px 24px; }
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
  .pelook { grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 0 12px 18px; }
  .pefig { position: static; padding-top: 8px; gap: 6px; }
  .pestage { height: 180px; }
  #creator.pe input[type='text'], #creator.pe select, .pewant textarea { font-size: 16px; }
  .pefoot { flex-wrap: wrap; }
  .pefoot .hint { order: -1; flex-basis: 100%; }
  .pefoot .hint:empty { display: none; }
  .pefoot .btn { flex: 1; justify-content: center; }
  .pewho b { font-size: 15px; }
  .pepeople { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pecols2, .pesk { grid-template-columns: minmax(0, 1fr); }
  .pelife { padding: 0 12px 18px; }
  .pemeters { flex-basis: 100%; }
  .pebudget .btn { flex: 1; justify-content: center; }
}
`;
