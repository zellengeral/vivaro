// Edge Function: proxy do Gemini com login Supabase. Deploy: supabase functions deploy gemini-proxy
// Segredo: supabase secrets set GEMINI_API_KEY=...   (a função exige um utilizador autenticado: JWT verificado pela plataforma)
const ALLOWED = /^\/v1beta\/models\/[A-Za-z0-9.\-]+:(generateContent|streamGenerateContent)$/;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" };
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*?(\/v1beta\/)/, "/v1beta/");
  if (req.method !== "POST" || !ALLOWED.test(path)) return new Response("Forbidden", { status: 403, headers: cors });
  const body = await req.text();
  if (body.length > 4_000_000) return new Response("Too large", { status: 413, headers: cors });
  const alt = url.searchParams.get("alt");
  const res = await fetch(`https://generativelanguage.googleapis.com${path}?${alt ? `alt=${alt}&` : ""}key=${Deno.env.get("GEMINI_API_KEY")}`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  return new Response(res.body, { status: res.status, headers: { ...cors, "Content-Type": res.headers.get("Content-Type") ?? "application/json" } });
});
