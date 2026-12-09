-- Passo 3: a senha agora fica só no Supabase Auth. Rode ANTES de publicar o app novo.
alter table public.credenciais alter column senha drop not null;
alter table public.credenciais add column if not exists auth_user_id uuid unique references auth.users(id);
