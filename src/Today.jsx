import React, { useState } from "react";
import { Sun, Pill, Droplets, Target, AlertTriangle, CreditCard, Sparkles, Check, ListChecks } from "lucide-react";
import { t, locale } from "./i18n.js";
import { Card, Bar, Btn } from "./Finance.jsx";
import { buildToday, localDayPlan, planToText, localWeekReview, reviewToText } from "./todayLogic.js";
import { parseQuick } from "./quickParse.js";
import { applyHabitTime, habitSuggestions, dismissSuggestion } from "./habits.js";
import { fmtMoney } from "./financeLogic.js";

const C = new Proxy({}, { get: (_, k) => `var(--v-${String(k)})` });

function Block({ icon: Icon, title, color, children, count }) {
  return (
    <Card>
      <div className="flex items-center gap-2 mb-2"><Icon size={17} color={color || "var(--v-primary)"} /><h3 className="font-bold text-sm flex-1" style={{ color: C.ink }}>{title}</h3>{count != null && <span className="text-xs font-semibold" style={{ color: C.inkSoft }}>{count}</span>}</div>
      {children}
    </Card>
  );
}

export default function TodayView({ tasks, health, finance, goals, onComplete, onTakeMed, onOpenModule, aiAvailable, onPlan, onQuickAdd, onAcceptHabit, now }) {
  const td = buildToday({ tasks, health, finance, goals, now: now || new Date() });
  const [view, setView] = useState(null); // {kind:"day"|"week", plan|review, text}
  const [ai, setAi] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [qText, setQText] = useState(""); const [pending, setPending] = useState(null); const [qMsg, setQMsg] = useState("");
  const cur = finance ? finance.currency : "EUR";
  const hhmm = (iso) => new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  const nothing = !td.focus.length && !td.medsDue.length && !td.goalActions.length && !td.budgetAlerts.length && !td.invoices.length;
  const nowD = now || new Date();
  const showDay = () => { const plan = localDayPlan(td, nowD); setAi(""); setErr(""); setView({ kind: "day", plan, text: planToText(plan) }); };
  const showWeek = () => { const review = localWeekReview({ tasks, health, finance, now: nowD }); setAi(""); setErr(""); setView({ kind: "week", review, text: reviewToText(review) }); };
  const improve = async () => {
    setBusy(true); setErr("");
    try { setAi(await onPlan(view.kind === "week" ? "weekly" : "day", view.text)); }
    catch (e) { setErr((e && e.message) || t("Não foi possível gerar o plano.")); }
    finally { setBusy(false); }
  };
  const [tick, setTick] = useState(0);
  const sugg = React.useMemo(() => habitSuggestions({ tasks, finance, now: nowD }), [tasks, finance, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const submitQuick = () => { const r = applyHabitTime(parseQuick(qText, nowD), tasks); setQMsg(""); setPending(r); };
  const confirmQuick = () => { const res = onQuickAdd(pending); setQMsg(res.msg); if (res.ok) { setQText(""); setPending(null); } };
  const describe = (r) => r.type === "water" ? `💧 ${t("Água")}: ${r.ml} ml`
    : r.type === "task" ? `✅ ${r.title}${r.habit ? ` (${t("hora habitual")})` : ""}${r.dueAt ? ` · ${new Date(r.dueAt).toLocaleString(locale(), { weekday: "short", day: "2-digit", month: "short", ...(r.hasTime ? { hour: "2-digit", minute: "2-digit" } : {}) })}` : ""}${r.quadrant === 1 ? ` · ${t("Urgente")}` : ""}${r.recurrence ? ` · ${t("Repete")}` : ""}`
    : `${r.type === "income" ? "💶 +" : "💸 −"}${fmtMoney(r.cents, cur, locale())}${r.description ? ` · ${r.description}` : ""} · ${r.date}`;
  return (
    <div className="max-w-xl space-y-4">
      <div className="flex items-center gap-2">
        <Sun size={20} color="var(--v-accent)" />
        <h2 className="font-bold text-lg flex-1" style={{ color: C.ink, fontFamily: "'Space Grotesk', sans-serif" }}>{new Date((now || new Date())).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })}</h2>
      </div>

      {sugg.length > 0 && (
        <Card>
          <div className="text-xs font-semibold mb-1.5" style={{ color: C.inkSoft }}>💡 {t("Sugestões (aprendidas dos seus hábitos)")}</div>
          {sugg.map((sg) => (
            <div key={sg.id} className="flex items-center gap-2 text-sm py-1" style={{ color: C.ink }}>
              <span className="flex-1 min-w-0 break-words">{sg.kind === "recurring_payment" ? t("«{d}» repete-se todos os meses (~{v} €, por volta do dia {day}). Criar pagamento recorrente?", { d: sg.payload.description, v: (sg.payload.cents / 100).toFixed(2).replace(".", ","), day: +sg.payload.date.slice(8) }) : sg.text}</span>
              <button onClick={() => { onAcceptHabit(sg); dismissSuggestion(sg.id); setTick((x) => x + 1); }} className="px-3 py-1 rounded-lg text-xs font-semibold text-white" style={{ background: "var(--v-primary)" }}>{t("Aceitar")}</button>
              <button onClick={() => { dismissSuggestion(sg.id); setTick((x) => x + 1); }} aria-label={t("Dispensar")} className="px-1.5">✕</button>
            </div>
          ))}
        </Card>
      )}

      <Card>
        <form onSubmit={(e) => { e.preventDefault(); if (qText.trim()) submitQuick(); }} className="flex gap-2">
          <input value={qText} onChange={(e) => { setQText(e.target.value); setPending(null); setQMsg(""); }} aria-label={t("Captura rápida")} placeholder={t("Ex.: pagar renda amanhã 10h · gastei 12,50 café · bebi 300 ml")} className="flex-1 min-w-0 px-3 py-2 rounded-lg border text-sm outline-none" style={{ background: C.surfaceSunk, borderColor: C.border, color: C.ink }} />
          <button type="submit" disabled={!qText.trim()} aria-label={t("Interpretar")} className="px-3 rounded-lg text-white font-semibold text-sm disabled:opacity-40" style={{ background: "var(--v-primary)" }}>↵</button>
        </form>
        {pending && (
          <div className="mt-2 p-2.5 rounded-xl text-sm flex items-center gap-2" style={{ background: C.primarySoft, color: C.primaryDark }}>
            <span className="flex-1 min-w-0 break-words">{describe(pending)}</span>
            <button onClick={confirmQuick} className="px-3 py-1 rounded-lg text-xs font-semibold text-white" style={{ background: "var(--v-primary)" }}>{t("Confirmar")}</button>
            <button onClick={() => setPending(null)} aria-label={t("Cancelar")} className="px-1.5">✕</button>
          </div>
        )}
        {qMsg && <div className="text-xs mt-2" style={{ color: C.inkSoft }} role="status">{qMsg}</div>}
        <div className="text-[11px] mt-2" style={{ color: C.inkSoft }}>{t("Interpretado no telemóvel, sem usar IA.")}</div>
      </Card>

      <Card>
        <div className="grid grid-cols-2 gap-2">
          <Btn className="w-full" onClick={showDay}>{t("Plano do dia")}</Btn>
          <Btn kind="ghost" className="w-full" onClick={showWeek}>{t("Revisão da semana")}</Btn>
        </div>
        {view && view.kind === "day" && (
          <div className="mt-3">
            <div className="text-xs mb-2" style={{ color: C.inkSoft }}>{view.plan.summary}</div>
            <ul className="space-y-1">{view.plan.items.map((i, k) => (
              <li key={k} className="flex gap-2 text-sm"><span className="w-11 flex-shrink-0 font-mono text-xs pt-0.5" style={{ color: i.late ? C.danger : C.inkSoft }}>{i.time}</span><span style={{ color: C.ink }}>{i.kind === "med" ? "💊 " : i.kind === "goal" ? "🎯 " : i.deadline ? "⏰ " : ""}{i.text}</span></li>
            ))}</ul>
            {view.plan.later.length > 0 && <div className="text-xs mt-2" style={{ color: C.inkSoft }}>{t("Fica para amanhã")}: {view.plan.later.join("; ")}</div>}
            <div className="text-xs mt-2 p-2 rounded-lg" style={{ background: C.surfaceSunk, color: C.inkSoft }}>💡 {view.plan.tip}</div>
          </div>
        )}
        {view && view.kind === "week" && (
          <div className="mt-3 space-y-1.5">
            {view.review.lines.map((l, k) => <div key={k} className="text-sm flex gap-2" style={{ color: C.ink }}><span>{l.icon}</span><span>{l.text}</span></div>)}
            {view.review.next.length > 0 && <div className="text-xs mt-2 p-2 rounded-lg" style={{ background: C.surfaceSunk, color: C.inkSoft }}>🎯 {t("Prioridades da próxima semana")}: {view.review.next.join("; ")}</div>}
          </div>
        )}
        {view && aiAvailable && !ai && <button onClick={improve} disabled={busy} className="mt-3 text-xs font-semibold inline-flex items-center gap-1" style={{ color: "var(--v-primary)" }}><Sparkles size={13} />{busy ? t("A pensar…") : t("Melhorar com IA (opcional)")}</button>}
        {err && <div className="text-xs mt-2" style={{ color: C.danger }} role="alert">{err}</div>}
        {ai && <div className="text-sm mt-3 whitespace-pre-line p-2.5 rounded-xl" style={{ background: C.primarySoft, color: C.primaryDark }}>{ai}</div>}
      </Card>

      {nothing && <Card><div className="text-sm text-center py-3" style={{ color: C.inkSoft }}>🎉 {t("Nada pendente para hoje.")}</div></Card>}

      {td.focus.length > 0 && (
        <Block icon={ListChecks} title={t("Tarefas de hoje")} count={td.focus.length}>
          <ul className="space-y-1.5">
            {td.focus.slice(0, 8).map((k) => (
              <li key={k.id} className="flex items-center gap-2">
                <button onClick={() => onComplete(k.id)} aria-label={`${t("Concluir")}: ${k.title}`} className="w-6 h-6 rounded-full border flex items-center justify-center flex-shrink-0" style={{ borderColor: C.border }}><Check size={13} color="var(--v-primary)" /></button>
                <span className="text-sm flex-1 min-w-0 truncate" style={{ color: C.ink }}>{k.title}</span>
                {k.dueAt && <span className="text-xs flex-shrink-0" style={{ color: td.overdue.includes(k) ? C.danger : C.inkSoft }}>{td.overdue.includes(k) ? `⚠ ${new Date(k.dueAt).toLocaleDateString(locale(), { day: "2-digit", month: "short" })}` : hhmm(k.dueAt)}</span>}
              </li>
            ))}
          </ul>
        </Block>
      )}

      {td.medsDue.length > 0 && (
        <Block icon={Pill} title={t("Medicação por tomar")} count={td.medsDue.length}>
          <ul className="space-y-1.5">
            {td.medsDue.map((m) => (
              <li key={`${m.med.id}|${m.time}`} className="flex items-center gap-2">
                <span className="text-sm flex-1" style={{ color: m.late ? C.danger : C.ink }}>{m.time} · {m.med.name}{m.med.dose ? ` (${m.med.dose})` : ""}</span>
                <button onClick={() => onTakeMed(m.med.id, m.time)} className="px-3 py-1 rounded-lg text-xs font-semibold text-white" style={{ background: "var(--v-primary)" }}>{t("Tomei")}</button>
              </li>
            ))}
          </ul>
        </Block>
      )}
      {td.lowStock.length > 0 && <Block icon={AlertTriangle} title={t("Stock a acabar")} color="var(--v-accent)"><div className="text-sm" style={{ color: C.ink }}>{td.lowStock.map((m) => m.name).join(", ")}</div></Block>}

      {td.water && (
        <button className="w-full text-left" onClick={() => onOpenModule("saude")}>
          <Block icon={Droplets} title={t("Hidratação")}>
            <Bar pct={td.water.pct} color="var(--v-primary)" />
            <div className="text-xs mt-1" style={{ color: C.inkSoft }}>{td.water.ml} / {td.water.goalMl} ml</div>
          </Block>
        </button>
      )}

      {td.goalActions.length > 0 && (
        <Block icon={Target} title={t("Objetivos")} count={td.goalActions.length}>
          <ul className="space-y-1">{td.goalActions.slice(0, 5).map((g, i) => <li key={i} className="text-sm" style={{ color: g.late ? C.danger : C.ink }}>{g.action} <span className="text-xs" style={{ color: C.inkSoft }}>· {g.goal}</span></li>)}</ul>
        </Block>
      )}

      {(td.budgetAlerts.length > 0 || td.invoices.length > 0) && (
        <Block icon={CreditCard} title={t("Finanças")}>
          <ul className="space-y-1">
            {td.budgetAlerts.map((b, i) => <li key={`b${i}`} className="text-sm" style={{ color: b.pct >= 1 ? C.danger : C.ink }}>{b.name}: {Math.round(b.pct * 100)}% {t("do orçamento")}</li>)}
            {td.invoices.map((v, i) => <li key={`i${i}`} className="text-sm" style={{ color: v.late ? C.danger : C.ink }}>{t("Fatura")} {v.card}: {fmtMoney(v.remaining, cur, locale())} · {v.due}</li>)}
          </ul>
        </Block>
      )}
    </div>
  );
}
