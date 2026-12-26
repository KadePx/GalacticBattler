// The ground a building covers.
/** Ground plans: width, depth, and how far the middle lies from the model's origin. */
export const PLAN: Record<string, [w: number, d: number, ox: number, oz: number]> = { cottage: [0.72, 0.56, 0, 0], ell: [0.8, 0.72, 0, 0.06], town: [0.7, 0.6, 0, 0], gable: [0.51, 0.69, 0, 0], row: [1.56, 0.58, 0, 0], flatroof: [0.64, 0.7, 0, 0.08], veranda: [0.88, 0.78, 0, 0], church: [1.42, 0.6, 0.16, 0], hall: [1.44, 0.93, 0, 0.035], works: [2.4, 1.16, 0.25, 0], station: [2.9, 1.32, 0, -0.02], barn: [1.06, 0.56, 0.12, 0], mill: [1.6, 0.7, 0, 0], light: [0.76, 0.42, 0.17, 0], pit: [1.55, 1.34, -0.33, -0.27], heap: [1.9, 1.7, 0.1, 0.05], stall: [0.36, 0.3, 0, 0], well: [0.4, 0.4, 0, 0] };
/** The ground a building covers, turned. */
export interface Foot { x: number; y: number; c: number; n: number; w: number; d: number }
export const footprint = (m: string, x: number, y: number, th: number, s: number): Foot => { const [w, d, ox, oz] = PLAN[m], c = Math.cos(th), n = Math.sin(th); return { x: x + (c * ox + n * oz) * s, y: y + (c * oz - n * ox) * s, c, n, w: (w * s) / 2, d: (d * s) / 2 }; };
/** Whether two of them lie over each other. */
export const touch = (A: Foot, B: Foot): boolean => { const dx = B.x - A.x, dy = B.y - A.y; for (const [P, Q] of [[A, B], [B, A]]) for (const [ux, uy, h] of [[P.c, -P.n, P.w], [P.n, P.c, P.d]]) if (Math.abs(dx * ux + dy * uy) > h - 0.05 + Q.w * Math.abs(ux * Q.c - uy * Q.n) + Q.d * Math.abs(ux * Q.n + uy * Q.c)) return false; return true; };
