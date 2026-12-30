// A panel whose words are written anew whenever something has changed. Only what differs is touched, so a button stays
// under the mouse, the keys stay where they are, and a list does not jump while numbers in it go up.

/** Makes one piece of the page like another. */
function match(a: Element, b: Element): void {
  for (const { name } of Array.from(a.attributes)) if (!b.hasAttribute(name)) a.removeAttribute(name); for (const { name, value } of Array.from(b.attributes)) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  const x = Array.from(a.childNodes), y = Array.from(b.childNodes); y.forEach((n, i) => { const o = x[i]; if (!o) a.append(n); else if (o.isEqualNode(n)) return; else if (o instanceof Element && n instanceof Element && o.nodeName === n.nodeName && o.getAttribute('data-k') === n.getAttribute('data-k')) match(o, n); else o.replaceWith(n); }); for (const o of x.slice(y.length)) o.remove();
}
export class Panel {
  /** What scrolls. */
  readonly box = document.createElement('div'); private acts: (() => void)[] = []; private html = ''; private try = document.createElement('template'); /** Somebody is pressing on it: it stays as it is until they let go, so that they get what they aimed at. */ private held = false;
  constructor(readonly el: HTMLElement) {
    this.box.className = 'in'; el.append(this.box); el.addEventListener('pointerdown', () => { this.held = true; }); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { if (this.held) setTimeout(() => { this.held = false; }); });
    el.addEventListener('click', (e) => { this.held = false; const b = e.target instanceof Element ? e.target.closest('[data-a]') : null; if (b && b.getAttribute('aria-disabled') !== 'true') this.acts[Number(b.getAttribute('data-a'))]?.(); });
  }
  /** Marks something in the text that can be pressed: `<button${on(() => …)}>`. */
  on = (f: () => void): string => ` data-a="${this.acts.push(f) - 1}"`;
  /** Writes it. Gives whether anything is different now. */
  write(make: () => string): boolean {
    if (this.held) return false; this.acts = []; const html = make(); if (html === this.html) return false; this.html = html; this.try.innerHTML = html.replace(/\bfilled(?=\d)/g, `${this.el.id}-`); /* the same picture on two sheets: each has a clip of its own, or it shows whole while the other sheet is away */ const next = this.box.cloneNode(false) as HTMLElement; next.append(this.try.content); match(this.box, next); return true;
  }
  show(on: boolean): void { if (this.el.hidden === !on) return; this.el.hidden = !on; if (on) this.box.scrollTop = 0; }
  get open(): boolean { return !this.el.hidden; }
}
/** Words that come from a player are never read as part of the page. */
export const safe = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
