// The player's two private lines to the makers of the game (server side: server/asks.ts):
//   "Describe how they look" on your own colonist's card: a short description, read by a person,
//     maybe drawn as that colonist's own sprite in a later art run
//   "Make a wish" from the buttons by the map: wishes, bugs and praise, with any reply shown back
// Nothing written here is ever shown to another player. Live world only.

import { myId } from '../net';
import { esc } from './words';

export const LOOK_MIN = 10;
export const LOOK_MAX = 240;
export const WISH_MIN = 10;
export const WISH_MAX = 600;

export interface Look { id: number; pawn: number; prompt: string; status: string; note: string | null; created: number; decided: number | null }
/** What the card knows of my look prompt: the latest (or null), how many more I may send today. */
export interface LookInfo { look: Look | null; left: number; max: number; pawn: number; /** written in the creator, not sent yet */ draft?: string }
export interface Wish { id: number; kind: string; text: string; status: string; reply: string | null; created: number; decided: number | null }
export interface WishInfo { wishes: Wish[]; left: number; max: number }

/** Runs the are-you-a-person check when the server asks for one; resolves with the token (or undefined when none is needed). */
export type Human = () => Promise<string | undefined>;

async function call<T>(url: string, body?: unknown): Promise<{ ok: true; v: T } | { ok: false; error: string }> {
  try {
    // the private id goes in the body or a header, never in the address
    const r = await fetch(url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store', headers: { 'x-hl-id': myId() } });
    const out = (await r.json()) as T & { error?: string };
    if (!r.ok || out.error) return { ok: false, error: out.error ?? 'That did not work. Try again in a moment.' };
    return { ok: true, v: out };
  } catch {
    return { ok: false, error: 'Could not reach the world. Try again in a moment.' };
  }
}

export const fetchLook = (colony: string) => call<LookInfo>(`/api/hl/c/${colony}/look`);
/** Send a description of how my colonist should look. */
export const sendLook = (colony: string, text: string, human: Human) => human().then((token) => call<LookInfo>(`/api/hl/c/${colony}/look`, { f: myId(), text, token }));
export const fetchWishes = () => call<WishInfo>('/api/hl/wish');

/** Is one of these dialogs open (the game's own shortcuts wait while it is)? */
export const askOpen = (): boolean => !!document.querySelector('.hlask-ov');

// ---------- On the card ----------

const STATUS: Record<string, [string, string]> = {
  pending: ['Waiting for the next art run', 'dim'],
  approved: ['Approved', 'good'],
  generated: ['Approved and drawn, going in soon', 'good'],
  live: ['Their own look is live', 'good'],
  rejected: ['Not used', 'bad'],
};

/** The status of a look prompt as the player reads it ("not used: <reason>" when rejected). */
export function lookStatus(l: Look): string {
  const s = STATUS[l.status]?.[0] ?? l.status;
  return l.status === 'rejected' ? `${s}: ${l.note ?? 'no reason given'}` : s;
}

/** The "their look" block on my own colonist's card. `info` undefined: not loaded (or local play), so nothing is shown. */
export function lookBlock(first: string, pawn: number, info: LookInfo | null | undefined): string {
  if (!info) return '';
  const l = info.look && info.look.pawn === pawn ? info.look : null;
  let h = '<h3>Their look <span class="legend">read by a person, maybe drawn for everyone</span></h3><div class="lookbox">';
  if (l) {
    const [label, tone] = STATUS[l.status] ?? [l.status, 'dim'];
    h += `<div class="lookst ${tone}"><b>${esc(label)}${l.status === 'rejected' ? ':' : ''}</b>${l.status === 'rejected' ? ' ' + esc(l.note ?? 'no reason given') : ''}</div><div class="lookq">“${esc(l.prompt)}”</div>`;
  } else if (info.draft) h += `<div class="lookst"><b>Not sent yet</b></div><div class="lookq">“${esc(info.draft)}”</div>`;
  else h += `<div class="hint" style="margin:0">Tell us how ${esc(first)} looks: hair, clothes, scars, colours, what they carry. A person reads it and may draw them their own sprite in a later art run.</div>`;
  const can = !l || l.status === 'pending' || l.status === 'rejected';
  if (can) h += `<div class="nudges"><button class="btn sm${l ? '' : ' go'}" data-act="look">${l ? 'Change the description' : info.draft ? 'Send the description' : 'Describe how they look'}</button></div>`;
  return h + '</div>';
}

// ---------- Dialogs ----------

let styled = false;
function style(): void {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = `
    .lookbox { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; padding: 10px 12px; border-radius: 12px; background: var(--raise); border: 1px solid var(--line); }
    .lookbox .nudges { margin: 2px 0 0; }
    .lookst { font-size: 13px; color: var(--dim); overflow-wrap: anywhere; } .lookst b { font-weight: 600; color: var(--ink); }
    .lookst.good b { color: var(--good); } .lookst.bad b { color: var(--bad); }
    .lookq { color: var(--dim); font-style: italic; font-size: 13px; overflow-wrap: anywhere; }
    .ask { width: min(560px, 100%); }
    .ask textarea { box-sizing: border-box; width: 100%; min-height: 104px; resize: vertical; padding: 10px 12px; border-radius: 10px; background: var(--raise); border: 1px solid var(--line); color: var(--ink); font: inherit; font-size: 14.5px; line-height: 1.45; }
    .ask textarea:focus { outline: none; border-color: var(--accent); background: var(--raise2); }
    .ask .rules { margin: 4px 0 12px; padding-left: 18px; color: var(--dim); font-size: 12.5px; line-height: 1.5; }
    .ask .rules li + li { margin-top: 2px; }
    .ask .arow { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 8px; flex-wrap: wrap; }
    .ask .arow .hint { margin: 0; }
    .ask .aerr { color: var(--bad); font-size: 13px; margin-top: 6px; }
    .ask .aok { color: var(--good); font-size: 13px; margin-top: 6px; }
    .ask .seg { display: inline-flex; margin-bottom: 8px; }
    .ask .past { display: grid; gap: 6px; margin-top: 6px; }
    .ask .pw { padding: 8px 12px; border-radius: 10px; background: var(--raise); border: 1px solid var(--line); font-size: 13px; }
    .ask .pw .ph { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; color: var(--faint); font-size: 11.5px; }
    .ask .pw .pt { color: var(--dim); margin-top: 3px; overflow-wrap: anywhere; white-space: pre-wrap; }
    .ask .pw .pr { margin-top: 6px; padding: 6px 10px; border-left: 2px solid var(--accent); background: var(--accentSoft); border-radius: 0 8px 8px 0; color: var(--ink); overflow-wrap: anywhere; }
    .ask .pw .pr small { display: block; color: var(--accent2); font-size: 11px; font-weight: 600; }
    .hlask-ov { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; background: rgba(5, 7, 12, 0.6); padding: 12px; }
    /* bottom left of the map, beside the side panel: an open card on the right never covers it */
    #wishbtn { position: fixed; bottom: 12px; left: 372px; z-index: 2; height: 36px; padding: 0 14px; border-radius: 10px; font-weight: 600; font-size: 13px; background: var(--surface); color: var(--ink); border: 1px solid var(--line); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); box-shadow: var(--shadow); }
    #wishbtn:hover { border-color: var(--line2); }
    #wishbtn .s { display: none; }
    @media (max-width: 760px) {
      #wishbtn { top: auto; right: auto; left: 8px; bottom: calc(64px + env(safe-area-inset-bottom, 0px)); height: 42px; }
      #wishbtn .l { display: none; } #wishbtn .s { display: inline; }
      .ask textarea { font-size: 16px; }
      .ask .whead { flex-wrap: wrap; }
    }
  `;
  document.head.appendChild(s);
}

/** A modal box over the map; returns its body element and a close function. */
function modal(title: string, sub: string): { box: HTMLElement; close: () => void } {
  style();
  const el = document.createElement('div');
  el.className = 'hlask-ov';
  const before = document.activeElement as HTMLElement | null;
  el.innerHTML = `<div class="wbox panel ask" role="dialog" aria-label="${esc(title)}"><div class="whead"><b>${esc(title)}</b><span>${esc(sub)}</span><button class="icon" data-x title="Close" aria-label="Close">&times;</button></div><div class="abody"></div></div>`;
  const close = (): void => {
    el.remove();
    window.removeEventListener('keydown', key, true);
    if (before && document.contains(before)) before.focus();
  };
  const key = (e: KeyboardEvent): void => {
    // (the person check showing over it has the keys)
    if (document.querySelector('.humanck')) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    // keep Tab inside the dialog (unless the person check is showing over it)
    const act = document.activeElement as HTMLElement | null;
    if (act && !el.contains(act) && act !== document.body) return;
    const list = Array.from(el.querySelectorAll<HTMLElement>('button, textarea, input, select, a[href]')).filter((x) => !(x as HTMLButtonElement).disabled);
    if (!list.length) return;
    const i = act ? list.indexOf(act) : -1;
    const next = e.shiftKey ? (i <= 0 ? list[list.length - 1] : list[i - 1]) : (i < 0 || i === list.length - 1 ? list[0] : list[i + 1]);
    e.preventDefault();
    next.focus();
  };
  el.addEventListener('click', (e) => { if (e.target === el || (e.target as HTMLElement).closest('[data-x]')) close(); });
  window.addEventListener('keydown', key, true);
  document.body.appendChild(el);
  return { box: el.querySelector('.abody') as HTMLElement, close };
}

/** Count characters as the player types, and say whether the text is long enough yet. */
function counter(ta: HTMLTextAreaElement, out: HTMLElement, min: number, max: number, btn: HTMLButtonElement, extra = (): boolean => true): void {
  const upd = (): void => {
    const n = ta.value.trim().replace(/\s+/g, ' ').length;
    out.textContent = n < min ? `${n} of ${max} · at least ${min}` : `${n} of ${max}`;
    btn.disabled = n < min || n > max || !extra();
  };
  ta.addEventListener('input', upd);
  upd();
}

export interface LookDialog { colony: string; first: string; who: string; info: LookInfo | null; human: Human; /** written in the creator but not sent yet */ draft?: string; done: (info: LookInfo) => void }

/** "Describe how they look": the rules, the box, and what became of the last one. */
export function openLookDialog(o: LookDialog): void {
  const { box, close } = modal(`How does ${o.first} look?`, o.who);
  const l = o.info?.look && o.info.look.pawn === o.info.pawn ? o.info.look : null;
  const left = o.info?.left ?? 3;
  box.innerHTML = `
    <ul class="rules">
      <li>Describe hair, clothes, colours, scars, what they carry. Their people, sex and age come from ${esc(o.first)}, so no description turns a dwarf into a dragon.</li>
      <li>A person reads every description before anything is drawn. It may take days.</li>
      <li>Nothing sexual or hateful, and no known characters or real people.</li>
      <li>One custom look per colonist. It is lost when they die; heirs keep ordinary looks.</li>
      <li>Your words stay private. Once drawn, the look itself is seen by everyone.</li>
    </ul>
    ${l ? `<div class="hint" style="margin:0 0 8px">${l.status === 'rejected' ? `The last one was not used: ${esc((l.note ?? 'no reason given').replace(/[.!]$/, ''))}.` : 'One is waiting for review: a new description replaces it.'}</div>` : ''}
    <textarea maxlength="${LOOK_MAX}" placeholder="e.g. Wild red hair in two braids, a soot-stained leather apron, a burn scar on one cheek, always has a pipe."></textarea>
    <div class="arow"><span class="hint cnt"></span><span class="hint">${left} of ${o.info?.max ?? 3} left today</span><button class="btn sm go send">Send for review</button></div>
    <div class="msg"></div>`;
  const ta = box.querySelector('textarea') as HTMLTextAreaElement;
  const btn = box.querySelector('.send') as HTMLButtonElement;
  const msg = box.querySelector('.msg') as HTMLElement;
  if (o.draft) ta.value = o.draft;
  else if (l && l.status === 'pending') ta.value = l.prompt;
  counter(ta, box.querySelector('.cnt') as HTMLElement, LOOK_MIN, LOOK_MAX, btn, () => left > 0);
  ta.focus();
  btn.addEventListener('click', () => {
    btn.disabled = true;
    msg.innerHTML = '';
    void sendLook(o.colony, ta.value, o.human).then((r) => {
      if (!r.ok) { msg.innerHTML = `<div class="aerr">${esc(r.error)}</div>`; btn.disabled = false; return; }
      o.done(r.v);
      close();
    });
  });
}

const KINDS: [string, string, string][] = [['wish', 'A wish', 'Something you would like the game to have or do.'], ['bug', 'A bug', 'Something that looks broken or wrong. Say what you saw and where.'], ['praise', 'Praise', 'Something you enjoy. It helps to know what to keep.']];
const WSTATUS: Record<string, [string, string]> = { new: ['Not read yet', 'dim'], read: ['Read', 'dim'], planned: ['Planned', 'good'], done: ['Done', 'good'], declined: ['Not planned', 'bad'] };

/** "Make a wish": kind and text, and the list of my own past wishes with any reply. */
export function openWishDialog(o: { colony: string; human: Human }): void {
  const { box } = modal('Make a wish', 'Only you and the makers of the game read these');
  let kind = 'wish';
  let info: WishInfo | null = null;
  box.innerHTML = `
    <div class="seg" role="group" aria-label="What kind">${KINDS.map(([k, n]) => `<button data-ask="${k}">${n}</button>`).join('')}</div>
    <div class="hint kh" style="margin:0 0 8px"></div>
    <textarea maxlength="${WISH_MAX}"></textarea>
    <div class="arow"><span class="hint cnt"></span><span class="hint lft"></span><button class="btn sm go send">Send</button></div>
    <div class="msg"></div>
    <h3 class="wsec" style="margin-top:16px">Your wishes</h3><div class="past"><div class="hint">Loading…</div></div>`;
  const ta = box.querySelector('textarea') as HTMLTextAreaElement;
  const btn = box.querySelector('.send') as HTMLButtonElement;
  const msg = box.querySelector('.msg') as HTMLElement;
  const past = box.querySelector('.past') as HTMLElement;
  const setKind = (k: string): void => {
    kind = k;
    box.querySelectorAll<HTMLElement>('[data-ask]').forEach((b) => b.classList.toggle('on', b.dataset.ask === k));
    const d = KINDS.find((x) => x[0] === k)!;
    (box.querySelector('.kh') as HTMLElement).textContent = d[2];
    ta.placeholder = k === 'bug' ? 'e.g. My colonist walked through the town wall near the east gate.' : k === 'praise' ? 'e.g. I love watching the weddings.' : 'e.g. I wish my colonist could keep a garden of their own.';
  };
  const draw = (): void => {
    (box.querySelector('.lft') as HTMLElement).textContent = info ? `${info.left} of ${info.max} left today` : '';
    if (!info) return;
    past.innerHTML = info.wishes.length
      ? info.wishes.map((w) => {
        const st = WSTATUS[w.status] ?? [w.status, 'dim'];
        return `<div class="pw"><div class="ph"><span class="tie">${esc(KINDS.find((k) => k[0] === w.kind)?.[1] ?? w.kind)}</span><span>${esc(new Date(w.created).toLocaleDateString())}</span><span class="tie ${st[1]}">${esc(st[0])}</span></div><div class="pt">${esc(w.text)}</div>${w.reply ? `<div class="pr"><small>Reply</small>${esc(w.reply)}</div>` : ''}</div>`;
      }).join('')
      : '<div class="hint">Nothing yet. Your wishes and any replies show here.</div>';
  };
  box.querySelector('.seg')?.addEventListener('click', (e) => { const k = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]')?.dataset.ask; if (k) setKind(k); });
  setKind('wish');
  counter(ta, box.querySelector('.cnt') as HTMLElement, WISH_MIN, WISH_MAX, btn, () => !info || info.left > 0);
  void fetchWishes().then((r) => {
    if (r.ok) { info = r.v; draw(); ta.dispatchEvent(new Event('input')); } else past.innerHTML = `<div class="hint">${esc(r.error)}</div>`;
  });
  ta.focus();
  btn.addEventListener('click', () => {
    btn.disabled = true;
    msg.innerHTML = '';
    void o.human().then((token) => call<WishInfo>('/api/hl/wish', { f: myId(), kind, text: ta.value, colony: o.colony, token })).then((r) => {
      if (!r.ok) { msg.innerHTML = `<div class="aerr">${esc(r.error)}</div>`; btn.disabled = false; return; }
      info = r.v;
      ta.value = '';
      msg.innerHTML = '<div class="aok">Thank you! It is on its way to the makers of the game.</div>';
      draw();
      ta.dispatchEvent(new Event('input'));
    });
  });
}

/** The "Make a wish" button beside the World button. */
export function wishButton(onClick: () => void): HTMLButtonElement {
  style();
  const b = document.createElement('button');
  b.id = 'wishbtn';
  b.innerHTML = '<span class="l">Make a wish</span><span class="s">Wish</span>';
  b.title = 'Tell the makers of the game what you wish for, a bug, or praise';
  b.addEventListener('click', onClick);
  document.body.appendChild(b);
  return b;
}
