# Proxy do Gemini (opcional, recomendado)
Sem proxy, a chave do Gemini fica embutida no APK/site e qualquer pessoa pode extraí-la. Com proxy, a chave fica só no servidor.
Escolha **um**: `cloudflare-worker.js` (grátis), `proxy.php` (o seu cPanel) ou `supabase/functions/gemini-proxy` (ver SUPABASE-PLAN.md).
Depois defina a variável **AI_PROXY_URL** (GitHub → Settings → Secrets and variables → Actions → *Variables*) e, para o site, `VITE_AI_PROXY_URL` no `npm run build`.
No PHP, o caminho `/v1beta/...` pode ir em `?p=` ou via `.htaccess`: `RewriteRule ^(.*)$ proxy.php?p=/$1 [QSA,L]`.
