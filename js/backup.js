/*
  backup.js — exportar e importar todos os dados num arquivo JSON.

  JSON é um formato de texto simples para guardar dados. O arquivo
  exportado fica assim (resumido):
    {
      "app": "meu-diario",
      "versao": 5,
      "exportadoEm": "2026-12-07T21:30:00.000Z",
      "itens": [...], "dias": [...], "config": [...], "anotacoes": [...],
      "lancamentos": [...], "categorias": [...], "modelos": [...],
      "frases": [...], "fundos": [...]  (as imagens são opcionais)
    }

  Versões do backup:
    1 → itens, dias, config
    2 → + anotacoes
    3 → + lancamentos, categorias
    4 → + modelos (do cronograma)
    5 → + frases e, se você quiser, as imagens de fundo
  Backups das versões antigas continuam podendo ser importados.
*/
import { lerTudo, substituirTudo, guardarConfig, listarFundos } from './db.js';
import { hoje } from './datas.js';
import { TELAS_COM_FUNDO } from './fundo.js';

const VERSAO_BACKUP = 5;
const TIPOS_DE_IMAGEM = ['image/webp', 'image/png', 'image/jpeg'];

/*
  JSON só guarda texto, e uma imagem não é texto. O "base64" resolve isso
  escrevendo a imagem com letras e números. O preço é ficar 1/3 maior.
*/
function imagemParaTexto(imagem) {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(leitor.result.split(',')[1]);
    leitor.onerror = () => rejeitar(leitor.error);
    leitor.readAsDataURL(imagem);
  });
}

function textoParaImagem(texto, tipo) {
  const bytes = Uint8Array.from(atob(texto), letra => letra.charCodeAt(0));
  return new Blob([bytes], { type: tipo });
}

// O tamanho do backup com e sem as imagens, para você escolher
export async function calcularTamanhos() {
  const [{ blob }, fundos] = await Promise.all([montarArquivo(), listarFundos()]);
  const imagens = fundos.reduce((total, f) => total + Math.ceil(f.imagem.size / 3) * 4 + 150, 0);
  return { quantas: fundos.length, sem: blob.size, com: blob.size + imagens };
}

// Monta o arquivo de backup (um "Blob" é um arquivo na memória)
async function montarArquivo({ comImagens = false } = {}) {
  const dados = await lerTudo();
  if (comImagens) {
    dados.fundos = await Promise.all((await listarFundos()).map(async ({ imagem, ...resto }) => (
      { ...resto, tipo: imagem.type, base64: await imagemParaTexto(imagem) })));
  }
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
export async function exportarBaixando(opcoes) {
  const { nome, blob } = await montarArquivo(opcoes);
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
export async function exportarCompartilhando(opcoes) {
  const { nome, blob } = await montarArquivo(opcoes);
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

const fraseValida = f => f && typeof f.id === 'string' && typeof f.texto === 'string' && typeof f.criadaEm === 'string';

// Transforma os fundos do backup de volta em imagens (dá erro se algo estiver errado)
function lerFundos(fundos) {
  const mensagem = 'As imagens de fundo do backup estão em formato inesperado.';
  if (!Array.isArray(fundos)) throw new Error(mensagem);
  return fundos.map(f => {
    const valido = f && Object.hasOwn(TELAS_COM_FUNDO, f.tela) && TIPOS_DE_IMAGEM.includes(f.tipo)
      && typeof f.base64 === 'string' && f.escurecer >= 0 && f.escurecer <= 1;
    if (!valido) throw new Error(mensagem);
    try {
      return { tela: f.tela, imagem: textoParaImagem(f.base64, f.tipo), escurecer: f.escurecer, atualizadoEm: String(f.atualizadoEm) };
    } catch {
      throw new Error(mensagem);
    }
  });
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
  // Backups antigos não têm anotações, finanças, modelos ou frases, e as imagens
  // são opcionais: o que faltar fica undefined, e o que está no aparelho é mantido
  const { itens, dias, config = [], anotacoes, lancamentos, categorias, modelos, frases } = conteudo;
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
  if (frases !== undefined && !(Array.isArray(frases) && frases.every(fraseValida))) {
    throw new Error('As frases do backup estão em formato inesperado.');
  }
  const fundos = conteudo.fundos === undefined ? undefined : lerFundos(conteudo.fundos);

  return {
    dados: { itens, dias, config: config.filter(r => r && typeof r.chave === 'string'), anotacoes, lancamentos, categorias, modelos, frases, fundos },
    resumo: {
      itens: itens.length,
      dias: dias.length,
      anotacoes: anotacoes?.length,
      lancamentos: lancamentos?.length,
      modelos: modelos?.length,
      frases: frases?.length,
      fundos: fundos?.length,
      exportadoEm: conteudo.exportadoEm,
    },
  };
}

// Substitui tudo pelos dados do backup
export async function aplicarBackup(dados) {
  await substituirTudo(dados);
  await guardarConfig('ultimoBackup', new Date().toISOString());
}
