// Colours, from the hex codes they are written in to the numbers the light works with.
export type Rgb = [r: number, g: number, b: number];

/** The three bytes of #abc or #aabbcc. */
export const bytes = (c: string): Rgb => { if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]; const v = parseInt(c.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; };
const lift = (c: number): number => (c < 0.04045 ? c * 0.0773993808 : (c * 0.9478672986 + 0.0521327014) ** 2.4);
/** As amounts of light, 0 to 1. */
export const linear = (c: string): Rgb => bytes(c).map((v) => lift(v / 255)) as Rgb;
/** The same, written out for a shader. */
export const vec = (c: string): string => `vec3(${linear(c).map((v) => v.toFixed(4)).join(',')})`;
