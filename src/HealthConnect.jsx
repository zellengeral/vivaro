// Cartão "Health Connect" (só no APK Android): importa peso, sono e passos. Só leitura; os dados ficam neste dispositivo.
import React, { useEffect, useState } from "react";
import { t } from "./i18n.js";
import { Card, Btn } from "./Finance.jsx";
import { isNative } from "./native.js";
import { hcStatus, hcRequest, hcRead, hcOpenInstall, hcOpenSettings } from "./nativeExtras.js";
import { mergeHealthConnect } from "./hcLogic.js";

const C = new Proxy({}, { get: (_, k) => `var(--v-${String(k)})` });

export function HealthConnectCard({ hx, upd }) {
  const [st, setSt] = useState(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  useEffect(() => { if (isNative) hcStatus().then(setSt); }, []);
  if (!isNative) return null;
  if (!st) return null;
  const sync = async () => {
    setBusy(true); setMsg("");
    try {
      let s = st;
      if (!s.granted) { const r = await hcRequest(); s = { ...s, granted: !!(r && r.granted) }; setSt(s); if (!s.granted) { setMsg(t("Permissões não concedidas.")); return; } }
      const data = await hcRead(30);
      if (!data) { setMsg(t("Não foi possível ler o Health Connect.")); return; }
      let stats; upd((h) => { const r = mergeHealthConnect(h, data); stats = r.stats; return r.health; });
      setMsg(t("Importado: {w} pesos, {s} noites de sono, {p} dias de passos.", { w: (data.weights || []).length, s: (data.sleep || []).length, p: (data.steps || []).length }));
    } catch (e) { setMsg(t("Não foi possível ler o Health Connect.")); } finally { setBusy(false); }
  };
  const steps = (hx.steps || []).slice(-7);
  const today = steps.length ? steps[steps.length - 1] : null;
  return (
    <Card>
      <div className="text-sm font-bold" style={{ color: C.ink }}>Health Connect</div>
      {st.pluginMissing && <div className="text-xs mt-1" style={{ color: C.inkSoft }}>{t("Este APK foi gerado sem o Health Connect (a compilação com extras falhou e o GitHub usou o plano B). Veja o aviso no log do passo «Compilar o APK» e envie-mo.")}</div>}
      {st.unsupported && <div className="text-xs mt-1" style={{ color: C.inkSoft }}>{t("Este telemóvel não suporta o Health Connect.")}</div>}
      {st.needsInstall && <div className="mt-2 flex items-center gap-2"><div className="text-xs flex-1" style={{ color: C.inkSoft }}>{t("Instale ou atualize a app Health Connect para importar peso, sono e passos.")}</div><Btn onClick={hcOpenInstall}>{t("Instalar")}</Btn></div>}
      {(st.sdk != null) && !st.available && <div className="text-[10px] mt-1" style={{ color: C.inkSoft }}>Android {st.sdk} · código {st.rawStatus}</div>}
      {st.available && (
        <div className="mt-1.5 space-y-2">
          <div className="text-xs" style={{ color: C.inkSoft }}>{t("Importa peso, sono e passos (só leitura, últimos 30 dias). Ficam apenas neste dispositivo.")}</div>
          <div className="flex gap-2 flex-wrap">
            <Btn onClick={sync} disabled={busy}>{busy ? t("A sincronizar…") : st.granted ? t("Sincronizar agora") : t("Ligar e importar")}</Btn>
            <Btn kind="ghost" onClick={hcOpenSettings}>{t("Gerir permissões")}</Btn>
          </div>
          {hx.hcLastSync && <div className="text-xs" style={{ color: C.inkSoft }}>{t("Última sincronização")}: {new Date(hx.hcLastSync).toLocaleString()}</div>}
          {today && <div className="text-xs" style={{ color: C.inkSoft }}>👣 {today.date}: {today.count.toLocaleString()} {t("passos")} · {t("média 7 dias")}: {Math.round(steps.reduce((a, x) => a + x.count, 0) / steps.length).toLocaleString()}</div>}
          {msg && <div className="text-xs" style={{ color: C.inkSoft }}>{msg}</div>}
        </div>
      )}
    </Card>
  );
}
