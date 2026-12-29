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
