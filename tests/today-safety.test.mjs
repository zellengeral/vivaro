import "./_setup.mjs";
import test from "node:test"; import assert from "node:assert/strict";
import { buildToday } from "../src/todayLogic.js";
import * as F from "../src/financeLogic.js";
import { encryptJson, decryptJson, setPin, verifyPin, hasPin, clearPin, runMigrations, SCHEMA_VERSION, daysSinceBackup, markBackup, safeSet } from "../src/safety.js";

test("Hoje: ordena por prioridade, separa atrasadas, ignora concluídas", () => {
  const now = new Date(2026, 11, 29, 10);
  const mk = (id, q, d, status = "pendente") => ({ id, title: id, quadrant: q, status, dueAt: d.toISOString() });
  const td = buildToday({ now, tasks: [mk("b", 2, new Date(2026, 11, 29, 9)), mk("a", 1, new Date(2026, 11, 29, 15)), mk("old", 3, new Date(2026, 11, 27, 9)), mk("done", 1, new Date(2026, 11, 29, 8), "concluido"), mk("amanha", 1, new Date(2026, 11, 30, 8))] });
  assert.deepEqual(td.focus.map((x) => x.id), ["a", "b", "old"]); assert.deepEqual(td.overdue.map((x) => x.id), ["old"]);
});
test("Hoje: medicamentos por tomar e água", () => {
  const now = new Date(2026, 11, 29, 10);
  const health = { meds: [{ id: "m", name: "X", times: ["08:00", "21:00"], stock: 100 }], medLog: [{ medId: "m", slot: "2026-12-29|08:00", status: "taken" }], hydration: { goalMl: 2000, log: [{ at: now.toISOString(), ml: 500 }, { at: new Date(2026, 11, 28).toISOString(), ml: 900 }] } };
  const td = buildToday({ now, health });
  assert.deepEqual(td.medsDue.map((x) => x.time), ["21:00"]); assert.equal(td.water.ml, 500); assert.equal(td.water.pct, 0.25);
});
test("Hoje: alerta de orçamento ≥80%", () => {
  const now = new Date(2026, 2, 15); let f = F.emptyFinance(); f.accounts = [{ id: "a", name: "C", openingCents: 0 }];
  f.budgets = [{ id: "b", categoryId: "c-leisure", limitCents: 10000 }];
  f = F.addTransaction(f, { type: "expense", amountCents: 8500, date: "2026-03-10", accountId: "a", categoryId: "c-leisure" });
  const td = buildToday({ now, finance: f }); assert.equal(td.budgetAlerts.length, 1); assert.equal(Math.round(td.budgetAlerts[0].pct * 100), 85);
});
test("cifra AES-GCM: ida e volta, palavra-passe errada falha", async () => {
  const pack = await encryptJson({ a: 1, t: "ç" }, "segredo123");
  assert.equal(pack.encrypted, true); assert.ok(!JSON.stringify(pack).includes("segredo"));
  assert.deepEqual(await decryptJson(pack, "segredo123"), { a: 1, t: "ç" });
  await assert.rejects(() => decryptJson(pack, "errada"), /errada|danificado/i);
});
test("PIN: guarda hash, verifica e remove", async () => {
  assert.equal(hasPin(), false); await setPin("1234"); assert.equal(hasPin(), true);
  assert.ok(!localStorage.getItem("vivaro:lock").includes("1234"));
  assert.equal(await verifyPin("1234"), true); assert.equal(await verifyPin("0000"), false);
  clearPin(); assert.equal(hasPin(), false);
});
test("migrações: cria snapshot e regista versão; idempotente", () => {
  localStorage.setItem("vivaro:tasks:v2", "[1]");
  const r = runMigrations(); assert.equal(r.to, SCHEMA_VERSION); assert.ok(localStorage.getItem("vivaro:premigrate"));
  assert.equal(localStorage.getItem("vivaro:schema"), String(SCHEMA_VERSION)); assert.equal(runMigrations().from, SCHEMA_VERSION);
});
test("backup: nunca → null; depois 0 dias", () => { localStorage.removeItem("vivaro:lastBackup"); assert.equal(daysSinceBackup(), null); markBackup(); assert.equal(daysSinceBackup(), 0); });
test("safeSet devolve false e sinaliza quando o armazenamento falha", () => {
  const orig = localStorage.setItem; let evt = null; globalThis.dispatchEvent = (e) => { evt = e; return true; };
  localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.equal(safeSet("k", "v"), false); assert.equal(evt.type, "vivaro:storage-error"); localStorage.setItem = orig;
});

import { localDayPlan, planToText, localWeekReview, reviewToText } from "../src/todayLogic.js";
test("plano do dia local: ordena, respeita almoço e prazos, não passa das 20h", () => {
  const now = new Date(2026, 11, 29, 10, 0);
  const mk = (id, q, d) => ({ id, title: id, quadrant: q, status: "pendente", dueAt: d.toISOString() });
  const tasks = [mk("A-q1", 1, new Date(2026, 11, 29, 9, 0)), mk("B-q2", 2, new Date(2026, 11, 29, 9, 0)), mk("reuniao", 1, new Date(2026, 11, 29, 15, 30)), mk("velha", 2, new Date(2026, 11, 27, 9, 0))];
  const health = { meds: [{ id: "m", name: "Vit D", times: ["21:00"], stock: 9 }], medLog: [] };
  const td = buildToday({ now, tasks, health });
  const p = localDayPlan(td, now);
  const times = p.items.map((i) => i.time); assert.deepEqual(times, [...times].sort());
  assert.equal(p.items.find((i) => i.text === "reuniao").time, "15:30");
  assert.equal(p.items[0].text, "velha"); // atrasadas primeiro
  p.items.filter((i) => i.kind === "task" && !i.deadline).forEach((i) => { const m = +i.time.slice(0, 2) * 60 + +i.time.slice(3); assert.ok(!(m > 12 * 60 + 30 - (i.dur || 0) && m < 13 * 60 + 30), `${i.text} cai no almoço`); assert.ok(m + i.dur <= 20 * 60); });
  assert.ok(p.items.some((i) => i.kind === "med" && i.time === "21:00")); assert.match(planToText(p), /Vit D/);
});
test("plano do dia local: o excesso fica para amanhã", () => {
  const now = new Date(2026, 11, 29, 17, 0);
  const tasks = Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, title: `t${i}`, quadrant: 1, status: "pendente", dueAt: new Date(2026, 11, 29, 9).toISOString() }));
  const p = localDayPlan(buildToday({ now, tasks }), now); assert.ok(p.later.length > 0); assert.ok(p.items.length + p.later.length === 6);
});
test("revisão semanal local", () => {
  const now = new Date(2026, 11, 29, 10);
  const tasks = [{ id: "1", title: "a", status: "concluido", completedAt: new Date(2026, 11, 27).toISOString(), createdAt: new Date(2026, 11, 20).toISOString() }, { id: "2", title: "velha", status: "pendente", quadrant: 1, dueAt: new Date(2026, 11, 20).toISOString() }, { id: "3", title: "futura", status: "pendente", quadrant: 2, dueAt: new Date(2027, 0, 2).toISOString() }];
  const health = { meds: [{ id: "m", name: "X", times: ["08:00"] }], medLog: [{ medId: "m", slot: "2026-12-28|08:00", status: "taken" }, { medId: "m", slot: "2026-12-29|08:00", status: "taken" }] };
  const r = localWeekReview({ tasks, health, now }); const txt = reviewToText(r);
  assert.match(txt, /Concluiu 1 tarefa/); assert.match(txt, /1 tarefa em atraso.*velha/); assert.match(txt, /2\/7/); assert.deepEqual(r.next, ["velha", "futura"]);
});

import { hashKey, cacheGet, cachePut, bumpAiUsage, aiUsageToday, bumpLocal, usageStats, resetUsage } from "../src/safety.js";
test("cache de IA: acerta, expira e é limitada", () => {
  localStorage.removeItem("vivaro:aiCache");
  const k = hashKey("pedido A"); assert.notEqual(k, hashKey("pedido B")); assert.equal(cacheGet(k), null);
  cachePut(k, "resposta", 1000); assert.equal(cacheGet(k, 2000), "resposta"); assert.equal(cacheGet(k, 1000 + 4 * 86400000), null);
  for (let i = 0; i < 60; i++) cachePut(hashKey("x" + i), "v" + i, 5000);
  assert.ok(JSON.parse(localStorage.getItem("vivaro:aiCache")).length <= 40); assert.equal(cacheGet(hashKey("x59"), 5001), "v59");
  cachePut("vazio", "", 1); assert.equal(cacheGet("vazio", 2), null);
});
test("contador de uso de IA reinicia por dia", () => {
  localStorage.removeItem("vivaro:aiUsage"); bumpAiUsage("x", "2026-01-01"); bumpAiUsage("x", "2026-01-01"); assert.equal(aiUsageToday("2026-01-01"), 2); assert.equal(aiUsageToday("2026-01-02"), 0); bumpAiUsage("y", "2026-01-02"); assert.equal(aiUsageToday("2026-01-02"), 1);
});

test("contadores por função e percentagem resolvida localmente", () => {
  resetUsage(); bumpAiUsage("tarefa"); bumpAiUsage("tarefa"); bumpAiUsage("cardapio"); bumpLocal("assistente"); bumpLocal("assistente"); bumpLocal("captura"); bumpLocal("captura"); bumpLocal("captura"); bumpLocal("captura");
  const s = usageStats(); assert.equal(s.ai, 3); assert.equal(s.local, 6); assert.equal(s.pctLocal, 67); assert.equal(s.byFn.tarefa.total, 2); assert.equal(s.byLocal.captura, 4);
  resetUsage(); assert.equal(usageStats().pctLocal, null);
});
