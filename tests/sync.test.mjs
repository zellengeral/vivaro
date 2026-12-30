import "./_setup.mjs";
import test from "node:test"; import assert from "node:assert/strict";
import { flatten, detect, applyOps, hash, strip, LOCAL_MARK } from "../src/sync/core.js";
import * as CR from "../src/sync/crypto.js";
import { createEngine } from "../src/sync/engine.js";
import { HubCore, LIMITS } from "../server/sync/hub.js";

class FakeStorage { constructor() { this.m = new Map(); }
  async get(k) { return this.m.get(k); } async put(k, v) { this.m.set(k, JSON.parse(JSON.stringify(v))); } async delete(k) { this.m.delete(k); } async deleteAll() { this.m.clear(); }
  async list({ prefix = "", start = "", limit = 1e9 } = {}) { const r = new Map(); for (const k of [...this.m.keys()].sort()) { if (k.startsWith(prefix) && k >= start && r.size < limit) r.set(k, this.m.get(k)); } return r; } }
const mkStore = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, m }; };

test("core: flatten encontra coleções (por id ou por conteúdo) e registos", () => {
  const f = flatten("health", { meds: [{ id: "m1", n: 1 }], hydration: { goalMl: 2000, days: [1, 2], log: [{ at: "x", ml: 250 }] }, empty: [] });
  const keys = [...f.keys()];
  assert.ok(keys.includes("health|meds|i|m1")); assert.ok(keys.includes("health|hydration.goalMl|r|")); assert.ok(keys.includes("health|hydration.days|r|"));
  assert.ok(keys.some((k) => k.startsWith("health|hydration.log|i|h"))); assert.equal(flatten("tasks", [{ id: "a" }, { id: "b" }]).size, 2);
});
test("core: detect marca alterações, apagados e baseline; é estável", () => {
  const meta = {}; const s1 = [{ id: "a", t: 1 }, { id: "b", t: 1 }];
  let ops = detect("tasks", s1, meta, 100, true); assert.equal(ops.length, 2); assert.ok(ops.every((o) => o.u === 1));
  assert.equal(detect("tasks", s1, meta, 200).length, 0);
  ops = detect("tasks", [{ id: "a", t: 2 }], meta, 300); assert.deepEqual(ops.map((o) => [o.k, o.d, o.u]).sort(), [["tasks||i|a", 0, 300], ["tasks||i|b", 1, 300]]);
  ops = detect("tasks", [{ id: "a", t: 2 }, { id: "b", t: 3 }], meta, 400); assert.equal(ops.length, 1); assert.equal(ops[0].d, 0); // reaparece
});
test("core: applyOps respeita o mais recente, empata de forma determinística e não cria alterações locais", () => {
  const meta = {}; let st = [{ id: "a", t: 1 }]; detect("tasks", st, meta, 10);
  let r = applyOps("tasks", st, meta, [{ k: "tasks||i|a", u: 5, d: 0, v: { id: "a", t: 9 } }]); assert.equal(r.changed, false); // local (u=10) é mais recente
  r = applyOps("tasks", st, meta, [{ k: "tasks||i|a", u: 20, d: 0, v: { id: "a", t: 9 } }, { k: "tasks||i|z", u: 20, d: 0, v: { id: "z" } }]);
  assert.deepEqual(r.state, [{ id: "a", t: 9 }, { id: "z" }]); assert.equal(detect("tasks", r.state, meta, 99).length, 0);
  r = applyOps("tasks", r.state, meta, [{ k: "tasks||i|a", u: 30, d: 1 }]); assert.deepEqual(r.state.map((x) => x.id), ["z"]);
  const hm = {}; const hs = { hydration: { goalMl: 2000 } }; detect("health", hs, hm, 10);
  const hr = applyOps("health", hs, hm, [{ k: "health|hydration.goalMl|r|", u: 50, d: 0, v: 2500 }, { k: "health|meds|i|m1", u: 50, d: 0, v: { id: "m1" } }]);
  assert.equal(hr.state.hydration.goalMl, 2500); assert.deepEqual(hr.state.meds, [{ id: "m1" }]);
});
test("core: imagens grandes não viajam e o valor local é preservado", () => {
  const big = { id: "t", title: "x", att: [{ name: "f", data: "data:image/png;base64," + "A".repeat(5000) }] };
  assert.equal(strip(big).att, LOCAL_MARK); assert.equal(strip({ id: "t", title: "x" }).title, "x");
  const meta = {}; const st = [{ ...big }]; detect("tasks", st, meta, 5);
  const r = applyOps("tasks", st, meta, [{ k: "tasks||i|t", u: 9, d: 0, v: { id: "t", title: "novo", att: LOCAL_MARK } }]);
  assert.equal(r.state[0].title, "novo"); assert.equal(r.state[0].att[0].name, "f");
  const r2 = applyOps("tasks", [], {}, [{ k: "tasks||i|t", u: 9, d: 0, v: { id: "t", title: "n", att: LOCAL_MARK } }]); assert.equal("att" in r2.state[0], false);
});

test("crypto: emparelhamento ECDH dá o mesmo código nos dois lados e a cifra é autenticada", async () => {
  const comp = await CR.genPairKeys(), phone = await CR.genPairKeys();
  const a = await CR.pairSecret(comp.priv, phone.pub), b = await CR.pairSecret(phone.priv, comp.pub);
  assert.equal(a.code, b.code); assert.match(a.code, /^\d{6}$/);
  const blob = await CR.sealJson(b.aes, { room: "r", key: "k" }, "pid1"); assert.deepEqual(await CR.openJson(a.aes, blob, "pid1"), { room: "r", key: "k" });
  await assert.rejects(() => CR.openJson(a.aes, blob, "outro-pid"));
  const evil = await CR.genPairKeys(); const e = await CR.pairSecret(evil.priv, phone.pub); assert.notEqual(e.code, a.code); await assert.rejects(() => CR.openJson(e.aes, blob, "pid1"));
  const q = CR.makeQr({ pid: "p".repeat(16), pk: comp.pub, origin: "https://s.example.workers.dev" }); assert.deepEqual(CR.parseQr(q), { pid: "p".repeat(16), pk: comp.pub, origin: "https://s.example.workers.dev" }); assert.equal(CR.parseQr("lixo"), null); assert.ok(q.length < 200);
});
test("crypto: itens cifrados com chave de dados; id opaco estável; chave errada falha", async () => {
  const k1 = await CR.dataKeys(CR.newDataKey()), k2 = await CR.dataKeys(CR.newDataKey());
  const c = await CR.sealOp(k1, { k: "tasks||i|a", v: { id: "a" } }); assert.deepEqual(await CR.openOp(k1, c), { k: "tasks||i|a", v: { id: "a" } }); await assert.rejects(() => CR.openOp(k2, c));
  assert.equal(await CR.opaqueId(k1, "x"), await CR.opaqueId(k1, "x")); assert.notEqual(await CR.opaqueId(k1, "x"), await CR.opaqueId(k2, "x")); assert.ok(!c.includes("tasks"));
});

test("servidor: emparelhamento expira, só aceita uma resposta; sala exige o segredo", async () => {
  let t = 1000; const hub = new HubCore(new FakeStorage(), () => t);
  const pk = "B".repeat(87), pid = "p".repeat(20);
  assert.equal((await hub.pairCreate({ pid: "curto", pk })).status, 400); assert.equal((await hub.pairCreate({ pid, pk })).status, 200); assert.equal((await hub.pairCreate({ pid, pk })).status, 409);
  assert.equal((await hub.pairAnswer({ pk2: pk, blob: "xx" })).status, 200); assert.equal((await hub.pairAnswer({ pk2: pk, blob: "yy" })).status, 409);
  assert.equal((await hub.pairGet()).body.answer.blob, "xx"); t += LIMITS.pairTtlMs + 1; assert.equal((await hub.pairGet()).status, 404);
  const s = "S".repeat(32), room = new HubCore(new FakeStorage(), () => t);
  assert.equal((await room.roomSync(s, { since: 0, ops: [] })).status, 200); assert.equal((await room.roomSync("X".repeat(32), { since: 0, ops: [] })).status, 401); assert.equal((await room.roomSync("curto", {})).status, 401);
});
test("servidor: ganha o mais recente, seq cresce, paginação e apagar sala", async () => {
  const hub = new HubCore(new FakeStorage()), s = "S".repeat(32), id = (n) => "id".padEnd(15, "x") + n;
  let r = await hub.roomSync(s, { since: 0, ops: [{ id: id(1), u: 10, d: 0, c: "A" }, { id: id(2), u: 10, d: 0, c: "B" }] }); assert.equal(r.body.seq, 2); assert.equal(r.body.ops.length, 2);
  r = await hub.roomSync(s, { since: 2, ops: [{ id: id(1), u: 5, d: 0, c: "velho" }] }); assert.equal(r.body.accepted, 0); assert.equal(r.body.ops.length, 0);
  r = await hub.roomSync(s, { since: 2, ops: [{ id: id(1), u: 20, d: 1 }] }); assert.equal(r.body.seq, 3); assert.equal(r.body.ops[0].d, 1);
  r = await hub.roomSync(s, { since: 0, ops: [] }); assert.deepEqual(r.body.ops.map((o) => o.id), [id(2), id(1)]);   // sem duplicados antigos
  assert.equal((await hub.roomSync(s, { ops: [{ id: id(3), u: 1, d: 0, c: "x".repeat(LIMITS.maxCipher + 1) }] })).status, 413);
  assert.equal((await hub.roomSync(s, { ops: [{ id: "mau id!", u: 1, d: 0, c: "x" }] })).status, 400);
  assert.equal((await hub.roomDelete("X".repeat(32))).status, 401); assert.equal((await hub.roomDelete(s)).status, 200); assert.equal(await hub.verify(s), false);
});

function setup() {
  const rooms = new Map(); const calls = [];
  const fetchFn = async (url, init) => {
    const u = new URL(url); const p = u.pathname.split("/").filter(Boolean); const hub = rooms.get(p[1]) || rooms.set(p[1], new HubCore(new FakeStorage())).get(p[1]);
    const secret = init.headers["x-room-secret"]; const body = init.body ? JSON.parse(init.body) : {}; calls.push(p[2]);
    const r = p[2] === "sync" ? await hub.roomSync(secret, body) : await hub.roomDelete(secret);
    return { ok: r.status < 400, status: r.status, json: async () => JSON.parse(JSON.stringify(r.body)) };
  };
  let T = 1000; const now = () => ++T;
  const cfg = { origin: "https://sync.test", room: "R".repeat(22), secret: "S".repeat(32), key: CR.newDataKey() };
  const device = (init) => { const st = { ...init }; const store = mkStore(); const eng = createEngine({ store, fetchFn, now, setT: () => 1, setI: () => 1, clearT() {}, clearI() {}, onRemote: (m, s) => { st[m] = s; } });
    const notifyAll = () => Object.keys(st).forEach((m) => eng.notify(m, st[m])); return { st, eng, store, notifyAll }; };
  return { cfg, device, calls, fetchFn, now };
}
const EMPTY = () => ({ tasks: [], health: {}, finance: {}, goals: [] });

test("dois dispositivos: ligar, receber tudo, editar, apagar e convergir", async () => {
  const { cfg, device } = setup();
  const P = device({ tasks: [{ id: "t1", title: "Pagar renda", quadrant: 1 }, { id: "t2", title: "Ligar" }], health: { meds: [{ id: "m1", name: "Vit D" }], hydration: { goalMl: 2000, log: [{ at: "09:00", ml: 250 }] } }, finance: { currency: "EUR", accounts: [{ id: "a", name: "Conta" }], transactions: [] }, goals: [] });
  P.eng.link(cfg); P.notifyAll(); assert.equal(await P.eng.sync(), true);
  const C = device(EMPTY()); C.eng.link(cfg); C.notifyAll(); assert.equal(await C.eng.sync(), true);
  assert.deepEqual(C.st.tasks.map((x) => x.title).sort(), ["Ligar", "Pagar renda"]); assert.equal(C.st.health.hydration.goalMl, 2000); assert.equal(C.st.finance.accounts[0].name, "Conta"); assert.equal(C.st.health.meds[0].name, "Vit D");
  // editar no computador → telemóvel
  C.st.tasks = C.st.tasks.map((x) => (x.id === "t1" ? { ...x, title: "Pagar renda (já)" } : x)); C.notifyAll(); await C.eng.sync(); await P.eng.sync();
  assert.equal(P.st.tasks.find((x) => x.id === "t1").title, "Pagar renda (já)");
  // apagar no telemóvel → computador (lápide)
  P.st.tasks = P.st.tasks.filter((x) => x.id !== "t2"); P.notifyAll(); await P.eng.sync(); await C.eng.sync();
  assert.deepEqual(C.st.tasks.map((x) => x.id), ["t1"]);
  // alterações concorrentes: ganha a mais recente; água: união das duas
  P.st.tasks = P.st.tasks.map((x) => ({ ...x, title: "A" })); P.notifyAll(); await P.eng.sync();
  C.st.tasks = C.st.tasks.map((x) => ({ ...x, title: "B" })); C.notifyAll(); await C.eng.sync(); await P.eng.sync();
  assert.equal(P.st.tasks[0].title, "B"); assert.equal(C.st.tasks[0].title, "B");
  P.st.health = { ...P.st.health, hydration: { ...P.st.health.hydration, log: [...P.st.health.hydration.log, { at: "10:00", ml: 300 }] } };
  C.st.health = { ...C.st.health, hydration: { ...C.st.health.hydration, log: [...C.st.health.hydration.log, { at: "11:00", ml: 200 }], goalMl: 2500 } };
  P.notifyAll(); C.notifyAll(); await P.eng.sync(); await C.eng.sync(); await P.eng.sync();
  assert.deepEqual(P.st.health.hydration.log.map((x) => x.ml).sort(), [200, 250, 300]); assert.deepEqual(C.st.health.hydration.log.map((x) => x.ml).sort(), [200, 250, 300]); assert.equal(P.st.health.hydration.goalMl, 2500);
  // estável: mais sincronizações não geram alterações
  const before = JSON.stringify([P.st, C.st]); await P.eng.sync(); await C.eng.sync(); P.notifyAll(); C.notifyAll(); await P.eng.sync(); await C.eng.sync(); assert.equal(JSON.stringify([P.st, C.st]), before);
  assert.equal(P.eng.status().state, "idle"); assert.equal(P.eng.status().pending, 0);
});
test("sincronização: dados existentes dos dois lados juntam-se (baseline) sem perder nada", async () => {
  const { cfg, device } = setup();
  const P = device({ ...EMPTY(), tasks: [{ id: "p1", title: "Do telemóvel" }] }); const C = device({ ...EMPTY(), tasks: [{ id: "c1", title: "Do browser" }] });
  P.eng.link(cfg); C.eng.link(cfg); P.notifyAll(); C.notifyAll(); await P.eng.sync(); await C.eng.sync(); await P.eng.sync();
  assert.deepEqual(P.st.tasks.map((x) => x.id).sort(), ["c1", "p1"]); assert.deepEqual(C.st.tasks.map((x) => x.id).sort(), ["c1", "p1"]);
});
test("sincronização: anexos grandes ficam no dispositivo; chave errada e desligar", async () => {
  const { cfg, device } = setup(); const att = [{ name: "foto", data: "data:image/jpeg;base64," + "Z".repeat(6000) }];
  const P = device({ ...EMPTY(), tasks: [{ id: "t", title: "Com foto", att }] }); P.eng.link(cfg); P.notifyAll(); await P.eng.sync();
  const C = device(EMPTY()); C.eng.link(cfg); C.notifyAll(); await C.eng.sync(); assert.equal(C.st.tasks[0].title, "Com foto"); assert.equal("att" in C.st.tasks[0], false);
  C.st.tasks = [{ ...C.st.tasks[0], title: "Editada" }]; C.notifyAll(); await C.eng.sync(); await P.eng.sync(); assert.equal(P.st.tasks[0].title, "Editada"); assert.equal(P.st.tasks[0].att[0].name, "foto");
  const X = device(EMPTY()); X.eng.link({ ...cfg, key: CR.newDataKey() }); X.notifyAll(); assert.equal(await X.eng.sync(), false); assert.equal(X.eng.status().error, "chave inválida");
  const Y = device(EMPTY()); Y.eng.link({ ...cfg, secret: "Q".repeat(32) }); Y.notifyAll(); assert.equal(await Y.eng.sync(), false); assert.equal(Y.eng.status().error, "sem autorização");
  await C.eng.unlink(); assert.equal(C.eng.isLinked(), false); assert.equal(C.store.getItem("vivaro:sync:cfg"), null);
});
test("sincronização: sem ligação guarda as alterações e envia depois", async () => {
  const { cfg, device, fetchFn } = setup(); let online = false;
  const store = mkStore(); const st = EMPTY(); const eng = createEngine({ store, fetchFn: (...a) => (online ? fetchFn(...a) : Promise.reject(new Error("offline"))), setT: () => 1, setI: () => 1, onRemote: (m, s) => { st[m] = s; } });
  eng.link(cfg); st.tasks = [{ id: "o", title: "offline" }]; Object.keys(st).forEach((m) => eng.notify(m, st[m]));
  assert.equal(await eng.sync(), false); assert.equal(eng.status().state, "error"); assert.equal(eng.status().pending, 1);
  online = true; assert.equal(await eng.sync(), true); assert.equal(eng.status().pending, 0);
  const C = device(EMPTY()); C.eng.link(cfg); C.notifyAll(); await C.eng.sync(); assert.equal(C.st.tasks[0].title, "offline");
});

import { computerBegin, phoneBegin } from "../src/sync/pairing.js";
import { qrMatrix, qrSvg } from "../src/sync/qr.js";
test("emparelhamento completo por QR e por código manual; servidor nunca vê as chaves", async () => {
  const hubs = new Map(); let seen = "";
  const fetchFn = async (url, init) => {
    const p = new URL(url).pathname.split("/").filter(Boolean); const id = p[1] || JSON.parse(init.body).pid;
    const hub = hubs.get(id) || hubs.set(id, new HubCore(new FakeStorage())).get(id); const body = init.body ? JSON.parse(init.body) : {}; seen += (init.body || "");
    const r = p[2] === "answer" ? await hub.pairAnswer(body) : init.method === "POST" ? await hub.pairCreate(body) : await hub.pairGet();
    return { ok: r.status < 400, status: r.status, json: async () => JSON.parse(JSON.stringify(r.body)) };
  };
  for (const manual of [false, true]) {
    const comp = await computerBegin("https://sync.test/", fetchFn); assert.equal(await comp.poll(), null);
    const ph = await phoneBegin(manual ? comp.pid : comp.qr, "https://sync.test", fetchFn); assert.equal(ph.viaQr, !manual);
    const cfg = await ph.authorize(null);
    const got = await comp.poll(); assert.equal(got.code, ph.code); const joined = await got.accept();
    assert.deepEqual(joined, { origin: "https://sync.test", room: cfg.room, secret: cfg.secret, key: cfg.key }); assert.ok(!seen.includes(cfg.key) && !seen.includes(cfg.secret));
  }
  const comp = await computerBegin("https://sync.test", fetchFn); const ph = await phoneBegin(comp.qr, "", fetchFn);
  const existing = { room: "R".repeat(22), secret: "S".repeat(32), key: CR.newDataKey() }; assert.equal((await ph.authorize(existing)).room, existing.room);
  await assert.rejects(() => phoneBegin("curto", "https://sync.test", fetchFn), /código inválido/); await assert.rejects(() => phoneBegin("a".repeat(20), "", fetchFn), /servidor/);
});
test("QR: tamanho certo, padrões de canto e SVG; texto demasiado longo recusado", () => {
  const m = qrMatrix("VIV1|x"); assert.equal(m.length, 21); assert.ok(m[0].slice(0, 7).every(Boolean) && m[6].slice(0, 7).every(Boolean) && !m[1][1] && m[2][2]);
  const q = CR.makeQr({ pid: "p".repeat(16), pk: "B".repeat(87), origin: "https://vivaro-sync.exemplo.workers.dev" }); const n = qrMatrix(q).length; assert.ok(n >= 41 && n <= 57);
  assert.match(qrSvg("abc"), /^<svg[^>]+viewBox="0 0 29 29"/); assert.throws(() => qrMatrix("x".repeat(300)), /longo/);
});
