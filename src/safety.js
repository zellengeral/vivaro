// Segurança e integridade dos dados: gravação com aviso de falha, migrações, bloqueio por PIN, cifra de backups, interruptor de IA.
export const SCHEMA_VERSION = 2;
const LS = () => { try { return window.localStorage; } catch (e) { return null; } };

/* ---------- gravação segura ---------- */
export function safeSet(key, value) {
  const ls = LS();
  try { ls.setItem(key, value); window.dispatchEvent(new CustomEvent("vivaro:storage-ok")); return true; }
  catch (e) {
    try { window.dispatchEvent(new CustomEvent("vivaro:storage-error", { detail: { key, message: String((e && e.name) || e) } })); } catch (e2) { /* ignore */ }
    return false;
  }
}
export async function requestPersist() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* ignore */ }
  return false;
}
export async function storageEstimate() {
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } } catch (e) { /* ignore */ }
  return null;
}

/* ---------- backups: lembrete e exportação bruta ---------- */
export const BACKUP_KEY = "vivaro:lastBackup";
export const markBackup = () => safeSet(BACKUP_KEY, String(Date.now()));
export function daysSinceBackup(now = Date.now()) {
  const ls = LS(); const v = ls && Number(ls.getItem(BACKUP_KEY));
  return v ? Math.floor((now - v) / 86400000) : null; // null = nunca
}
// Tudo o que o Vivaro guarda (para o backup de emergência do ErrorBoundary)
export function collectRaw() {
  const out = {}; const ls = LS(); if (!ls) return out;
  for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith("vivaro:") && k !== "vivaro:premigrate") out[k] = ls.getItem(k); }
  return out;
}

/* ---------- migrações do esquema ---------- */
const MIGRATIONS = {
  // 2: sem alteração estrutural; apenas passa a existir a versão registada e o snapshot de segurança
  2: () => {},
};
export function runMigrations() {
  const ls = LS(); if (!ls) return { from: SCHEMA_VERSION, to: SCHEMA_VERSION };
  const cur = Number(ls.getItem("vivaro:schema")) || 1;
  if (cur >= SCHEMA_VERSION) return { from: cur, to: cur };
  try { ls.setItem("vivaro:premigrate", JSON.stringify({ at: new Date().toISOString(), from: cur, data: collectRaw() })); } catch (e) { /* demasiado grande: segue sem snapshot */ }
  for (let v = cur + 1; v <= SCHEMA_VERSION; v++) { try { MIGRATIONS[v] && MIGRATIONS[v](); } catch (e) { return { from: cur, to: v - 1, error: String(e) }; } }
  safeSet("vivaro:schema", String(SCHEMA_VERSION));
  return { from: cur, to: SCHEMA_VERSION };
}

/* ---------- interruptor de IA e proxy ---------- */
export const aiEnabled = () => { const ls = LS(); return !(ls && ls.getItem("vivaro:aiEnabled") === "0"); };
export const setAiEnabled = (on) => safeSet("vivaro:aiEnabled", on ? "1" : "0");

/* ---------- criptografia (WebCrypto) ---------- */
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (buf) => { let s = ""; new Uint8Array(buf).forEach((c) => { s += String.fromCharCode(c); }); return btoa(s); };
const unb64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
async function deriveKey(pass, salt, iter, usage) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, usage);
}
export async function encryptJson(obj, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iter = 200000;
  const key = await deriveKey(pass, salt, iter, ["encrypt"]);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(obj)));
  return { app: "Vivaro", encrypted: true, v: 1, kdf: "PBKDF2-SHA256", iter, salt: b64(salt), iv: b64(iv), data: b64(data) };
}
export async function decryptJson(pack, pass) {
  const key = await deriveKey(pass, unb64(pack.salt), pack.iter || 200000, ["decrypt"]);
  try { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(pack.iv) }, key, unb64(pack.data)))); }
  catch (e) { throw new Error("Palavra-passe errada ou ficheiro danificado."); }
}

/* ---------- bloqueio por PIN ---------- */
const LOCK_KEY = "vivaro:lock";
export function hasPin() { const ls = LS(); try { return !!(ls && JSON.parse(ls.getItem(LOCK_KEY) || "null")); } catch (e) { return false; } }
async function hashPin(pin, salt) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 150000, hash: "SHA-256" }, base, 256));
}
export async function setPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return safeSet(LOCK_KEY, JSON.stringify({ salt: b64(salt), len: pin.length, hash: await hashPin(pin, salt) }));
}
export async function verifyPin(pin) {
  const ls = LS(); let rec = null; try { rec = JSON.parse(ls.getItem(LOCK_KEY) || "null"); } catch (e) { /* ignore */ }
  if (!rec) return true;
  return (await hashPin(pin, unb64(rec.salt))) === rec.hash;
}
export function pinLength() { const ls = LS(); try { return (JSON.parse(ls.getItem(LOCK_KEY) || "null") || {}).len || 0; } catch (e) { return 0; } }
export function clearPin() { const ls = LS(); try { ls.removeItem(LOCK_KEY); } catch (e) { /* ignore */ } }

/* ---------- cache de respostas de IA e contador de uso (poupa custo e quota) ---------- */
const CACHE_KEY = "vivaro:aiCache", USAGE_KEY = "vivaro:aiUsage";
const TTL = 3 * 86400000, MAX_ENTRIES = 40, MAX_CHARS = 150000;
export function hashKey(str) {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = (Math.imul(b, 33) + c) >>> 0; }
  return `${a.toString(36)}${b.toString(36)}${str.length.toString(36)}`;
}
export function cacheGet(key, now = Date.now()) {
  const ls = LS(); if (!ls) return null;
  try { const hit = (JSON.parse(ls.getItem(CACHE_KEY) || "[]")).find((e) => e.k === key && now - e.t < TTL); return hit ? hit.v : null; } catch (e) { return null; }
}
export function cachePut(key, value, now = Date.now()) {
  const ls = LS(); if (!ls || !value) return;
  try {
    let list = JSON.parse(ls.getItem(CACHE_KEY) || "[]").filter((e) => e.k !== key && now - e.t < TTL);
    list.push({ k: key, t: now, v: value }); list = list.slice(-MAX_ENTRIES);
    while (list.length > 1 && JSON.stringify(list).length > MAX_CHARS) list.shift();
    ls.setItem(CACHE_KEY, JSON.stringify(list)); // falha silenciosa de propósito: é só cache
  } catch (e) { /* ignore */ }
}
const today = () => new Date().toISOString().slice(0, 10);
const readUsage = () => { const ls = LS(); try { return JSON.parse(ls.getItem(USAGE_KEY) || "{}") || {}; } catch (e) { return {}; } };
const writeUsage = (u) => { const ls = LS(); try { ls.setItem(USAGE_KEY, JSON.stringify(u)); } catch (e) { /* ignore */ } };
// Contadores locais (nunca saem do dispositivo): chamadas de IA por função e respostas resolvidas localmente.
export function bumpAiUsage(fn = "outros", day = today()) {
  if (!LS()) return;
  const u = readUsage();
  const n = u.day === day ? (u.n || 0) + 1 : 1;
  const f = { ...(u.fn || {}) }; const cur = f[fn] || { n: 0, total: 0, day };
  f[fn] = { day, n: cur.day === day ? cur.n + 1 : 1, total: cur.total + 1 };
  writeUsage({ ...u, day, n, total: (u.total || 0) + 1, fn: f });
}
export function bumpLocal(feature = "outros") {
  if (!LS()) return;
  const u = readUsage(); const l = { ...(u.local || {}) }; l[feature] = (l[feature] || 0) + 1;
  writeUsage({ ...u, local: l, localTotal: (u.localTotal || 0) + 1 });
}
export function aiUsageToday(day = today()) { const u = readUsage(); return u.day === day ? u.n || 0 : 0; }
export function usageStats() {
  const u = readUsage(); const ai = u.total || 0, local = u.localTotal || 0;
  return { ai, local, pctLocal: ai + local ? Math.round((local / (ai + local)) * 100) : null, byFn: u.fn || {}, byLocal: u.local || {} };
}
export function resetUsage() { writeUsage({}); }
