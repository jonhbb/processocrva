-- RLS por perfil (usuario | administrador | programador) usando Supabase Auth.
-- RASCUNHO: NAO aplicado. Aplicar somente depois que o front-end logar via
-- supabase.auth e a tabela credenciais estiver ligada a auth.users (passo 1).

-- 1) Ligacao credenciais <-> auth.users (preencher auth_user_id para cada colaborador).
alter table public.credenciais
  add column if not exists auth_user_id uuid unique references auth.users(id);

-- 2) Funcoes auxiliares (security definer evita recursao de RLS em credenciais).
create or replace function public.meu_perfil() returns text
language sql stable security definer set search_path = public as $$
  select perfil from public.credenciais
  where auth_user_id = auth.uid() and status = 'ativo' limit 1
$$;

create or replace function public.meu_usuario_id() returns int
language sql stable security definer set search_path = public as $$
  select id from public.credenciais
  where auth_user_id = auth.uid() and status = 'ativo' limit 1
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_perfil() in ('administrador','programador'), false)
$$;

revoke execute on function public.meu_perfil(), public.meu_usuario_id(), public.eh_admin() from public, anon;
grant  execute on function public.meu_perfil(), public.meu_usuario_id(), public.eh_admin() to authenticated;

-- 3) RLS em todas as tabelas.
alter table public.configuracoes   enable row level security;
alter table public.novidades       enable row level security;
alter table public.novidades_lidas enable row level security;
alter table public.lembretes       enable row level security;
alter table public.anotacoes       enable row level security;
alter table public.credenciais     enable row level security;
alter table public.processos       enable row level security;
alter table public.historico       enable row level security;
alter table public."Atualizar"     enable row level security;

-- 4) Remove politicas abertas antigas.
drop policy if exists "Permitir atualizacao" on public.credenciais;
drop policy if exists "Permitir insercao" on public.credenciais;
drop policy if exists "Permitir leitura para autenticacao" on public.credenciais;
drop policy if exists "Permitir acesso anônimo a historico" on public.historico;
drop policy if exists "Permitir todas operacoes em historico" on public.historico;
drop policy if exists "Permitir acesso anônimo a processos" on public.processos;
drop policy if exists "Permitir todas operacoes em processos" on public.processos;

-- 5) Politicas.
-- credenciais: cada um le a propria linha; admin le/gerencia todas. Nunca anon.
create policy credenciais_select on public.credenciais for select to authenticated
  using (auth_user_id = auth.uid() or public.eh_admin());
create policy credenciais_insert on public.credenciais for insert to authenticated
  with check (public.eh_admin());
create policy credenciais_update on public.credenciais for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
create policy credenciais_delete on public.credenciais for delete to authenticated
  using (public.meu_perfil() = 'programador');

-- processos / historico / anotacoes: qualquer usuario ativo le e escreve; so admin apaga.
create policy processos_select on public.processos for select to authenticated using (public.meu_perfil() is not null);
create policy processos_insert on public.processos for insert to authenticated with check (public.meu_perfil() is not null);
create policy processos_update on public.processos for update to authenticated using (public.meu_perfil() is not null) with check (public.meu_perfil() is not null);
create policy processos_delete on public.processos for delete to authenticated using (public.eh_admin());

create policy historico_select on public.historico for select to authenticated using (public.meu_perfil() is not null);
create policy historico_insert on public.historico for insert to authenticated with check (public.meu_perfil() is not null);
create policy historico_delete on public.historico for delete to authenticated using (public.eh_admin());

create policy anotacoes_select on public.anotacoes for select to authenticated using (public.meu_perfil() is not null);
create policy anotacoes_insert on public.anotacoes for insert to authenticated with check (public.meu_perfil() is not null);
create policy anotacoes_update on public.anotacoes for update to authenticated using (usuario_id = public.meu_usuario_id() or public.eh_admin()) with check (usuario_id = public.meu_usuario_id() or public.eh_admin());
create policy anotacoes_delete on public.anotacoes for delete to authenticated using (usuario_id = public.meu_usuario_id() or public.eh_admin());

-- lembretes: so o dono (admin ve todos).
create policy lembretes_all on public.lembretes for all to authenticated
  using (usuario_id = public.meu_usuario_id() or public.eh_admin())
  with check (usuario_id = public.meu_usuario_id() or public.eh_admin());

-- novidades: todos leem; so o programador publica.
create policy novidades_select on public.novidades for select to authenticated using (public.meu_perfil() is not null);
create policy novidades_write  on public.novidades for all to authenticated using (public.meu_perfil() = 'programador') with check (public.meu_perfil() = 'programador');

-- novidades_lidas: cada usuario so as proprias.
create policy novidades_lidas_all on public.novidades_lidas for all to authenticated
  using (usuario_id = public.meu_usuario_id()) with check (usuario_id = public.meu_usuario_id());

-- configuracoes: todos leem; administrador/programador alteram.
create policy configuracoes_select on public.configuracoes for select to authenticated using (public.meu_perfil() is not null);
create policy configuracoes_write  on public.configuracoes for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- monitoramento_atividade mantem a politica anon existente (id = 1).
-- "Atualizar": RLS ligado, sem politicas = acesso so via service_role.

-- 6) Tira o acesso do anon (inclui GraphQL), exceto monitoramento_atividade.
revoke all on public.configuracoes, public.novidades, public.novidades_lidas, public.lembretes,
  public.anotacoes, public.credenciais, public.processos, public.historico, public."Atualizar" from anon;

-- 7) Depois de migrar para Supabase Auth: apagar a coluna credenciais.senha (hoje em texto).
-- alter table public.credenciais drop column senha;
