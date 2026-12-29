import "./_setup.mjs";
import test from "node:test"; import assert from "node:assert/strict";
import { answerLocal } from "../src/intents.js";
import { findTemplate, learnTemplate, clearLearned, TEMPLATES, templateResult, learnedCount } from "../src/templates.js";
import { habitTime, applyHabitTime, habitSuggestions } from "../src/habits.js";
import { conceptScore, dice, hasConcept } from "../src/fuzzy.js";
import * as F from "../src/financeLogic.js";

const now = new Date(2026, 11, 29, 10, 0);
const T = (id, title, over = {}) => ({ id, title, status: "pendente", quadrant: 2, dueAt: null, ...over });
const fin = () => { let f = F.emptyFinance(); f.accounts = [{ id: "a", name: "Conta", openingCents: 100000 }];
  f = F.addTransaction(f, { type: "expense", amountCents: 2500, date: "2026-12-10", accountId: "a", categoryId: "c-food-market", description: "Continente" });
  f = F.addTransaction(f, { type: "expense", amountCents: 1200, date: "2026-12-20", accountId: "a", categoryId: "c-food-rest", description: "Almoço" });
  f = F.addTransaction(f, { type: "expense", amountCents: 4000, date: "2026-12-28", accountId: "a", categoryId: "c-transport-fuel", description: "Galp" });
  f = F.addTransaction(f, { type: "expense", amountCents: 9900, date: "2026-11-15", accountId: "a", categoryId: "c-food-market", description: "Continente" });
  f = F.addTransaction(f, { type: "income", amountCents: 150000, date: "2026-12-01", accountId: "a", categoryId: "c-salary", description: "Salário" }); return f; };

test("fuzzy: sinónimos, plurais e gralhas", () => {
  assert.equal(conceptScore("Marcar dentista", ["consulta"]), 1); assert.equal(conceptScore("organizar viagens a Madrid", ["viagem"]), 1);
  assert.equal(conceptScore("comprar pão", ["viagem"]), 0); assert.ok(dice("supermercado", "supermecado") > 0.8); assert.ok(hasConcept("quanta água bebi", "agua"));
});
test("assistente local: tarefas", () => {
  const tasks = [T("1", "Pagar renda", { dueAt: new Date(2026, 11, 29, 15).toISOString(), quadrant: 1 }), T("2", "Ir ao dentista", { dueAt: new Date(2026, 11, 30, 9).toISOString() }), T("3", "Velha", { dueAt: new Date(2026, 11, 20, 9).toISOString() }), T("4", "Feita", { status: "concluido", dueAt: new Date(2026, 11, 29).toISOString() })];
  const ctx = { tasks, now };
  let r = answerLocal("O que tenho hoje?", ctx).text; assert.match(r, /Pagar renda/); assert.match(r, /Velha/); assert.doesNotMatch(r, /Feita/);
  assert.match(answerLocal("o que tenho amanhã", ctx).text, /dentista/);
  assert.match(answerLocal("tarefas em atraso", ctx).text, /1 tarefa em atraso[\s\S]*Velha/);
  assert.match(answerLocal("quais as tarefas urgentes?", ctx).text, /Pagar renda/);
  assert.match(answerLocal("qual a próxima tarefa", ctx).text, /Velha|Pagar/);
  assert.match(answerLocal("quantas tarefas tenho?", ctx).text, /3 tarefas abertas/);
});
test("assistente local: finanças", () => {
  const ctx = { finance: fin(), now };
  assert.match(answerLocal("quanto gastei este mês?", ctx).text, /Gastou 77,00/); // 25+12+40
  assert.match(answerLocal("quanto gastei em comida este mês", ctx).text, /37,00.*Alimentação/);
  assert.match(answerLocal("quanto gastei em combustível", ctx).text, /40,00/);
  assert.match(answerLocal("quanto gastei no mês passado", ctx).text, /99,00/);
  assert.match(answerLocal("quanto recebi este mês?", ctx).text, /1\.?500,00/);
  assert.match(answerLocal("qual é o meu saldo?", ctx).text, /Saldo atual/);
});
test("assistente local: saúde e objetivos", () => {
  const health = { meds: [{ id: "m", name: "Vit D", times: ["08:00", "21:00"], stock: 100 }], medLog: [{ medId: "m", slot: "2026-12-29|08:00", status: "taken" }], hydration: { goalMl: 2000, log: [{ at: now.toISOString(), ml: 500 }] }, vitals: [{ at: "2026-12-01T08:00:00Z", weight: 80 }, { at: "2026-12-20T08:00:00Z", weight: 78.5 }] };
  assert.match(answerLocal("quanta água bebi hoje?", { health, now }).text, /500 ml de 2000.*Faltam 1500/);
  assert.match(answerLocal("qual a próxima toma?", { health, now }).text, /21:00.*Vit D/);
  assert.match(answerLocal("qual o meu peso atual", { health, now }).text, /78.5 kg/);
  assert.match(answerLocal("como estão os meus objetivos?", { goals: [{ id: "g", title: "Correr", processes: [{ actions: [{ done: true }, { done: false }] }] }], now }).text, /Correr: 1\/2/);
});
test("assistente local: ações (criar e concluir) e FAQ", () => {
  const c = answerLocal("cria tarefa ligar ao banco amanhã às 10h", { tasks: [], now }); assert.equal(c.action.type, "quick"); assert.equal(c.action.parsed.title, "Ligar ao banco");
  const d = answerLocal("conclui pagar renda", { tasks: [T("1", "Pagar renda"), T("2", "Ligar ao banco")], now }); assert.deepEqual(d.action, { type: "complete", id: "1" });
  assert.match(answerLocal("como faço backup?", { now }).text, /Backup/); assert.match(answerLocal("o que sabes fazer?", { now }).text, /sem IA/);
});
test("assistente local: o que não percebe vai para a IA (null)", () => {
  assert.equal(answerLocal("ajuda-me a decidir entre dois empregos", { tasks: [], now }), null);
  assert.equal(answerLocal("escreve um email ao meu senhorio", { now }), null);
  assert.equal(answerLocal("", { now }), null);
  assert.equal(answerLocal("como está o meu dia de amanhã na agenda", { tasks: [], now }).text.includes("Gemini"), false); // "ia" dentro de "dia" não é a FAQ da IA
});
test("modelos: incluídos e variações de escrita", () => {
  assert.equal(findTemplate("Organizar viagem a Madrid").id, "viagem"); assert.equal(findTemplate("marcar dentista").id, "consulta");
  assert.equal(findTemplate("Fazer o IRS").id, "irs"); assert.equal(findTemplate("renovar cartão de cidadão").id, "documentos");
  assert.equal(findTemplate("regar plantas", []), null); assert.equal(findTemplate("ab"), null);
  const r = templateResult(TEMPLATES[0]); assert.equal(r.source, "template"); assert.ok(r.subtasks.length >= 5);
  TEMPLATES.forEach((t) => assert.ok(t.subtasks.length >= 4 && t.keys.length));
});
test("modelos aprendidos com a IA", () => {
  clearLearned(); assert.equal(findTemplate("Regar as plantas da varanda"), null);
  assert.equal(learnTemplate("Regar plantas", { quadrant: 3, subtasks: ["Encher o regador", "Regar a varanda", "Regar as de interior"] }), true);
  const t = findTemplate("regar as plantas da varanda"); assert.ok(t && t.learned); assert.equal(t.subtasks.length, 3);
  assert.equal(learnTemplate("uma frase muito longa que não deve ser aprendida por ter muitas palavras", { subtasks: ["a", "b", "c"] }), false);
  assert.equal(learnTemplate("Curto", { subtasks: ["só", "dois"] }), false); assert.equal(learnedCount(), 1);
  clearLearned(); assert.equal(learnedCount(), 0);
});
test("hábitos: hora habitual de uma tarefa", () => {
  const h = (d, hr) => T(String(Math.random()), "Ir ao ginásio", { dueAt: new Date(2026, 11, d, hr, 0).toISOString() });
  const tasks = [h(1, 18), h(8, 18), h(15, 19)];
  assert.equal(habitTime("Ir ao ginásio", tasks), "18:00"); assert.equal(habitTime("Outra coisa", tasks), null); assert.equal(habitTime("Ir ao ginásio", [h(1, 18)]), null);
  const p = applyHabitTime({ type: "task", title: "Ir ao ginásio", dueAt: new Date(2026, 11, 30, 9).toISOString(), hasTime: false }, tasks); assert.equal(p.habit, "18:00"); assert.equal(new Date(p.dueAt).getHours(), 18);
  assert.equal(applyHabitTime({ type: "task", title: "Ir ao ginásio", hasTime: true }, tasks).habit, undefined);
});
test("hábitos: sugestões de pagamento mensal e de tarefa repetida", () => {
  localStorage.removeItem("vivaro:habitDismissed");
  let f = F.emptyFinance(); f.accounts = [{ id: "a", name: "C", openingCents: 0 }];
  ["2026-10-01", "2026-11-01", "2026-12-02"].forEach((d) => { f = F.addTransaction(f, { type: "expense", amountCents: 60000, date: d, accountId: "a", description: "Renda casa", categoryId: "c-home-rent" }); });
  f = F.addTransaction(f, { type: "expense", amountCents: 500, date: "2026-12-05", accountId: "a", description: "Café" });
  const tasks = [0, 7, 14, 21].map((i) => T("w" + i, "Regar plantas", { createdAt: new Date(2026, 11, 1 + i).toISOString(), dueAt: new Date(2026, 11, 1 + i, 10).toISOString(), status: i === 21 ? "pendente" : "concluido" }));
  const s = habitSuggestions({ tasks, finance: f, now, skip: [] });
  const pay = s.find((x) => x.kind === "recurring_payment"), rep = s.find((x) => x.kind === "recurring_task");
  assert.ok(pay && pay.payload.cents === 60000 && pay.payload.date === "2027-01-02" || pay.payload.date === "2027-01-01" || /^2027-01-0/.test(pay.payload.date));
  assert.ok(rep && rep.payload.recurrence.type === "weekly" && rep.payload.taskId === "w21");
  assert.ok(!s.some((x) => /Café/.test(x.text)));
  assert.equal(habitSuggestions({ tasks, finance: f, now, skip: [pay.id, rep.id] }).length, 0);
  const f2 = { ...f, recurrences: [{ id: "r", description: "Renda casa" }] }; assert.ok(!habitSuggestions({ tasks: [], finance: f2, now, skip: [] }).some((x) => x.kind === "recurring_payment"));
});
test("assistente local: orçamentos e faturas não rebentam", () => {
  let f = fin(); f.budgets = [{ id: "b", categoryId: "c-food-market", limitCents: 10000 }];
  const o = answerLocal("como estão os orçamentos?", { finance: f, now }); assert.ok(o === null || /Orçamentos|Ainda não/.test(o.text));
  const b = answerLocal("quais os orçamentos deste mês", { finance: f, now }); assert.match(b.text, /Alimentação|Supermercado|25,00/);
  const i = answerLocal("quais as faturas do cartão por pagar", { finance: f, now }); assert.match(i.text, /Não há faturas/);
});
