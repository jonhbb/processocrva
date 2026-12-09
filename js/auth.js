import { supabase } from './supabase.js';
import { obterUsuarioLogado, encerrarSessao, atualizarUsuarioLogado, definirPersistencia } from './sessao.js';

const DOMINIO_LOGIN = '@processo.local';
const emailDoUsuario = (usuario) => String(usuario).trim().toLowerCase() + DOMINIO_LOGIN;

// Verifica o login pelo Supabase Auth. Retorna o usuário, ou null se usuário/senha forem inválidos.
// Lança erro quando não foi possível falar com o servidor (ex.: sem conexão).
async function verificarLogin(usuario, senha, manterConectado = false) {
    definirPersistencia(manterConectado);
    const { data, error } = await supabase.auth.signInWithPassword({ email: emailDoUsuario(usuario), password: senha });

    if (error) {
        encerrarSessao();
        if (error.status === 400 || error.code === 'invalid_credentials') return null;
        console.error('Erro ao verificar login:', error);
        throw error;
    }

    const { data: cred, error: erroCred } = await supabase
        .from('credenciais')
        .select('id, usuario, nome_colaborador, status, perfil')
        .eq('auth_user_id', data.user.id)
        .maybeSingle();

    if (erroCred) {
        encerrarSessao();
        console.error('Erro ao carregar o perfil:', erroCred);
        throw erroCred;
    }
    if (!cred || cred.status !== 'ativo') {
        await supabase.auth.signOut({ scope: 'local' });
        encerrarSessao();
        return null;
    }
    return { id: cred.id, usuario: cred.usuario, nome: cred.nome_colaborador, perfil: cred.perfil || 'usuario' };
}

// Troca a senha do próprio usuário (confirma a senha atual antes).
// Retorna { success, error }.
async function alterarMinhaSenha(usuario, senhaAtual, novaSenha) {
    const { error: erroAtual } = await supabase.auth.signInWithPassword({ email: emailDoUsuario(usuario), password: senhaAtual });
    if (erroAtual) return { success: false, error: erroAtual.status === 400 ? 'Senha atual incorreta.' : erroAtual.message };
    const { error } = await supabase.auth.updateUser({ password: novaSenha });
    return error ? { success: false, error: error.message } : { success: true };
}

// Reconsulta o usuário logado: perfil alterado vale sem novo login e usuário inativado é desconectado.
// Falhas de rede/consulta são ignoradas (não derrubam a sessão).
async function atualizarPerfilDaSessao() {
    const logado = obterUsuarioLogado();
    if (!logado) return null;

    try {
        // Sem sessão no Supabase Auth (expirada ou removida), volta para o login.
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
            encerrarSessao();
            window.location.replace('index.html');
            return null;
        }
        let consulta = await supabase.from('credenciais').select('id, nome_colaborador, status, perfil').eq('id', logado.id).maybeSingle();
        if (consulta.error) {
            // coluna "perfil" ainda não existe no banco
            consulta = await supabase.from('credenciais').select('id, nome_colaborador, status').eq('id', logado.id).maybeSingle();
        }
        if (consulta.error) return logado;

        const registro = consulta.data;
        if (!registro || registro.status !== 'ativo') {
            encerrarSessao();
            window.location.replace('index.html');
            return null;
        }

        const alteracoes = { nome: registro.nome_colaborador };
        if (registro.perfil) alteracoes.perfil = registro.perfil;
        atualizarUsuarioLogado(alteracoes);
        return { ...logado, ...alteracoes };
    } catch (e) {
        return logado;
    }
}

// Função para verificar se está logado
function verificarSessao() {
    return obterUsuarioLogado() !== null;
}

// Função para fazer logout
function fazerLogout() {
    console.log('Iniciando processo de logout');
    try {
        // Limpa a sessão (local e no Supabase Auth)
        supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        encerrarSessao();
        console.log('Sessão limpa com sucesso');
        
        // Redireciona para a página de login
        window.location.href = 'index.html';
        console.log('Redirecionando para index.html');
    } catch (error) {
        console.error('Erro ao fazer logout:', error);
    }
}

// Exporta as funções
export { verificarLogin, alterarMinhaSenha, verificarSessao, fazerLogout, atualizarPerfilDaSessao }; 