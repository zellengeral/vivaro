// Correspondência semântica com embeddings no telemóvel (se o plugin nativo e o modelo existirem); caso contrário devolve null
// e a app continua com a correspondência leve de fuzzy.js. Nada sai do dispositivo.
// (nativeExtras carrega-se só quando preciso: evita dependências do Capacitor em testes e na web)
let embedder = async (t) => (await import("./nativeExtras.js")).embedTexts(t);   // substituível nos testes
let statusFn = async () => (await import("./nativeExtras.js")).embedStatus();
export const _setBackend = (e, s) => { embedder = e; statusFn = s; cache.clear(); avail = null; };

let avail = null;
const cache = new Map();
export async function semanticReady() {
  if (avail === null) { const s = await statusFn(); avail = !!(s && s.available); }
  return avail;
}
export const resetSemantic = () => { avail = null; cache.clear(); };

export function cosine(a, b) {
  let d = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return x && y ? d / Math.sqrt(x * y) : 0;
}
const key = (s) => String(s || "").trim().toLowerCase();
async function vectors(texts) {
  const need = [...new Set(texts.map(key).filter((k) => k && !cache.has(k)))];
  if (need.length) { const v = await embedder(need); if (!v || v.length !== need.length) return null; need.forEach((k, i) => cache.set(k, v[i])); }
  return texts.map((t) => cache.get(key(t)));
}
export const getThreshold = () => { try { const v = Number(localStorage.getItem("vivaro:semThreshold")); return v > 0 && v < 1 ? v : 0.6; } catch (e) { return 0.6; } };

// Escolhe o melhor candidato (precisa de passar o limiar E de ficar à frente do 2.º por uma margem).
export function pickBest(scored, threshold = 0.6, margin = 0.04) {
  const s = [...scored].sort((a, b) => b.score - a.score);
  if (!s.length || s[0].score < threshold) return null;
  if (s.length > 1 && s[0].score - s[1].score < margin) return null;
  return s[0];
}
export async function bestSemantic(query, cands, opts = {}) {
  if (!query || !cands.length || !(await semanticReady())) return null;
  const all = await vectors([query, ...cands.map((c) => c.text)]); if (!all) return null;
  const q = all[0];
  return pickBest(cands.map((c, i) => ({ ...c, score: cosine(q, all[i + 1]) })), opts.threshold || getThreshold(), opts.margin == null ? 0.04 : opts.margin);
}
// Teste de qualidade (para o utilizador ver se o modelo percebe português): pares relacionados vs. não relacionados.
export const SELF_TEST = [
  ["marcar dentista", "consulta médica", true], ["organizar viagem a Madrid", "planear férias", true], ["pagar a renda", "transferência para o senhorio", true], ["limpar a casa", "arrumar e aspirar", true],
  ["marcar dentista", "comprar pão", false], ["organizar viagem a Madrid", "estudar para o exame", false], ["pagar a renda", "treino de ginásio", false], ["limpar a casa", "declaração de IRS", false],
];
export async function selfTest() {
  if (!(await semanticReady())) return null;
  const flat = [...new Set(SELF_TEST.flatMap(([a, b]) => [a, b]))]; const v = await vectors(flat); if (!v) return null;
  const at = (s) => v[flat.indexOf(s)];
  const rows = SELF_TEST.map(([a, b, rel]) => ({ a, b, rel, score: cosine(at(a), at(b)) }));
  const avg = (x) => (x.length ? x.reduce((s, r) => s + r.score, 0) / x.length : 0);
  const rel = avg(rows.filter((r) => r.rel)), unrel = avg(rows.filter((r) => !r.rel));
  return { rows, rel, unrel, gap: rel - unrel, good: rel - unrel >= 0.15 };
}
