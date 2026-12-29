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

/* ------------------------------ plano do dia e revisão da semana (locais) ------------------------------ */
const hhmm = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const DUR = { 1: 60, 2: 45, 3: 30, 4: 20 };
const minOf = (d) => d.getHours() * 60 + d.getMinutes();
const fromMin = (base, m) => { const d = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, 0, 0, 0); d.setMinutes(m); return d; };
const fmtMin = (m) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;

// Agenda determinística: medicação e prazos com hora ficam onde estão; o resto entra em blocos pela ordem de prioridade.
export function localDayPlan(td, now = new Date()) {
  const items = [], later = [];
  const nowMin = minOf(now);
  let cursor = Math.max(Math.ceil(nowMin / 15) * 15, 8 * 60);
  const DAY_END = 20 * 60, LUNCH = [12 * 60 + 30, 13 * 60 + 30];

  td.medsDue.forEach((m) => { const [h, mi] = m.time.split(":").map(Number); items.push({ min: h * 60 + mi, time: m.time, text: `${m.med.name}${m.med.dose ? ` (${m.med.dose})` : ""}`, kind: "med", late: m.late }); });
  const flex = [];
  td.focus.forEach((t) => {
    const d = t.dueAt ? new Date(t.dueAt) : null;
    const dueToday = d && isoLocal(d) === td.day;
    const q = t.quadrant || 4;
    if (dueToday && (d.getHours() || d.getMinutes()) && !(d.getHours() === 9 && d.getMinutes() === 0)) {
      // hora marcada de propósito: fica a essa hora (prazo)
      items.push({ min: minOf(d), time: hhmm(d), text: t.title, kind: "task", id: t.id, deadline: true });
    } else flex.push({ t, q, late: !dueToday });
  });
  flex.sort((a, b) => (b.late - a.late) || (a.q - b.q) || ((a.t.dueAt || "") < (b.t.dueAt || "") ? -1 : 1));
  const taken = () => items.filter((i) => i.kind === "task" && i.deadline).map((i) => [i.min, i.min + 30]);
  flex.forEach(({ t, q, late }) => {
    const dur = DUR[q] || 30;
    let start = cursor;
    for (let guard = 0; guard < 40; guard++) {
      const clash = [LUNCH, ...taken()].find(([a, b]) => start < b && start + dur > a);
      if (!clash) break; start = clash[1];
    }
    if (start + dur > DAY_END) { later.push(t.title); return; }
    items.push({ min: start, time: fmtMin(start), text: t.title, kind: "task", id: t.id, late, q, dur });
    cursor = start + dur;
  });
  td.goalActions.slice(0, 3).forEach((g) => later.length === 0 && cursor + 30 <= DAY_END && (() => { items.push({ min: cursor, time: fmtMin(cursor), text: `${g.action} · ${g.goal}`, kind: "goal", dur: 30 }); cursor += 30; })());
  items.sort((a, b) => a.min - b.min);

  const q1 = td.focus.filter((t) => (t.quadrant || 4) === 1).length;
  const bits = [];
  if (td.focus.length) bits.push(`${td.focus.length} tarefa${td.focus.length > 1 ? "s" : ""} para hoje${td.overdue.length ? ` (${td.overdue.length} em atraso)` : ""}`);
  if (td.medsDue.length) bits.push(`${td.medsDue.length} toma${td.medsDue.length > 1 ? "s" : ""} por fazer`);
  let tip = "";
  if (q1 >= 3) tip = "Tem várias tarefas urgentes: comece pela primeira e não abra outra antes de a fechar.";
  else if (td.overdue.length) tip = "Comece pelas atrasadas: tirar o que pesa liberta o resto do dia.";
  else if (!td.focus.length && !td.medsDue.length) tip = "Dia livre: bom momento para adiantar algo importante mas não urgente.";
  else tip = "Faça primeiro o que mais custa; os blocos curtos ficam para o fim.";
  if (td.water && td.water.pct < 0.5 && now.getHours() >= 14) tip += ` Já bebeu ${td.water.ml} de ${td.water.goalMl} ml de água.`;
  if (nowMin >= 21 * 60) tip = "Já é tarde: reveja o que ficou por fazer e deixe o resto para amanhã.";
  return { summary: bits.join(" · ") || "Nada agendado para hoje.", items, later, tip };
}
export function planToText(plan) {
  return [plan.summary, ...plan.items.map((i) => `${i.time} ${i.text}`), ...(plan.later.length ? [`Fica para amanhã: ${plan.later.join("; ")}`] : []), plan.tip].join("\n");
}

// Revisão semanal a partir dos dados (sem IA).
export function localWeekReview({ tasks = [], health = {}, finance = null, now = new Date() }) {
  const wk = 7 * 86400000, t0 = now.getTime();
  const done = tasks.filter((x) => x.status === "concluido" && x.completedAt && t0 - new Date(x.completedAt).getTime() < wk).length;
  const created = tasks.filter((x) => x.createdAt && t0 - new Date(x.createdAt).getTime() < wk).length;
  const open = tasks.filter(OPEN);
  const overdue = open.filter((x) => x.dueAt && new Date(x.dueAt).getTime() < t0);
  const lines = [];
  lines.push({ icon: "✅", text: `Concluiu ${done} tarefa${done === 1 ? "" : "s"} nos últimos 7 dias${created ? ` (criou ${created})` : ""}.` });
  lines.push(overdue.length ? { icon: "⚠️", text: `${overdue.length} tarefa${overdue.length > 1 ? "s" : ""} em atraso${overdue[0] ? `, a mais antiga: «${[...overdue].sort((a, b) => (a.dueAt < b.dueAt ? -1 : 1))[0].title}»` : ""}.` } : { icon: "👏", text: "Sem tarefas em atraso." });
  const meds = (Array.isArray(health.meds) ? health.meds : []).filter((m) => m.active !== false && (m.times || []).length);
  if (meds.length) {
    const expected = meds.reduce((s, m) => s + m.times.length * 7, 0);
    const days = new Set(); for (let i = 0; i < 7; i++) days.add(isoLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)));
    const taken = (Array.isArray(health.medLog) ? health.medLog : []).filter((l) => l.status === "taken" && days.has(String(l.slot).split("|")[0])).length;
    const pct = Math.min(100, Math.round((taken / expected) * 100));
    lines.push({ icon: "💊", text: `Medicação: ${pct}% das tomas registadas (${taken}/${expected}).` });
  }
  const hy = health.hydration;
  if (hy && Array.isArray(hy.log) && hy.log.length) {
    const byDay = {}; hy.log.forEach((e) => { const k = isoLocal(new Date(e.at)); if (t0 - new Date(e.at).getTime() < wk) byDay[k] = (byDay[k] || 0) + (Number(e.ml) || 0); });
    const dayN = Object.keys(byDay).length; const avg = dayN ? Math.round(Object.values(byDay).reduce((a, b) => a + b, 0) / dayN) : 0;
    if (dayN) lines.push({ icon: "💧", text: `Água: média de ${avg} ml nos ${dayN} dia${dayN > 1 ? "s" : ""} registados (meta ${hy.goalMl || 2000} ml).` });
  }
  if (finance && Array.isArray(finance.transactions)) {
    const sum = (from, to) => finance.transactions.reduce((s, x) => (x.type === "expense" && x.status === "done" && x.date > from && x.date <= to ? s + x.amountCents : s), 0);
    const iso = (n) => isoLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
    const cur = sum(iso(7), iso(0)), prev = sum(iso(14), iso(7));
    if (cur || prev) lines.push({ icon: "💶", text: `Despesas: ${(cur / 100).toFixed(2).replace(".", ",")} € nos últimos 7 dias${prev ? ` (${cur > prev ? "+" : "−"}${Math.abs(Math.round(((cur - prev) / prev) * 100))}% face à semana anterior)` : ""}.` });
  }
  const horizon = t0 + wk;
  const next = open.filter((x) => (x.dueAt ? new Date(x.dueAt).getTime() <= horizon : (x.quadrant || 4) <= 2))
    .sort((a, b) => ((a.quadrant || 4) - (b.quadrant || 4)) || ((a.dueAt || "9") < (b.dueAt || "9") ? -1 : 1)).slice(0, 3);
  return { lines, next: next.map((x) => x.title) };
}
export function reviewToText(r) { return [...r.lines.map((l) => `${l.icon} ${l.text}`), ...(r.next.length ? ["Prioridades da próxima semana: " + r.next.join("; ")] : [])].join("\n"); }
