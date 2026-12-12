// Who you are on the daily leaderboards, and the board as it shows in the result card.
// One id and name for every daily game; a Moto Rally (once Moto Maze) rider's id and name carry over.
import { iconize } from './icons';

const KEY = 'daily:me';
const ID_RE = /^[a-z0-9]{8,40}$/;

export interface Me { id: string; name: string }

export function me(): Me {
  let m: Partial<Me> = {};
  try { m = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* private mode */ }
  if (typeof m.id !== 'string' || !ID_RE.test(m.id)) {
    let moto: Partial<Me> = {};
    try { moto = JSON.parse(localStorage.getItem('motomaze.v1') ?? '{}') ?? {}; } catch { /* none */ }
    m = {
      id: typeof moto.id === 'string' && ID_RE.test(moto.id)
        ? moto.id
        : Array.from({ length: 16 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join(''),
      name: typeof moto.name === 'string' ? moto.name : '',
    };
    try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* ignore */ }
  }
  return { id: m.id!, name: cleanName(m.name ?? '') ?? '' };
}

export function setName(name: string) {
  const m = me();
  m.name = name;
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* ignore */ }
}

/** Same rule as the server: 3-14 letters, digits and spaces, upper-case. */
export function cleanName(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  return s.length >= 3 && s.length <= 14 ? s : null;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface BoardRow { rank: number; name: string; score: string; me?: boolean }

/** A compact leaderboard table. `extra` is your own row when you're below the top rows. */
export function boardHtml(title: string, rows: BoardRow[], extra?: BoardRow | null): string {
  return iconize(boardHtml0(title, rows, extra));
}
function boardHtml0(title: string, rows: BoardRow[], extra?: BoardRow | null): string {
  const row = (r: BoardRow) => `<tr class="${r.me ? 'me' : ''}"><td>${r.rank}</td><td>${esc(r.name)}</td><td>${esc(r.score)}</td></tr>`;
  const mineShown = rows.some((r) => r.me);
  return `<div class="dboard"><div class="dboard-h">${esc(title)}</div><table>${rows.map(row).join('')}${
    extra && !mineShown ? `<tr class="gap"><td colspan="3">…</td></tr>${row({ ...extra, me: true })}` : ''
  }</table></div>`;
}

/** The "pick a name" form for a result card; calls back with a clean name. */
export function nameFormHtml(): string {
  return `<form class="dname"><input name="n" maxlength="14" placeholder="Your name" autocomplete="nickname" aria-label="Your name for the leaderboard" />
    <button>Post score</button></form><div class="dname-err"></div>`;
}

export function wireNameForm(root: HTMLElement, onName: (name: string) => void) {
  const form = root.querySelector<HTMLFormElement>('.dname');
  if (!form) return;
  const input = form.querySelector('input')!;
  input.value = me().name;
  form.onsubmit = (e) => {
    e.preventDefault();
    const n = cleanName(input.value);
    if (!n) { root.querySelector('.dname-err')!.textContent = '3 to 14 letters or numbers'; return; }
    setName(n);
    onName(n);
  };
}

/** A small bar chart of how everyone did, with your bar lit. `counts` left to right; `left`/`right` label the ends. */
export function histHtml(title: string, counts: number[], mine: number | null, left: string, right: string, note = '', classes: string[] = []): string {
  return iconize(histHtml0(title, counts, mine, left, right, note, classes));
}
function histHtml0(title: string, counts: number[], mine: number | null, left: string, right: string, note = '', classes: string[] = []): string {
  const max = Math.max(1, ...counts);
  const bars = counts.map((n, i) => `<div class="${classes[i] ?? ''} ${i === mine ? 'me' : ''}" style="height:${Math.round((n / max) * 100)}%" title="${n}"></div>`).join('');
  return `<div class="dhist"><div class="dboard-h">${esc(title)}</div><div class="dhist-bars">${bars}</div>
    <div class="dhist-axis"><span>${esc(left)}</span><span>${esc(right)}</span></div>${note ? `<div class="dhist-note">${esc(note)}</div>` : ''}</div>`;
}

/** "Better than 73% of 412 players": the share of other players you beat (ties count half). */
export function beatPct(below: number, tied: number, total: number): number | null {
  const others = total - 1;
  return others > 0 ? Math.round(((below + (tied - 1) / 2) / others) * 100) : null;
}
