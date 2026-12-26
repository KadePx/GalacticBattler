// Every tree of a land.
import { chamfer } from '../grid';
import { fieldAt, H, hypot, lerp, rng, sheetOf, ss, W } from '../paper';
import type { Grove, TreeKind, Woods } from '../types';
import { clim, land, wet } from './ground';
import { track } from './rails';
import { ways } from './roads';
import { B2, busy, cell, gapTo, noise, pickOf, PLANTED, sheet, when } from './stand';

/** What grows, by climate: how likely, which kinds, which colours. */
const WOOD: Record<number, [chance: number, kinds: Partial<Record<TreeKind, number>>, colours: string[]] | undefined> = {
  2: [0.05, { bush: 1 }, ['#a7b07f', '#94a87c']], 3: [0.86, { fir: 1 }, ['#2d7263', '#3b856c', '#33796f', '#4b9274']], 4: [0.05, { bush: 0.7, fir: 0.3 }, ['#8fa06a', '#7d9a6c']], 5: [0.66, { leaf: 0.86, fir: 0.14 }, ['#62a05c', '#78b05e', '#54935c', '#8fbb66', '#62a05c', '#efb85c', '#e8a05a', '#f2cf72']], 6: [0.84, { fir: 0.6, leaf: 0.4 }, ['#357f69', '#42906b', '#51a06f', '#2f7667']],
  7: [0.05, { leaf: 0.55, bush: 0.45 }, ['#7ba84c', '#6a9f4d', '#8fb653']], 8: [0.05, { bush: 1 }, ['#a9ad57', '#94a355']], 9: [0.025, { bush: 1 }, ['#a59a6e', '#8f9470']], 10: [0.13, { bush: 0.85, flat: 0.15 }, ['#8a9a4c', '#a59a4a', '#72904f']], 11: [0.5, { leaf: 0.68, bush: 0.27, palm: 0.05 }, ['#74aa54', '#629e56', '#8cb95a', '#9fc365', '#efbf5a']],
  12: [0.085, { flat: 0.6, bush: 0.4 }, ['#8a9b3f', '#a3a23f', '#6f8f44']], 13: [0.004, { palm: 1 }, ['#5f9c57']], 14: [0.74, { leaf: 0.84, palm: 0.16 }, ['#46996a', '#56a868', '#3b8c66', '#6fb567', '#e88a68']], 15: [0.94, { leaf: 0.84, palm: 0.16 }, ['#22806a', '#2c8f6d', '#389d70', '#1f7466', '#4faa70']], 16: [0.42, { reed: 0.75, bush: 0.25 }, ['#7fb07a', '#9dbd74', '#5f9f84']],
};
const autumn = rng(52), WARM: Record<number, number | undefined> = { 5: 0.012, 7: 0.1, 8: 0.07, 11: 0.03 }; // how many trees have turned, by climate
/** Every tree, kind by kind. */
export function woods(): Woods {
  const built = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (busy[y * B2 * W * B2 + x * B2] < 9) built[y * W + x] = 1; const far = chamfer(built, W, H), R: Record<TreeKind, number> = { leaf: 0.74, fir: 0.62, palm: 0.7, flat: 0.86, bush: 0.42, reed: 0.3 };
  const near = new Map<number, number[]>(), key = (x: number, y: number) => Math.floor(y / 2) * W + Math.floor(x / 2); for (const p of ways) p.forEach((q, i) => { if (p.gone[i] < 9) return; const k = key(q[0], q[1]), l = near.get(k); if (l) l.push(q[0], q[1], p.late); else near.set(k, [q[0], q[1], p.late]); });
  /** From when a road runs within d of a point. */
  const road = (x: number, y: number, d: number) => { let t = 9; for (const b of [-2, 0, 2]) for (const a of [-2, 0, 2]) { const l = near.get(key(x + a, y + b)) ?? []; for (let i = 0; i < l.length; i += 3) if (l[i + 2] < t && hypot(l[i] - x, l[i + 1] - y) < d) t = l[i + 2]; } return t; };
  const r = rng(5), all = new Map<TreeKind, number[][]>(), colours: string[] = [], add = (k: TreeKind, x: number, y: number, s: number, c: string, from: number, gone: number) => { let n = colours.indexOf(c); if (n < 0) n = colours.push(c) - 1; if (!all.has(k)) all.set(k, []); all.get(k)!.push([x, y, s, n, from, gone]); };
  for (let gy = 0.6; gy < H - 1; gy += 1.03) for (let gx = 0.6; gx < W - 1; gx += 1.03) {
    const x = gx + (r() - 0.5) * 0.9, y = gy + (r() - 0.5) * 0.9, w = WOOD[cell(clim, x, y)]; if (!w || cell(land.hM, x, y) < 0) continue; const open = noise(x * 0.055, y * 0.055) * 0.65 + noise(x * 0.17 + 9, y * 0.17) * 0.35, p = w[0] > 0.3 ? w[0] * ss(0.33, 0.45, open) : w[0] * 2.6 * ss(0.42, 0.75, open); if (r() > p) continue;
    const t = Math.min(when(x, y), when(x + 0.55, y), when(x - 0.55, y), when(x, y + 0.55), when(x, y - 0.55)); if (t <= 0 || wet(x, y) < 0.42) continue; const f = fieldAt(x, y); if (f < 0.3) continue; const S = sheetOf(f); if (sheet(x, y + 0.5) !== S || sheet(x + 0.4, y) !== S || sheet(x - 0.4, y) !== S || sheet(x, y - 0.3) !== S) continue;
    let q = r(), k: TreeKind = 'leaf'; for (const [a, b] of Object.entries(w[1]) as [TreeKind, number][]) { k = a; if ((q -= b) < 0) break; } const C = w[2], rare = C.length > 5 ? 0.26 : C.length === 5 ? 0.25 : 1, grove = noise(x * 0.12 + 40, y * 0.12 + 7), c = C[Math.min(C.length - 1, Math.floor((r() < 0.62 ? grove : r()) * C.length * (r() < rare && grove > 0.55 ? 1 : C.length > 4 ? 0.62 : 1)))], warm = autumn() < (WARM[cell(clim, x, y)] ?? 0) ? pickOf(autumn, ['#efb85c', '#e8a05a', '#f2cf72', '#ef9f92']) : c; const s = ((k === 'bush' ? 0.72 : k === 'reed' ? 0.9 : 0.74) + r() * 0.44) * lerp(0.62, 1, ss(0.5, 5, far[Math.round(y) * W + Math.round(x)])); if (gapTo(x, y) < R[k] * s * 0.85) continue; const gone = Math.min(t, road(x, y, 0.16 + R[k] * s * 0.5)); if (gone > 0) add(k, x, y, s, k === 'leaf' || k === 'bush' ? warm : c, 0, gone);
  }
  for (const t of PLANTED) { if (fieldAt(t.x, t.y) < 0.3 || wet(t.x, t.y) < 0.3 || track(t.x, t.y) < 0.3 + R[t.k] * t.s || gapTo(t.x, t.y, t.from, t.gone ?? 9) < R[t.k] * t.s * (t.tight ? 0.55 : 0.8) || (!t.tight && when(t.x, t.y) === 0) || road(t.x, t.y, 0.16 + R[t.k] * t.s * 0.5) <= t.from) continue; const w = WOOD[t.b] ?? WOOD[5]!; add(t.k, t.x, t.y, t.s, t.c ?? w[2][Math.floor(r() * Math.min(5, w[2].length))], t.from, t.gone ?? 9); }
  const col = (L: number[][], i: number) => Float32Array.from(L, (t) => t[i]);
  return { colours, groves: [...all].map(([kind, L]): Grove => ({ kind, x: col(L, 0), y: col(L, 1), s: col(L, 2), c: Uint8Array.from(L, (t) => t[3]), from: col(L, 4), gone: col(L, 5) })) };
}
