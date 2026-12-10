/*
  db.js — salvar e ler dados no IndexedDB (o banco de dados do navegador).

  O banco "meu-diario" tem nove "gavetas" (no IndexedDB se chamam object stores):

   • itens  → os itens do checklist que você cadastra uma vez
              { id, nome, tipo: 'simples' | 'contador', meta, ordem,
                criadoEm: 'AAAA-MM-DD', arquivadoEm: null | 'AAAA-MM-DD',
                excluidoEm: 'AAAA-MM-DD' (só existe se você excluiu o item
                mantendo o histórico; ver excluirItemMantendoHistorico),
                pausas: [{ de, ate }] (só existe se o item já foi arquivado e
                restaurado; são os períodos em que ele não valia),
                dataUnica: 'AAAA-MM-DD' (só existe nos itens que vieram de uma
                anotação e valem para um dia só) }

   • dias   → um registro por dia
              { data: 'AAAA-MM-DD', sonho: '...', meuDia: '...',
                checklist: { [idDoItem]: { valor, meta } }, atualizadoEm,
                cronograma (opcional; explicado no começo do horarios.js) }

   • config → ajustes do app, ex.: { chave: 'horaVirada', valor: 4 }

   • anotacoes → as anotações rápidas pendentes (desde a versão 2 do banco)
              { id, texto, criadaEm }

   • lancamentos → ganhos, gastos e investimentos (desde a versão 3)
              o formato está explicado no começo do dinheiro.js

   • categorias → categorias dos gastos (desde a versão 3)
              { id, nome, ordem }

   • modelos → modelos de dia do cronograma (desde a versão 4)
              o formato está explicado no começo do horarios.js

   • frases → suas frases do dia (desde a versão 5)
              { id, texto, autor, criadaEm }

   • fundos → imagens de fundo, uma por tela (desde a versão 5)
              o formato está explicado no começo do fundo.js

  O IndexedDB funciona com "eventos" (onsuccess, onerror). Para ficar
  mais simples de usar, as funções abaixo devolvem Promises, então nas
  outras partes do app basta escrever: const dia = await pegarDia(...)
*/

const NOME_BANCO = 'meu-diario';
/*
  Versão da ESTRUTURA do banco (não é a versão do app). Quando ela aumenta,
  o navegador chama onupgradeneeded, onde criamos só o que ainda falta.
  As gavetas que já existem, e tudo dentro delas, ficam como estão.
    1 → itens, dias, config
    2 → + anotacoes
    3 → + lancamentos, categorias
    4 → + modelos
    5 → + frases, fundos
*/
const VERSAO_BANCO = 5;

const CATEGORIAS_INICIAIS = ['Comida', 'Transporte', 'Lazer', 'Contas', 'Saúde', 'Estudo', 'Outros'];

let promessaBanco = null;

// Abre o banco (só na primeira vez; depois reaproveita a conexão)
function abrirBanco() {
  if (!promessaBanco) {
    promessaBanco = new Promise((resolver, rejeitar) => {
      const pedido = indexedDB.open(NOME_BANCO, VERSAO_BANCO);

      // Roda quando o banco é criado pela primeira vez (ou muda de versão)
      pedido.onupgradeneeded = () => {
        const banco = pedido.result;
        if (!banco.objectStoreNames.contains('itens')) banco.createObjectStore('itens', { keyPath: 'id' });
        if (!banco.objectStoreNames.contains('dias')) banco.createObjectStore('dias', { keyPath: 'data' });
        if (!banco.objectStoreNames.contains('config')) banco.createObjectStore('config', { keyPath: 'chave' });
        if (!banco.objectStoreNames.contains('anotacoes')) banco.createObjectStore('anotacoes', { keyPath: 'id' });
        if (!banco.objectStoreNames.contains('modelos')) banco.createObjectStore('modelos', { keyPath: 'id' });
        if (!banco.objectStoreNames.contains('frases')) banco.createObjectStore('frases', { keyPath: 'id' });
        if (!banco.objectStoreNames.contains('fundos')) banco.createObjectStore('fundos', { keyPath: 'tela' });
        if (!banco.objectStoreNames.contains('lancamentos')) {
          // Um "índice" é como o índice de um livro: acha os lançamentos de um
          // mês, ou as parcelas de uma compra, sem ler a gaveta inteira
          const lancamentos = banco.createObjectStore('lancamentos', { keyPath: 'id' });
          lancamentos.createIndex('data', 'data');
          lancamentos.createIndex('compra', 'compra');
        }
        if (!banco.objectStoreNames.contains('categorias')) {
          const categorias = banco.createObjectStore('categorias', { keyPath: 'id' });
          CATEGORIAS_INICIAIS.forEach((nome, ordem) => categorias.put({ id: `inicial-${ordem}`, nome, ordem }));
        }
      };

      // O app antigo ainda está aberto em outro lugar e segura o banco.
      // A atualização espera; o app.js mostra um aviso pedindo para fechar.
      // (Se a outra aba estiver "dormindo", o navegador não chama onblocked;
      // por isso também avisamos se o banco demorar 3 segundos para abrir.)
      const avisarOcupado = () => window.dispatchEvent(new Event('banco-ocupado'));
      const demora = setTimeout(avisarOcupado, 3000);
      pedido.onblocked = avisarOcupado;

      pedido.onsuccess = () => {
        clearTimeout(demora);
        const banco = pedido.result;
        // Se um dia uma versão mais nova precisar atualizar o banco, soltamos ele
        banco.onversionchange = () => { banco.close(); promessaBanco = null; };
        resolver(banco);
      };
      pedido.onerror = () => {
        clearTimeout(demora);
        promessaBanco = null;
        rejeitar(pedido.error);
      };
    });
  }
  return promessaBanco;
}

// Transforma um "pedido" do IndexedDB numa Promise
function esperar(pedido) {
  return new Promise((resolver, rejeitar) => {
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rejeitar(pedido.error);
  });
}

// Espera uma transação (um conjunto de operações) terminar de gravar
function esperarTransacao(transacao) {
  return new Promise((resolver, rejeitar) => {
    transacao.oncomplete = () => resolver();
    transacao.onerror = () => rejeitar(transacao.error);
    transacao.onabort = () => rejeitar(transacao.error);
  });
}

// ---------- Funções genéricas ----------

export async function pegar(gaveta, chave) {
  const banco = await abrirBanco();
  return esperar(banco.transaction(gaveta).objectStore(gaveta).get(chave));
}

// Lista tudo de uma gaveta. "faixa" é opcional (ex.: só os dias de um mês)
export async function listar(gaveta, faixa) {
  const banco = await abrirBanco();
  return esperar(banco.transaction(gaveta).objectStore(gaveta).getAll(faixa));
}

export async function guardar(gaveta, objeto) {
  const banco = await abrirBanco();
  const transacao = banco.transaction(gaveta, 'readwrite');
  transacao.objectStore(gaveta).put(objeto); // put = cria ou substitui
  return esperarTransacao(transacao);
}

export async function apagar(gaveta, chave) {
  const banco = await abrirBanco();
  const transacao = banco.transaction(gaveta, 'readwrite');
  transacao.objectStore(gaveta).delete(chave);
  return esperarTransacao(transacao);
}

// ---------- Dias ----------

export function diaVazio(data) {
  return { data, sonho: '', meuDia: '', checklist: {}, atualizadoEm: null };
}

// Devolve o registro do dia (ou um registro vazio, se ainda não existir)
export async function pegarDia(data) {
  return (await pegar('dias', data)) || diaVazio(data);
}

// Lista os dias entre duas datas (inclusive). Usado pelo calendário.
export async function listarDias(de, ate) {
  return listar('dias', IDBKeyRange.bound(de, ate));
}

/*
  Atualiza um dia de forma segura: lê o registro atual, aplica a mudança
  e grava — tudo na MESMA transação. Assim, se o texto e o checklist
  forem salvos quase ao mesmo tempo, um não apaga o outro.

  Exemplo: await atualizarDia('2026-12-07', dia => { dia.sonho = 'voei'; });
*/
export async function atualizarDia(data, mudar) {
  const banco = await abrirBanco();
  const transacao = banco.transaction('dias', 'readwrite');
  const gaveta = transacao.objectStore('dias');
  let resultado;

  const leitura = gaveta.get(data);
  leitura.onsuccess = () => {
    const dia = leitura.result || diaVazio(data);
    mudar(dia);
    dia.atualizadoEm = new Date().toISOString();
    gaveta.put(dia);
    resultado = dia;
  };

  await esperarTransacao(transacao);
  return resultado;
}

// ---------- Itens do checklist ----------

// Todos os itens (inclusive arquivados), em ordem: primeiro os fixos,
// depois os que valem para um dia só
export async function listarItens() {
  const itens = await listar('itens');
  return itens.sort((a, b) => Boolean(a.dataUnica) - Boolean(b.dataUnica) || a.ordem - b.ordem);
}

export function guardarItem(item) {
  return guardar('itens', item);
}

// Em quantos dias este item foi marcado pelo menos uma vez?
export async function contarDiasMarcados(idDoItem) {
  const dias = await listar('dias');
  return dias.filter(dia => dia.checklist?.[idDoItem]?.valor > 0).length;
}

/*
  Excluir MANTENDO o histórico: o cadastro não é apagado de verdade, só
  ganha a marca "excluidoEm" e deixa de aparecer em Ajustes. Precisamos
  guardá-lo porque os dias antigos só têm o código do item; é no cadastro
  que está o nome dele.
*/
export function excluirItemMantendoHistorico(item, data) {
  return guardarItem({ ...item, excluidoEm: data });
}

/*
  Excluir APAGANDO o histórico: remove o cadastro e as marcações deste item
  em todos os dias. O resto de cada dia (sonho, texto, outros itens) fica igual.

  Tudo acontece numa única transação: ou dá tudo certo, ou nada é alterado.
*/
export async function excluirItemComHistorico(idDoItem) {
  const banco = await abrirBanco();
  const transacao = banco.transaction(['itens', 'dias'], 'readwrite');
  transacao.objectStore('itens').delete(idDoItem);

  // Um "cursor" percorre os registros um por um, como um dedo descendo a lista
  const percorrer = transacao.objectStore('dias').openCursor();
  percorrer.onsuccess = () => {
    const cursor = percorrer.result;
    if (!cursor) return; // acabaram os dias
    const dia = cursor.value;
    if (dia.checklist && idDoItem in dia.checklist) {
      delete dia.checklist[idDoItem];
      cursor.update(dia);
    }
    cursor.continue();
  };

  return esperarTransacao(transacao);
}

// Cria um código único para cada item novo
export function novoId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---------- Anotações rápidas ----------

// As pendentes, da mais nova para a mais antiga
export async function listarAnotacoes() {
  const anotacoes = await listar('anotacoes');
  return anotacoes.sort((a, b) => b.criadaEm.localeCompare(a.criadaEm));
}

export function guardarAnotacao(anotacao) {
  return guardar('anotacoes', anotacao);
}

export function apagarAnotacao(id) {
  return apagar('anotacoes', id);
}

/*
  Manda uma anotação para o checklist de um dia: cria o item e tira a
  anotação da caixa de entrada na MESMA transação. Assim ela nunca some
  no meio do caminho nem fica nos dois lugares.
*/
export async function mandarAnotacaoParaDia(anotacao, data) {
  const banco = await abrirBanco();
  const transacao = banco.transaction(['anotacoes', 'itens'], 'readwrite');
  const itens = transacao.objectStore('itens');

  const leitura = itens.getAll();
  leitura.onsuccess = () => {
    const maiorOrdem = Math.max(-1, ...leitura.result.map(item => item.ordem));
    itens.put({
      id: anotacao.id,
      nome: anotacao.texto,
      tipo: 'simples',
      meta: 1,
      ordem: maiorOrdem + 1,
      criadoEm: data,
      arquivadoEm: null,
      dataUnica: data,
      anotadoEm: anotacao.criadaEm, // para voltar ao mesmo lugar da lista, se for devolvida
    });
    transacao.objectStore('anotacoes').delete(anotacao.id);
  };
  return esperarTransacao(transacao);
}

// O caminho contrário: o item com data volta a ser uma anotação.
// Se ele já tinha sido marcado naquele dia, a marcação também sai.
export async function devolverParaAnotacoes(item) {
  const banco = await abrirBanco();
  const transacao = banco.transaction(['anotacoes', 'itens', 'dias'], 'readwrite');
  const dias = transacao.objectStore('dias');
  const leitura = dias.get(item.dataUnica);
  leitura.onsuccess = () => {
    const dia = leitura.result;
    if (!dia?.checklist?.[item.id]) return;
    delete dia.checklist[item.id];
    dias.put(dia);
  };
  transacao.objectStore('itens').delete(item.id);
  transacao.objectStore('anotacoes').put({
    id: item.id,
    texto: item.nome,
    criadaEm: item.anotadoEm || new Date().toISOString(),
  });
  return esperarTransacao(transacao);
}

export function mudarDataDoItem(item, data) {
  return guardarItem({ ...item, criadoEm: data, dataUnica: data });
}

// Itens com data marcada que ainda não foram feitos, do mais antigo ao mais distante
export async function listarItensComData() {
  const itens = (await listarItens()).filter(item => item.dataUnica);
  if (itens.length === 0) return [];
  const dias = Object.fromEntries((await listar('dias')).map(dia => [dia.data, dia]));
  return itens
    .filter(item => !(dias[item.dataUnica]?.checklist?.[item.id]?.valor > 0))
    .sort((a, b) => a.dataUnica.localeCompare(b.dataUnica));
}

// ---------- Finanças ----------

async function listarPorIndice(gaveta, indice, faixa) {
  const banco = await abrirBanco();
  return esperar(banco.transaction(gaveta).objectStore(gaveta).index(indice).getAll(faixa));
}

// Os lançamentos de um mês ('AAAA-MM')
export function listarLancamentosDoMes(mes) {
  return listarPorIndice('lancamentos', 'data', IDBKeyRange.bound(`${mes}-01`, `${mes}-31`));
}

// Os lançamentos dos meses seguintes a um mês ('AAAA-MM')
export function listarLancamentosDepoisDoMes(mes) {
  return listarPorIndice('lancamentos', 'data', IDBKeyRange.lowerBound(`${mes}-31`, true));
}

export async function listarParcelasDaCompra(compra) {
  const parcelas = await listarPorIndice('lancamentos', 'compra', compra);
  return parcelas.sort((a, b) => a.parcela - b.parcela);
}

// Guarda e apaga vários lançamentos numa transação só: uma compra de 10
// parcelas nunca fica gravada pela metade
export async function gravarLancamentos({ guardar: lista = [], apagar: ids = [] }) {
  const banco = await abrirBanco();
  const transacao = banco.transaction('lancamentos', 'readwrite');
  const gaveta = transacao.objectStore('lancamentos');
  ids.forEach(id => gaveta.delete(id));
  lista.forEach(lancamento => gaveta.put(lancamento));
  return esperarTransacao(transacao);
}

export async function listarCategorias() {
  const categorias = await listar('categorias');
  return categorias.sort((a, b) => a.ordem - b.ordem);
}

export function guardarCategoria(categoria) {
  return guardar('categorias', categoria);
}

export async function contarGastosDaCategoria(id) {
  return (await listar('lancamentos')).filter(l => l.categoria === id).length;
}

// Exclui uma categoria e passa os gastos dela para outra, tudo junto
export async function excluirCategoria(id, idDestino) {
  const banco = await abrirBanco();
  const transacao = banco.transaction(['categorias', 'lancamentos'], 'readwrite');
  transacao.objectStore('categorias').delete(id);
  const percorrer = transacao.objectStore('lancamentos').openCursor();
  percorrer.onsuccess = () => {
    const cursor = percorrer.result;
    if (!cursor) return;
    if (cursor.value.categoria === id) cursor.update({ ...cursor.value, categoria: idDestino });
    cursor.continue();
  };
  return esperarTransacao(transacao);
}

// ---------- Cronograma ----------

export async function listarModelos() {
  const modelos = await listar('modelos');
  return modelos.sort((a, b) => a.ordem - b.ordem);
}

/*
  Guarda e apaga modelos numa transação só. Se "ajustarDia" for passado, e o
  dia "data" já tiver uma cópia do cronograma, ela é atualizada junto.
*/
export async function gravarModelos({ guardar: lista = [], apagar: ids = [], data, ajustarDia }) {
  const banco = await abrirBanco();
  const transacao = banco.transaction(['modelos', 'dias'], 'readwrite');
  const modelos = transacao.objectStore('modelos');
  ids.forEach(id => modelos.delete(id));
  lista.forEach(modelo => modelos.put(modelo));
  if (ajustarDia) {
    const dias = transacao.objectStore('dias');
    const leitura = dias.get(data);
    leitura.onsuccess = () => {
      const dia = leitura.result;
      if (!dia?.cronograma?.blocos) return;
      ajustarDia(dia);
      dias.put(dia);
    };
  }
  return esperarTransacao(transacao);
}

// ---------- Frases e imagens de fundo ----------

// Da mais nova para a mais antiga
export async function listarFrases() {
  const frases = await listar('frases');
  return frases.sort((a, b) => b.criadaEm.localeCompare(a.criadaEm));
}
export const guardarFrase = frase => guardar('frases', frase);
export const apagarFrase = id => apagar('frases', id);

export const listarFundos = () => listar('fundos');
export const pegarFundo = tela => pegar('fundos', tela);
export const guardarFundo = fundo => guardar('fundos', fundo);
export const apagarFundo = tela => apagar('fundos', tela);

// ---------- Ajustes ----------

export async function pegarConfig(chave, valorPadrao) {
  const registro = await pegar('config', chave);
  return registro ? registro.valor : valorPadrao;
}

export function guardarConfig(chave, valor) {
  return guardar('config', { chave, valor });
}

// Lê um ajuste, muda e grava na mesma transação. Se "mudar" devolver o mesmo
// valor que recebeu, nada é gravado.
export async function atualizarConfig(chave, mudar) {
  const banco = await abrirBanco();
  const transacao = banco.transaction('config', 'readwrite');
  const gaveta = transacao.objectStore('config');
  const leitura = gaveta.get(chave);
  leitura.onsuccess = () => {
    const antes = leitura.result?.valor;
    const depois = mudar(antes);
    if (depois !== antes) gaveta.put({ chave, valor: depois });
  };
  return esperarTransacao(transacao);
}

// ---------- Backup ----------

const GAVETAS = ['itens', 'dias', 'config', 'anotacoes', 'lancamentos', 'categorias', 'modelos', 'frases'];

// Lê tudo do banco (para exportar): { itens: [...], dias: [...], ... }
// As imagens de fundo ficam de fora porque são pesadas; o backup.js cuida delas.
export async function lerTudo() {
  const listas = await Promise.all(GAVETAS.map(nome => listar(nome)));
  return Object.fromEntries(GAVETAS.map((nome, i) => [nome, listas[i]]));
}

// Apaga tudo e grava os dados recebidos (para importar).
// Usa uma única transação: se der erro no meio, nada é alterado.
// Uma gaveta que não veio nos dados (ex.: backup antigo, de antes das
// anotações, das finanças ou do cronograma existirem) não é tocada.
export async function substituirTudo(dados) {
  const nomes = [...GAVETAS, 'fundos'].filter(nome => dados[nome]);
  const banco = await abrirBanco();
  const transacao = banco.transaction(nomes, 'readwrite');
  try {
    for (const nome of nomes) {
      const gaveta = transacao.objectStore(nome);
      gaveta.clear();
      dados[nome].forEach(registro => gaveta.put(registro));
    }
  } catch (erro) {
    transacao.abort(); // um registro inválido: desfaz tudo, inclusive o clear()
    throw erro;
  }
  return esperarTransacao(transacao);
}
