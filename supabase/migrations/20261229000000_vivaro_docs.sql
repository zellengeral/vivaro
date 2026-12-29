-- Vivaro · sincronização offline-first (plano; ainda NÃO ligada à app).
-- Um documento por registo (tarefa, medicamento, transação, objetivo…): simples de sincronizar e igual ao que já está no localStorage.
create table if not exists public.vivaro_docs (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  kind       text        not null check (kind in ('task','med','medlog','appt','vital','sleep','mood','workout','meal','finance_account','finance_card','finance_tx','finance_budget','finance_goal','goal','settings')),
  id         text        not null,
  data       jsonb       not null,
  updated_at timestamptz not null default now(),
  deleted    boolean     not null default false,
  primary key (user_id, kind, id)
);
create index if not exists vivaro_docs_sync_idx on public.vivaro_docs (user_id, updated_at);

-- updated_at é sempre o do servidor (evita relógios errados no telemóvel decidirem conflitos)
create or replace function public.vivaro_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists vivaro_docs_touch on public.vivaro_docs;
create trigger vivaro_docs_touch before insert or update on public.vivaro_docs for each row execute function public.vivaro_touch();

-- Row Level Security: cada utilizador só vê e altera os seus dados
alter table public.vivaro_docs enable row level security;
drop policy if exists "docs_select_own" on public.vivaro_docs;
drop policy if exists "docs_insert_own" on public.vivaro_docs;
drop policy if exists "docs_update_own" on public.vivaro_docs;
drop policy if exists "docs_delete_own" on public.vivaro_docs;
create policy "docs_select_own" on public.vivaro_docs for select using (user_id = auth.uid());
create policy "docs_insert_own" on public.vivaro_docs for insert with check (user_id = auth.uid());
create policy "docs_update_own" on public.vivaro_docs for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "docs_delete_own" on public.vivaro_docs for delete using (user_id = auth.uid());
