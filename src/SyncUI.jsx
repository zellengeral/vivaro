// Painel "Sincronização": ligar o computador (QR) ou o telemóvel, estado e desligar.
import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { t } from "./i18n.js";
import { Card, Btn } from "./Finance.jsx";
import { isNative } from "./native.js";
import { askConfirm } from "./dialogs.jsx";
import { qrSvg } from "./sync/qr.js";
import { computerBegin, phoneBegin } from "./sync/pairing.js";
import { getEngine, getOrigin, setOrigin, validOrigin } from "./sync/instance.js";
import { qrScan, qrScanAvailable } from "./nativeExtras.js";

const C = new Proxy({}, { get: (_, k) => `var(--v-${String(k)})` });
const ago = (iso) => (iso ? new Date(iso).toLocaleString() : "—");

export function SyncPanel({ onClose }) {
  const eng = getEngine();
  const [st, setSt] = useState(eng.status()); const [linked, setLinked] = useState(eng.isLinked());
  const [origin, setOrig] = useState(getOrigin()); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("home");            // home | show | confirmC | input | confirmP
  const [sess, setSess] = useState(null); const [qr, setQr] = useState(""); const [answer, setAnswer] = useState(null); const [phone, setPhone] = useState(null); const [manual, setManual] = useState("");
  const alive = useRef(true);
  useEffect(() => { alive.current = true; const un = eng.subscribe(setSt); return () => { alive.current = false; un(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // computador: espera a resposta do telemóvel
  useEffect(() => {
    if (step !== "show" || !sess) return undefined;
    const t0 = Date.now(); let stop = false;
    const tick = async () => {
      if (stop) return;
      if (Date.now() - t0 > 170000) { setStep("home"); setMsg(t("O código expirou. Tente de novo.")); return; }
      try { const r = await sess.poll(); if (r && !stop) { setAnswer(r); setStep("confirmC"); return; } } catch (e) { /* tenta de novo */ }
      setTimeout(tick, 2000);
    };
    tick(); return () => { stop = true; };
  }, [step, sess]);

  const needOrigin = () => { const o = origin.trim(); if (!validOrigin(o)) { setMsg(t("Indique o endereço https do servidor de sincronização (Cloudflare).")); return null; } setOrigin(o); return o.replace(/\/+$/, ""); };
  const finishLink = (cfg) => { eng.link(cfg); setOrigin(cfg.origin); setOrig(cfg.origin); eng.start(); setLinked(true); setStep("home"); setMsg(t("Ligado! A sincronizar…")); };

  const startComputer = async () => {
    const o = needOrigin(); if (!o) return; setBusy(true); setMsg("");
    try { const s = await computerBegin(o); setSess(s); setQr(qrSvg(s.qr, 232)); setStep("show"); } catch (e) { setMsg(String(e.message || e)); } finally { setBusy(false); }
  };
  const confirmComputer = async () => { setBusy(true); try { finishLink(await answer.accept()); } catch (e) { setMsg(t("Não foi possível concluir a ligação.")); setStep("home"); } finally { setBusy(false); } };

  const beginPhone = async (text) => {
    setBusy(true); setMsg("");
    try {
      const ph = await phoneBegin(text, origin.trim());
      const known = getOrigin();
      if (known && ph.origin !== known && !(await askConfirm(t("Este QR aponta para outro servidor ({o}). Só continue se for o seu. Continuar?", { o: ph.origin })))) { setBusy(false); return; }
      setPhone(ph); setStep("confirmP");
    } catch (e) { setMsg(String(e.message || e)); } finally { setBusy(false); }
  };
  const scan = async () => { setMsg(""); const v = await qrScan(); if (v) beginPhone(v); else { setStep("input"); if (qrScanAvailable()) setMsg(t("Leitura cancelada. Pode também escrever o código.")); } };
  const authorize = async () => { setBusy(true); try { const cfg = await phone.authorize(eng.config()); if (!eng.isLinked()) finishLink(cfg); else { setStep("home"); setMsg(t("Computador autorizado.")); } } catch (e) { setMsg(String(e.message || e)); } finally { setBusy(false); } };

  const unlink = async (all) => {
    const q = all ? t("Terminar a sincronização em TODOS os dispositivos? Os dados deixam de ser enviados e os computadores ligados perdem o acesso. Os dados ficam em cada dispositivo.") : t("Desligar a sincronização neste dispositivo? Os dados ficam aqui.");
    if (!(await askConfirm(q))) return; await eng.unlink({ wipeServer: all }); setLinked(false); setMsg("");
  };
  const statusText = st.state === "syncing" ? t("A sincronizar…") : st.state === "error" ? `${t("Erro")}: ${st.error}` : t("Tudo em dia");

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto" style={{ background: C.bg }} role="dialog" aria-modal="true" aria-label={t("Sincronização")}>
      <div className="max-w-xl mx-auto px-4 py-4 pb-24 space-y-3">
        <div className="flex items-center justify-between mb-1">
          <h2 className="font-bold text-lg" style={{ color: C.ink, fontFamily: "'Space Grotesk', sans-serif" }}>{t("Sincronização")}</h2>
          <button onClick={onClose} aria-label={t("Fechar")} className="p-2 rounded-lg" style={{ background: C.surfaceSunk, color: C.ink }}><X size={18} /></button>
        </div>

        {linked && step === "home" && (
          <Card>
            <div className="text-sm font-bold" style={{ color: C.ink }}>{t("Ligado")} · {statusText}</div>
            <div className="text-xs mt-1" style={{ color: C.inkSoft }}>{t("Última sincronização")}: {ago(st.last)} · {t("Por enviar")}: {st.pending}</div>
            <div className="text-xs mt-1" style={{ color: C.inkSoft }}>{t("As alterações ficam cifradas de ponta a ponta: o servidor não consegue ler os seus dados.")}</div>
            <div className="flex gap-2 flex-wrap mt-2">
              <Btn onClick={() => eng.sync()} disabled={st.state === "syncing"}>{t("Sincronizar agora")}</Btn>
              {isNative && <Btn kind="ghost" onClick={isNative && qrScanAvailable() ? scan : () => setStep("input")}>{t("Ligar um computador")}</Btn>}
              {!isNative && <Btn kind="ghost" onClick={startComputer}>{t("Ligar outro telemóvel")}</Btn>}
              <Btn kind="ghost" onClick={() => unlink(false)}>{t("Desligar aqui")}</Btn>
              <Btn kind="ghost" onClick={() => unlink(true)}>{t("Terminar em todos")}</Btn>
            </div>
          </Card>
        )}

        {!linked && step === "home" && (
          <Card>
            <div className="text-sm font-bold" style={{ color: C.ink }}>{isNative ? t("Ligar a um computador") : t("Ligar ao telemóvel")}</div>
            <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
              {isNative ? t("No computador abra o Vivaro na web, vá a Minha conta → Sincronização → «Ligar ao telemóvel». Depois leia o QR aqui.") : t("Vai aparecer um QR. No telemóvel abra o Vivaro → Minha conta → Sincronização → «Ligar um computador» e leia-o.")}
            </div>
            <div className="mt-2 flex gap-2 flex-wrap">
              {isNative ? <><Btn onClick={qrScanAvailable() ? scan : () => setStep("input")} disabled={busy}>{t("Ler QR")}</Btn><Btn kind="ghost" onClick={() => setStep("input")}>{t("Escrever código")}</Btn></> : <Btn onClick={startComputer} disabled={busy}>{busy ? t("A preparar…") : t("Mostrar QR")}</Btn>}
            </div>
            <div className="text-xs mt-3" style={{ color: C.inkSoft }}>{t("Junta os dados dos dois lados: nada é apagado.")}</div>
          </Card>
        )}

        {step === "show" && (
          <Card>
            <div className="text-sm font-bold" style={{ color: C.ink }}>{t("Leia este QR com o telemóvel")}</div>
            <div className="flex justify-center my-3"><div className="rounded-xl overflow-hidden" style={{ background: "#fff", lineHeight: 0 }} dangerouslySetInnerHTML={{ __html: qr }} /></div>
            <div className="text-xs text-center" style={{ color: C.inkSoft }}>{t("Sem câmara? No telemóvel escreva o código")}: <b style={{ color: C.ink, userSelect: "all" }}>{sess && sess.pid}</b></div>
            <div className="text-xs text-center mt-1" style={{ color: C.inkSoft }}>{t("A aguardar o telemóvel…")}</div>
            <div className="text-center mt-2"><Btn kind="ghost" onClick={() => { setStep("home"); setSess(null); }}>{t("Cancelar")}</Btn></div>
          </Card>
        )}

        {step === "confirmC" && answer && (
          <Card>
            <div className="text-sm font-bold" style={{ color: C.ink }}>{t("Confirme o código")}</div>
            <div className="text-3xl font-bold tracking-widest text-center my-3" style={{ color: C.primary }}>{answer.code.slice(0, 3)} {answer.code.slice(3)}</div>
            <div className="text-xs text-center" style={{ color: C.inkSoft }}>{t("O telemóvel tem de mostrar exatamente o mesmo número.")}</div>
            <div className="flex gap-2 justify-center mt-3"><Btn onClick={confirmComputer} disabled={busy}>{t("É igual — ligar")}</Btn><Btn kind="ghost" onClick={() => { setStep("home"); setAnswer(null); }}>{t("Não é igual")}</Btn></div>
          </Card>
        )}

        {step === "input" && (
          <Card>
            <div className="text-sm font-bold" style={{ color: C.ink }}>{t("Código do computador")}</div>
            <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder={t("Código mostrado sob o QR")} autoCapitalize="off" autoCorrect="off" className="w-full mt-2 px-3 py-2 rounded-xl text-sm" style={{ background: C.surfaceSunk, color: C.ink, border: `1px solid ${C.border}` }} />
            <div className="flex gap-2 mt-2"><Btn onClick={() => beginPhone(manual)} disabled={busy || manual.trim().length < 16}>{t("Continuar")}</Btn><Btn kind="ghost" onClick={() => setStep("home")}>{t("Cancelar")}</Btn></div>
          </Card>
        )}

        {step === "confirmP" && phone && (
          <Card>
            <div className="text-sm font-bold" style={{ color: C.ink }}>{t("Autorizar este computador?")}</div>
            <div className="text-3xl font-bold tracking-widest text-center my-3" style={{ color: C.primary }}>{phone.code.slice(0, 3)} {phone.code.slice(3)}</div>
            <div className="text-xs text-center" style={{ color: C.inkSoft }}>{t("Confirme que o computador vai mostrar o mesmo número. Só autorize se foi você a abrir este QR.")}</div>
            <div className="flex gap-2 justify-center mt-3"><Btn onClick={authorize} disabled={busy}>{t("Autorizar")}</Btn><Btn kind="ghost" onClick={() => { setStep("home"); setPhone(null); }}>{t("Cancelar")}</Btn></div>
          </Card>
        )}

        {msg && <div className="text-xs px-1" style={{ color: C.inkSoft }}>{msg}</div>}

        <Card>
          <div className="text-xs font-semibold" style={{ color: C.ink }}>{t("Servidor de sincronização")}</div>
          <input value={origin} onChange={(e) => setOrig(e.target.value)} onBlur={() => { if (validOrigin(origin)) setOrigin(origin); }} placeholder="https://vivaro-sync.xxxx.workers.dev" disabled={linked} autoCapitalize="off" autoCorrect="off" className="w-full mt-1 px-3 py-2 rounded-xl text-xs" style={{ background: C.surfaceSunk, color: C.ink, border: `1px solid ${C.border}`, opacity: linked ? 0.6 : 1 }} />
          <div className="text-[11px] mt-1" style={{ color: C.inkSoft }}>{t("Anexos e fotos grandes não são sincronizados (ficam no dispositivo onde foram criados). Os relógios dos dois dispositivos devem estar certos.")}</div>
        </Card>
      </div>
    </div>
  );
}
