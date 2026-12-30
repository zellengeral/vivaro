// Fluxo de emparelhamento por QR. Computador = mostra o QR; telemóvel = lê, confirma o código e envia (cifradas) as chaves.
import { genPairKeys, pairSecret, sealJson, openJson, randomId, makeQr, parseQr, newDataKey } from "./crypto.js";

const origin = (o) => String(o || "").trim().replace(/\/+$/, "");
async function req(fetchFn, url, init) {
  let res; try { res = await fetchFn(url, init); } catch (e) { throw new Error("sem ligação ao servidor"); }
  let j = null; try { j = await res.json(); } catch (e) { /* sem corpo */ }
  if (!res.ok) throw new Error((j && j.error) || `erro ${res.status}`);
  return j;
}
const post = (f, url, body) => req(f, url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/* ----- computador ----- */
export async function computerBegin(serverOrigin, fetchFn = fetch) {
  const o = origin(serverOrigin); const keys = await genPairKeys(); const pid = randomId(12);
  await post(fetchFn, `${o}/pair`, { pid, pk: keys.pub });
  return {
    pid, qr: makeQr({ pid, pk: keys.pub, origin: o }),
    // devolve null enquanto o telemóvel não respondeu; depois { code, accept() }
    async poll() {
      const r = await req(fetchFn, `${o}/pair/${pid}`, { method: "GET" });
      if (!r.answer) return null;
      const { aes, code } = await pairSecret(keys.priv, r.answer.pk2);
      return { code, async accept() { const c = await openJson(aes, r.answer.blob, pid); return { origin: o, room: c.room, secret: c.secret, key: c.key }; } };
    },
  };
}

/* ----- telemóvel ----- */
// input = texto do QR ("VIV1|…") ou apenas o código manual (pid) + origem do servidor configurada
export async function phoneBegin(input, defaultOrigin, fetchFn = fetch) {
  const q = parseQr(input); let o, pid, pk;
  if (q) { o = origin(q.origin); pid = q.pid; pk = q.pk; }
  else { o = origin(defaultOrigin); pid = String(input || "").trim(); if (!o) throw new Error("falta o endereço do servidor"); if (!/^[A-Za-z0-9_-]{16,64}$/.test(pid)) throw new Error("código inválido"); pk = (await req(fetchFn, `${o}/pair/${pid}`, { method: "GET" })).pk; }
  const mine = await genPairKeys(); const { aes, code } = await pairSecret(mine.priv, pk);
  return {
    origin: o, code, viaQr: !!q,
    // existing = configuração de sincronização que este telemóvel já tem (adiciona outro computador à mesma sala)
    async authorize(existing) {
      const cfg = existing ? { origin: o, room: existing.room, secret: existing.secret, key: existing.key } : { origin: o, room: randomId(16), secret: randomId(24), key: newDataKey() };
      const blob = await sealJson(aes, { room: cfg.room, secret: cfg.secret, key: cfg.key }, pid);
      await post(fetchFn, `${o}/pair/${pid}/answer`, { pk2: mine.pub, blob });
      return cfg;
    },
  };
}
