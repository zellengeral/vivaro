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
  return safeSet(LOCK_KEY, JSON.stringify({ salt: b64(salt), hash: await hashPin(pin, salt) }));
}
export async function verifyPin(pin) {
  const ls = LS(); let rec = null; try { rec = JSON.parse(ls.getItem(LOCK_KEY) || "null"); } catch (e) { /* ignore */ }
  if (!rec) return true;
  return (await hashPin(pin, unb64(rec.salt))) === rec.hash;
}
export function clearPin() { const ls = LS(); try { ls.removeItem(LOCK_KEY); } catch (e) { /* ignore */ } }
