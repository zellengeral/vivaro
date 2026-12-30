// Motor de sincronização do dispositivo: deteta alterações locais, cifra, envia, recebe e aplica.
import { MODS, detect, applyOps, parseKey } from "./core.js";
import { dataKeys, opaqueId, sealOp, openOp } from "./crypto.js";

const K = { cfg: "vivaro:sync:cfg", meta: "vivaro:sync:meta", out: "vivaro:sync:out" };
const DEFAULTS = { tasks: [], health: {}, finance: {}, goals: [] };

export function createEngine({ store, fetchFn, now = () => Date.now(), WS = null, setT = setTimeout, clearT = clearTimeout, setI = setInterval, clearI = clearInterval, onRemote = () => {} } = {}) {
  const jget = (k, d) => { try { const v = store.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const jset = (k, v) => { try { store.setItem(k, JSON.stringify(v)); } catch (e) { /* cheio */ } };
  let cfg = jget(K.cfg, null), meta = jget(K.meta, {}), out = jget(K.out, {});
  const latest = {}; const listeners = new Set(); const pushed = new Set();
  let keys = null, timer = null, poll = null, ws = null, busy = false, again = false, fails = 0;
  let status = { state: "idle", last: cfg && cfg.last || null, error: "", pending: Object.keys(out).length };
  const emit = (p) => { status = { ...status, ...p, pending: Object.keys(out).length }; listeners.forEach((f) => f(status)); };

  async function call(path, body, method = "POST") {
    const res = await fetchFn(cfg.origin + path, { method, headers: { "content-type": "application/json", "x-room-secret": cfg.secret }, body: method === "POST" ? JSON.stringify(body) : undefined });
    let j = null; try { j = await res.json(); } catch (e) { /* sem corpo */ }
    if (!res.ok) { const err = new Error((j && j.error) || `HTTP ${res.status}`); err.status = res.status; throw err; }
    return j;
  }
  const ready = () => MODS.every((m) => m in latest);
  async function collect() {
    if (!cfg || !ready()) return 0;
    keys = keys || (await dataKeys(cfg.key)); let n = 0;
    const baseline = !cfg.baselined;
    for (const mod of MODS) {
      const ops = detect(mod, latest[mod], meta, now(), baseline);
      for (const op of ops) {
        const id = await opaqueId(keys, op.k);
        out[id] = op.d ? { id, u: op.u, d: 1 } : { id, u: op.u, d: 0, c: await sealOp(keys, { k: op.k, v: op.v }) }; n++;
      }
    }
    if (baseline) cfg = { ...cfg, baselined: true }, jset(K.cfg, cfg);
    if (n) { jset(K.meta, meta); jset(K.out, out); }
    return n;
  }
  async function syncOnce() {
    keys = keys || (await dataKeys(cfg.key));
    await collect();
    // enviar (por páginas) e receber
    let guard = 0;
    for (;;) {
      const batch = Object.values(out).slice(0, 400);
      const r = await call(`/room/${cfg.room}/sync`, { since: cfg.seq || 0, ops: batch });
      batch.forEach((o) => { if (out[o.id] && out[o.id].u === o.u) { delete out[o.id]; pushed.add(o.id + ":" + o.u); } });
      const incoming = [];
      for (const o of r.ops) {
        if (pushed.has(o.id + ":" + o.u)) continue;                                  // eco das minhas próprias alterações
        if (o.d) { incoming.push({ id: o.id, u: o.u, d: 1 }); continue; }
        let p; try { p = await openOp(keys, o.c); } catch (e) { const err = new Error("chave inválida"); err.status = 403; throw err; }
        incoming.push({ id: o.id, u: o.u, d: 0, k: p.k, v: p.v });
      }
      // apagados: o servidor só tem o id opaco → reconstrói o mapa id→chave real a partir do que este dispositivo conhece
      let idMap = null; const byMod = {};
      for (const o of incoming) {
        let k = o.k;
        if (o.d) { if (!idMap) { idMap = {}; for (const mk of Object.keys(meta)) idMap[await opaqueId(keys, mk)] = mk; } k = idMap[o.id]; }
        if (!k) continue;
        const m = parseKey(k).mod; (byMod[m] = byMod[m] || []).push({ k, u: o.u, d: o.d, v: o.v });
      }
      for (const mod of Object.keys(byMod)) {
        const res = applyOps(mod, latest[mod] ?? DEFAULTS[mod], meta, byMod[mod]);
        if (res.changed) { latest[mod] = res.state; onRemote(mod, res.state); }
      }
      cfg = { ...cfg, seq: r.seq, last: new Date(now()).toISOString() }; jset(K.cfg, cfg); jset(K.meta, meta); jset(K.out, out);
      if (!r.more && !Object.keys(out).length) break;
      if (++guard > 40) break;
    }
  }
  async function sync() {
    if (!cfg || !ready()) return false;
    if (busy) { again = true; return false; }
    busy = true; emit({ state: "syncing", error: "" });
    try { await syncOnce(); fails = 0; emit({ state: "idle", last: cfg.last, error: "" }); }
    catch (e) { fails++; emit({ state: "error", error: e.status === 403 ? "chave inválida" : e.status === 401 ? "sem autorização" : String(e.message || e) }); }
    finally { busy = false; }
    if (again) { again = false; return sync(); }
    return status.state === "idle";
  }
  function connectWs() {
    if (!WS || !cfg || ws) return;
    try {
      const url = cfg.origin.replace(/^http/, "ws") + `/room/${cfg.room}/ws`; ws = new WS(url);
      ws.onopen = () => ws.send(JSON.stringify({ secret: cfg.secret }));
      ws.onmessage = (e) => { try { const m = JSON.parse(e.data); if (m.seq && m.seq > (cfg.seq || 0)) sync(); } catch (err) { /* ignora */ } };
      ws.onclose = () => { ws = null; };
      ws.onerror = () => { try { ws.close(); } catch (err) { /* ignora */ } };
    } catch (e) { ws = null; }
  }
  return {
    isLinked: () => !!cfg, config: () => cfg, status: () => status,
    subscribe(f) { listeners.add(f); f(status); return () => listeners.delete(f); },
    link(c) { cfg = { origin: c.origin.replace(/\/+$/, ""), room: c.room, secret: c.secret, key: c.key, seq: 0, baselined: false, linkedAt: new Date(now()).toISOString() }; meta = {}; out = {}; keys = null; pushed.clear(); jset(K.cfg, cfg); jset(K.meta, meta); jset(K.out, out); emit({ state: "idle", error: "" }); },
    notify(mod, state) { latest[mod] = state; if (!cfg) return; if (timer) clearT(timer); timer = setT(async () => { timer = null; try { if (await collect()) sync(); } catch (e) { emit({ state: "error", error: String(e.message || e) }); } }, 1200); },
    sync,
    start() { if (!cfg) return; sync(); connectWs(); if (poll) clearI(poll); poll = setI(() => { if (!ws) connectWs(); sync(); }, 30000); },
    stop() { if (poll) clearI(poll); poll = null; if (timer) clearT(timer); timer = null; if (ws) { try { ws.close(); } catch (e) { /* ignora */ } ws = null; } },
    async unlink({ wipeServer = false } = {}) {
      if (cfg && wipeServer) { try { await call(`/room/${cfg.room}/delete`, null, "DELETE"); } catch (e) { /* offline: apenas local */ } }
      this.stop(); cfg = null; meta = {}; out = {}; keys = null; pushed.clear(); [K.cfg, K.meta, K.out].forEach((k) => { try { store.removeItem(k); } catch (e) { /* ignora */ } }); emit({ state: "idle", last: null, error: "" });
    },
  };
}
