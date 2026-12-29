import React, { useEffect, useRef, useState } from "react";
import { Lock, ShieldCheck, AlertTriangle, Delete } from "lucide-react";
import { t } from "./i18n.js";
import { hasPin, pinLength, setPin, verifyPin, clearPin, collectRaw, daysSinceBackup, aiEnabled, setAiEnabled, requestPersist, storageEstimate, usageStats, resetUsage } from "./safety.js";
import { learnedCount, clearLearned } from "./templates.js";
import { isNative } from "./native.js";
import { lastMirror, mirrorNow } from "./durable.js";
import { semanticReady, selfTest, resetSemantic } from "./semantic.js";
import { embedStatus } from "./nativeExtras.js";
import { askInput, notify, askConfirm } from "./dialogs.jsx";

const V = (k) => `var(--v-${k})`;

/* ---------- erro de renderização: nunca deixar o ecrã branco, permitir salvar os dados ---------- */
export class ErrorBoundary extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) { try { console.error("Vivaro crash", err, info); } catch (e) { /* ignore */ } }
  exportRaw = () => {
    const blob = new Blob([JSON.stringify({ app: "Vivaro", emergency: true, exportedAt: new Date().toISOString(), raw: collectRaw() })], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `vivaro-emergencia-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div style={{ padding: 24, fontFamily: "sans-serif", maxWidth: 480, margin: "10vh auto", textAlign: "center" }}>
        <h2 style={{ marginBottom: 8 }}>Algo correu mal / Something went wrong</h2>
        <p style={{ opacity: 0.7, fontSize: 14, marginBottom: 16 }}>Os seus dados continuam guardados no dispositivo. Exporte uma cópia de segurança e recarregue a app.</p>
        <button onClick={this.exportRaw} style={{ padding: "10px 16px", borderRadius: 12, border: "1px solid #888", marginRight: 8 }}>Exportar dados</button>
        <button onClick={() => window.location.reload()} style={{ padding: "10px 16px", borderRadius: 12, background: "#1b8a6b", color: "#fff", border: 0 }}>Recarregar</button>
        <pre style={{ marginTop: 16, fontSize: 11, opacity: 0.5, whiteSpace: "pre-wrap", textAlign: "left" }}>{String(this.state.err && this.state.err.message)}</pre>
      </div>
    );
  }
}

/* ---------- bloqueio por PIN ---------- */
export function LockGate({ children }) {
  const [locked, setLocked] = useState(() => hasPin());
  const hiddenAt = useRef(0);
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) hiddenAt.current = Date.now();
      else if (hasPin() && hiddenAt.current && Date.now() - hiddenAt.current > 60000) setLocked(true);
    };
    const onLockNow = () => setLocked(hasPin());
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("vivaro:lock-now", onLockNow);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("vivaro:lock-now", onLockNow); };
  }, []);
  return (<>{children}{locked && <LockScreen onUnlock={() => setLocked(false)} />}</>);
}
function LockScreen({ onUnlock }) {
  const len = pinLength() || 4;
  const [pin, setP] = useState(""); const [err, setErr] = useState(false); const [fails, setFails] = useState(0); const [until, setUntil] = useState(0); const [, tick] = useState(0);
  useEffect(() => { const iv = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(iv); }, []);
  const wait = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  const check = async (value) => {
    if (await verifyPin(value)) { onUnlock(); return; }
    const f = fails + 1; setFails(f); setErr(true);
    if (navigator.vibrate) try { navigator.vibrate(120); } catch (e) { /* ignore */ }
    setTimeout(() => { setP(""); }, 350);
    if (f % 5 === 0) setUntil(Date.now() + 30000 * (f / 5));
  };
  const press = (d) => {
    if (wait > 0) return;
    setErr(false);
    const next = (pin + d).slice(0, 8); setP(next);
    if (next.length === len) check(next);
  };
  const back = () => { setErr(false); setP((x) => x.slice(0, -1)); };
  useEffect(() => {
    const onKey = (e) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === "Backspace") back(); };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  });
  const key = "w-[72px] h-[72px] rounded-full text-2xl font-semibold flex items-center justify-center active:scale-95 transition-transform select-none";
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-6" style={{ background: "linear-gradient(160deg, var(--v-primaryDark, #0A5145) 0%, var(--v-bg, #F6F5F1) 70%)", color: V("ink") }} role="dialog" aria-modal="true" aria-label={t("Introduza o PIN para continuar")}>
      <div className="w-full max-w-xs rounded-3xl p-6 flex flex-col items-center" style={{ background: V("surface"), border: `1px solid ${V("border")}`, boxShadow: "0 20px 50px rgba(0,0,0,0.35)" }}>
        <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-3" style={{ background: V("primarySoft") }}><Lock size={26} color="var(--v-primary)" /></div>
        <h2 className="text-xl font-bold" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Vivaro</h2>
        <p className="text-sm mt-1 mb-5 text-center" style={{ color: err ? V("danger") : V("inkSoft") }} role={err ? "alert" : undefined}>
          {wait > 0 ? `${t("PIN incorreto.")} ${wait}s` : err ? t("PIN incorreto.") : t("Introduza o PIN para continuar")}
        </p>
        <div className="flex gap-3 mb-6 h-4 items-center" aria-hidden="true" style={{ transform: err ? "translateX(0)" : "none", animation: err ? "vivaro-shake .35s" : "none" }}>
          {Array.from({ length: len }).map((_, i) => (
            <span key={i} className="w-3.5 h-3.5 rounded-full transition-all" style={{ background: i < pin.length ? (err ? "var(--v-danger)" : "var(--v-primary)") : "transparent", border: `2px solid ${err ? "var(--v-danger)" : i < pin.length ? "var(--v-primary)" : "var(--v-border)"}` }} />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-x-5 gap-y-3 justify-items-center">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button key={d} onClick={() => press(d)} disabled={wait > 0} className={key} style={{ background: V("surfaceSunk"), color: V("ink") }} aria-label={d}>{d}</button>
          ))}
          <span />
          <button onClick={() => press("0")} disabled={wait > 0} className={key} style={{ background: V("surfaceSunk"), color: V("ink") }} aria-label="0">0</button>
          <button onClick={back} className={key} style={{ color: V("inkSoft") }} aria-label={t("Apagar")}><Delete size={24} /></button>
        </div>
      </div>
      <style>{"@keyframes vivaro-shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-8px)}40%{transform:translateX(8px)}60%{transform:translateX(-5px)}80%{transform:translateX(5px)}}"}</style>
    </div>
  );
}

/* ---------- avisos: falha de gravação e lembrete de backup ---------- */
export function StatusBanners({ hasData, onOpenBackup }) {
  const [storageErr, setStorageErr] = useState(false);
  const [dismissed, setDismissed] = useState(() => { try { return sessionStorage.getItem("vivaro:bk-dismiss") === "1"; } catch (e) { return false; } });
  useEffect(() => {
    const bad = () => setStorageErr(true), ok = () => setStorageErr(false);
    window.addEventListener("vivaro:storage-error", bad); window.addEventListener("vivaro:storage-ok", ok);
    requestPersist();
    return () => { window.removeEventListener("vivaro:storage-error", bad); window.removeEventListener("vivaro:storage-ok", ok); };
  }, []);
  const [restoredAt, setRestoredAt] = useState(() => { try { return localStorage.getItem("vivaro:restoredAuto"); } catch (e) { return null; } });
  const days = daysSinceBackup();
  const needBackup = hasData && !dismissed && (days === null || days >= 7);
  if (!storageErr && !needBackup && !restoredAt) return null;
  return (
    <div className="space-y-2 mb-3">
      {storageErr && (
        <div className="flex items-start gap-2 p-3 rounded-xl text-sm" style={{ background: V("dangerSoft"), color: V("danger") }} role="alert">
          <AlertTriangle size={18} className="flex-shrink-0 mt-0.5" />
          <div className="flex-1"><b>{t("Não foi possível gravar os dados.")}</b> {t("O armazenamento pode estar cheio (anexos grandes). Exporte já um backup e apague anexos pesados.")}</div>
          <button onClick={onOpenBackup} className="font-semibold underline flex-shrink-0">{t("Backup")}</button>
        </div>
      )}
      {restoredAt && (
        <div className="flex items-center gap-2 p-3 rounded-xl text-sm" style={{ background: V("primarySoft"), color: V("primaryDark") }}>
          <ShieldCheck size={18} className="flex-shrink-0" />
          <div className="flex-1">{t("Os dados foram recuperados da cópia automática de {d}.", { d: new Date(restoredAt).toLocaleString() })}</div>
          <button onClick={() => { try { localStorage.removeItem("vivaro:restoredAuto"); } catch (e) { /* ignore */ } setRestoredAt(null); }} className="flex-shrink-0 px-1" aria-label={t("Fechar")}>✕</button>
        </div>
      )}
      {needBackup && (
        <div className="flex items-center gap-2 p-3 rounded-xl text-sm" style={{ background: V("primarySoft"), color: V("primaryDark") }}>
          <ShieldCheck size={18} className="flex-shrink-0" />
          <div className="flex-1">{days === null ? t("Ainda não fez nenhum backup dos seus dados.") : t("Último backup há {n} dias.", { n: days })}</div>
          <button onClick={onOpenBackup} className="font-semibold underline flex-shrink-0">{t("Fazer backup")}</button>
          <button onClick={() => { setDismissed(true); try { sessionStorage.setItem("vivaro:bk-dismiss", "1"); } catch (e) { /* ignore */ } }} className="flex-shrink-0 px-1" aria-label={t("Fechar")}>✕</button>
        </div>
      )}
    </div>
  );
}

/* ---------- definições: PIN, IA e armazenamento ---------- */
export function SecuritySection() {
  const [pinOn, setPinOn] = useState(hasPin());
  const [ai, setAi] = useState(aiEnabled());
  const [est, setEst] = useState(null);
  useEffect(() => { storageEstimate().then(setEst); }, []);
  const define = async () => {
    const a = await askInput(t("Escolha um PIN numérico (4 a 8 dígitos):"), { password: true });
    if (a === null) return;
    if (!/^\d{4,8}$/.test(a)) { notify(t("O PIN deve ter entre 4 e 8 dígitos.")); return; }
    const b = await askInput(t("Repita o PIN:"), { password: true });
    if (a !== b) { notify(t("Os PIN não coincidem.")); return; }
    await setPin(a); setPinOn(true); notify(t("PIN ativo. A app bloqueia ao abrir e após 1 minuto em segundo plano."));
  };
  const remove = async () => {
    const cur = await askInput(t("Introduza o PIN atual para o remover:"), { password: true });
    if (cur === null) return;
    if (!(await verifyPin(cur))) { notify(t("PIN incorreto.")); return; }
    clearPin(); setPinOn(false);
  };
  const row = "flex items-center justify-between gap-3 py-2";
  const btn = "px-3 py-1.5 rounded-lg text-xs font-semibold border";
  return (
    <div className="rounded-xl p-4 space-y-1" style={{ background: V("surfaceSunk") }}>
      <div className="font-bold text-sm mb-1" style={{ color: V("ink") }}>{t("Segurança e privacidade")}</div>
      <div className={row}>
        <div><div className="text-sm" style={{ color: V("ink") }}>{t("Bloqueio por PIN")}</div><div className="text-xs" style={{ color: V("inkSoft") }}>{t("Protege tarefas, saúde e finanças ao abrir a app.")}</div></div>
        {pinOn
          ? <div className="flex gap-1.5 flex-shrink-0"><button className={btn} style={{ borderColor: V("border"), color: V("ink") }} onClick={() => window.dispatchEvent(new Event("vivaro:lock-now"))}>{t("Bloquear")}</button><button className={btn} style={{ borderColor: V("border"), color: V("danger") }} onClick={remove}>{t("Remover")}</button></div>
          : <button className={`${btn} flex-shrink-0`} style={{ borderColor: V("primary"), color: V("primary") }} onClick={define}>{t("Definir PIN")}</button>}
      </div>
      <div className={row}>
        <div><div className="text-sm" style={{ color: V("ink") }}>{t("Funcionalidades de IA (Gemini)")}</div><div className="text-xs" style={{ color: V("inkSoft") }}>{t("Quando ativas, o texto que escreve nas funções de IA (tarefas, objetivos, cardápio, recibos) é enviado à Google. Desative para nunca enviar nada.")}</div></div>
        <button role="switch" aria-checked={ai} onClick={async () => { const next = !ai; if (next || await askConfirm(t("Desativar as funcionalidades de IA?"))) { setAiEnabled(next); setAi(next); } }} className="flex-shrink-0 w-11 h-6 rounded-full relative" style={{ background: ai ? V("primary") : V("border") }}>
          <span className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all" style={{ left: ai ? 22 : 2 }} />
        </button>
      </div>
      <div className="text-xs pt-1" style={{ color: V("inkSoft") }}>{t("Sobre")}: Vivaro v{typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "dev"} · {t("Os dados ficam só neste dispositivo; a IA só envia o que escrever nas funções de IA.")}</div>
      <UsageStats />
      <DurableStatus />
      <EmbedStatus />
      {est && est.quota > 0 && <div className="text-xs pt-1" style={{ color: V("inkSoft") }}>{t("Armazenamento usado")}: {(est.used / 1048576).toFixed(1)} MB</div>}
    </div>
  );
}

const FN_LABEL = { tarefa: "Estruturar tarefa", cardapio: "Cardápio", objetivo: "Objetivos", assistente: "Assistente", plano: "Plano do dia/semana", recibo: "Recibo", outros: "Outros" };
const LOCAL_LABEL = { captura: "Captura rápida", cardapio: "Cardápio local", modelo: "Modelos de tarefa", assistente: "Assistente local", cache: "Respostas em cache", habito: "Hábitos aceites" };
function UsageStats() {
  const [, bump] = React.useState(0);
  const u = usageStats(); const learned = learnedCount();
  const sub = { color: V("inkSoft") };
  return (
    <div className="pt-2 space-y-1">
      <div className="text-xs font-semibold" style={{ color: V("ink") }}>{t("Uso de IA")}</div>
      <div className="text-xs" style={sub}>{t("Chamadas à IA: {ai} · Resolvidas localmente: {local} ({pct}%)", { ai: u.ai, local: u.local, pct: u.pctLocal == null ? 0 : u.pctLocal })}</div>
      {Object.keys(u.byFn).length > 0 && <div className="text-xs" style={sub}>{t("Por função")}: {Object.entries(u.byFn).map(([k, v]) => `${t(FN_LABEL[k] || k)} ${v.total || 0}`).join(" · ")}</div>}
      {Object.keys(u.byLocal).length > 0 && <div className="text-xs" style={sub}>{t("Sem IA")}: {Object.entries(u.byLocal).map(([k, v]) => `${t(LOCAL_LABEL[k] || k)} ${v}`).join(" · ")}</div>}
      <div className="text-xs" style={sub}>{t("Modelos de tarefa aprendidos")}: {learned}</div>
      <div className="flex gap-3 pt-0.5">
        {learned > 0 && <button className="text-xs underline" style={sub} onClick={async () => { if (await askConfirm(t("Apagar os modelos aprendidos?"))) { clearLearned(); bump((x) => x + 1); } }}>{t("Limpar modelos aprendidos")}</button>}
        <button className="text-xs underline" style={sub} onClick={() => { resetUsage(); bump((x) => x + 1); }}>{t("Repor contadores")}</button>
      </div>
    </div>
  );
}

function DurableStatus() {
  const [at, setAt] = React.useState(lastMirror()); const [busy, setBusy] = React.useState(false);
  if (!isNative) return null;
  const sub = { color: V("inkSoft") };
  return (
    <div className="pt-2 space-y-1">
      <div className="text-xs font-semibold" style={{ color: V("ink") }}>{t("Cópia automática no telemóvel")}</div>
      <div className="text-xs" style={sub}>{t("Além do armazenamento normal, o Vivaro guarda uma cópia dos seus dados na pasta privada da app (e as últimas 7 diárias) e recupera-os sozinho se o armazenamento do ecrã for apagado. Não substitui o backup para fora do telemóvel.")}</div>
      <div className="text-xs" style={sub}>{at ? t("Última cópia: {d}", { d: new Date(at).toLocaleString() }) : t("Ainda sem cópia automática.")}</div>
      <button className="text-xs underline" style={sub} disabled={busy} onClick={async () => { setBusy(true); await mirrorNow(true); setAt(lastMirror()); setBusy(false); }}>{t("Copiar agora")}</button>
    </div>
  );
}

function EmbedStatus() {
  const [st, setSt] = React.useState(null); const [res, setRes] = React.useState(null); const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (isNative) embedStatus().then(setSt); }, []);
  if (!isNative || !st) return null;
  const sub = { color: V("inkSoft") };
  return (
    <div className="pt-2 space-y-1">
      <div className="text-xs font-semibold" style={{ color: V("ink") }}>{t("IA no telemóvel (embeddings)")}</div>
      <div className="text-xs" style={sub}>{st.available ? t("Ativa: o Vivaro compara o significado das frases neste dispositivo, sem enviar nada.") : t("Indisponível nesta versão do APK — a usar a correspondência leve.")}</div>
      {st.available && <button className="text-xs underline" style={sub} disabled={busy} onClick={async () => { setBusy(true); resetSemantic(); setRes(await selfTest()); setBusy(false); }}>{busy ? t("A testar…") : t("Testar qualidade em português")}</button>}
      {res && (
        <div className="text-xs space-y-0.5" style={sub}>
          <div>{res.good ? "✅" : "⚠️"} {t("Pares relacionados: {a} · não relacionados: {b}", { a: res.rel.toFixed(2), b: res.unrel.toFixed(2) })}</div>
          {!res.good && <div>{t("O modelo separa mal o português. Pode configurar outro modelo (variável EMBED_MODEL_URL no GitHub); entretanto a app usa a correspondência leve.")}</div>}
        </div>
      )}
    </div>
  );
}
