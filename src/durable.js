// Armazenamento mais fiável no APK: além do localStorage do WebView, o Vivaro mantém uma cópia automática em ficheiros
// da app (pasta privada) + cópias diárias (últimas 7). Se o WebView perder os dados, restaura-os no arranque.
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { isNative } from "./native.js";
import { collectRaw } from "./safety.js";
import { MIRROR_FILE, buildSnapshot, parseSnapshot, hashText, rollName, pruneNames, storageLooksEmpty, applySnapshot, hasUserData } from "./durableCore.js";

const DIR = Directory.Data;
const opt = (path) => ({ path, directory: DIR, encoding: Encoding.UTF8 });
const read = async (path) => { try { return (await Filesystem.readFile(opt(path))).data; } catch (e) { return null; } };
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);

// Chamado ANTES de desenhar a app. Devolve { restored: n } se recuperou dados.
export async function restoreIfEmpty() {
  if (!isNative) return { restored: 0 };
  try {
    const keys = []; for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    if (!storageLooksEmpty(keys)) return { restored: 0 };
    let snap = parseSnapshot(await withTimeout(read(MIRROR_FILE), 2500));
    if (!hasUserData(snap)) {
      // tenta a cópia diária mais recente
      const list = await withTimeout(Filesystem.readdir({ path: "", directory: DIR }), 2500);
      const names = ((list && list.files) || []).map((f) => f.name || f).filter((n) => n.startsWith("vivaro-auto-")).sort().reverse();
      for (const n of names) { const s = parseSnapshot(await read(n)); if (hasUserData(s)) { snap = s; break; } }
    }
    if (!hasUserData(snap)) return { restored: 0 };
    const n = applySnapshot(snap, localStorage);
    try { localStorage.setItem("vivaro:restoredAuto", snap.at); } catch (e) { /* ignore */ }
    return { restored: n, at: snap.at };
  } catch (e) { return { restored: 0 }; }
}

let lastHash = ""; let started = false;
export async function mirrorNow(force = false) {
  if (!isNative) return false;
  try {
    const text = buildSnapshot(collectRaw()); const h = hashText(JSON.stringify(collectRaw()));
    if (!force && h === lastHash) return false;
    await Filesystem.writeFile({ ...opt(MIRROR_FILE), data: text });
    const roll = rollName(); await Filesystem.writeFile({ ...opt(roll), data: text });
    const list = await Filesystem.readdir({ path: "", directory: DIR });
    for (const n of pruneNames((list.files || []).map((f) => f.name || f))) { try { await Filesystem.deleteFile({ path: n, directory: DIR }); } catch (e) { /* ignore */ } }
    lastHash = h; try { localStorage.setItem("vivaro:lastMirror", new Date().toISOString()); } catch (e) { /* ignore */ }
    return true;
  } catch (e) { return false; }
}
export const lastMirror = () => { try { return localStorage.getItem("vivaro:lastMirror"); } catch (e) { return null; } };

// Copia de 60 em 60 s (só se mudou), ao esconder a app e ao fechar.
export function startMirror() {
  if (!isNative || started) return; started = true;
  setTimeout(() => mirrorNow(true), 4000);
  setInterval(() => mirrorNow(false), 60000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) mirrorNow(false); });
  window.addEventListener("pagehide", () => { mirrorNow(false); });
}
