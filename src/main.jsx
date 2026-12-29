import React from "react";
import ReactDOM from "react-dom/client";
import App, { applyThemeVars, initialTheme } from "./App.jsx";
import "./index.css";
import { isNative } from "./native.js";
import { ErrorBoundary, LockGate } from "./SafetyUI.jsx";
import { DialogHost } from "./dialogs.jsx";
import { runMigrations } from "./safety.js";
import { restoreIfEmpty, startMirror } from "./durable.js";

async function boot() {
  // 1) Se o WebView perdeu os dados (raro), recupera da cópia automática antes de desenhar a app.
  let restored = { restored: 0 };
  try { restored = await restoreIfEmpty(); } catch (e) { /* segue normalmente */ }
  runMigrations();
  applyThemeVars(initialTheme()); // cores disponíveis já no ecrã do PIN e nos diálogos
  ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <ErrorBoundary><LockGate><App /></LockGate><DialogHost /></ErrorBoundary>
    </React.StrictMode>
  );
  startMirror();
}
boot();

// No APK Android os lembretes são nativos, o service worker só serve para a versão web/PWA.
if (!isNative && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {
      // Service worker registration failed (e.g. unsupported browser) — app still works normally.
    });
  });
}
