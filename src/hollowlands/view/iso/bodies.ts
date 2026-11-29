// Painted bodies: a player's colonist is drawn from a colour-key body of their people and sex, repainted
// in the browser with the colours chosen in the editor (the prototype editor's method). The bodies come
// through the art manifest under the key `kb-<people>-<man|woman>`:
//   - animated (kind 'person', art/hollow-lands/src/iso2/keybodies, made from bases b-0..b-11): face/<8 facings>,
//     walk-se/<0..7>, walk-ne/<0..7>, idle/<0..7> (front loop), sit/<0..7> (played once, last held);
//   - static (kind 'base', the prototype's 64 colour-key bases): face/south only, several pictures per key
//     (the body choices); walking is a two-frame hop, the other way is the mirror.
// Animated wins where both exist, so the new bodies drop in by adding their lines to art.json.
// Display only: nothing here touches the sim.

import { RACES } from '../../sim/data/races';
import type { Look, RaceK } from '../../sim/types';
import { EYES, HAIR, SKIN, hairIndex } from '../look';

/** Cloth colours for the top and the legs (look.top, look.legs). The first eight are the outfit colours (look.garb), brighter. */
export const CLOTH = [0x3f6fa8, 0x8c4a54, 0x518960, 0xa8783f, 0x5b4a8c, 0x2f7f86, 0xb0688a, 0x6b7280, 0xf06763, 0xe4c552, 0xebefd0, 0x3a2d33];
export const CLOTH_NAMES = ['blue', 'wine', 'green', 'ochre', 'purple', 'teal', 'rose', 'grey', 'red', 'yellow', 'undyed', 'black'];

/** The manifest key of a people's body (half-elves and half-orcs have static bodies of their own). */
export const bodyKey = (race: RaceK, sex: 0 | 1): string => `kb-${race}-${sex ? 'man' : 'woman'}`;

/** The colours a body is painted in. */
export interface Paint { skin: number; hair: number; top: number; legs: number; eyes: number }

/** A colonist's paint: their people's skin tone, hair (grey late in life), cloth and eyes. */
export function paintOf(race: RaceK, look: Look, years: number): Paint {
  const skins = SKIN[race] ?? SKIN.human;
  return {
    skin: skins[look.skin % skins.length],
    hair: HAIR[hairIndex(race, look, years) % HAIR.length],
    top: CLOTH[(look.top ?? look.garb) % CLOTH.length],
    legs: CLOTH[(look.legs ?? 11) % CLOTH.length],
    eyes: EYES[look.eyes % EYES.length],
  };
}
export const paintSig = (p: Paint): string => `${p.skin.toString(36)}.${p.hair.toString(36)}.${p.top.toString(36)}.${p.legs.toString(36)}.${p.eyes.toString(36)}`;

/** Is this people old enough at these years to be drawn grown (players' colonists are, unless an heir is still young). */
export const grown = (race: RaceK, years: number): boolean => years >= (RACES[race]?.adult ?? 16);

// ---------- the marker areas ----------

type Area = keyof Paint;
/**
 * Which marker area a pixel belongs to, by hue: yellow skin, cyan hair (beards too), magenta top, blue legs.
 * Outline, boots, belts and held things are low in saturation or another hue and stay as drawn. (A marker
 * for the eyes, when the animated bodies carry one, goes here with its hue band.)
 */
const AREAS: [Area, number, number][] = [['skin', 40, 75], ['hair', 160, 200], ['legs', 200, 275], ['top', 275, 345]];

function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx / 255];
}
function areaOf(r: number, g: number, b: number): Area | '' {
  const [h, s, v] = hsv(r, g, b);
  if (s < 0.4 || v < 0.22) return '';
  for (const [a, lo, hi] of AREAS) if (h >= lo && h <= hi) return a;
  return '';
}

/**
 * Repaint a key picture (w x h at sx, sy of src) in the given colours, onto a new canvas of the same size. The
 * brightest tone of each area becomes the chosen colour; darker tones keep the shading, never below half.
 */
export function repaint(src: CanvasImageSource, sx: number, sy: number, w: number, h: number, p: Paint): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, w);
  cv.height = Math.max(1, h);
  const g = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  g.drawImage(src, sx, sy, w, h, 0, 0, w, h);
  const d = g.getImageData(0, 0, cv.width, cv.height);
  const px = d.data;
  const peak: Record<Area, number> = { skin: 0.01, hair: 0.01, top: 0.01, legs: 0.01, eyes: 0.01 };
  const area = new Array<Area | ''>(w * h);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    if (px[i + 3] < 40) { area[j] = ''; continue; }
    const a = areaOf(px[i], px[i + 1], px[i + 2]);
    area[j] = a;
    if (a) peak[a] = Math.max(peak[a], Math.max(px[i], px[i + 1], px[i + 2]) / 255);
  }
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const a = area[j];
    if (!a) continue;
    const f = Math.min(1, Math.max(px[i], px[i + 1], px[i + 2]) / 255 / peak[a]);
    const c = p[a];
    const k = 0.5 + 0.5 * f;
    // shade a touch cooler, as the prototype does
    const sh = f < 0.85;
    px[i] = Math.round(((c >> 16) & 255) * k * (sh ? 0.94 : 1));
    px[i + 1] = Math.round(((c >> 8) & 255) * k * (sh ? 0.96 : 1));
    px[i + 2] = Math.round(Math.min(255, (c & 255) * k * (sh ? 1.06 : 1)));
  }
  g.putImageData(d, 0, 0);
  return cv;
}

// ---------- which pictures ----------

/** A body's pictures, from whatever holds the manifest (the iso view's Art, the creator's sheet reader). */
export interface Body<T> {
  /** walks and facings of its own (else one standing picture: hop to walk, mirror to turn) */
  animated: boolean;
  /** body pictures to choose from for this people and sex */
  count: number;
  /** standing, facing d (static: the one picture) */
  face(d: string): T | undefined;
  /** walk frame n of 8, south-east (se) or north-east; undefined when static */
  walk(se: boolean, n: number): T | undefined;
  /** idle loop frame n of 8, if drawn */
  idle(n: number): T | undefined;
  /** sitting down, frame n of 8 (played once, the last held), if drawn */
  sit(n: number): T | undefined;
}

export type Get<T> = (kind: string, key: string, n: number) => T | undefined;
export type Count = (kind: string, key: string) => number;

/** The body for a people and sex (else the same sex of humans), body picture kb. */
export function bodyOf<T>(get: Get<T>, count: Count, race: RaceK, sex: 0 | 1, kb: number): Body<T> | null {
  for (const r of race === 'human' ? (['human'] as RaceK[]) : [race, 'human' as RaceK]) {
    const k = bodyKey(r, sex);
    const na = count('person', `${k}/face/south`);
    if (na) {
      return {
        animated: true, count: na,
        face: (d) => get('person', `${k}/face/${d}`, kb) ?? get('person', `${k}/face/south`, kb),
        walk: (se, n) => get('person', `${k}/walk-${se ? 'se' : 'ne'}/${n}`, kb),
        idle: (n) => get('person', `${k}/idle/${n}`, kb),
        sit: (n) => get('person', `${k}/sit/${n}`, kb),
      };
    }
    const ns = count('base', `${k}/face/south`);
    if (ns) {
      const pic = (): T | undefined => get('base', `${k}/face/south`, kb);
      return { animated: false, count: ns, face: pic, walk: () => undefined, idle: () => undefined, sit: () => undefined };
    }
  }
  return null;
}

/** Facing on screen from a step (dx, dy in screen terms): south-east, south-west, north-east or north-west. */
export const westward = (d: string): boolean => d === 'south-west' || d === 'north-west' || d === 'west';
