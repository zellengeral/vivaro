// Gerador de QR Code (modo byte, correção de erros L, versões 1–10) sem dependências. Cabe até 271 bytes.
const EXP = new Array(512), LOG = new Array(256);
(() => { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function rsGen(n) { let g = [1]; for (let i = 0; i < n; i++) { const ng = new Array(g.length + 1).fill(0); g.forEach((c, j) => { ng[j] ^= c; ng[j + 1] ^= mul(c, EXP[i]); }); g = ng; } return g; }
function rsEc(data, n) { const g = rsGen(n); const r = new Array(n).fill(0); for (const d of data) { const f = d ^ r.shift(); r.push(0); if (f) g.slice(1).forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; }

// [ec por bloco, [[nº blocos, dados por bloco], …]] para nível L
const V = { 1: [7, [[1, 19]]], 2: [10, [[1, 34]]], 3: [15, [[1, 55]]], 4: [20, [[1, 80]]], 5: [26, [[1, 108]]], 6: [18, [[2, 68]]], 7: [20, [[2, 78]]], 8: [24, [[2, 97]]], 9: [30, [[2, 116]]], 10: [18, [[2, 68], [2, 69]]] };
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
const dataCap = (v) => V[v][1].reduce((s, [n, d]) => s + n * d, 0);

function bits(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1; while (v <= 10 && bytes.length > dataCap(v) - (v < 10 ? 2 : 3)) v++;
  if (v > 10) throw new Error("texto demasiado longo para o QR");
  const b = []; const put = (val, n) => { for (let i = n - 1; i >= 0; i--) b.push((val >> i) & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach((x) => put(x, 8));
  const cap = dataCap(v) * 8; put(0, Math.min(4, cap - b.length)); while (b.length % 8) b.push(0);
  const out = []; for (let i = 0; i < b.length; i += 8) out.push(parseInt(b.slice(i, i + 8).join(""), 2));
  for (let p = 0; out.length < dataCap(v); p++) out.push(p % 2 ? 0x11 : 0xec);
  return { v, data: out };
}
function interleave(v, data) {
  const [ecN, groups] = V[v]; const blocks = []; let pos = 0;
  groups.forEach(([n, d]) => { for (let i = 0; i < n; i++) { blocks.push(data.slice(pos, pos + d)); pos += d; } });
  const ecs = blocks.map((bl) => rsEc(bl, ecN)); const out = [];
  for (let i = 0; i < Math.max(...blocks.map((x) => x.length)); i++) blocks.forEach((bl) => { if (i < bl.length) out.push(bl[i]); });
  for (let i = 0; i < ecN; i++) ecs.forEach((e) => out.push(e[i]));
  return out;
}
function bch(val, poly, bitsLen) { let d = val << bitsLen; const top = (n) => 31 - Math.clz32(n); while (d && top(d) >= top(poly)) d ^= poly << (top(d) - top(poly)); return (val << bitsLen) | d; }
const MASKS = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];

function build(v, codewords, mask) {
  const n = 17 + 4 * v; const m = Array.from({ length: n }, () => new Array(n).fill(null)); const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (r, c, val) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = val; fn[r][c] = true; } };
  const finder = (r, c) => { for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) { const on = i >= 0 && i <= 6 && j >= 0 && j <= 6 && (i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4)); set(r + i, c + j, on); } };
  finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
  for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const al = ALIGN[v]; al.forEach((r) => al.forEach((c) => { if ((r === 6 && c === 6) || (r === 6 && c === al[al.length - 1]) || (c === 6 && r === al[al.length - 1])) return; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1); }));
  set(n - 8, 8, true);
  const fmt = bch((1 << 3) | mask, 0x537, 10) ^ 0x5412;                       // nível L = 01
  for (let i = 0; i < 15; i++) { const bit = ((fmt >> i) & 1) === 1;
    if (i < 6) set(i, 8, bit); else if (i < 8) set(i + 1, 8, bit); else set(n - 15 + i, 8, bit);
    if (i < 8) set(8, n - 1 - i, bit); else if (i < 9) set(8, 15 - i, bit); else set(8, 14 - i, bit); }
  if (v >= 7) { const ver = bch(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const bit = ((ver >> i) & 1) === 1; set(Math.floor(i / 3), n - 11 + (i % 3), bit); set(n - 11 + (i % 3), Math.floor(i / 3), bit); } }
  const bitsArr = []; codewords.forEach((c) => { for (let i = 7; i >= 0; i--) bitsArr.push((c >> i) & 1); });
  let k = 0, up = true;
  for (let col = n - 1; col > 0; col -= 2) { if (col === 6) col--; for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (let dc = 0; dc < 2; dc++) { const c = col - dc; if (fn[r][c]) continue; let bit = k < bitsArr.length ? bitsArr[k] === 1 : false; k++; if (MASKS[mask](r, c)) bit = !bit; m[r][c] = bit; } } up = !up; }
  return m;
}
function penalty(m) {
  const n = m.length; let p = 0;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { let run = 1; for (let j = 1; j < n; j++) { const a = pass ? m[j][i] : m[i][j], b = pass ? m[j - 1][i] : m[i][j - 1]; if (a === b) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) p += 3;
  const pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], rev = [...pat].reverse();
  for (let i = 0; i < n; i++) for (let j = 0; j <= n - 11; j++) for (const q of [pat, rev]) { let h = true, vv = true; for (let k = 0; k < 11; k++) { if ((m[i][j + k] ? 1 : 0) !== q[k]) h = false; if ((m[j + k][i] ? 1 : 0) !== q[k]) vv = false; } if (h) p += 40; if (vv) p += 40; }
  let dark = 0; m.forEach((row) => row.forEach((x) => { if (x) dark++; })); p += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  return p;
}
export function qrMatrix(text) {
  const { v, data } = bits(text); const cw = interleave(v, data); let best = null, bp = 1e9;
  for (let mask = 0; mask < 8; mask++) { const m = build(v, cw, mask); const p = penalty(m); if (p < bp) { bp = p; best = m; } }
  return best;
}
// SVG com margem de 4 módulos, pronto a inserir no ecrã
export function qrSvg(text, px = 240) {
  const m = qrMatrix(text), n = m.length, q = 4; let d = "";
  m.forEach((row, r) => row.forEach((on, c) => { if (on) d += `M${c + q},${r + q}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * q} ${n + 2 * q}" width="${px}" height="${px}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
