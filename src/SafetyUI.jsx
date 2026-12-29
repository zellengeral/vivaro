import React, { useEffect, useRef, useState } from "react";
import { Lock, ShieldCheck, AlertTriangle } from "lucide-react";
import { t } from "./i18n.js";
import { hasPin, setPin, verifyPin, clearPin, collectRaw, daysSinceBackup, aiEnabled, setAiEnabled, requestPersist, storageEstimate } from "./safety.js";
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
  const [pin, setP] = useState(""); const [err, setErr] = useState(""); const [fails, setFails] = useState(0); const [until, setUntil] = useState(0); const [, tick] = useState(0);
  useEffect(() => { const iv = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(iv); }, []);
  const wait = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  const submit = async () => {
    if (wait > 0 || !pin) return;
    if (await verifyPin(pin)) { onUnlock(); return; }
    const f = fails + 1; setFails(f); setP(""); setErr(t("PIN incorreto."));
    if (f % 5 === 0) setUntil(Date.now() + 30000 * (f / 5));
  };
  return (
    <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center p-6" style={{ background: V("bg"), color: V("ink") }}>
      <Lock size={36} color="var(--v-primary)" />
      <h2 className="mt-3 text-xl font-bold">Vivaro</h2>
      <p className="text-sm mt-1 mb-5" style={{ color: V("inkSoft") }}>{t("Introduza o PIN para continuar")}</p>
      <input autoFocus type="password" inputMode="numeric" pattern="[0-9]*" maxLength={8} value={pin} onChange={(e) => { setP(e.target.value.replace(/\D/g, "")); setErr(""); }} onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
        className="w-48 text-center text-2xl tracking-[0.5em] px-3 py-3 rounded-xl border outline-none" style={{ background: V("surface"), borderColor: V("border"), color: V("ink") }} aria-label="PIN" />
      <button onClick={submit} disabled={wait > 0 || pin.length < 4} className="mt-4 px-8 py-2.5 rounded-xl font-semibold text-white disabled:opacity-40" style={{ background: V("primary") }}>{wait > 0 ? `${wait}s` : t("Desbloquear")}</button>
      {err && <div className="mt-3 text-sm" style={{ color: V("danger") }}>{err}</div>}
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
  const days = daysSinceBackup();
  const needBackup = hasData && !dismissed && (days === null || days >= 7);
  if (!storageErr && !needBackup) return null;
  return (
    <div className="space-y-2 mb-3">
      {storageErr && (
        <div className="flex items-start gap-2 p-3 rounded-xl text-sm" style={{ background: V("dangerSoft"), color: V("danger") }} role="alert">
          <AlertTriangle size={18} className="flex-shrink-0 mt-0.5" />
          <div className="flex-1"><b>{t("Não foi possível gravar os dados.")}</b> {t("O armazenamento pode estar cheio (anexos grandes). Exporte já um backup e apague anexos pesados.")}</div>
          <button onClick={onOpenBackup} className="font-semibold underline flex-shrink-0">{t("Backup")}</button>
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
      {est && est.quota > 0 && <div className="text-xs pt-1" style={{ color: V("inkSoft") }}>{t("Armazenamento usado")}: {(est.used / 1048576).toFixed(1)} MB</div>}
    </div>
  );
}
