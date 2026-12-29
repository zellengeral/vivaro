import test from "node:test"; import assert from "node:assert/strict";
import { parseQuick, extractWhen, parseAmount } from "../src/quickParse.js";
const now = new Date(2026, 11, 29, 10, 0); // terça 29/12/2026 10:00
const loc = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

test("tarefa: amanhã às 10h", () => { const r = parseQuick("Pagar renda amanhã às 10h", now); assert.equal(r.type, "task"); assert.equal(r.title, "Pagar renda"); assert.equal(loc(r.dueAt), "2026-12-30 10:00"); assert.ok(r.hasTime); });
test("tarefa: dia da semana e hora com minutos e período", () => {
  let r = parseQuick("reunião com cliente sexta às 14h30", now); assert.equal(loc(r.dueAt), "2027-01-01 14:30"); assert.equal(r.category, "profissional"); assert.equal(r.title, "Reunião com cliente");
  r = parseQuick("ligar ao médico quinta às 8 da noite", now); assert.equal(loc(r.dueAt), "2026-12-31 20:00");
  r = parseQuick("dentista na próxima segunda", now); assert.equal(loc(r.dueAt), "2027-01-04 09:00"); assert.ok(!r.hasTime);
});
test("tarefa: datas absolutas e relativas", () => {
  assert.equal(loc(parseQuick("renovar seguro dia 15", now).dueAt), "2027-01-15 09:00");
  assert.equal(loc(parseQuick("renovar passaporte 05/03", now).dueAt), "2027-03-05 09:00");
  assert.equal(loc(parseQuick("enviar fatura em 3 dias", now).dueAt), "2027-01-01 09:00");
  assert.equal(loc(parseQuick("tomar café às 15:30", now).dueAt), "2026-12-29 15:30");
  assert.equal(loc(parseQuick("acordar às 7h", now).dueAt), "2026-12-30 07:00"); // hora já passou → amanhã
  assert.equal(loc(parseQuick("ver o forno em 2 horas", now).dueAt), "2026-12-29 12:00");
});
test("tarefa: sem data, urgência, recorrência, prefixos", () => {
  let r = parseQuick("comprar leite", now); assert.equal(r.dueAt, null); assert.equal(r.title, "Comprar leite");
  r = parseQuick("lembra-me de enviar o relatório urgente amanhã", now); assert.equal(r.quadrant, 1); assert.equal(r.title, "Enviar o relatório urgente"); assert.equal(r.category, "profissional");
  r = parseQuick("regar as plantas todos os dias às 8h", now); assert.deepEqual(r.recurrence, { type: "daily" }); assert.equal(r.title, "Regar as plantas");
  assert.equal(parseQuick("   ", now), null);
});
test("despesa e receita", () => {
  let r = parseQuick("gastei 12,50 no café", now); assert.deepEqual([r.type, r.cents, r.description, r.date], ["expense", 1250, "Café", "2026-12-29"]);
  r = parseQuick("paguei 1.234,56€ renda", now); assert.equal(r.cents, 123456); assert.equal(r.description, "Renda");
  r = parseQuick("recebi 1200 euros salário", now); assert.deepEqual([r.type, r.cents, r.description], ["income", 120000, "Salário"]);
  r = parseQuick("comprei pão 2€ ontem", now); assert.equal(r.date, "2026-12-28"); assert.equal(r.cents, 200);
  r = parseQuick("/despesa 30 gasolina", now); assert.deepEqual([r.type, r.cents, r.description], ["expense", 3000, "Gasolina"]);
  assert.equal(parseQuick("gastei muito", now).type, "task"); // sem valor → tarefa, nada se perde
});
test("água", () => {
  assert.equal(parseQuick("bebi 300 ml", now).ml, 300); assert.equal(parseQuick("bebi 1,5 l de água", now).ml, 1500); assert.equal(parseQuick("500ml de água", now).ml, 500);
  assert.equal(parseQuick("/agua 250", now).ml, 250); assert.equal(parseQuick("bebi um copo de água", now).ml, 250);
  assert.equal(parseQuick("comprar 2 l de leite", now).type, "task");
});
test("parseAmount", () => { assert.equal(parseAmount("custou 9,99€").cents, 999); assert.equal(parseAmount("sem valor"), null); });
