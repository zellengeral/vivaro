import React, { useState } from "react";
import { Plus, X, Trash2, ChevronDown, ChevronRight, Target, Sparkles, CalendarPlus, Check, Pencil } from "lucide-react";
import { t, locale } from "./i18n.js";
import { askConfirm } from "./dialogs.jsx";
import { Sheet, Field, Btn, Card, Bar, inputCls, inputSt } from "./Finance.jsx";
import { MODULE_META, LINK_TYPES } from "./bridge.js";
import { uidG, goalProgress, processProgress, actionDone, goalStats } from "./goalsLogic.js";

const C = new Proxy({}, { get: (_, k) => `var(--v-${String(k)})` });
const pct = (x) => `${Math.round(x * 100)}%`;
const fmt = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { day: "2-digit", month: "short" }) : "");
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function taskFromAction(goal, proc, a) {
  return {
    id: uidG(), title: a.title, description: `${t("Objetivo")}: ${goal.title} › ${proc.title}`, category: goal.area || "pessoal", quadrant: 2, status: "pendente",
    dueAt: a.dueDate ? new Date(`${a.dueDate}T09:00:00`).toISOString() : null,
    reminders: a.dueDate ? [{ id: uidG(), value: 1, unit: "days" }] : [], attachments: [], subtasks: [], assignee: "", watchers: [], comments: [], recurrence: null,
    alarmMode: false, clockAlarm: false, completedAt: null, createdAt: new Date().toISOString(),
  };
}

// Chip de ligação entre módulos ("Cross-Module Bridge")
function LinkChip({ link, cur, mode, busy, onToggle, onApply, onGo, onRemove }) {
  const def = LINK_TYPES[link.key]; if (!def) return null;
  const meta = MODULE_META[def.module] || {};
  const detail = `${t(def.title)}: ${def.describe(link.payload_data, cur)}`;
  const base = "inline-flex items-start gap-1.5 text-[11px] px-2.5 py-1.5 rounded-lg max-w-full text-left leading-snug";
  const body = (prefix) => (
    <span className="min-w-0 break-words">
      <span className="font-semibold">{prefix}{meta.emoji} {t(meta.label)}</span>
      <span className="block font-normal opacity-90">{detail}</span>
    </span>
  );
  if (link.status === "applied")
    return <button onClick={onGo} className={base} style={{ background: C.primarySoft, color: C.primary }} title={t("Abrir módulo")}>{body("✓ ")}</button>;
  if (mode === "draft")
    return (
      <span className="inline-flex items-start gap-1.5 max-w-full">
        <button onClick={onToggle} className={base} style={{ background: link.accepted ? C.primarySoft : C.surfaceSunk, color: link.accepted ? C.primary : C.inkSoft, border: `1px dashed ${link.accepted ? C.primary : C.border}` }}>{body(`${link.accepted ? "☑" : "☐"} 🔗 `)}</button>
        <button onClick={onRemove} className="p-1" style={{ color: C.inkSoft }} aria-label={t("Apagar")}><X size={14} /></button>
      </span>
    );
  return (
    <span className="inline-flex flex-col gap-1 max-w-full">
      <button disabled={busy} onClick={onApply} className={`${base} disabled:opacity-50`} style={{ background: C.surfaceSunk, color: C.primary, border: `1px dashed ${C.primary}` }}>
        {busy ? <span className="font-semibold">{t("A ligar…")}</span> : body(`🔗 ${t("Ligar")} · `)}
      </button>
      {link.error && <span className="text-[11px] break-words" style={{ color: C.danger }}>{link.error}</span>}
    </span>
  );
}

export default function GoalsView({ goals, setGoals, tasks, onCreateTask, onStructure, aiAvailable, bridge, metrics, _test }) {
  const [openId, setOpenId] = useState(_test?.openId || null);
  const [creating, setCreating] = useState(!!_test?.creating);
  const [draft, setDraft] = useState(_test?.draft || null); // {goal, summary, isNew}
  const [open, setOpen] = useState(_test?.open || {}); // processos expandidos
  const [busyLink, setBusyLink] = useState(null);
  const goal = goals.find((g) => g.id === openId);
  const cur = bridge?.currency || "EUR";

  // Aplica (em cadeia) as ligações aceites; falhas ficam marcadas, o objetivo grava sempre.
  const runLinks = async (g, onProgress) => {
    const todo = g.processes.flatMap((p) => p.actions).filter((a) => a.link && a.link.accepted && a.link.status !== "applied");
    let n = 0; const result = {};
    for (const a of todo) {
      onProgress && onProgress(++n, todo.length);
      try { const refs = await bridge.apply(a.link); result[a.id] = { ...a.link, status: "applied", refs, error: "", appliedAt: new Date().toISOString() }; }
      catch (e) { result[a.id] = { ...a.link, status: "failed", error: e.message || "Erro" }; }
    }
    return { ...g, processes: g.processes.map((p) => ({ ...p, actions: p.actions.map((a) => (result[a.id] ? { ...a, link: result[a.id] } : a)) })) };
  };
  const applyOne = async (g, p, a) => {
    setBusyLink(a.id);
    try { const refs = await bridge.apply(a.link); patchGoal(g.id, (x) => ({ ...x, processes: x.processes.map((pp) => (pp.id !== p.id ? pp : { ...pp, actions: pp.actions.map((aa) => (aa.id === a.id ? { ...aa, link: { ...aa.link, status: "applied", refs, error: "" } } : aa)) })) })); }
    catch (e) { patchGoal(g.id, (x) => ({ ...x, processes: x.processes.map((pp) => (pp.id !== p.id ? pp : { ...pp, actions: pp.actions.map((aa) => (aa.id === a.id ? { ...aa, link: { ...aa.link, status: "failed", error: e.message || "Erro" } } : aa)) })) })); }
    setBusyLink(null);
  };

  const patchGoal = (id, fn) => setGoals((gs) => gs.map((g) => (g.id === id ? fn(g) : g)));
  const toggleAction = (g, p, a) => patchGoal(g.id, (x) => ({ ...x, processes: x.processes.map((pp) => (pp.id !== p.id ? pp : { ...pp, actions: pp.actions.map((aa) => (aa.id === a.id ? { ...aa, done: !actionDone(aa, tasks) } : aa)) })) }));
  const makeTask = (g, p, a) => {
    const task = taskFromAction(g, p, a);
    onCreateTask(task);
    patchGoal(g.id, (x) => ({ ...x, processes: x.processes.map((pp) => (pp.id !== p.id ? pp : { ...pp, actions: pp.actions.map((aa) => (aa.id === a.id ? { ...aa, taskId: task.id } : aa)) })) }));
  };
  const makeAllTasks = (g, p) => {
    const made = {};
    p.actions.forEach((a) => { if (!actionDone(a, tasks) && !(a.taskId && tasks.some((x) => x.id === a.taskId))) { const task = taskFromAction(g, p, a); onCreateTask(task); made[a.id] = task.id; } });
    patchGoal(g.id, (x) => ({ ...x, processes: x.processes.map((pp) => (pp.id !== p.id ? pp : { ...pp, actions: pp.actions.map((aa) => (made[aa.id] ? { ...aa, taskId: made[aa.id] } : aa)) })) }));
  };

  /* ---------------- detalhe: árvore em acordeão ---------------- */
  if (goal) {
    const prog = goalProgress(goal, tasks, metrics), st = goalStats(goal, tasks, todayStr());
    return (
      <div className="max-w-xl space-y-4">
        <div className="flex items-center gap-2">
          <button onClick={() => setOpenId(null)} className="p-1.5 rounded-lg text-sm font-semibold" style={{ color: C.primary }}>← {t("Objetivos")}</button>
          <div className="flex-1" />
          <button onClick={() => setDraft({ goal: JSON.parse(JSON.stringify(goal)), isNew: false })} className="p-2 rounded-lg" style={{ color: C.inkSoft }} aria-label={t("Editar")}><Pencil size={17} /></button>
          <button onClick={async () => { if (await askConfirm(t("Apagar este objetivo?"))) { setGoals((gs) => gs.filter((x) => x.id !== goal.id)); setOpenId(null); } }} className="p-2 rounded-lg" style={{ color: C.inkSoft }} aria-label={t("Apagar")}><Trash2 size={17} /></button>
        </div>
        <Card>
          <div className="flex items-start gap-3">
            <Target size={22} color={C.primary} className="mt-1" />
            <div className="flex-1 min-w-0"><h2 className="font-bold text-lg" style={{ color: C.ink, fontFamily: "'Space Grotesk', sans-serif" }}>{goal.title}</h2>
              {goal.description && <p className="text-sm mt-0.5" style={{ color: C.inkSoft }}>{goal.description}</p>}</div>
            <div className="text-2xl font-bold" style={{ color: C.primary }}>{pct(prog)}</div>
          </div>
          <div className="mt-3"><Bar pct={prog} color={C.primary} /></div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs mt-2" style={{ color: C.inkSoft }}>
            <span>{st.done}/{st.total} {t("ações")}</span>{goal.deadline && <span>{t("Prazo")}: {fmt(goal.deadline)}</span>}{st.overdue > 0 && <span style={{ color: C.danger }}>⚠ {st.overdue} {t("em atraso")}</span>}
          </div>
          {st.next && <div className="mt-3 p-2.5 rounded-xl text-xs" style={{ background: C.primarySoft, color: C.primaryDark }}>{t("Próxima ação")}: <b>{st.next.title}</b>{st.next.dueDate ? ` · ${fmt(st.next.dueDate)}` : ""}</div>}
        </Card>
        {metrics && <MetricCard goal={goal} metrics={metrics} onChange={(metric) => setGoals((gs) => gs.map((x) => (x.id === goal.id ? { ...x, metric } : x)))} />}
        {goal.processes.length === 0 && <Card><div className="text-sm text-center" style={{ color: C.inkSoft }}>{t("Sem processos. Toque no lápis para editar a estrutura.")}</div></Card>}
        {goal.processes.map((p, i) => {
          const pp = processProgress(p, tasks), isOpen = open[p.id] ?? false;
          return (
            <Card key={p.id} className="!p-0 overflow-hidden">
              <button className="w-full flex items-center gap-3 p-4 text-left" onClick={() => setOpen({ ...open, [p.id]: !isOpen })}>
                <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0" style={{ background: pp >= 1 ? C.primary : C.surfaceSunk, color: pp >= 1 ? "#fff" : C.inkSoft }}>{pp >= 1 ? <Check size={14} /> : i + 1}</div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm" style={{ color: C.ink }}>{p.title}</div>
                  <div className="mt-1.5"><Bar pct={pp} color={C.primary} /></div>
                  <div className="text-[11px] mt-1" style={{ color: C.inkSoft }}>{pct(pp)}{p.dueDate ? ` · ${t("até")} ${fmt(p.dueDate)}` : ""}</div>
                </div>
                {isOpen ? <ChevronDown size={18} color={C.inkSoft} /> : <ChevronRight size={18} color={C.inkSoft} />}
              </button>
              {isOpen && (
                <div className="px-4 pb-4 space-y-1.5">
                  {p.description && <p className="text-xs mb-2" style={{ color: C.inkSoft }}>{p.description}</p>}
                  {p.actions.map((a) => {
                    const done = actionDone(a, tasks), linked = a.taskId && tasks.some((x) => x.id === a.taskId);
                    return (
                      <div key={a.id} className="py-2.5" style={{ borderTop: `1px solid ${C.border}` }}>
                        <div className="flex items-start gap-2.5">
                          <button onClick={() => toggleAction(goal, p, a)} className="w-5 h-5 mt-0.5 rounded-md border flex items-center justify-center flex-shrink-0" style={{ borderColor: done ? C.primary : C.border, background: done ? C.primary : "transparent" }} aria-label={t("Concluir")}>{done && <Check size={13} color="#fff" />}</button>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm leading-snug break-words" style={{ color: done ? C.inkSoft : C.ink, textDecoration: done ? "line-through" : "none" }}>{a.title}</div>
                            {a.dueDate && <div className="text-[11px] mt-0.5" style={{ color: !done && a.dueDate < todayStr() ? C.danger : C.inkSoft }}>{fmt(a.dueDate)}</div>}
                          </div>
                        </div>
                        {(a.link || linked || !done) && (
                          <div className="mt-2 ml-[30px] flex flex-wrap items-start gap-2">
                            {a.link && <LinkChip link={a.link} cur={cur} mode="detail" busy={busyLink === a.id} onApply={() => applyOne(goal, p, a)} onGo={() => bridge.navigate(MODULE_META[LINK_TYPES[a.link.key]?.module]?.nav)} />}
                            {linked ? <span className="text-[11px] px-2.5 py-1.5 rounded-lg" style={{ background: C.primarySoft, color: C.primary }}>✓ {t("Tarefa")}</span>
                              : !done && <button onClick={() => makeTask(goal, p, a)} className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg" style={{ background: C.surfaceSunk, color: C.primary }}><CalendarPlus size={12} />{t("Criar tarefa")}</button>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {p.actions.some((a) => !actionDone(a, tasks) && !(a.taskId && tasks.some((x) => x.id === a.taskId))) && (
                    <button onClick={() => makeAllTasks(goal, p)} className="text-xs font-semibold pt-1" style={{ color: C.primary }}>{t("Criar tarefas para todas as ações pendentes")}</button>
                  )}
                  {p.actions.length === 0 && <button onClick={() => patchGoal(goal.id, (x) => ({ ...x, processes: x.processes.map((q) => (q.id === p.id ? { ...q, done: !q.done } : q)) }))} className="text-xs font-semibold" style={{ color: C.primary }}>{p.done ? t("Reabrir marco") : t("Marcar marco como concluído")}</button>}
                </div>
              )}
            </Card>
          );
        })}
        {draft && <DraftSheet draft={draft} setDraft={setDraft} onStructure={onStructure} aiAvailable={aiAvailable} cur={cur} runLinks={runLinks} onSave={(g) => { setGoals((gs) => gs.map((x) => (x.id === g.id ? g : x))); setDraft(null); }} />}
      </div>
    );
  }

  /* ---------------- lista ---------------- */
  return (
    <div className="max-w-xl space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold" style={{ color: C.ink, fontFamily: "'Space Grotesk', sans-serif" }}>{t("Objetivos")}</h2>
        <Btn onClick={() => setCreating(true)}><Plus size={14} className="inline mr-1" />{t("Novo objetivo")}</Btn>
      </div>
      {goals.length === 0 && <Card><div className="text-sm text-center" style={{ color: C.inkSoft }}>{t("Defina o objetivo final e deixe a IA desenhar o caminho de trás para a frente: processos, ações e prazos.")}</div></Card>}
      {goals.map((g) => {
        const prog = goalProgress(g, tasks, metrics), st = goalStats(g, tasks, todayStr());
        return (
          <button key={g.id} onClick={() => setOpenId(g.id)} className="w-full text-left rounded-2xl p-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
            <div className="flex items-center gap-3">
              <Target size={20} color={C.primary} />
              <div className="flex-1 min-w-0"><div className="font-semibold truncate" style={{ color: C.ink }}>{g.title}</div>
                <div className="text-xs" style={{ color: st.overdue ? C.danger : C.inkSoft }}>{g.processes.length} {t("processos")} · {st.done}/{st.total} {t("ações")}{g.deadline ? ` · ${fmt(g.deadline)}` : ""}{st.overdue ? ` · ⚠ ${st.overdue}` : ""}</div></div>
              <div className="font-bold" style={{ color: C.primary }}>{pct(prog)}</div>
            </div>
            <div className="mt-3"><Bar pct={prog} color={C.primary} /></div>
          </button>
        );
      })}
      {creating && <NewGoalSheet onClose={() => setCreating(false)} onStructure={onStructure} aiAvailable={aiAvailable}
        onDraft={(d) => { setCreating(false); setDraft(d); }} />}
      {draft && <DraftSheet draft={draft} setDraft={setDraft} onStructure={onStructure} aiAvailable={aiAvailable} cur={cur} runLinks={runLinks} onSave={(g) => { setGoals((gs) => [g, ...gs]); setDraft(null); setOpenId(g.id); }} />}
    </div>
  );
}

/* ---------------- 1.º passo: descrever o objetivo ---------------- */
function NewGoalSheet({ onClose, onDraft, onStructure, aiAvailable }) {
  const [f, setF] = useState({ title: "", context: "", area: "pessoal", deadline: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const base = () => ({ id: uidG(), title: f.title.trim(), description: f.context.trim(), area: f.area, deadline: f.deadline, createdAt: new Date().toISOString(), processes: [] });
  const ai = async () => {
    setBusy(true); setErr("");
    try { const r = await onStructure({ title: f.title.trim(), context: f.context.trim(), deadline: f.deadline, area: f.area }); onDraft({ goal: { ...base(), processes: r.processes }, summary: r.summary, isNew: true, input: f }); }
    catch (e) { setErr(e.message || t("Não foi possível estruturar com a IA.")); setBusy(false); }
  };
  return (
    <Sheet title={t("Novo objetivo")} onClose={busy ? () => {} : onClose}
      footer={<><Btn kind="ghost" disabled={busy || !f.title.trim()} onClick={() => onDraft({ goal: base(), isNew: true, input: f })}>{t("Criar manualmente")}</Btn>
        <Btn disabled={busy || !f.title.trim() || !aiAvailable} onClick={ai}><Sparkles size={14} className="inline mr-1" />{busy ? t("A estruturar…") : t("Estruturar com IA")}</Btn></>}>
      <Field label={t("Objetivo final")}><input className={inputCls} style={inputSt} placeholder={t("ex.: Correr a meia maratona de Lisboa")} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      <Field label={t("Contexto (opcional)")}><textarea rows={3} className={inputCls} style={inputSt} placeholder={t("Ponto de partida, restrições, tempo disponível…")} value={f.context} onChange={(e) => setF({ ...f, context: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Área")}><select className={inputCls} style={inputSt} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}><option value="pessoal">{t("Pessoal")}</option><option value="profissional">{t("Profissional")}</option></select></Field>
        <Field label={t("Prazo")}><input type="date" className={inputCls} style={inputSt} value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} /></Field>
      </div>
      {!aiAvailable && <div className="text-xs" style={{ color: C.inkSoft }}>{t("A IA não está configurada nesta instalação; pode criar a estrutura manualmente.")}</div>}
      {err && <div className="text-sm p-2.5 rounded-xl" style={{ background: C.dangerSoft, color: C.danger }}>{err}</div>}
    </Sheet>
  );
}

/* ---------------- 2.º passo: rever / editar antes de gravar ---------------- */
function DraftSheet({ draft, setDraft, onSave, onStructure, aiAvailable, cur, runLinks }) {
  const g = draft.goal;
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [err, setErr] = useState("");
  const setG = (fn) => setDraft({ ...draft, goal: fn(g) });
  const setP = (pid, fn) => setG((x) => ({ ...x, processes: x.processes.map((p) => (p.id === pid ? fn(p) : p)) }));
  const setA = (pid, aid, fn) => setP(pid, (p) => ({ ...p, actions: p.actions.map((a) => (a.id === aid ? fn(a) : a)) }));
  const regenerate = async () => {
    setBusy(true); setErr("");
    try { const r = await onStructure({ title: g.title, context: g.description, deadline: g.deadline, area: g.area }); setDraft({ ...draft, goal: { ...g, processes: r.processes }, summary: r.summary }); }
    catch (e) { setErr(e.message || ""); }
    setBusy(false);
  };
  const small = "px-2 py-1.5 rounded-lg border text-sm outline-none";
  const allLinks = g.processes.flatMap((p) => p.actions).map((a) => a.link).filter((l) => l && LINK_TYPES[l.key]);
  const linkCount = allLinks.length;
  const accepted = allLinks.filter((l) => l.accepted && l.status !== "applied");
  const modsTouched = [...new Set(accepted.map((l) => LINK_TYPES[l.key].module))];
  const save = async () => {
    let clean = { ...g, title: g.title.trim(), processes: g.processes.filter((p) => p.title.trim()).map((p) => ({ ...p, title: p.title.trim(), actions: p.actions.filter((a) => a.title.trim()).map((a) => ({ ...a, title: a.title.trim() })) })) };
    if (accepted.length) { setBusy(true); clean = await runLinks(clean, (i, n) => setProgress(`${i}/${n}`)); setBusy(false); setProgress(null); }
    onSave(clean);
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center" style={{ background: "rgba(28,31,36,0.5)" }}>
      <div className="w-full sm:max-w-lg max-h-[94vh] flex flex-col rounded-t-2xl sm:rounded-2xl" style={{ background: C.surface }}>
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: `1px solid ${C.border}` }}>
          <div className="min-w-0"><div className="text-[11px] font-bold uppercase" style={{ color: C.primary }}>{draft.isNew ? t("Pré-visualização · ainda não guardado") : t("Editar estrutura")}</div>
            <input className="w-full font-bold text-lg bg-transparent outline-none" style={{ color: C.ink }} value={g.title} onChange={(e) => setG((x) => ({ ...x, title: e.target.value }))} /></div>
          <button aria-label={t("Fechar")} onClick={() => setDraft(null)} className="p-1.5" style={{ color: C.inkSoft }}><X size={20} /></button>
        </div>
        <div className="overflow-y-auto p-5 space-y-4 flex-1" style={busy ? { opacity: 0.5 } : null}>
          {draft.summary && <div className="text-xs p-3 rounded-xl" style={{ background: C.primarySoft, color: C.primaryDark }}>✨ {draft.summary}</div>}
          {err && <div className="text-sm p-2.5 rounded-xl" style={{ background: C.dangerSoft, color: C.danger }}>{err}</div>}
          {linkCount > 0 && (
            <div className="text-xs p-3 rounded-xl" style={{ border: `1px dashed ${C.primary}`, color: C.ink }}>
              <b>🔗 {t("Ecossistema")}:</b> {t("{n} ligações aceites a {m} módulos serão criadas ao guardar.", { n: accepted.length, m: modsTouched.length })}
              <div className="mt-1" style={{ color: C.inkSoft }}>{modsTouched.map((m) => `${MODULE_META[m].emoji} ${t(MODULE_META[m].label)}`).join(" · ")}</div>
            </div>
          )}
          {g.processes.map((p, i) => (
            <div key={p.id} className="rounded-xl p-3 space-y-2" style={{ border: `1px solid ${C.border}`, background: C.surfaceSunk }}>
              <div className="flex items-start gap-2">
                <span className="text-xs font-bold w-5 text-center pt-2" style={{ color: C.primary }}>{i + 1}</span>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <input className={`${small} w-full font-semibold`} style={inputSt} value={p.title} onChange={(e) => setP(p.id, (x) => ({ ...x, title: e.target.value }))} />
                  <div className="flex items-center gap-2"><span className="text-[11px]" style={{ color: C.inkSoft }}>{t("até")}</span><input type="date" className={`${small} flex-1 min-w-0`} style={inputSt} value={p.dueDate || ""} onChange={(e) => setP(p.id, (x) => ({ ...x, dueDate: e.target.value }))} /></div>
                </div>
                <button onClick={() => setG((x) => ({ ...x, processes: x.processes.filter((q) => q.id !== p.id) }))} className="p-1.5" style={{ color: C.inkSoft }} aria-label={t("Apagar")}><Trash2 size={16} /></button>
              </div>
              <div className="pl-2 space-y-2.5">
                {p.actions.map((a) => (
                  <div key={a.id} className="space-y-1.5 pt-2" style={{ borderTop: `1px solid ${C.border}` }}>
                  <div className="flex items-start gap-2">
                    <textarea rows={2} className={`${small} flex-1 min-w-0 resize-none leading-snug`} style={inputSt} value={a.title} onChange={(e) => setA(p.id, a.id, (x) => ({ ...x, title: e.target.value }))} />
                    <button onClick={() => setP(p.id, (x) => ({ ...x, actions: x.actions.filter((q) => q.id !== a.id) }))} className="p-1.5" style={{ color: C.inkSoft }} aria-label={t("Apagar")}><X size={16} /></button>
                  </div>
                  <input type="date" className={`${small} w-full`} style={inputSt} value={a.dueDate || ""} onChange={(e) => setA(p.id, a.id, (x) => ({ ...x, dueDate: e.target.value }))} />
                  {a.link && <div><LinkChip link={a.link} cur={cur} mode="draft" onToggle={() => setA(p.id, a.id, (x) => ({ ...x, link: { ...x.link, accepted: !x.link.accepted } }))} onRemove={() => setA(p.id, a.id, (x) => ({ ...x, link: null }))} /></div>}
                  </div>
                ))}
                <button className="text-xs font-semibold" style={{ color: C.primary }} onClick={() => setP(p.id, (x) => ({ ...x, actions: [...x.actions, { id: uidG(), title: "", dueDate: x.dueDate || "", done: false, taskId: null }] }))}>+ {t("Ação")}</button>
              </div>
            </div>
          ))}
          <button className="text-sm font-semibold" style={{ color: C.primary }} onClick={() => setG((x) => ({ ...x, processes: [...x.processes, { id: uidG(), title: "", description: "", dueDate: "", weight: 1, done: false, actions: [] }] }))}>+ {t("Processo")}</button>
        </div>
        <div className="px-5 py-4 flex gap-2" style={{ borderTop: `1px solid ${C.border}` }}>
          {aiAvailable && <Btn kind="ghost" disabled={busy} onClick={regenerate}><Sparkles size={14} className="inline mr-1" />{busy ? t("A estruturar…") : t("Regenerar")}</Btn>}
          <div className="flex-1" />
          <Btn disabled={busy || !g.title.trim()} onClick={save}>{busy && progress ? `${t("A ligar módulos…")} ${progress}` : accepted.length ? `${t("Guardar e ligar")} (${accepted.length})` : t("Guardar")}</Btn>
        </div>
      </div>
    </div>
  );
}


/* Medição automática: o progresso passa a vir de dados reais (peso da Biometria ou poupança das Finanças). */
function MetricCard({ goal, metrics, onChange }) {
  const m = goal.metric || null;
  const type = m ? m.type : "";
  const sg = metrics.savingsGoals || [];
  return (
    <Card>
      <div className="font-semibold text-sm mb-2" style={{ color: C.ink }}>{t("Medição automática")}</div>
      <select aria-label={t("Medição automática")} className={inputCls} style={inputSt} value={type} onChange={(e) => {
        const v = e.target.value;
        if (!v) onChange(null);
        else if (v === "weight") onChange({ type: "weight", start: metrics.latestWeight || "", target: "" });
        else onChange({ type: "savings", goalId: (sg[0] && sg[0].id) || "" });
      }}>
        <option value="">{t("Só pelas ações (plano)")}</option>
        <option value="weight">{t("Peso (Saúde → Biometria)")}</option>
        <option value="savings" disabled={!sg.length}>{t("Meta de poupança (Finanças)")}</option>
      </select>
      {type === "weight" && (
        <div className="grid grid-cols-2 gap-2 mt-2">
          <Field label={t("Peso inicial (kg)")}><input type="number" inputMode="decimal" className={inputCls} style={inputSt} value={m.start} onChange={(e) => onChange({ ...m, start: e.target.value })} /></Field>
          <Field label={t("Peso objetivo (kg)")}><input type="number" inputMode="decimal" className={inputCls} style={inputSt} value={m.target} onChange={(e) => onChange({ ...m, target: e.target.value })} /></Field>
          <div className="col-span-2 text-xs" style={{ color: C.inkSoft }}>{metrics.latestWeight != null ? `${t("Último peso registado")}: ${metrics.latestWeight} kg` : t("Ainda não há pesos registados na Biometria.")}</div>
        </div>
      )}
      {type === "savings" && (
        <div className="mt-2">
          <select aria-label={t("Meta de poupança (Finanças)")} className={inputCls} style={inputSt} value={m.goalId} onChange={(e) => onChange({ ...m, goalId: e.target.value })}>
            {sg.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
      )}
    </Card>
  );
}
