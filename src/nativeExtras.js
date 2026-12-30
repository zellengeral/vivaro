// Pontes para os plugins nativos opcionais (embeddings no telemóvel e Health Connect). Na web/PWA devolvem sempre "indisponível".
import { Capacitor, registerPlugin } from "@capacitor/core";

const isNative = Capacitor.isNativePlatform();
const Embed = registerPlugin("VivaroEmbed");
const Health = registerPlugin("VivaroHealth");
const QrPlugin = registerPlugin("VivaroQr");
const safe = async (fn, fallback) => { if (!isNative) return fallback; try { return await fn(); } catch (e) { return fallback; } };

export const embedStatus = () => safe(() => Embed.status(), { available: false, error: "" });
export const embedTexts = (texts) => safe(async () => (await Embed.embed({ texts })).vectors, null);

export const hcStatus = async () => {
  if (!isNative) return { available: false, unsupported: true, granted: false };
  try { return await Health.status(); } catch (e) { return { available: false, pluginMissing: true, granted: false, error: String((e && e.message) || e) }; }
};
export const hcRequest = () => safe(() => Health.requestPermissions(), { granted: false });
export const hcRead = (days = 30) => safe(() => Health.read({ days }), null);
export const hcOpenInstall = () => safe(() => Health.openInstall(), null);
export const hcOpenSettings = () => safe(() => Health.openSettings(), null);

export const qrScan = async () => { if (!isNative) return null; try { return (await QrPlugin.scan()).value || null; } catch (e) { return null; } };
export const qrScanAvailable = () => isNative && Capacitor.isPluginAvailable("VivaroQr");
