# Vivaro · Plano Supabase (sincronização + proxy da IA)

> **Estado:** preparado, **não ligado à app** na v1.8.0. O cliente de sincronização precisa do seu projeto Supabase (URL + chave anon) e não pode ser testado sem ele; ligá-lo às cegas arriscava duplicar ou apagar dados. Fica o esquema, as políticas e o proxy, prontos a usar.

## 1. Correr no Supabase (SQL Editor)
Cole o conteúdo de `supabase/migrations/20261229000000_vivaro_docs.sql` e execute. Cria a tabela `vivaro_docs` (um documento JSON por registo), o trigger que fixa `updated_at` no servidor e as políticas **RLS** (cada utilizador só acede aos seus dados).

Verificação (cole no SQL Editor depois de iniciar sessão numa app de teste):
```sql
select tablename, rowsecurity from pg_tables where tablename = 'vivaro_docs';           -- rowsecurity deve ser true
select policyname, cmd from pg_policies where tablename = 'vivaro_docs' order by 1;     -- 4 políticas
```

## 2. Migrations (CLI)
```bash
supabase init            # uma vez, na pasta do projeto
supabase link --project-ref SEU_REF
supabase db push         # aplica supabase/migrations/*.sql
```

## 3. Proxy do Gemini (tira a chave do APK)
```bash
supabase secrets set GEMINI_API_KEY=A_SUA_CHAVE
supabase functions deploy gemini-proxy
```
Depois, no GitHub: **Settings → Secrets and variables → Actions → Variables → `AI_PROXY_URL`** = `https://SEU_REF.functions.supabase.co/gemini-proxy`.
Com `AI_PROXY_URL` definido, o workflow **deixa de incluir** a chave no APK. (Alternativas sem Supabase em `docs/proxy/`: Cloudflare Worker e PHP.)

> A função aceita pedidos autenticados pela plataforma (cabeçalho `Authorization` com o JWT). Como a app ainda não tem login, enquanto não ligar o login use o Worker/PHP com `ALLOWED_ORIGINS`, ou ative `--no-verify-jwt` sabendo que o URL passa a ser público (qualquer pessoa que o descubra gasta a sua quota).

## 4. Desenho da sincronização (para a próxima fase)
- **Local primeiro:** a app continua a escrever no localStorage; uma fila envia alterações (`upsert` por `(user_id, kind, id)`).
- **Conflitos:** vence o `updated_at` do servidor (campo `deleted=true` em vez de apagar, para propagar remoções).
- **Puxar:** `select ... where updated_at > :ultimo_sync order by updated_at`.
- **Anexos grandes** (fotos/PDF): Supabase Storage em vez de base64 dentro do JSON.
