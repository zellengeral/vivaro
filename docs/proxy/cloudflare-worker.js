// Proxy do Gemini (Cloudflare Worker, plano gratuito). A chave fica nas "Secrets" do Worker e nunca vai no APK nem no site.
// Deploy: dash.cloudflare.com → Workers → Create → colar este código → Settings → Variables → Secret GEMINI_API_KEY
//         e (opcional) variável ALLOWED_ORIGINS = "https://www.zellen.pt,https://localhost" (o APK Capacitor usa https://localhost).
// No Vivaro: GitHub → Settings → Secrets and variables → Actions → Variables → AI_PROXY_URL = https://o-seu-worker.workers.dev
const ALLOWED_PATH = /^\/v1beta\/models\/[a-zA-Z0-9.\-]+:(generateContent|streamGenerateContent)$/;
export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    const okOrigin = !allowed.length || allowed.includes(origin);
    const cors = { "Access-Control-Allow-Origin": okOrigin ? origin || "*" : "null", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    if (!okOrigin || req.method !== "POST" || !ALLOWED_PATH.test(url.pathname)) return new Response("Forbidden", { status: 403, headers: cors });
    const body = await req.text();
    if (body.length > 4_000_000) return new Response("Too large", { status: 413, headers: cors });
    const upstream = `https://generativelanguage.googleapis.com${url.pathname}${url.search}${url.search ? "&" : "?"}key=${env.GEMINI_API_KEY}`;
    const res = await fetch(upstream, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    return new Response(res.body, { status: res.status, headers: { ...cors, "Content-Type": res.headers.get("Content-Type") || "application/json" } });
  },
};
