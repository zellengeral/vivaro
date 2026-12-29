// Lógica do módulo financeiro (funções puras, sem React). Valores monetários SEMPRE em inteiros (centavos).
// O modelo espelha o esquema SQLite descrito em FINANCAS-SQLITE.md, para uma migração futura sem surpresas.

export const FIN_KEY = "vivaro:finance:v1";

export const uidF = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/* ------------------------------ dinheiro ------------------------------ */
// "12,50" | "12.50" | "1.234,56" | "1,234.56" → 1250 / 123456 (centavos)
export function toCents(input) {
  let s = String(input ?? "").replace(/[^\d,.\-]/g, "");
  if (!s) return 0;
  const neg = s.startsWith("-");
  s = s.replace(/-/g, "");
  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  const decPos = Math.max(lastComma, lastDot);
  let intPart = s, frac = "";
  if (decPos >= 0) {
    const tail = s.slice(decPos + 1);
    // separador decimal se houver 1–2 dígitos depois dele (ou se for o único tipo de separador com ≠3 dígitos)
    const onlyOneSep = lastComma < 0 || lastDot < 0;
    if (tail.length <= 2 || (!onlyOneSep) || tail.length !== 3) { intPart = s.slice(0, decPos); frac = tail; }
  }
  intPart = intPart.replace(/[.,]/g, "");
  const v = Math.round(parseFloat(`${intPart || "0"}.${(frac + "00").slice(0, 2)}`) * 100 + (frac.length > 2 && Number(frac[2]) >= 5 ? 1 : 0));
  return neg ? -v : v;
}

export function fmtMoney(cents, currency = "EUR", locale = "pt-PT") {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format((cents || 0) / 100);
  } catch (e) {
    return `${((cents || 0) / 100).toFixed(2)} ${currency}`;
  }
}

/* ------------------------------ datas (ISO yyyy-mm-dd, sem fuso) ------------------------------ */
const p2 = (n) => String(n).padStart(2, "0");
export const isoOf = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const todayISO = () => isoOf(new Date());
export const parseISO = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
export const daysInMonth = (y, m) => new Date(y, m, 0).getDate(); // m = 1..12
export const monthOf = (iso) => iso.slice(0, 7);
export function addMonthsISO(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const tot = (y * 12 + (m - 1)) + n;
  const ny = Math.floor(tot / 12), nm = (tot % 12) + 1;
  return `${ny}-${p2(nm)}-${p2(Math.min(d, daysInMonth(ny, nm)))}`;
}
export const addMonthKey = (key, n) => addMonthsISO(`${key}-01`, n).slice(0, 7);
export function addDaysISO(iso, n) { const d = parseISO(iso); d.setDate(d.getDate() + n); return isoOf(d); }
export const endOfMonthISO = (key) => { const [y, m] = key.split("-").map(Number); return `${key}-${p2(daysInMonth(y, m))}`; };

/* ------------------------------ cartões: fatura ------------------------------ */
// Mês da fatura (mês em que o ciclo FECHA). Compra depois do dia de fecho entra na fatura seguinte.
export function invoiceMonth(card, dateISO) {
  const [y, m, d] = dateISO.split("-").map(Number);
  const closing = Math.min(card.closingDay || 31, daysInMonth(y, m));
  return d > closing ? addMonthKey(dateISO.slice(0, 7), 1) : dateISO.slice(0, 7);
}
// Vencimento: se o dia de vencimento é maior que o de fecho, vence no próprio mês; senão, no mês seguinte.
export function invoiceDueDate(card, invMonth) {
  const key = (card.dueDay || 1) > (card.closingDay || 1) ? invMonth : addMonthKey(invMonth, 1);
  const [y, m] = key.split("-").map(Number);
  return `${key}-${p2(Math.min(card.dueDay || 1, daysInMonth(y, m)))}`;
}

/* ------------------------------ estado inicial ------------------------------ */
const CAT = (id, name, kind, parentId = null) => ({ id, name, kind, parentId });
export const DEFAULT_CATEGORIES = [
  CAT("c-food", "Alimentação", "expense"), CAT("c-food-market", "Supermercado", "expense", "c-food"), CAT("c-food-rest", "Restaurantes", "expense", "c-food"),
  CAT("c-home", "Casa", "expense"), CAT("c-home-rent", "Renda / Prestação", "expense", "c-home"), CAT("c-home-util", "Luz, água e gás", "expense", "c-home"), CAT("c-home-net", "Internet e telefone", "expense", "c-home"),
  CAT("c-transport", "Transporte", "expense"), CAT("c-transport-fuel", "Combustível", "expense", "c-transport"), CAT("c-transport-pub", "Transportes públicos", "expense", "c-transport"),
  CAT("c-health", "Saúde", "expense"), CAT("c-leisure", "Lazer", "expense"), CAT("c-edu", "Educação", "expense"), CAT("c-shop", "Compras", "expense"), CAT("c-other-x", "Outras despesas", "expense"),
  CAT("c-salary", "Salário", "income"), CAT("c-extra", "Rendimentos extra", "income"), CAT("c-invest", "Investimentos", "income"), CAT("c-other-i", "Outras receitas", "income"),
];

export function emptyFinance() {
  return {
    currency: "EUR",
    accounts: [], cards: [], categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    transactions: [], recurrences: [], budgets: [], goals: [], goalDeposits: [], catRules: [],
  };
}

export function normalizeFinance(f) {
  const base = emptyFinance();
  if (!f || typeof f !== "object") return base;
  const arr = (k) => (Array.isArray(f[k]) ? f[k] : base[k]);
  return { ...base, ...f, currency: f.currency || "EUR", accounts: arr("accounts"), cards: arr("cards"), categories: Array.isArray(f.categories) && f.categories.length ? f.categories : base.categories,
    transactions: arr("transactions"), recurrences: arr("recurrences"), budgets: arr("budgets"), goals: arr("goals"), goalDeposits: arr("goalDeposits"), catRules: Array.isArray(f.catRules) ? f.catRules.filter((r) => r && r.key && r.categoryId) : [] };
}

/* ------------------------------ saldos ------------------------------ */
// Efeito de uma transação no saldo de uma conta (compras no cartão não mexem na conta: só o pagamento da fatura).
function effectOn(tx, accountId) {
  const a = tx.amountCents;
  if (tx.type === "income") return tx.accountId === accountId ? a : 0;
  if (tx.type === "expense") return tx.accountId === accountId ? -a : 0; // cardId definido ⇒ accountId nulo
  if (tx.type === "transfer") return (tx.accountId === accountId ? -a : 0) + (tx.toAccountId === accountId ? a : 0);
  if (tx.type === "card_payment") return tx.accountId === accountId ? -a : 0;
  return 0;
}

// Saldo por conta. Atual = só efetivadas. Previsto (upTo) = + planeadas até à data + faturas por pagar que vencem até à data.
export function accountBalances(fin, { upTo = null, today = todayISO() } = {}) {
  const out = {};
  fin.accounts.forEach((a) => {
    let bal = a.openingCents || 0;
    fin.transactions.forEach((tx) => {
      if (tx.status === "done") bal += effectOn(tx, a.id);
      else if (upTo && tx.date <= upTo && !(tx.type === "expense" && tx.cardId)) bal += effectOn(tx, a.id);
    });
    out[a.id] = bal;
  });
  if (upTo) {
    // faturas ainda por pagar com vencimento até upTo saem da conta pagadora do cartão
    computeInvoices(fin).forEach((inv) => {
      const card = fin.cards.find((c) => c.id === inv.cardId);
      if (!card || !card.payAccountId || !(card.payAccountId in out)) return;
      if (inv.remainingCents > 0 && inv.dueDate <= upTo) out[card.payAccountId] -= inv.remainingCents;
    });
  }
  return out;
}
export const sumValues = (o) => Object.values(o).reduce((s, v) => s + v, 0);

/* ------------------------------ faturas e limite ------------------------------ */
export function computeInvoices(fin) {
  const map = {};
  const get = (cardId, month) => {
    const k = `${cardId}|${month}`;
    if (!map[k]) {
      const card = fin.cards.find((c) => c.id === cardId);
      map[k] = { key: k, cardId, month, totalCents: 0, paidCents: 0, dueDate: card ? invoiceDueDate(card, month) : `${month}-28` };
    }
    return map[k];
  };
  fin.transactions.forEach((tx) => {
    if (!tx.cardId || !tx.invoiceMonth) return;
    if (tx.type === "expense") get(tx.cardId, tx.invoiceMonth).totalCents += tx.amountCents;
    if (tx.type === "card_payment" && tx.status === "done") get(tx.cardId, tx.invoiceMonth).paidCents += tx.amountCents;
  });
  return Object.values(map).map((i) => ({ ...i, remainingCents: Math.max(0, i.totalCents - i.paidCents) })).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
}

// Limite usado = tudo o que foi comprado no cartão (incl. parcelas futuras) menos o que já foi pago em faturas.
export function cardUsed(fin, cardId) {
  let used = 0;
  fin.transactions.forEach((tx) => {
    if (tx.cardId !== cardId) return;
    if (tx.type === "expense") used += tx.amountCents;
    if (tx.type === "card_payment" && tx.status === "done") used -= tx.amountCents;
  });
  return Math.max(0, used);
}

/* ------------------------------ resultados, orçamentos, metas ------------------------------ */
// Resultado por competência: receitas e despesas (transferências e pagamento de fatura NÃO entram ⇒ sem dupla contagem).
export function monthResult(fin, key) {
  const r = { incomeDone: 0, expenseDone: 0, incomeAll: 0, expenseAll: 0 };
  fin.transactions.forEach((tx) => {
    if (monthOf(tx.date) !== key) return;
    if (tx.type === "income") { r.incomeAll += tx.amountCents; if (tx.status === "done") r.incomeDone += tx.amountCents; }
    if (tx.type === "expense") { r.expenseAll += tx.amountCents; if (tx.status === "done") r.expenseDone += tx.amountCents; }
  });
  return r;
}

export function categoryAndChildren(fin, categoryId) {
  return new Set([categoryId, ...fin.categories.filter((c) => c.parentId === categoryId).map((c) => c.id)]);
}

export function budgetStatus(fin, key) {
  return fin.budgets.map((b) => {
    const ids = categoryAndChildren(fin, b.categoryId);
    const spent = fin.transactions.reduce((s, tx) => (tx.type === "expense" && monthOf(tx.date) === key && ids.has(tx.categoryId) ? s + tx.amountCents : s), 0);
    return { ...b, spentCents: spent, pct: b.limitCents > 0 ? spent / b.limitCents : 0 };
  });
}

export const goalSaved = (fin, goalId) => fin.goalDeposits.reduce((s, d) => (d.goalId === goalId ? s + d.amountCents : s), 0);

/* ------------------------------ projeção de fluxo de caixa ------------------------------ */
export function projection(fin, months = 6, today = todayISO()) {
  const startKey = monthOf(today);
  let balance = sumValues(accountBalances(fin));
  const invoices = computeInvoices(fin);
  const out = [];
  for (let i = 0; i < months; i++) {
    const key = addMonthKey(startKey, i);
    let income = 0, expense = 0;
    fin.transactions.forEach((tx) => {
      if (tx.status !== "planned" || (tx.type === "expense" && tx.cardId)) return;
      const k = tx.date < today ? startKey : monthOf(tx.date); // planeadas em atraso entram no mês atual
      if (k !== key) return;
      if (tx.type === "income") income += tx.amountCents;
      if (tx.type === "expense") expense += tx.amountCents; // transferências entre contas próprias: efeito líquido 0
    });
    invoices.forEach((inv) => {
      const k = inv.dueDate < today ? startKey : monthOf(inv.dueDate);
      if (k === key) expense += inv.remainingCents;
    });
    balance += income - expense;
    out.push({ month: key, income, expense, net: income - expense, endBalance: balance });
  }
  return out;
}

/* ------------------------------ criação de transações ------------------------------ */
function splitCents(total, n) {
  const base = Math.floor(total / n), rem = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i === 0 ? rem : 0));
}

// spec: { type, amountCents, date, description, categoryId, accountId, toAccountId, cardId, status, installments, recurrence:{freq,endDate}, taskId }
export function addTransaction(fin, spec) {
  const card = spec.cardId ? fin.cards.find((c) => c.id === spec.cardId) : null;
  const base = { description: spec.description || "", categoryId: spec.categoryId || null, taskId: spec.taskId || null };
  const mk = (over) => ({ id: uidF(), type: spec.type, status: spec.status || "done", ...base, ...over });
  const txs = [];

  if (spec.type === "transfer") {
    txs.push(mk({ amountCents: spec.amountCents, date: spec.date, accountId: spec.accountId, toAccountId: spec.toAccountId, cardId: null, categoryId: null }));
  } else if (spec.type === "income") {
    txs.push(mk({ amountCents: spec.amountCents, date: spec.date, accountId: spec.accountId, cardId: null }));
  } else {
    const n = Math.max(1, Math.min(60, spec.installments || 1));
    const parts = splitCents(spec.amountCents, n);
    const groupId = n > 1 ? uidF() : null;
    parts.forEach((cents, i) => {
      const date = addMonthsISO(spec.date, i);
      txs.push(mk({
        amountCents: cents, date,
        status: i === 0 ? (spec.status || "done") : "planned",
        accountId: card ? null : spec.accountId, cardId: card ? card.id : null,
        invoiceMonth: card ? invoiceMonth(card, date) : null,
        installmentGroupId: groupId, installmentNo: n > 1 ? i + 1 : null, installmentTotal: n > 1 ? n : null,
      }));
    });
  }

  let recurrences = fin.recurrences;
  if (spec.recurrence && spec.recurrence.freq && spec.type !== "transfer" || (spec.recurrence && spec.type === "transfer")) {
    const rec = { id: uidF(), type: spec.type, amountCents: spec.amountCents, description: spec.description || "", categoryId: spec.categoryId || null,
      accountId: card ? null : spec.accountId, toAccountId: spec.toAccountId || null, cardId: card ? card.id : null,
      freq: spec.recurrence.freq, startDate: spec.date, endDate: spec.recurrence.endDate || null };
    recurrences = [...recurrences, rec];
    txs[0].recurrenceId = rec.id; // a 1.ª ocorrência é a própria transação criada
  }
  return { ...fin, transactions: [...fin.transactions, ...txs], recurrences };
}

// Gera as ocorrências planeadas das recorrências até ao horizonte (idempotente).
export function materializeRecurrences(fin, horizonISO) {
  const existing = new Set(fin.transactions.filter((t) => t.recurrenceId).map((t) => `${t.recurrenceId}|${t.date}`));
  const add = [];
  fin.recurrences.forEach((rec) => {
    const card = rec.cardId ? fin.cards.find((c) => c.id === rec.cardId) : null;
    let i = 0, date = rec.startDate;
    while (date <= horizonISO && i < 800) {
      if (rec.endDate && date > rec.endDate) break;
      const k = `${rec.id}|${date}`;
      if (!existing.has(k)) {
        add.push({ id: uidF(), type: rec.type, amountCents: rec.amountCents, date, status: "planned", description: rec.description, categoryId: rec.categoryId,
          accountId: rec.accountId, toAccountId: rec.toAccountId, cardId: rec.cardId, invoiceMonth: card ? invoiceMonth(card, date) : null, recurrenceId: rec.id, taskId: null });
        existing.add(k);
      }
      i++;
      date = rec.freq === "weekly" ? addDaysISO(rec.startDate, 7 * i) : addMonthsISO(rec.startDate, (rec.freq === "yearly" ? 12 : 1) * i);
    }
  });
  return add.length ? { ...fin, transactions: [...fin.transactions, ...add] } : fin;
}

export function payInvoice(fin, { cardId, month, accountId, date, amountCents }) {
  const inv = computeInvoices(fin).find((i) => i.cardId === cardId && i.month === month);
  const amount = amountCents != null ? amountCents : inv ? inv.remainingCents : 0;
  if (!amount || amount <= 0) return fin;
  const tx = { id: uidF(), type: "card_payment", status: "done", amountCents: amount, date, accountId, cardId, invoiceMonth: month, description: "", categoryId: null, taskId: null };
  return { ...fin, transactions: [...fin.transactions, tx] };
}

// Junta dados importados sem duplicar (por id).
export function mergeFinance(fin, incoming) {
  const inc = normalizeFinance(incoming);
  const mergeBy = (a, b) => { const ids = new Set(a.map((x) => x.id)); return [...a, ...b.filter((x) => x && x.id && !ids.has(x.id))]; };
  return { ...fin, currency: fin.currency || inc.currency,
    accounts: mergeBy(fin.accounts, inc.accounts), cards: mergeBy(fin.cards, inc.cards), categories: mergeBy(fin.categories, inc.categories),
    transactions: mergeBy(fin.transactions, inc.transactions), recurrences: mergeBy(fin.recurrences, inc.recurrences),
    budgets: mergeBy(fin.budgets, inc.budgets), goals: mergeBy(fin.goals, inc.goals), goalDeposits: mergeBy(fin.goalDeposits, inc.goalDeposits),
    catRules: [...(fin.catRules || []), ...inc.catRules.filter((r) => !(fin.catRules || []).some((x) => x.key === r.key))] };
}

/* ------------------------------ análise e importação ------------------------------ */
// Despesas do mês agrupadas na categoria de topo (subcategorias somam no pai), ordenadas por valor.
export function categoryBreakdown(fin, key) {
  const parentOf = (id) => { const c = fin.categories.find((x) => x.id === id); return c && c.parentId ? c.parentId : id; };
  const m = {};
  fin.transactions.forEach((tx) => {
    if (tx.type !== "expense" || monthOf(tx.date) !== key) return;
    const id = tx.categoryId ? parentOf(tx.categoryId) : null;
    m[id] = (m[id] || 0) + tx.amountCents;
  });
  return Object.entries(m).map(([id, cents]) => ({ id: id === "null" ? null : id, name: id === "null" ? null : (fin.categories.find((c) => c.id === id) || {}).name || null, cents }))
    .sort((a, b) => b.cents - a.cents);
}
export function monthCompare(fin, key) {
  const a = monthResult(fin, key), b = monthResult(fin, addMonthKey(key, -1));
  return { expense: a.expenseAll, prevExpense: b.expenseAll, income: a.incomeAll, prevIncome: b.incomeAll };
}

// CSV de extrato bancário → [{date, description, cents}] (cents com sinal: negativo = despesa)
export function parseCsv(text) {
  const clean = String(text || "").replace(/^\uFEFF/, "");
  const first = clean.split(/\r?\n/).find((l) => l.trim()) || "";
  const delim = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length && first.includes(";") ? ";" : first.includes("\t") ? "\t" : ",";
  const rows = []; let cur = [], cell = "", q = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (q) { if (ch === '"') { if (clean[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { cur.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && clean[i + 1] === "\n") i++; cur.push(cell); cell = ""; if (cur.some((c) => c.trim())) rows.push(cur); cur = []; }
    else cell += ch;
  }
  cur.push(cell); if (cur.some((c) => c.trim())) rows.push(cur);
  if (!rows.length) return { rows: [], skipped: 0 };
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const head = rows[0].map(norm);
  const find = (...names) => head.findIndex((h) => names.some((n) => h.includes(n)));
  let iDate = find("data mov", "data", "date"), iDesc = find("descri", "movimento", "detalhe", "memo", "description"), iAmt = find("montante", "valor", "amount", "importe");
  const iDeb = find("debito", "debit"), iCred = find("credito", "credit");
  const hasHeader = iDate >= 0 && (iAmt >= 0 || iDeb >= 0 || iCred >= 0);
  const body = hasHeader ? rows.slice(1) : rows;
  if (!hasHeader) { iDate = 0; iDesc = 1; iAmt = 2; }
  const parseDate = (s) => {
    const x = String(s || "").trim();
    let m = x.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); if (m) return `${m[1]}-${p2(+m[2])}-${p2(+m[3])}`;
    m = x.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/); if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${p2(+m[2])}-${p2(+m[1])}`;
    return null;
  };
  const out = []; let skipped = 0;
  body.forEach((r) => {
    const date = parseDate(r[iDate]);
    let cents = 0;
    if (iAmt >= 0 && String(r[iAmt] || "").trim()) cents = toCents(r[iAmt]);
    else { cents = (iCred >= 0 ? toCents(r[iCred]) : 0) - Math.abs(iDeb >= 0 ? toCents(r[iDeb]) : 0); }
    if (!date || !cents) { skipped++; return; }
    out.push({ date, description: String(r[iDesc] || "").trim().slice(0, 120), cents });
  });
  return { rows: out, skipped };
}

// Cria transações numa conta; ignora duplicados (mesma data+valor+descrição+conta).
export function importCsvRows(fin, rows, accountId) {
  const seen = new Set(fin.transactions.filter((x) => x.accountId === accountId).map((x) => `${x.date}|${x.type === "income" ? x.amountCents : -x.amountCents}|${x.description}`));
  let next = fin, added = 0, dup = 0, categorized = 0;
  rows.forEach((r) => {
    const k = `${r.date}|${r.cents}|${r.description}`;
    if (seen.has(k)) { dup++; return; }
    seen.add(k);
    const kind = r.cents > 0 ? "income" : "expense";
    const cat = suggestCategory(next, r.description, kind);
    if (cat) categorized++;
    next = addTransaction(next, { type: kind, amountCents: Math.abs(r.cents), date: r.date, accountId, description: r.description, categoryId: cat, status: r.date > todayISO() ? "planned" : "done" });
    added++;
  });
  return { fin: next, added, dup, categorized };
}


/* ------------------------------ categorias que aprendem ------------------------------ */
const STOP = new Set(["compra", "compras", "pagamento", "pag", "mb", "way", "de", "da", "do", "das", "dos", "em", "no", "na", "ref", "pos", "cartao", "card", "transferencia", "trf", "debito", "credito", "dd", "sepa", "loja", "lda", "sa", "unipessoal", "e", "a", "o", "para", "com"]);
// "COMPRA 1234 CONTINENTE MODELO LISBOA" → "continente modelo"
export function normMerchant(desc) {
  const t = String(desc || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s&.]/g, " ").replace(/[.]/g, " ");
  return t.split(/\s+/).filter((w) => w && w.length > 1 && !STOP.has(w)).slice(0, 2).join(" ");
}
const BUILTIN = [
  ["c-food-market", "continente pingo doce lidl auchan minipreco mini preco intermarche aldi leclerc apolonia el corte ingles supermercado mercado froiz"],
  ["c-food-rest", "mcdonald mcdonalds burger king kfc telepizza pizza restaurante cafe pastelaria starbucks glovo ubereats uber eats bolt food padaria takeaway sushi"],
  ["c-transport-fuel", "galp repsol bp prio cepsa combustivel gasolina gasoleo"],
  ["c-transport-pub", "metro carris cp comboios fertagus transtejo navegante andante"],
  ["c-transport", "uber bolt viaverde via verde portagem parque estacionamento emel taxi"],
  ["c-home-util", "edp endesa iberdrola epal aguas agua gas natural goldenergy luz"],
  ["c-home-net", "nos meo vodafone nowo digi internet telemovel telefone"],
  ["c-home-rent", "renda condominio prestacao hipoteca"],
  ["c-health", "farmacia wells clinica hospital dentista cuf lusiadas medico consulta saude optica"],
  ["c-leisure", "netflix spotify hbo disney cinema steam youtube playstation xbox teatro ginasio fitness"],
  ["c-shop", "amazon zara h&m ikea worten fnac aliexpress wish decathlon leroy merlin primark mango"],
  ["c-edu", "udemy escola universidade propinas livraria bertrand coursera curso"],
  ["c-salary", "salario vencimento ordenado"],
];
function builtinCategory(desc) {
  const text = ` ${String(desc || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z&\s]/g, " ").replace(/\s+/g, " ")} `;
  for (const [cat, words] of BUILTIN) {
    // palavras de várias partes ("pingo doce") casam como expressão; as simples casam por palavra inteira
    const list = words.match(/[a-z&]+(?: (?:doce|king|eats|food|mini|verde|natural|merlin|ingles|corte|leclerc)(?![a-z]))?/g) || [];
    for (const w of list) if (text.includes(` ${w} `)) return cat;
  }
  return null;
}
// Sugere uma categoria: 1.º as regras aprendidas com o utilizador, depois as regras incluídas. Só devolve categorias que existem e são do tipo certo.
export function suggestCategory(fin, desc, kind = "expense") {
  const key = normMerchant(desc); if (!key) return null;
  const valid = (id) => { const c = id && fin.categories.find((x) => x.id === id); return c && c.kind === kind ? id : null; };
  const rules = fin.catRules || [];
  const hit = rules.find((r) => r.key === key) || rules.find((r) => key.startsWith(r.key + " ") || r.key.startsWith(key + " ") || r.key.split(" ")[0] === key.split(" ")[0] && r.key.split(" ").length === 1);
  if (hit && valid(hit.categoryId)) return hit.categoryId;
  return valid(builtinCategory(desc));
}
// Regista que "esta descrição" pertence a "esta categoria" (a última escolha do utilizador vence).
export function learnCategory(fin, desc, categoryId) {
  const key = normMerchant(desc); if (!key || !categoryId) return fin;
  const rules = fin.catRules || [];
  const prev = rules.find((r) => r.key === key);
  if (prev && prev.categoryId === categoryId) return fin;
  const next = [...rules.filter((r) => r.key !== key), { key, categoryId, n: prev ? prev.n + 1 : 1 }];
  return { ...fin, catRules: next.slice(-300) };
}
