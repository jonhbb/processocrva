// Sessão do usuário: por aba (padrão) ou "manter conectado neste computador" (12 horas)
const CHAVE = 'usuarioLogado';
const DURACAO_PERMANENTE_MS = 12 * 60 * 60 * 1000;

// Deve ser chamada ANTES do login no Supabase Auth, para o token ser gravado no lugar certo.
export function definirPersistencia(manterConectado) {
    if (manterConectado) localStorage.setItem('authPersistente', '1');
    else localStorage.removeItem('authPersistente');
}

export function salvarSessao(usuario, manterConectado = false) {
    const token = sessionStorage.getItem('sb-auth') ?? localStorage.getItem('sb-auth');
    encerrarSessao();
    if (token) {
        (manterConectado ? localStorage : sessionStorage).setItem('sb-auth', token);
        definirPersistencia(manterConectado);
    }
    if (manterConectado) {
        localStorage.setItem(CHAVE, JSON.stringify({ usuario, expira: Date.now() + DURACAO_PERMANENTE_MS }));
    } else {
        sessionStorage.setItem(CHAVE, JSON.stringify(usuario));
    }
}

function lerPermanente() {
    try {
        const registro = JSON.parse(localStorage.getItem(CHAVE));
        if (registro && registro.expira > Date.now()) return registro.usuario;
        if (registro) encerrarSessao(); // expirou: limpa também o token do Supabase (sb-auth)
    } catch (e) { /* ignora */ }
    return null;
}

export function sessaoPermanente() {
    return lerPermanente() !== null && sessionStorage.getItem(CHAVE) === null;
}

export function obterUsuarioLogado() {
    try {
        const daAba = JSON.parse(sessionStorage.getItem(CHAVE));
        if (daAba) return daAba;
    } catch (e) { /* ignora */ }
    return lerPermanente();
}

export function encerrarSessao() {
    try {
        sessionStorage.removeItem(CHAVE);
        localStorage.removeItem(CHAVE);
        sessionStorage.removeItem('sb-auth');
        localStorage.removeItem('sb-auth');
        localStorage.removeItem('authPersistente');
    } catch (e) { /* ignora */ }
}

// Avisa antes de encerrar a sessão por inatividade. Não vale para "manter conectado".
export function iniciarMonitorInatividade({ limiteMs = 30 * 60 * 1000, avisoMs = 2 * 60 * 1000, aoAvisar, aoRetomar, aoExpirar }) {
    if (sessaoPermanente()) return null;

    let ultimaAtividade = Date.now();
    let avisando = false;

    const registrar = () => {
        if (!avisando) ultimaAtividade = Date.now();
    };
    ['click', 'keydown', 'mousemove', 'touchstart', 'scroll'].forEach(evento => {
        window.addEventListener(evento, registrar, { passive: true });
    });

    const temporizador = setInterval(() => {
        const ocioso = Date.now() - ultimaAtividade;
        if (ocioso >= limiteMs) {
            clearInterval(temporizador);
            aoExpirar();
        } else if (ocioso >= limiteMs - avisoMs) {
            avisando = true;
            aoAvisar(Math.ceil((limiteMs - ocioso) / 1000));
        }
    }, 1000);

    return {
        continuar() {
            ultimaAtividade = Date.now();
            avisando = false;
            if (aoRetomar) aoRetomar();
        }
    };
}

// Perfis: usuario | administrador | programador (o programador tem todos os poderes do administrador).
// Sessões antigas, sem perfil, tratam o usuário "admin" como administrador.
export const ROTULOS_PERFIL = {
    usuario: 'Usuário',
    administrador: 'Administrador',
    programador: 'Programador'
};

export function perfilDe(usuario) {
    if (!usuario) return 'usuario';
    if (usuario.perfil) return usuario.perfil;
    return usuario.usuario === 'admin' ? 'administrador' : 'usuario';
}

export function ehProgramador(usuario) {
    return perfilDe(usuario) === 'programador';
}

export function ehAdministrador(usuario) {
    return ['administrador', 'programador'].includes(perfilDe(usuario));
}

// Atualiza dados do usuário na sessão (mantém onde ela foi gravada: aba ou "manter conectado")
export function atualizarUsuarioLogado(alteracoes) {
    try {
        const daAba = JSON.parse(sessionStorage.getItem(CHAVE));
        if (daAba) {
            sessionStorage.setItem(CHAVE, JSON.stringify({ ...daAba, ...alteracoes }));
            return;
        }
        const permanente = JSON.parse(localStorage.getItem(CHAVE));
        if (permanente && permanente.usuario) {
            permanente.usuario = { ...permanente.usuario, ...alteracoes };
            localStorage.setItem(CHAVE, JSON.stringify(permanente));
        }
    } catch (e) { /* ignora */ }
}
