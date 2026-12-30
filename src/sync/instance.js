// Instância única do motor de sincronização desta app + definição do servidor.
import { createEngine } from "./engine.js";

let eng = null, handlers = {};
export const setRemoteHandlers = (h) => { handlers = h; };
export function getEngine() {
  if (!eng) eng = createEngine({ store: localStorage, fetchFn: (...a) => fetch(...a), WS: typeof WebSocket !== "undefined" ? WebSocket : null, onRemote: (m, s) => { if (handlers[m]) handlers[m](s); } });
  return eng;
}
const OKEY = "vivaro:sync:origin";
export const defaultOrigin = () => { try { return import.meta.env.VITE_SYNC_URL || ""; } catch (e) { return ""; } };
export const getOrigin = () => { try { return localStorage.getItem(OKEY) || defaultOrigin(); } catch (e) { return defaultOrigin(); } };
export const setOrigin = (o) => { try { localStorage.setItem(OKEY, String(o || "").trim().replace(/\/+$/, "")); } catch (e) { /* ignora */ } };
export const validOrigin = (o) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(String(o || "").trim().replace(/\/+$/, "")) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(String(o || "").trim());
