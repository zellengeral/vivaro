// Hábitos aprendidos dos próprios dados (sem IA): hora habitual de uma tarefa, pagamentos mensais e tarefas repetidas.
import { norm } from "./fuzzy.js";
import { normMerchant } from "./financeLogic.js";

const OPEN = (t) => t.status !== "concluido" && t.status !== "cancelado";
const key = (title) => norm(title).split(" ").filter(Boolean).slice(0, 4).join(" ");
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const p2 = (n) => String(n).padStart(2, "0");

// Hora habitual para um título (precisa de ≥2 ocorrências anteriores com hora definida e consistente)
export function habitTime(title, tasks) {
  const k = key(title); if (!k) return null;
  const hrs = tasks.filter((t) => t.dueAt && key(t.title) === k).map((t) => new Date(t.dueAt)).filter((d) => !(d.getHours() === 9 && d.getMinutes() === 0) && (d.getHours() || d.getMinutes())).map((d) => d.getHours() * 60 + d.getMinutes());
  if (hrs.length < 2) return null;
  const m = median(hrs); if (hrs.filter((x) => Math.abs(x - m) <= 60).length < Math.ceil(hrs.length * 0.7)) return null;
  const r = Math.round(m / 15) * 15; return `${p2(Math.floor(r / 60))}:${p2(r % 60)}`;
}
// Aplica a hora habitual a uma captura rápida que tem data mas não tem hora.
export function applyHabitTime(parsed, tasks) {
  if (!parsed || parsed.type !== "task" || parsed.hasTime) return parsed;
  const h = habitTime(parsed.title, tasks); if (!h) return parsed;
  const d = parsed.dueAt ? new Date(parsed.dueAt) : new Date();
  const [hh, mm] = h.split(":").map(Number); d.setHours(hh, mm, 0, 0);
  if (!parsed.dueAt && d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return { ...parsed, dueAt: d.toISOString(), hasTime: true, habit: h };
}

export const DISMISS_KEY = "vivaro:habitDismissed";
const dismissed = () => { try { return JSON.parse(localStorage.getItem(DISMISS_KEY) || "[]"); } catch (e) { return []; } };
export const dismissSuggestion = (id) => { try { localStorage.setItem(DISMISS_KEY, JSON.stringify([...new Set([...dismissed(), id])].slice(-100))); } catch (e) { /* ignore */ } };

// Sugestões: pagamento mensal ainda sem recorrência; tarefa criada várias vezes sem recorrência.
export function habitSuggestions({ tasks = [], finance = null, now = new Date(), skip = dismissed() } = {}) {
  const out = [];
  if (finance && Array.isArray(finance.transactions)) {
    const groups = {};
    finance.transactions.filter((x) => x.type === "expense" && x.status === "done" && !x.recurrenceId && x.description).forEach((x) => { const k = normMerchant(x.description); if (k) (groups[k] = groups[k] || []).push(x); });
    const hasRec = (k) => (finance.recurrences || []).some((r) => normMerchant(r.description) === k);
    Object.entries(groups).forEach(([k, txs]) => {
      const months = [...new Set(txs.map((x) => x.date.slice(0, 7)))].sort(); if (months.length < 2 || hasRec(k)) return;
      const recent = txs.filter((x) => months.slice(-3).includes(x.date.slice(0, 7)));
      const cents = recent.map((x) => x.amountCents), med = median(cents);
      if (recent.length < 2 || cents.some((c) => Math.abs(c - med) / med > 0.15)) return;
      const days = recent.map((x) => +x.date.slice(8)); if (Math.max(...days) - Math.min(...days) > 5) return;
      const last = recent.sort((a, b) => (a.date < b.date ? 1 : -1))[0];
      const d = Math.min(28, Math.round(median(days)));
      const y = now.getFullYear(), m = now.getMonth(); let next = new Date(y, m, d); if (next <= now) next = new Date(y, m + 1, d);
      out.push({ id: `pay:${k}`, kind: "recurring_payment", text: `«${last.description}» repete-se todos os meses (~${(med / 100).toFixed(2).replace(".", ",")} €, por volta do dia ${d}). Criar pagamento recorrente?`, payload: { description: last.description, cents: Math.round(med), accountId: last.accountId, cardId: last.cardId, categoryId: last.categoryId, date: `${next.getFullYear()}-${p2(next.getMonth() + 1)}-${p2(next.getDate())}` } });
    });
  }
  const byKey = {};
  tasks.filter((t) => !t.recurrence && t.createdAt && now.getTime() - new Date(t.createdAt).getTime() < 90 * 86400000).forEach((t) => { const k = key(t.title); if (k) (byKey[k] = byKey[k] || []).push(t); });
  Object.entries(byKey).forEach(([k, list]) => {
    if (list.length < 3) return; const openOne = list.filter(OPEN).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]; if (!openOne) return;
    const ds = list.filter((t) => t.dueAt).map((t) => new Date(t.dueAt).getTime()).sort((a, b) => a - b); if (ds.length < 3) return;
    const gaps = ds.slice(1).map((x, i) => (x - ds[i]) / 86400000), g = median(gaps);
    const type = g <= 1.5 ? "daily" : g >= 5 && g <= 9 ? "weekly" : g >= 26 && g <= 35 ? "monthly_day" : null; if (!type) return;
    const label = type === "daily" ? "diária" : type === "weekly" ? "semanal" : "mensal";
    out.push({ id: `task:${k}`, kind: "recurring_task", text: `Criou «${openOne.title}» ${list.length} vezes. Tornar a tarefa ${label}?`, payload: { taskId: openOne.id, recurrence: type === "weekly" ? { type, weekDays: [new Date(openOne.dueAt || now).getDay()] } : { type } } });
  });
  return out.filter((s) => !skip.includes(s.id)).slice(0, 3);
}
