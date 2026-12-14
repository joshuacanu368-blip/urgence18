// Icônes de la V3 : reprend les icônes de la v2 et ajoute une pastille jaune « V3 » en bas à droite,
// pour que les deux applications installées ne se confondent pas. À lancer une fois : node scripts/make-v3-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };

function decode(file) {
  const b = fs.readFileSync(file);
  let p = 8, w, h, depth, type; const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; if (d[12]) throw new Error('entrelacé non géré'); }
    else if (t === 'IDAT') idat.push(d);
    p += 12 + len;
  }
  if (depth !== 8 || ![2, 6].includes(type)) throw new Error(`format non géré : profondeur ${depth}, type ${type}`);
  const ch = type === 6 ? 4 : 3, raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * ch;
  const px = Buffer.alloc(w * h * 4), prev = Buffer.alloc(stride), cur = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0, up = prev[i], c = i >= ch ? prev[i - ch] : 0;
      const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c);
      const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? up : f === 3 ? (a + up) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      cur[i] = (line[i] + pred) & 255;
    }
    for (let x = 0; x < w; x++) { px[(y * w + x) * 4] = cur[x * ch]; px[(y * w + x) * 4 + 1] = cur[x * ch + 1]; px[(y * w + x) * 4 + 2] = cur[x * ch + 2]; px[(y * w + x) * 4 + 3] = ch === 4 ? cur[x * ch + 3] : 255; }
    cur.copy(prev);
  }
  return { w, h, px };
}
function encode({ w, h, px }) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// Lettres « V » et « 3 » en grille 5 × 7
const GLYPHS = {
  V: ['11011', '11011', '11011', '11011', '11011', '01110', '00100'],
  3: ['11110', '00011', '00011', '01110', '00011', '00011', '11110'],
};
function badge(img, maskable) {
  const { w, h, px } = img;
  const r = (w * (maskable ? 0.25 : 0.34)) / 2, cx = maskable ? w * 0.68 : w - r - w * 0.03, cy = maskable ? h * 0.68 : h - r - h * 0.03;
  const ring = w * 0.02;
  const set = (x, y, [R, G, B], a = 1) => { const i = (y * w + x) * 4; px[i] = px[i] * (1 - a) + R * a; px[i + 1] = px[i + 1] * (1 - a) + G * a; px[i + 2] = px[i + 2] * (1 - a) + B * a; px[i + 3] = Math.max(px[i + 3], 255 * a); };
  for (let y = Math.floor(cy - r - ring); y <= cy + r + ring; y++) for (let x = Math.floor(cx - r - ring); x <= cx + r + ring; x++) {
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d <= r) set(x, y, [255, 210, 63], Math.min(1, r - d + 0.5));
    else if (d <= r + ring) set(x, y, [10, 16, 32], Math.min(1, r + ring - d + 0.5));
  }
  const cell = Math.max(1, Math.floor((r * 1.5) / 11)), tw = 11 * cell, th = 7 * cell; // « V3 » : 5 + 1 + 5 colonnes
  const x0 = Math.round(cx - tw / 2), y0 = Math.round(cy - th / 2);
  ['V', '3'].forEach((g, k) => GLYPHS[g].forEach((row, gy) => [...row].forEach((on, gx) => {
    if (on !== '1') return;
    for (let yy = 0; yy < cell; yy++) for (let xx = 0; xx < cell; xx++) set(x0 + (k * 6 + gx) * cell + xx, y0 + gy * cell + yy, [10, 16, 32]);
  })));
  return img;
}
for (const [f, maskable] of [['icon-192.png', false], ['icon-512.png', false], ['maskable-512.png', true], ['apple-touch-icon.png', false]]) {
  const src = path.join(root, 'public', 'icons', f), dst = path.join(root, 'v3', 'icons', f);
  fs.writeFileSync(dst, encode(badge(decode(src), maskable)));
  console.log('icône V3 :', f);
}
