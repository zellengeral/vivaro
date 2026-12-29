import { invoiceDueDate } from "./financeLogic.js";
// Ecrã "Hoje": junta num só sítio o que exige atenção (funções puras, testáveis).
const p2 = (n) => String(n).padStart(2, "0");
const isoLocal = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const OPEN = (t) => t.status !== "concluido" && t.status !== "cancelado";

export function buildToday({ tasks = [], health = {}, finance = null, goals = [], now = new Date() }) {
  const day = isoLocal(now);
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
  const open = tasks.filter(OPEN);
  const dueToday = open.filter((t) => t.dueAt && new Date(t.dueAt).getTime() <= endOfDay);
  const overdue = dueToday.filter((t) => new Date(t.dueAt).getTime() < now.getTime() && isoLocal(new Date(t.dueAt)) < day);
  const rank = (t) => [t.quadrant || 4, t.dueAt || ""];
  const sortT = (a, b) => { const [qa, da] = rank(a), [qb, db] = rank(b); return qa - qb || (da < db ? -1 : da > db ? 1 : 0); };
  const focus = [...dueToday].sort(sortT);

  // medicamentos de hoje por tomar (horário já passado ou ainda por vir)
  const log = Array.isArray(health.medLog) ? health.medLog : [];
  const medsDue = [];
  (Array.isArray(health.meds) ? health.meds : []).filter((m) => m.active !== false).forEach((m) => {
    (m.times || []).forEach((tm) => {
      if (!log.some((l) => l.medId === m.id && l.slot === `${day}|${tm}`)) medsDue.push({ med: m, time: tm, late: tm < `${p2(now.getHours())}:${p2(now.getMinutes())}` });
    });
  });
  medsDue.sort((a, b) => (a.time < b.time ? -1 : 1));
  const lowStock = (Array.isArray(health.meds) ? health.meds : []).filter((m) => m.active !== false && (m.times || []).length && Math.floor((m.stock || 0) / ((m.unitsPerDose || 1) * m.times.length)) <= (m.lowDays ?? 7));

  const hy = health.hydration;
  const waterMl = hy && Array.isArray(hy.log) ? hy.log.reduce((s, e) => (isoLocal(new Date(e.at)) === day ? s + (Number(e.ml) || 0) : s), 0) : 0;
  const water = hy ? { ml: waterMl, goalMl: hy.goalMl || 2000, pct: Math.min(1, waterMl / (hy.goalMl || 2000)) } : null;

  const goalActions = [];
  goals.filter((g) => !g.archived).forEach((g) => (g.processes || []).forEach((p) => (p.actions || []).forEach((a) => {
    if (!a.done && a.dueDate && a.dueDate <= day) goalActions.push({ goal: g.title, action: a.title, due: a.dueDate, late: a.dueDate < day });
  })));

  const budgetAlerts = [], invoices = [];
  if (finance) {
    const key = day.slice(0, 7);
    (finance.budgets || []).forEach((b) => {
      const ids = new Set([b.categoryId, ...(finance.categories || []).filter((c) => c.parentId === b.categoryId).map((c) => c.id)]);
      const spent = (finance.transactions || []).reduce((s, tx) => (tx.type === "expense" && tx.date.slice(0, 7) === key && ids.has(tx.categoryId) ? s + tx.amountCents : s), 0);
      const pct = b.limitCents > 0 ? spent / b.limitCents : 0;
      if (pct >= 0.8) { const c = (finance.categories || []).find((x) => x.id === b.categoryId); budgetAlerts.push({ name: c ? c.name : "", pct, spent, limit: b.limitCents }); }
    });
    const limit = isoLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
    const map = {};
    (finance.transactions || []).forEach((tx) => {
      if (!tx.cardId || !tx.invoiceMonth) return;
      const k = `${tx.cardId}|${tx.invoiceMonth}`;
      map[k] = map[k] || { cardId: tx.cardId, month: tx.invoiceMonth, total: 0, paid: 0 };
      if (tx.type === "expense") map[k].total += tx.amountCents;
      if (tx.type === "card_payment" && tx.status === "done") map[k].paid += tx.amountCents;
    });
    Object.values(map).forEach((i) => {
      const card = (finance.cards || []).find((c) => c.id === i.cardId); if (!card || i.total - i.paid <= 0) return;
      const due = invoiceDueDate(card, i.month);
      if (due <= limit) invoices.push({ card: card.name, due, remaining: i.total - i.paid, late: due < day });
    });
    invoices.sort((a, b) => (a.due < b.due ? -1 : 1));
  }
  return { day, focus, overdue, medsDue, lowStock, water, goalActions, budgetAlerts, invoices };
}

// Texto compacto para o "plano do dia" da IA (sem anexos nem dados desnecessários)
export function dayPlanPrompt(td, now = new Date()) {
  const lines = [];
  lines.push(`Data/hora: ${now.toLocaleString("pt-PT")}`);
  lines.push("Tarefas abertas (prioridade 1=fazer agora … 4=eliminar):");
  td.focus.slice(0, 15).forEach((t) => lines.push(`- [P${t.quadrant || 4}] ${t.title}${t.dueAt ? ` (até ${new Date(t.dueAt).toLocaleString("pt-PT", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })})` : ""}`));
  if (td.medsDue.length) lines.push(`Medicamentos por tomar: ${td.medsDue.map((m) => `${m.med.name} ${m.time}`).join(", ")}`);
  if (td.goalActions.length) lines.push(`Ações de objetivos para hoje: ${td.goalActions.slice(0, 8).map((g) => g.action).join("; ")}`);
  return lines.join("\n");
}
