/*
  backup.js — exportar e importar todos os dados num arquivo JSON.

  JSON é um formato de texto simples para guardar dados. O arquivo
  exportado fica assim (resumido):
    {
      "app": "meu-diario",
      "versao": 4,
      "exportadoEm": "2026-12-07T21:30:00.000Z",
      "itens": [...], "dias": [...], "config": [...], "anotacoes": [...],
      "lancamentos": [...], "categorias": [...], "modelos": [...]
    }

  Versões do backup:
    1 → itens, dias, config
    2 → + anotacoes
    3 → + lancamentos, categorias
    4 → + modelos (do cronograma)
  Backups das versões antigas continuam podendo ser importados.
*/
import { lerTudo, substituirTudo, guardarConfig } from './db.js';
import { hoje } from './datas.js';

const VERSAO_BACKUP = 4;

// Monta o arquivo de backup (um "Blob" é um arquivo na memória)
async function montarArquivo() {
  const dados = await lerTudo();
  // Não levamos a data do último backup dentro do próprio backup
  dados.config = dados.config.filter(registro => registro.chave !== 'ultimoBackup');

  const conteudo = {
    app: 'meu-diario',
    versao: VERSAO_BACKUP,
    exportadoEm: new Date().toISOString(),
    ...dados,
  };
  const nome = `diario-backup-${hoje()}.json`;
  const blob = new Blob([JSON.stringify(conteudo, null, 2)], { type: 'application/json' });
  return { nome, blob };
}

// Baixa o arquivo (no Android vai para a pasta Downloads)
export async function exportarBaixando() {
  const { nome, blob } = await montarArquivo();
  const endereco = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = endereco;
  link.download = nome;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(endereco), 1000);
  await guardarConfig('ultimoBackup', new Date().toISOString());
  return nome;
}

// O celular consegue "compartilhar" arquivos? (ex.: salvar no Google Drive)
export function podeCompartilhar() {
  try {
    const teste = new File(['{}'], 'teste.json', { type: 'application/json' });
    return !!(navigator.canShare && navigator.canShare({ files: [teste] }));
  } catch {
    return false;
  }
}

// Abre o menu "Compartilhar" do Android com o arquivo de backup
export async function exportarCompartilhando() {
  const { nome, blob } = await montarArquivo();
  const arquivo = new File([blob], nome, { type: 'application/json' });
  await navigator.share({ files: [arquivo], title: nome });
  await guardarConfig('ultimoBackup', new Date().toISOString());
  return nome;
}

function lancamentoValido(l) {
  return l && typeof l.id === 'string'
    && ['gasto', 'ganho', 'investimento'].includes(l.tipo)
    && Number.isSafeInteger(l.centavos) && l.centavos > 0
    && typeof l.descricao === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(l.data);
}

function modeloValido(m) {
  const horario = h => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
  return m && typeof m.id === 'string' && typeof m.nome === 'string'
    && Array.isArray(m.dias) && m.dias.every(d => Number.isInteger(d) && d >= 0 && d <= 6)
    && Array.isArray(m.blocos)
    && m.blocos.every(b => b && typeof b.id === 'string' && typeof b.nome === 'string' && horario(b.inicio) && horario(b.fim));
}

// Lê um arquivo escolhido pelo usuário e confere se é um backup válido.
// Devolve os dados e um resumo, mas ainda NÃO grava nada.
export async function lerArquivoDeBackup(arquivo) {
  let conteudo;
  try {
    conteudo = JSON.parse(await arquivo.text());
  } catch {
    throw new Error('Esse arquivo não é um JSON válido.');
  }

  if (!conteudo || conteudo.app !== 'meu-diario') {
    throw new Error('Esse arquivo não parece ser um backup do Meu Diário.');
  }
  if (conteudo.versao > VERSAO_BACKUP) {
    throw new Error('Esse backup foi feito por uma versão mais nova do app.');
  }
  // Backups antigos não têm anotações, finanças ou modelos: ficam undefined, e
  // o que estiver no aparelho é mantido
  const { itens, dias, config = [], anotacoes, lancamentos, categorias, modelos } = conteudo;
  if (!Array.isArray(itens) || !Array.isArray(dias) || !Array.isArray(config)) {
    throw new Error('O backup está incompleto ou corrompido.');
  }
  if (!itens.every(i => i && typeof i.id === 'string') || !dias.every(d => d && /^\d{4}-\d{2}-\d{2}$/.test(d.data))) {
    throw new Error('O backup tem dados em formato inesperado.');
  }
  if (anotacoes !== undefined && !(Array.isArray(anotacoes)
      && anotacoes.every(a => a && typeof a.id === 'string' && typeof a.texto === 'string' && typeof a.criadaEm === 'string'))) {
    throw new Error('As anotações do backup estão em formato inesperado.');
  }
  // Lançamentos e categorias andam juntos: um depende do outro
  const temFinancas = lancamentos !== undefined || categorias !== undefined;
  if (temFinancas && !(Array.isArray(lancamentos) && lancamentos.every(lancamentoValido)
      && Array.isArray(categorias) && categorias.length > 0
      && categorias.every(c => c && typeof c.id === 'string' && typeof c.nome === 'string'))) {
    throw new Error('As finanças do backup estão em formato inesperado.');
  }
  if (modelos !== undefined && !(Array.isArray(modelos) && modelos.every(modeloValido))) {
    throw new Error('Os modelos de cronograma do backup estão em formato inesperado.');
  }

  return {
    dados: { itens, dias, config: config.filter(r => r && typeof r.chave === 'string'), anotacoes, lancamentos, categorias, modelos },
    resumo: {
      itens: itens.length,
      dias: dias.length,
      anotacoes: anotacoes?.length,
      lancamentos: lancamentos?.length,
      modelos: modelos?.length,
      exportadoEm: conteudo.exportadoEm,
    },
  };
}

// Substitui tudo pelos dados do backup
export async function aplicarBackup(dados) {
  await substituirTudo(dados);
  await guardarConfig('ultimoBackup', new Date().toISOString());
}
