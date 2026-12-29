// Lógica pura do armazenamento duradouro (testável sem Capacitor): cópia automática de tudo o que o Vivaro guarda.
export const MIRROR_FILE = "vivaro-mirror.json";
export const ROLL_PREFIX = "vivaro-auto-";
export const ROLL_KEEP = 7;
export const KEY_DATA = ["vivaro:tasks:v2", "vivaro:health:v1", "vivaro:finance:v1", "vivaro:goals:v1"];

export const buildSnapshot = (raw, now = new Date()) => JSON.stringify({ app: "vivaro", kind: "mirror", at: now.toISOString(), keys: raw });
export function parseSnapshot(text) {
  try { const o = JSON.parse(text); if (o && o.app === "vivaro" && o.keys && typeof o.keys === "object") return o; } catch (e) { /* inválido */ }
  return null;
}
// Hash barato para saber se mudou algo desde a última cópia
export function hashText(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h) + ":" + s.length; }
export const rollName = (now = new Date()) => `${ROLL_PREFIX}${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}.json`;
export const pruneNames = (names, keep = ROLL_KEEP) => names.filter((n) => n.startsWith(ROLL_PREFIX)).sort().slice(0, Math.max(0, names.filter((n) => n.startsWith(ROLL_PREFIX)).length - keep));
// Só restaura quando o armazenamento está vazio de dados do utilizador (nunca por cima de dados existentes)
export const storageLooksEmpty = (keys) => !KEY_DATA.some((k) => keys.includes(k));
export function applySnapshot(snap, store) { let n = 0; Object.entries(snap.keys).forEach(([k, v]) => { if (k.startsWith("vivaro:") && typeof v === "string") { store.setItem(k, v); n++; } }); return n; }
export const hasUserData = (snap) => !!snap && KEY_DATA.some((k) => snap.keys[k] && snap.keys[k].length > 4);
