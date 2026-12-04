// Pixel portraits: the head and shoulders of the very figure that walks the map, at a whole-number zoom.
// Used by every card and list in the pixel view (the classic view keeps the vector busts).

import { STAGE, stage } from '../../sim/pawn';
import type { Colony, Dead, Pawn, Visitor } from '../../sim/types';
import { stageOfAge, yearsAt } from '../look';
import { loadSheet, sprOf, type Sheet } from './creatorIso';
import { customLook, figureFor } from './figs';

let sheet: Sheet | null = null;
const urls = new Map<string, string>();

/** Load the art; `ready` runs once portraits can be drawn. */
export function loadFaces(ready: () => void): void {
  void loadSheet().then((s) => { sheet = s; ready(); }).catch(() => {});
}

/** The portrait picture of a figure, `n` art pixels square ('' if it cannot be drawn). */
function bust(sh: Sheet, fig: string, n: number): string {
  const key = `${fig}:${n}`;
  const hit = urls.get(key);
  if (hit !== undefined) return hit;
  const e = sprOf(sh, 'person', `${fig}/face/south`);
  let url = '';
  if (e) {
    const cv = document.createElement('canvas');
    cv.width = e.w;
    cv.height = e.h;
    const g = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    g.drawImage(sh.imgs[e.s], e.x, e.y, e.w, e.h, 0, 0, e.w, e.h);
    const px = g.getImageData(0, 0, e.w, e.h).data;
    // the top of the head: the first row with ink over the feet (a spear or a tool at the side does not count)
    let top = 0;
    for (; top < e.h - 1; top++) {
      let ink = 0;
      for (let x = Math.max(0, e.ax - 4); x <= Math.min(e.w - 1, e.ax + 3); x++) if (px[(top * e.w + x) * 4 + 3] > 40) ink++;
      if (ink >= 2) break;
    }
    const out = document.createElement('canvas');
    out.width = out.height = n;
    const o = out.getContext('2d') as CanvasRenderingContext2D;
    o.fillStyle = '#2c3a3a';
    o.fillRect(0, 0, n, n);
    o.drawImage(cv, (n >> 1) - e.ax, 2 - top);
    url = out.toDataURL();
  }
  urls.set(key, url);
  return url;
}

const has = (sh: Sheet) => (f: string): boolean => !!sprOf(sh, 'person', `${f}/face/south`);

/** A figure's portrait in a box `size` px square. */
function boxed(sh: Sheet, fig: string, size: number): string | null {
  if (!fig) return null;
  const z = Math.max(2, Math.floor(size / 18));
  const n = Math.floor(size / z);
  const url = bust(sh, fig, n);
  return url ? `<span class="pt px" style="width:${size}px;height:${size}px"><img src="${url}" width="${n * z}" height="${n * z}" alt="" /></span>` : null;
}

/** The trade whose figure stands for a guest, by what they are here as (others: plain clothes). */
const GUEST_PROF: Record<string, string> = { merchant: 'quartermaster', minstrel: 'bard', hunter: 'hunter', guard: 'guard', escort: 'guard', knight: 'guard', pilgrim: 'priest', carter: 'farmer' };

/** A pixel portrait as HTML (a baby shows as a small child), or null until the art is in. */
export function pixelFace(c: Colony, p: Pawn | Dead | Visitor, size: number): string | null {
  const sh = sheet;
  if (!sh) return null;
  if ('arr' in p) return boxed(sh, figureFor(has(sh), { race: p.race, sex: p.sex, stage: Math.max(STAGE.CHILD, stageOfAge(p.race, yearsAt(p.born, c.tick))), prof: GUEST_PROF[p.k] }), size);
  const dead = 'died' in p;
  const st = Math.max(STAGE.CHILD, dead ? stageOfAge(p.race, yearsAt(p.born, p.died)) : stage(c, p));
  return boxed(sh, figureFor(has(sh), { race: p.race, sex: p.sex, stage: st, prof: p.prof, ruler: !dead && c.gov?.ruler === p.id, player: !!p.owner, custom: customLook(c.id, p.id) }), size);
}
