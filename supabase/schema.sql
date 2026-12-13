-- Kito: cópia dos dados na conta. Cole tudo no SQL Editor do Supabase e clique em Run.
-- Pode rodar mais de uma vez. Cada pessoa só lê e escreve a própria linha (RLS).
create table if not exists public.kito_backups (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('desktop', 'mobile')),
  rev integer not null,
  device text not null default '',
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.kito_backups enable row level security;
revoke all on public.kito_backups from anon;
grant select, insert, update, delete on public.kito_backups to authenticated;
drop policy if exists own_backup on public.kito_backups;
create policy own_backup on public.kito_backups for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- "Excluir minha conta" no app. Só apaga quem está logado; a cópia sai junto (on delete cascade).
create or replace function public.delete_my_account() returns void
  language sql security definer set search_path = ''
  as $$ delete from auth.users where id = auth.uid() $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
notify pgrst, 'reload schema';
-- Resultado esperado: protecao_ligada = true
select relrowsecurity as protecao_ligada from pg_class where oid = 'public.kito_backups'::regclass;
