// A small PNG reader and writer for the art pipeline (Node only, no dependencies).
// Reads 8-bit, non-interlaced greyscale, RGB, palette, grey+alpha and RGBA files; always writes RGBA.

import { deflateSync, inflateSync } from 'node:zlib';

export interface Img { w: number; h: number; d: Uint8Array }

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC[n] = c;
}
function crc32(b: Uint8Array): number {
  let c = -1;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

export function blank(w: number, h: number): Img {
  return { w, h, d: new Uint8Array(w * h * 4) };
}

export function readPng(buf: Uint8Array): Img {
  const b = Buffer.from(buf);
  if (!b.subarray(0, 8).equals(SIG)) throw new Error('not a PNG');
  let p = 8;
  let w = 0, h = 0, depth = 0, type = 0, inter = 0;
  let pal: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idat: Buffer[] = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p);
    const t = b.toString('latin1', p + 4, p + 8);
    const data = b.subarray(p + 8, p + 8 + len);
    p += 12 + len;
    if (t === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; type = data[9]; inter = data[12]; }
    else if (t === 'PLTE') pal = new Uint8Array(data);
    else if (t === 'tRNS') trns = new Uint8Array(data);
    else if (t === 'IDAT') idat.push(data);
    else if (t === 'IEND') break;
  }
  if (depth !== 8 || inter) throw new Error(`unsupported PNG (depth ${depth}, interlace ${inter})`);
  const ch = type === 6 ? 4 : type === 2 ? 3 : type === 4 ? 2 : 1;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const px = new Uint8Array(stride * h);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = px.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? out[i - ch] : 0;
      const up = prev[i];
      const c = i >= ch ? prev[i - ch] : 0;
      let v = row[i];
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const pp = a + up - c; const pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      out[i] = v & 255;
    }
    prev = out;
  }
  const img = blank(w, h);
  const d = img.d;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (type === 6) { d[o] = px[i * 4]; d[o + 1] = px[i * 4 + 1]; d[o + 2] = px[i * 4 + 2]; d[o + 3] = px[i * 4 + 3]; }
    else if (type === 2) { d[o] = px[i * 3]; d[o + 1] = px[i * 3 + 1]; d[o + 2] = px[i * 3 + 2]; d[o + 3] = trns && trns.length >= 6 && px[i * 3] === trns[1] && px[i * 3 + 1] === trns[3] && px[i * 3 + 2] === trns[5] ? 0 : 255; }
    else if (type === 3) { const k = px[i]; d[o] = pal![k * 3]; d[o + 1] = pal![k * 3 + 1]; d[o + 2] = pal![k * 3 + 2]; d[o + 3] = trns && k < trns.length ? trns[k] : 255; }
    else if (type === 4) { d[o] = d[o + 1] = d[o + 2] = px[i * 2]; d[o + 3] = px[i * 2 + 1]; }
    else { d[o] = d[o + 1] = d[o + 2] = px[i]; d[o + 3] = trns && trns.length >= 2 && px[i] === trns[1] ? 0 : 255; }
  }
  return img;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export function writePng(img: Img): Buffer {
  const { w, h, d } = img;
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    // "sub" filter on every row: small and steady for flat pixel art
    raw[y * (stride + 1)] = 1;
    for (let i = 0; i < stride; i++) raw[y * (stride + 1) + 1 + i] = (d[y * stride + i] - (i >= 4 ? d[y * stride + i - 4] : 0)) & 255;
  }
  const hdr = Buffer.alloc(13);
  hdr.writeUInt32BE(w, 0);
  hdr.writeUInt32BE(h, 4);
  hdr[8] = 8;
  hdr[9] = 6;
  return Buffer.concat([SIG, chunk('IHDR', hdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array(0))]);
}
