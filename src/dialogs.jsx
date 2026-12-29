import React, { useEffect, useState } from "react";
import { t } from "./i18n.js";

// Substitui alert()/confirm()/prompt() por diálogos do próprio app (funcionam no WebView e são acessíveis).
const listeners = new Set();
const emit = (d) => listeners.forEach((l) => l(d));
export const notify = (message) => emit({ kind: "alert", message });
export const askConfirm = (message) => new Promise((resolve) => emit({ kind: "confirm", message, resolve }));
export const askInput = (message, { password = false } = {}) => new Promise((resolve) => emit({ kind: "input", message, password, resolve }));

export function DialogHost() {
  const [queue, setQueue] = useState([]);
  const [val, setVal] = useState("");
  useEffect(() => { const l = (d) => setQueue((q) => [...q, d]); listeners.add(l); return () => listeners.delete(l); }, []);
  const d = queue[0];
  if (!d) return null;
  const close = (result) => { setQueue((q) => q.slice(1)); setVal(""); d.resolve && d.resolve(result); };
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" style={{ background: "rgba(10,12,16,0.65)", backdropFilter: "blur(2px)" }} role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-2xl p-5" style={{ background: "var(--v-surface, #fff)", color: "var(--v-ink, #1c1f24)", border: "1px solid var(--v-border, #ddd)", boxShadow: "0 20px 50px rgba(0,0,0,0.4)" }}>
        <p className="text-base font-medium whitespace-pre-line mb-5">{d.message}</p>
        {d.kind === "input" && <input autoFocus type={d.password ? "password" : "text"} value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") close(val); }} className="w-full px-3 py-2 rounded-lg border text-sm outline-none mb-4" style={{ background: "var(--v-surfaceSunk)", borderColor: "var(--v-border)", color: "var(--v-ink)" }} />}
        <div className="flex gap-2 justify-end">
          {d.kind !== "alert" && <button onClick={() => close(d.kind === "input" ? null : false)} className="px-4 py-2 rounded-xl text-sm font-semibold border" style={{ borderColor: "var(--v-border)", color: "var(--v-inkSoft)" }}>{t("Cancelar")}</button>}
          <button onClick={() => close(d.kind === "input" ? val : true)} className="px-4 py-2 rounded-xl text-sm font-semibold text-white" style={{ background: "var(--v-primary)" }}>{d.kind === "alert" ? "OK" : t("Confirmar")}</button>
        </div>
      </div>
    </div>
  );
}
