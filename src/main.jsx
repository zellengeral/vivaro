import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";
import { isNative } from "./native.js";
import { ErrorBoundary, LockGate } from "./SafetyUI.jsx";
import { DialogHost } from "./dialogs.jsx";
import { runMigrations } from "./safety.js";

runMigrations();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary><LockGate><App /></LockGate><DialogHost /></ErrorBoundary>
  </React.StrictMode>
);

// No APK Android os lembretes são nativos, o service worker só serve para a versão web/PWA.
if (!isNative && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {
      // Service worker registration failed (e.g. unsupported browser) — app still works normally.
    });
  });
}
