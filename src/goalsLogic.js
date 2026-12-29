// Objetivos (Goal-Backward Planning): Objetivo → Processos/Marcos → Ações. Funções puras.
export const GOALS_KEY = "vivaro:goals:v1";
const uidG = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export { uidG };

export function normalizeGoals(g) {
  if (!Array.isArray(g)) return [];
  return g.filter((x) => x && x.id).map((x) => ({
    area: "pessoal", description: "", deadline: "", createdAt: new Date().toISOString(), archived: false, ...x,
    processes: (Array.isArray(x.processes) ? x.processes : []).map((p) => ({ weight: 1, description: "", dueDate: "", done: false, ...p, actions: (Array.isArray(p.actions) ? p.actions : []).map((a) => ({ done: false, dueDate: "", taskId: null, ...a })) })),
  }));
}

// Uma ação conta como feita se marcada, ou se a tarefa ligada está concluída no módulo Tarefas.
export function actionDone(a, tasks = []) {
  if (a.done) return true;
  if (!a.taskId) return false;
  const tk = tasks.find((x) => x.id === a.taskId);
  return !!tk && tk.status === "concluido";
}

// Progresso do processo: ações feitas / total. Sem ações, o próprio marco vale 0 ou 100.
export function processProgress(p, tasks = []) {
  const n = p.actions.length;
  if (!n) return p.done ? 1 : 0;
  return p.actions.filter((a) => actionDone(a, tasks)).length / n;
}

// Medição automática (opcional): g.metric = {type:"weight", start, target} | {type:"savings", goalId}
// ctx = { latestWeight: number|null, savedCents(goalId), targetCents(goalId) }. Devolve 0..1 ou null (sem dados → usa o plano).
export function metricProgress(g, ctx) {
  const m = g && g.metric; if (!m || !ctx) return null;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  if (m.type === "weight") {
    const cur = ctx.latestWeight, a = Number(m.start), b = Number(m.target);
    if (cur == null || !isFinite(a) || !isFinite(b) || a === b) return null;
    return clamp((cur - a) / (b - a)); // funciona para perder (a>b) e ganhar (a<b)
  }
  if (m.type === "savings") {
    const tgt = ctx.targetCents && ctx.targetCents(m.goalId);
    if (!tgt) return null;
    return clamp((ctx.savedCents(m.goalId) || 0) / tgt);
  }
  return null;
}

// Progresso do objetivo: média dos processos ponderada por `weight` (omissão 1).
export function goalProgress(g, tasks = [], ctx = null) {
  const mp = metricProgress(g, ctx);
  if (mp !== null) return mp;
  const ps = g.processes;
  if (!ps.length) return 0;
  const w = ps.reduce((s, p) => s + (p.weight > 0 ? p.weight : 1), 0);
  return ps.reduce((s, p) => s + processProgress(p, tasks) * (p.weight > 0 ? p.weight : 1), 0) / w;
}

export function goalStats(g, tasks = [], today = new Date().toISOString().slice(0, 10)) {
  const all = g.processes.flatMap((p) => p.actions);
  const pending = all.filter((a) => !actionDone(a, tasks));
  const next = [...pending].sort((a, b) => ((a.dueDate || "9999") < (b.dueDate || "9999") ? -1 : 1))[0] || null;
  return { total: all.length, done: all.length - pending.length, overdue: pending.filter((a) => a.dueDate && a.dueDate < today).length, next };
}

export function mergeGoals(have, incoming) {
  const ids = new Set(have.map((g) => g.id));
  return [...have, ...normalizeGoals(incoming).filter((g) => !ids.has(g.id))];
}
