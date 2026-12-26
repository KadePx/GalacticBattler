// The few things from Node the tools in this folder use, typed by hand: the site itself never runs in Node,
// so Node's types are not installed.
type Bytes = Uint8Array<ArrayBuffer>;
interface Child { on(event: 'close', done: (code: number | null) => void): void }
declare const process: { argv: string[]; execPath: string; exitCode?: number; getBuiltinModule(id: string): unknown };
export const node = process;
export const fs = process.getBuiltinModule('node:fs') as { readFileSync(path: string): Bytes; writeFileSync(path: string, data: Uint8Array | string): void; mkdirSync(path: string, o: { recursive: true }): void; readdirSync(path: string): string[]; existsSync(path: string): boolean };
export const zlib = process.getBuiltinModule('node:zlib') as { deflateSync(b: Uint8Array, o: { level: number }): Bytes; inflateSync(b: Uint8Array): Bytes };
const { spawn } = process.getBuiltinModule('node:child_process') as { spawn(cmd: string, args: string[], o: { stdio: 'inherit' }): Child };
const { createHash } = process.getBuiltinModule('node:crypto') as { createHash(kind: string): { update(b: Uint8Array): { digest(as: 'hex'): string } } };
/** A short fingerprint of some bytes. */
export const print = (b: ArrayBufferView): string => createHash('sha256').update(new Uint8Array(b.buffer, b.byteOffset, b.byteLength)).digest('hex').slice(0, 16);
/** Runs this same tool once for every piece of work, a few at a time. Returns whether all of them went well. */
export async function each(work: string[][], atOnce = 6): Promise<boolean> {
  const left = [...work]; let good = true; const next = async (): Promise<void> => { const a = left.shift(); if (!a) return; const code = await new Promise<number | null>((done) => { spawn(process.execPath, [process.argv[1], ...a], { stdio: 'inherit' }).on('close', done); }); if (code) good = false; return next(); };
  await Promise.all(Array.from({ length: atOnce }, next)); return good;
}
