// Cria um colaborador: usuário no Supabase Auth + linha em public.credenciais.
// Só administrador/programador pode chamar; só programador cria outro programador.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': 'https://jonhbb.github.io',
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const resp = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return resp({ error: 'Método não permitido' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: { user }, error: erroUser } = await admin.auth.getUser(jwt);
  if (erroUser || !user) return resp({ error: 'Não autenticado' }, 401);

  const { data: chamador } = await admin.from('credenciais').select('perfil, status').eq('auth_user_id', user.id).maybeSingle();
  if (!chamador || chamador.status !== 'ativo' || !['administrador', 'programador'].includes(chamador.perfil)) {
    return resp({ error: 'Sem permissão' }, 403);
  }

  const { nomeColaborador, usuario, senha, perfil = 'usuario' } = await req.json().catch(() => ({}));
  if (typeof nomeColaborador !== 'string' || typeof usuario !== 'string' || !nomeColaborador.trim() || nomeColaborador.length > 100 || !usuario || !senha) return resp({ error: 'Dados incompletos' }, 400);
  if (!/^[A-Za-z0-9._-]{1,50}$/.test(usuario)) return resp({ error: 'Usuário deve ter só letras, números, ponto, hífen ou _' }, 400);
  if (typeof senha !== 'string' || senha.length < 8 || senha.length > 72) return resp({ error: 'A senha deve ter entre 8 e 72 caracteres' }, 400);
  if (!['usuario', 'administrador', 'programador'].includes(perfil)) return resp({ error: 'Perfil inválido' }, 400);
  if (perfil === 'programador' && chamador.perfil !== 'programador') return resp({ error: 'Só o programador cria outro programador' }, 403);

  const { data: existe } = await admin.from('credenciais').select('id').ilike('usuario', usuario.replace(/[\\%_]/g, (c: string) => '\\' + c)).maybeSingle();
  if (existe) return resp({ error: 'Este usuário já existe no sistema' }, 409);

  const { data: criado, error: erroAuth } = await admin.auth.admin.createUser({
    email: `${String(usuario).toLowerCase()}@processo.local`,
    password: senha,
    email_confirm: true,
    user_metadata: { usuario },
  });
  if (erroAuth || !criado.user) { console.error('createUser', erroAuth); return resp({ error: 'Não foi possível criar o usuário' }, 400); }

  const { data: linha, error: erroDb } = await admin.from('credenciais')
    .insert({ nome_colaborador: nomeColaborador, usuario, status: 'ativo', perfil, auth_user_id: criado.user.id })
    .select('id, usuario, nome_colaborador, perfil, status').single();
  if (erroDb) {
    console.error('insert credenciais', erroDb);
    await admin.auth.admin.deleteUser(criado.user.id); // desfaz
    return resp({ error: 'Não foi possível salvar o colaborador' }, 400);
  }
  return resp({ data: linha });
});
