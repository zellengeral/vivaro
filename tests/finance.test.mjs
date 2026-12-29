import test from "node:test"; import assert from "node:assert/strict";
import * as F from "../src/financeLogic.js";

test("toCents aceita formatos PT e EN", () => {
  assert.equal(F.toCents("12,50"), 1250); assert.equal(F.toCents("1.234,56"), 123456);
  assert.equal(F.toCents("1,234.56"), 123456); assert.equal(F.toCents("-3,5"), -350); assert.equal(F.toCents(""), 0);
});
test("prestações dividem o resto na 1.ª e somam o total", () => {
  let f = F.emptyFinance(); f.accounts = [{ id: "a", name: "C", openingCents: 0 }];
  f = F.addTransaction(f, { type: "expense", amountCents: 10000, date: "2026-01-10", accountId: "a", installments: 3 });
  const v = f.transactions.map((x) => x.amountCents);
  assert.equal(v.reduce((a, b) => a + b, 0), 10000); assert.equal(v.length, 3); assert.ok(v[0] >= v[1]);
});
test("categoryBreakdown soma subcategorias no pai e ordena", () => {
  let f = F.emptyFinance(); f.accounts = [{ id: "a", name: "C", openingCents: 0 }];
  const add = (cat, c) => { f = F.addTransaction(f, { type: "expense", amountCents: c, date: "2026-03-05", accountId: "a", categoryId: cat }); };
  add("c-food-market", 3000); add("c-food-rest", 2000); add("c-leisure", 1000);
  const b = F.categoryBreakdown(f, "2026-03");
  assert.equal(b[0].id, "c-food"); assert.equal(b[0].cents, 5000); assert.equal(b[1].cents, 1000);
});
test("monthCompare compara com o mês anterior", () => {
  let f = F.emptyFinance(); f.accounts = [{ id: "a", name: "C", openingCents: 0 }];
  f = F.addTransaction(f, { type: "expense", amountCents: 500, date: "2026-02-10", accountId: "a" });
  f = F.addTransaction(f, { type: "expense", amountCents: 800, date: "2026-03-10", accountId: "a" });
  const c = F.monthCompare(f, "2026-03"); assert.equal(c.expense, 800); assert.equal(c.prevExpense, 500);
});
test("parseCsv: ; com vírgula decimal, datas dd/mm/aaaa, débito/crédito", () => {
  const r = F.parseCsv("Data mov.;Descrição;Montante\n05/03/2026;\"Café; Lisboa\";-2,50\n06/03/2026;Salário;1.200,00\nlixo;x;y\n");
  assert.equal(r.rows.length, 2); assert.equal(r.skipped, 1);
  assert.deepEqual(r.rows[0], { date: "2026-03-05", description: "Café; Lisboa", cents: -250 }); assert.equal(r.rows[1].cents, 120000);
  const d = F.parseCsv("date,description,debit,credit\n2026-03-01,Renda,500.00,\n2026-03-02,Reembolso,,20.00");
  assert.equal(d.rows[0].cents, -50000); assert.equal(d.rows[1].cents, 2000);
});
test("importCsvRows ignora duplicados e é idempotente", () => {
  let f = F.emptyFinance(); f.accounts = [{ id: "a", name: "C", openingCents: 0 }];
  const rows = [{ date: "2026-03-05", description: "Café", cents: -250 }, { date: "2026-03-06", description: "Salário", cents: 100000 }];
  const r1 = F.importCsvRows(f, rows, "a"); assert.equal(r1.added, 2);
  const r2 = F.importCsvRows(r1.fin, rows, "a"); assert.equal(r2.added, 0); assert.equal(r2.dup, 2);
  assert.equal(r2.fin.transactions.length, 2);
  assert.equal(r1.fin.transactions.find((x) => x.description === "Café").type, "expense");
});

test("normMerchant limpa ruído bancário", () => {
  assert.equal(F.normMerchant("COMPRA 1234 CONTINENTE MODELO LISBOA"), "continente modelo");
  assert.equal(F.normMerchant("Pagamento MB WAY Café Águia"), "cafe aguia");
});
test("suggestCategory: regras incluídas, aprendidas e tipo certo", () => {
  const f = F.emptyFinance();
  assert.equal(F.suggestCategory(f, "Pingo Doce Oeiras"), "c-food-market");
  assert.equal(F.suggestCategory(f, "GALP Castanheira"), "c-transport-fuel");
  assert.equal(F.suggestCategory(f, "Netflix.com"), "c-leisure");
  assert.equal(F.suggestCategory(f, "Salário Dezembro", "income"), "c-salary");
  assert.equal(F.suggestCategory(f, "Salário Dezembro", "expense"), null);
  assert.equal(F.suggestCategory(f, "xyz desconhecido"), null);
  assert.equal(F.suggestCategory(f, "Metro Lisboa"), "c-transport-pub");
});
test("learnCategory: aprende, substitui e sobrepõe as regras incluídas", () => {
  let f = F.emptyFinance();
  f = F.learnCategory(f, "Padaria Ribeiro 123", "c-food-market");
  assert.equal(F.suggestCategory(f, "PADARIA RIBEIRO 987"), "c-food-market");
  f = F.learnCategory(f, "Padaria Ribeiro", "c-food-rest");
  assert.equal(F.suggestCategory(f, "padaria ribeiro"), "c-food-rest"); assert.equal(f.catRules.length, 1);
  f = F.learnCategory(f, "Continente", "c-shop"); assert.equal(F.suggestCategory(f, "continente bom dia"), "c-shop");
  assert.equal(F.learnCategory(f, "", "c-shop"), f);
  assert.equal(F.normalizeFinance(JSON.parse(JSON.stringify(f))).catRules.length, 2);
});
test("importCsvRows categoriza automaticamente", () => {
  let f = F.emptyFinance(); f.accounts = [{ id: "a", name: "C", openingCents: 0 }];
  const r = F.importCsvRows(f, [{ date: "2026-03-05", description: "Continente Colombo", cents: -2500 }, { date: "2026-03-06", description: "Vencimento", cents: 100000 }, { date: "2026-03-07", description: "Coisa estranha", cents: -100 }], "a");
  assert.equal(r.categorized, 2);
  assert.equal(r.fin.transactions.find((x) => x.description === "Continente Colombo").categoryId, "c-food-market");
  assert.equal(r.fin.transactions.find((x) => x.description === "Vencimento").categoryId, "c-salary");
  assert.equal(r.fin.transactions.find((x) => x.description === "Coisa estranha").categoryId, null);
});
