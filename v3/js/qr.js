// Petit générateur de QR code (mode octets, correction L, versions 1 à 6) : aucun service externe, rien à télécharger.
const SPEC = [null, [19, 7, 1], [34, 10, 1], [55, 15, 1], [80, 20, 1], [108, 26, 1], [68, 18, 2]]; // [données par bloc, correction par bloc, blocs]
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function ecc(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) { const r = new Array(g.length + 1).fill(0); g.forEach((c, j) => { r[j] ^= c; r[j + 1] ^= mul(c, EXP[i]); }); g = r; }
  const rem = [...data, ...new Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = rem[i]; if (f) for (let j = 0; j < g.length; j++) rem[i + j] ^= mul(g[j], f); }
  return rem.slice(data.length);
}
const MASKS = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r * c) % 3) + ((r + c) % 2)) % 2 === 0];

function penalty(m) {
  const n = m.length; let p = 0, dark = 0;
  for (let d = 0; d < 2; d++) for (let r = 0; r < n; r++) {
    let run = 0, prev = null, s = '';
    for (let c = 0; c < n; c++) {
      const v = d ? m[c][r] : m[r][c]; s += v ? 1 : 0;
      if (v === prev) run++; else { if (run >= 5) p += run - 2; run = 1; prev = v; }
      if (!d) dark += v ? 1 : 0;
    }
    if (run >= 5) p += run - 2;
    for (const pat of ['10111010000', '00001011101']) for (let i = s.indexOf(pat); i >= 0; i = s.indexOf(pat, i + 1)) p += 40;
  }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) p += 3;
  return p + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

// Renvoie la grille (true = case noire) ; mask : forcé pour les tests
export function qrMatrix(text, mask = null) {
  const bytes = [...new TextEncoder().encode(text)];
  const v = SPEC.findIndex((s, i) => i && s[0] * s[2] >= bytes.length + 2);
  if (v < 1) throw new Error('Texte trop long pour le QR code');
  const [dn, en, bn] = SPEC[v], cap = dn * bn, n = 17 + 4 * v;
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('');
  bits += '0'.repeat(Math.min(4, cap * 8 - bits.length)); bits += '0'.repeat((8 - (bits.length % 8)) % 8);
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; data.length < cap; i++) data.push(i % 2 ? 0x11 : 0xec);
  const blocks = Array.from({ length: bn }, (_, i) => data.slice(i * dn, (i + 1) * dn)), eccs = blocks.map((b) => ecc(b, en));
  const all = [];
  for (let i = 0; i < dn; i++) for (const b of blocks) all.push(b[i]);
  for (let i = 0; i < en; i++) for (const b of eccs) all.push(b[i]);

  const base = Array.from({ length: n }, () => new Array(n).fill(null));
  const finder = (r0, c0) => { for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) { const y = r0 + r, x = c0 + c; if (y < 0 || x < 0 || y >= n || x >= n) continue; const e = Math.max(Math.abs(r - 3), Math.abs(c - 3)); base[y][x] = e <= 3 && e !== 2; } };
  finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
  if (v > 1) { const p = n - 7; for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) base[p + r][p + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1; }
  for (let i = 8; i < n - 8; i++) { base[6][i] = i % 2 === 0; base[i][6] = i % 2 === 0; }
  const format = (m, k) => {
    let d = (1 << 3) | k, x = d << 10; // niveau L = 01
    for (let i = 14; i >= 10; i--) if ((x >> i) & 1) x ^= 0x537 << (i - 10);
    const f = ((d << 10) | x) ^ 0x5412, b = (i) => ((f >> i) & 1) === 1;
    for (let i = 0; i < 15; i++) {
      if (i < 6) m[i][8] = b(i); else if (i < 8) m[i + 1][8] = b(i); else m[n - 15 + i][8] = b(i);
      if (i < 8) m[8][n - 1 - i] = b(i); else if (i < 9) m[8][7] = b(i); else m[8][14 - i] = b(i);
    }
    m[n - 8][8] = true;
  };
  format(base, 0);
  const build = (k) => {
    const m = base.map((r) => [...r]); let i = 0, up = true;
    for (let c = n - 1; c > 0; c -= 2) {
      if (c === 6) c--;
      for (let q = 0; q < n; q++) { const r = up ? n - 1 - q : q; for (const x of [c, c - 1]) if (base[r][x] === null) { const bit = i < all.length * 8 ? ((all[i >> 3] >> (7 - (i & 7))) & 1) === 1 : false; i++; m[r][x] = bit !== MASKS[k](r, x); } }
      up = !up;
    }
    format(m, k); return m;
  };
  if (mask !== null) return build(mask);
  return MASKS.map((_, k) => build(k)).reduce((a, b) => (penalty(b) < penalty(a) ? b : a));
}

export function qrSvg(text) {
  const m = qrMatrix(text), n = m.length + 8;
  let d = '';
  m.forEach((row, r) => row.forEach((v, c) => { if (v) d += `M${c + 4} ${r + 4}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR code de la radio"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
