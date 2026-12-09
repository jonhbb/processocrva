// Supabase (supabase-js 2.120.0) empacotado localmente em vendor/ (sem dependência de CDN)
import { obterUsuarioLogado } from './sessao.js';
import { createClient } from '../vendor/supabase/supabase.js';

// Configuração do Supabase
const SUPABASE_URL = 'https://hhqzqohaxrvgpnjnoubz.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhocXpxb2hheHJ2Z3Buam5vdWJ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDU1Mzg3MDMsImV4cCI6MjA2MTExNDcwM30.G7p1B55HlGa6GPguXffBWgullfOiUagpEUV_ezCbVVk';

// Inicialização do cliente Supabase
// A sessão do Supabase Auth segue a mesma regra do app: por aba (sessionStorage) ou,
// com "manter conectado" (flag authPersistente), no navegador (localStorage).
const armazenamentoAuth = {
    getItem: (k) => sessionStorage.getItem(k) ?? localStorage.getItem(k),
    setItem: (k, v) => {
        const destino = localStorage.getItem('authPersistente') ? localStorage : sessionStorage;
        (destino === localStorage ? sessionStorage : localStorage).removeItem(k);
        destino.setItem(k, v);
    },
    removeItem: (k) => { sessionStorage.removeItem(k); localStorage.removeItem(k); }
};

const supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { storage: armazenamentoAuth, storageKey: 'sb-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

// Exporta o cliente Supabase
export { supabaseClient as supabase };

// Nome do colaborador logado (gravado no histórico como responsável)
function responsavelAtual() {
    const usuario = obterUsuarioLogado();
    return (usuario && usuario.nome) || 'Sistema';
}

function eventoHistorico(processoId, tipo, valor, data = new Date().toISOString()) {
    return { processo_id: processoId, data, tipo, valor, responsavel: responsavelAtual() };
}

// Campos (além de status e número) que geram registro no histórico: "antes → depois"
const CAMPOS_HISTORICO = [
    { tipo: 'localizacao', coluna: 'localizacao_fisica', campo: 'localizacaoFisica' },
    { tipo: 'requerente', coluna: 'requerente', campo: 'requerente' },
    { tipo: 'contato', coluna: 'contato', campo: 'contato' },
    { tipo: 'tipo_veiculo', coluna: 'tipo_veiculo', campo: 'tipoVeiculo' },
    { tipo: 'placa', coluna: 'placa', campo: 'placa' },
    { tipo: 'chassi', coluna: 'chassi', campo: 'chassi' },
    { tipo: 'motivo', coluna: 'motivo_pendencia', campo: 'motivoPendencia' },
    { tipo: 'data_inicial', coluna: 'data_inicial', campo: 'dataInicial' }
];

// Funções para manipulação de processos
async function adicionarProcesso(processo) {
    try {
        // Ajusta os nomes das colunas
        const processoFormatado = {
            numero_processo: processo.numeroProcesso,
            data_inicial: processo.dataInicial,
            requerente: processo.requerente,
            contato: processo.contato,
            tipo_veiculo: processo.tipoVeiculo,
            placa: processo.placa,
            chassi: processo.chassi,
            status: processo.status,
            motivo_pendencia: processo.motivoPendencia,
            localizacao_fisica: processo.localizacaoFisica
        };

        const { data, error } = await supabaseClient
            .from('processos')
            .insert([processoFormatado])
            .select();

        if (error) throw error;

        // Adiciona o histórico inicial (status e, se informada, a localização)
        const eventos = [eventoHistorico(data[0].id, 'status', processo.status)];
        if (processo.localizacaoFisica) {
            eventos.push(eventoHistorico(data[0].id, 'localizacao', ` → ${processo.localizacaoFisica}`));
        }
        const { error: erroHistorico } = await supabaseClient.from('historico').insert(eventos);
        if (erroHistorico) console.warn('Histórico inicial não registrado:', erroHistorico);

        return data[0].id;
    } catch (error) {
        throw new Error('Erro ao adicionar processo: ' + error.message);
    }
}

async function atualizarProcesso(processo) {
    try {
        // Ajusta os nomes das colunas
        const processoFormatado = {
            numero_processo: processo.numeroProcesso,
            data_inicial: processo.dataInicial,
            requerente: processo.requerente,
            contato: processo.contato,
            tipo_veiculo: processo.tipoVeiculo,
            placa: processo.placa,
            chassi: processo.chassi,
            status: processo.status,
            motivo_pendencia: processo.motivoPendencia,
            localizacao_fisica: processo.localizacaoFisica
        };

        // Busca o processo antigo
        const { data: processoAntigo, error: erroBusca } = await supabaseClient
            .from('processos')
            .select('*')
            .eq('id', processo.id)
            .single();

        if (erroBusca) throw erroBusca;

        // Atualiza o processo
        const { error: erroAtualizacao } = await supabaseClient
            .from('processos')
            .update(processoFormatado)
            .eq('id', processo.id);

        if (erroAtualizacao) throw erroAtualizacao;

        // Verifica alterações e registra no histórico
        const eventos = [];
        if (processoAntigo.status !== processo.status) {
            eventos.push(eventoHistorico(processo.id, 'status', processo.status));
        }
        if (processoAntigo.numero_processo !== processo.numeroProcesso) {
            eventos.push(eventoHistorico(processo.id, 'numero', processo.numeroProcesso));
        }
        CAMPOS_HISTORICO.forEach(({ tipo, coluna, campo }) => {
            if (processo[campo] === undefined) return; // campo não enviado: não alterado
            const antes = processoAntigo[coluna] || '';
            const depois = processo[campo] || '';
            if (antes !== depois) {
                eventos.push(eventoHistorico(processo.id, tipo, `${antes} → ${depois}`));
            }
        });

        let historicoOk = true;
        if (eventos.length > 0) {
            const { error: erroHistorico } = await supabaseClient.from('historico').insert(eventos);
            if (erroHistorico) {
                console.warn('Histórico não registrado:', erroHistorico);
                historicoOk = false;
            }
        }
        return { historicoOk };
    } catch (error) {
        throw new Error('Erro ao atualizar processo: ' + error.message);
    }
}

// Altera status e/ou localização de vários processos de uma vez
async function atualizarEmLote(ids, campos) {
    try {
        if (!ids || ids.length === 0) return;

        const alteracoes = {};
        if (campos.status) alteracoes.status = campos.status;
        if (campos.localizacaoFisica !== undefined) alteracoes.localizacao_fisica = campos.localizacaoFisica;
        if (Object.keys(alteracoes).length === 0) return;

        // Valores atuais, para registrar no histórico apenas o que mudou
        const { data: antigos, error: erroBusca } = await supabaseClient
            .from('processos')
            .select('id, status, localizacao_fisica')
            .in('id', ids);
        if (erroBusca) throw erroBusca;

        const { error } = await supabaseClient
            .from('processos')
            .update(alteracoes)
            .in('id', ids);
        if (error) throw error;

        const agora = new Date().toISOString();
        const eventos = [];
        (antigos || []).forEach(antigo => {
            if (campos.status && antigo.status !== campos.status) {
                eventos.push(eventoHistorico(antigo.id, 'status', campos.status, agora));
            }
            if (campos.localizacaoFisica !== undefined && (antigo.localizacao_fisica || '') !== campos.localizacaoFisica) {
                eventos.push(eventoHistorico(antigo.id, 'localizacao', `${antigo.localizacao_fisica || ''} → ${campos.localizacaoFisica}`, agora));
            }
        });
        if (eventos.length > 0) {
            const { error: erroHistorico } = await supabaseClient.from('historico').insert(eventos);
            if (erroHistorico) console.warn('Histórico não registrado:', erroHistorico);
        }
    } catch (error) {
        throw new Error('Erro ao atualizar processos: ' + error.message);
    }
}

async function buscarProcessoPorId(id) {
    try {
        const { data, error } = await supabaseClient
            .from('processos')
            .select('*')
            .eq('id', id)
            .single();

        if (error) throw error;
        if (!data) throw new Error('Processo não encontrado');

        // Converte os nomes das colunas
        return {
            id: data.id,
            numeroProcesso: data.numero_processo,
            dataInicial: data.data_inicial,
            requerente: data.requerente,
            contato: data.contato,
            tipoVeiculo: data.tipo_veiculo,
            placa: data.placa,
            chassi: data.chassi,
            status: data.status,
            motivoPendencia: data.motivo_pendencia,
            localizacaoFisica: data.localizacao_fisica
        };
    } catch (error) {
        throw new Error('Erro ao buscar processo: ' + error.message);
    }
}

async function buscarProcessoPorNumero(numero) {
    try {
        const { data, error } = await supabaseClient
            .from('processos')
            .select('id, numero_processo, requerente')
            .eq('numero_processo', numero)
            .limit(1);

        if (error) throw error;
        if (!data || data.length === 0) return null;
        return {
            id: data[0].id,
            numeroProcesso: data[0].numero_processo,
            requerente: data[0].requerente
        };
    } catch (error) {
        throw new Error('Erro ao verificar número do processo: ' + error.message);
    }
}

async function buscarProcessos(filtros = {}) {
    try {
        let query = supabaseClient
            .from('processos')
            .select('*');

        // Aplica filtros
        if (filtros.numeroProcesso) {
            query = query.ilike('numero_processo', `%${filtros.numeroProcesso}%`);
        }
        if (filtros.placa) {
            query = query.ilike('placa', `%${filtros.placa}%`);
        }
        if (filtros.tipoVeiculo) {
            query = query.eq('tipo_veiculo', filtros.tipoVeiculo);
        }
        if (filtros.status) {
            query = query.eq('status', filtros.status);
        }
        if (filtros.localizacaoFisica) {
            query = query.eq('localizacao_fisica', filtros.localizacaoFisica);
        }
        if (filtros.dataAte) {
            query = query.lte('data_inicial', filtros.dataAte);
        }
        if (filtros.semLocalizacao) {
            query = query.or('localizacao_fisica.is.null,localizacao_fisica.eq.');
        }
        if (filtros.busca) {
            // Remove caracteres reservados da sintaxe do filtro .or()
            const termo = filtros.busca.trim().replace(/[,()"\\*%]/g, ' ').trim();
            if (termo) {
                const colunas = ['numero_processo', 'requerente', 'contato', 'placa', 'chassi', 'motivo_pendencia'];
                query = query.or(colunas.map(c => `${c}.ilike.*${termo}*`).join(','));
            }
        }

        const { data, error } = await query;

        if (error) throw error;

        // Converte os nomes das colunas
        return data.map(processo => ({
            id: processo.id,
            numeroProcesso: processo.numero_processo,
            dataInicial: processo.data_inicial,
            requerente: processo.requerente,
            contato: processo.contato,
            tipoVeiculo: processo.tipo_veiculo,
            placa: processo.placa,
            chassi: processo.chassi,
            status: processo.status,
            motivoPendencia: processo.motivo_pendencia,
            localizacaoFisica: processo.localizacao_fisica
        }));
    } catch (error) {
        throw new Error('Erro ao buscar processos: ' + error.message);
    }
}

// Configurações do sistema (tabela "configuracoes", ver configuracoes.sql)
async function buscarConfiguracao(chave) {
    const { data, error } = await supabaseClient
        .from('configuracoes')
        .select('valor')
        .eq('chave', chave)
        .maybeSingle();

    if (error) throw error;
    return data ? data.valor : null;
}

async function salvarConfiguracao(chave, valor) {
    const { error } = await supabaseClient
        .from('configuracoes')
        .upsert([{ chave, valor: String(valor) }], { onConflict: 'chave' });

    if (error) throw error;
}

// Data em que cada processo foi finalizado pela primeira vez (a partir do histórico)
async function buscarFinalizacoes() {
    const { data, error } = await supabaseClient
        .from('historico')
        .select('processo_id, data')
        .eq('tipo', 'status')
        .eq('valor', 'Finalizado');

    if (error) throw new Error('Erro ao buscar finalizações: ' + error.message);

    const primeira = new Map();
    data.forEach(h => {
        const atual = primeira.get(h.processo_id);
        if (!atual || h.data < atual) primeira.set(h.processo_id, h.data);
    });
    return [...primeira.values()];
}

async function buscarHistorico(processoId) {
    try {
        const { data, error } = await supabaseClient
            .from('historico')
            .select('*')
            .eq('processo_id', processoId)
            .order('data', { ascending: false });

        if (error) throw error;
        return data;
    } catch (error) {
        throw new Error('Erro ao buscar histórico: ' + error.message);
    }
}

// Funções de exportação
async function realizarBackup() {
    try {
        const { data: processos, error: erroProcessos } = await supabaseClient
            .from('processos')
            .select('*');

        if (erroProcessos) throw erroProcessos;

        const { data: historico, error: erroHistorico } = await supabaseClient
            .from('historico')
            .select('*');

        if (erroHistorico) throw erroHistorico;

        const backup = {
            processos,
            historico
        };

        // Criar arquivo de backup
        const backupStr = JSON.stringify(backup, null, 2);
        const blob = new Blob([backupStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `backup_crva_${new Date().toISOString().split('T')[0]}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);

        return true;
    } catch (error) {
        throw new Error('Erro ao realizar backup: ' + error.message);
    }
}

async function restaurarBackup(arquivoBackup) {
    // 1) Valida tudo ANTES de apagar qualquer coisa
    const backup = typeof arquivoBackup === 'string' ? JSON.parse(arquivoBackup) : arquivoBackup;
    if (!backup || !Array.isArray(backup.processos) || !Array.isArray(backup.historico)) {
        throw new Error('Arquivo de backup inválido: esperado { processos: [], historico: [] }.');
    }
    const idsProcessos = new Set();
    for (const p of backup.processos) {
        if (!p || typeof p !== 'object' || p.id == null || !p.numero_processo) {
            throw new Error('Arquivo de backup inválido: há processo sem id ou sem número.');
        }
        idsProcessos.add(p.id);
    }
    for (const h of backup.historico) {
        if (!h || typeof h !== 'object' || (h.processo_id != null && !idsProcessos.has(h.processo_id))) {
            throw new Error('Arquivo de backup inválido: há histórico ligado a processo inexistente no arquivo.');
        }
    }

    // 2) Guarda uma cópia do que existe hoje, para desfazer se algo falhar no meio
    const { data: processosAtuais, error: e1 } = await supabaseClient.from('processos').select('*');
    if (e1) throw new Error('Não foi possível ler os dados atuais: ' + e1.message);
    const { data: historicoAtual, error: e2 } = await supabaseClient.from('historico').select('*');
    if (e2) throw new Error('Não foi possível ler os dados atuais: ' + e2.message);

    const inserir = async (processos, historico) => {
        if (processos.length > 0) {
            const { error } = await supabaseClient.from('processos').insert(processos);
            if (error) throw error;
        }
        if (historico.length > 0) {
            const { error } = await supabaseClient.from('historico').insert(historico);
            if (error) throw error;
        }
    };

    try {
        const { error: eh } = await supabaseClient.from('historico').delete().neq('id', 0);
        if (eh) throw eh;
        const { error: ep } = await supabaseClient.from('processos').delete().neq('id', 0);
        if (ep) throw ep;
        await inserir(backup.processos, backup.historico);
        return true;
    } catch (error) {
        // Desfaz: recoloca o que havia antes (processos antes do histórico)
        try {
            await supabaseClient.from('historico').delete().neq('id', 0);
            await supabaseClient.from('processos').delete().neq('id', 0);
            await inserir(processosAtuais, historicoAtual);
        } catch (erroDesfazer) {
            throw new Error('Erro ao restaurar e também ao desfazer. NÃO feche esta página e faça um backup manual dos dados do arquivo. Detalhe: ' + error.message);
        }
        throw new Error('Erro ao restaurar backup (nada foi alterado): ' + error.message);
    }
}

// Função para testar conexão
async function testarConexao() {
    try {
        
        // Ping leve numa tabela pública de monitoramento (não depende de login nem expõe dados de usuários)
        const { data, error } = await supabaseClient
            .from('monitoramento_atividade')
            .select('id')
            .limit(1);

        if (error) {
            console.error('Erro ao testar conexão:', error);
            return {
                success: false,
                error: error.message,
                message: 'Erro ao conectar com o banco de dados'
            };
        }

        return {
            success: true,
            data: data,
            message: 'Conexão com o banco de dados estabelecida com sucesso'
        };
    } catch (error) {
        console.error('Erro ao testar conexão:', error);
        return {
            success: false,
            error: error.message,
            message: 'Erro ao conectar com o banco de dados'
        };
    }
}

// Função para verificar se a tabela existe
async function verificarTabela(tabela) {
    try {
        const { data, error } = await supabaseClient
            .from(tabela)
            .select('count')
            .limit(1);

        if (error) {
            console.error(`Erro ao verificar tabela ${tabela}:`, error);
            return false;
        }

        return true;
    } catch (error) {
        console.error(`Erro ao verificar tabela ${tabela}:`, error);
        return false;
    }
}

// Exporta as funções
export {
    adicionarProcesso,
    atualizarProcesso,
    atualizarEmLote,
    buscarProcessoPorId,
    buscarProcessos,
    buscarProcessoPorNumero,
    buscarHistorico,
    buscarConfiguracao,
    salvarConfiguracao,
    buscarFinalizacoes,
    realizarBackup,
    restaurarBackup,
    testarConexao,
    verificarTabela
}; 