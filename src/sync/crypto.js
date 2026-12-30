// Cifra de ponta a ponta para a sincronização e o emparelhamento por QR (WebCrypto: ECDH P-256 + HKDF + AES-GCM).
const subtle = () => globalThis.crypto.subtle;
const rnd = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const enc = new TextEncoder(), dec = new TextDecoder();

export const b64u = (buf) => { const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
export const unb64u = (s) => { const t = String(s).replace(/-/g, "+").replace(/_/g, "/"); const bin = atob(t + "=".repeat((4 - (t.length % 4)) % 4)); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
export const randomId = (n = 16) => b64u(rnd(n));

async function hkdf(raw, info, bits = 256) {
  const k = await subtle().importKey("raw", raw, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await subtle().deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: enc.encode(info) }, k, bits));
}

/* ---------- emparelhamento ---------- */
export async function genPairKeys() {
  const kp = await subtle().generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  return { priv: kp.privateKey, pub: b64u(await subtle().exportKey("raw", kp.publicKey)) };
}
// Segredo partilhado → chave AES + código de verificação de 6 dígitos (igual nos dois ecrãs)
export async function pairSecret(myPriv, theirPubB64) {
  const theirs = await subtle().importKey("raw", unb64u(theirPubB64), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const bits = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: theirs }, myPriv, 256));
  const aes = await subtle().importKey("raw", await hkdf(bits, "vivaro-pair-aes"), "AES-GCM", false, ["encrypt", "decrypt"]);
  const c = await hkdf(bits, "vivaro-pair-code", 32); const n = ((c[0] << 16) | (c[1] << 8) | c[2]) % 1000000;
  return { aes, code: String(n).padStart(6, "0") };
}
export async function sealJson(aes, obj, aad = "") {
  const iv = rnd(12); const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, aes, enc.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return b64u(out);
}
export async function openJson(aes, blob, aad = "") {
  const u = unb64u(blob); const pt = await subtle().decrypt({ name: "AES-GCM", iv: u.slice(0, 12), additionalData: enc.encode(aad) }, aes, u.slice(12));
  return JSON.parse(dec.decode(pt));
}

/* ---------- dados ---------- */
export const newDataKey = () => b64u(rnd(32));
export async function dataKeys(keyB64) {
  const raw = unb64u(keyB64);
  const aes = await subtle().importKey("raw", await hkdf(raw, "vivaro-data-aes"), "AES-GCM", false, ["encrypt", "decrypt"]);
  const mac = await subtle().importKey("raw", await hkdf(raw, "vivaro-data-mac"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return { aes, mac };
}
// Identificador opaco do item (o servidor não vê o nome do módulo nem os ids reais)
export async function opaqueId(keys, realKey) { return b64u((await subtle().sign("HMAC", keys.mac, enc.encode(realKey))).slice(0, 16)); }
export const sealOp = (keys, op) => sealJson(keys.aes, { k: op.k, v: op.v }, "op");
export async function openOp(keys, blob) { return openJson(keys.aes, blob, "op"); }
export const sha256b64u = async (s) => b64u(await subtle().digest("SHA-256", enc.encode(s)));

/* ---------- conteúdo do QR ---------- */
export const QR_PREFIX = "VIV1";
export const makeQr = ({ pid, pk, origin }) => [QR_PREFIX, pid, pk, origin].join("|");
export function parseQr(text) { const p = String(text || "").trim().split("|"); if (p.length !== 4 || p[0] !== QR_PREFIX) return null; return { pid: p[1], pk: p[2], origin: p[3] }; }
