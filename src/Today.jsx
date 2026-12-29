import React, { useState } from "react";
import { Sun, Pill, Droplets, Target, AlertTriangle, CreditCard, Sparkles, Check, ListChecks } from "lucide-react";
import { t, locale } from "./i18n.js";
import { Card, Bar, Btn } from "./Finance.jsx";
import { buildToday, dayPlanPrompt } from "./todayLogic.js";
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

export default function TodayView({ tasks, health, finance, goals, onComplete, onTakeMed, onOpenModule, aiAvailable, onPlan, now }) {
  const td = buildToday({ tasks, health, finance, goals, now: now || new Date() });
  const [plan, setPlan] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const cur = finance ? finance.currency : "EUR";
  const hhmm = (iso) => new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  const nothing = !td.focus.length && !td.medsDue.length && !td.goalActions.length && !td.budgetAlerts.length && !td.invoices.length;
  const run = async (weekly) => {
    setBusy(true); setErr(""); setPlan(null);
    try { setPlan(await onPlan(weekly ? "weekly" : "day", dayPlanPrompt(td, now || new Date()))); }
    catch (e) { setErr((e && e.message) || t("Não foi possível gerar o plano.")); }
    finally { setBusy(false); }
  };
  return (
    <div className="max-w-xl space-y-4">
      <div className="flex items-center gap-2">
        <Sun size={20} color="var(--v-accent)" />
        <h2 className="font-bold text-lg flex-1" style={{ color: C.ink, fontFamily: "'Space Grotesk', sans-serif" }}>{new Date((now || new Date())).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })}</h2>
      </div>

      {aiAvailable && (
        <Card>
          <div className="flex flex-wrap gap-2 items-center">
            <Btn onClick={() => run(false)} disabled={busy}><Sparkles size={15} className="inline mr-1" />{busy ? t("A pensar…") : t("Plano do dia com IA")}</Btn>
            <Btn kind="ghost" onClick={() => run(true)} disabled={busy}>{t("Revisão da semana")}</Btn>
          </div>
          {err && <div className="text-xs mt-2" style={{ color: C.danger }} role="alert">{err}</div>}
          {plan && <div className="text-sm mt-3 whitespace-pre-line" style={{ color: C.ink }}>{plan}</div>}
        </Card>
      )}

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
