/*
  db.js — salvar e ler dados no IndexedDB (o banco de dados do navegador).

  O banco "meu-diario" tem três "gavetas" (no IndexedDB se chamam object stores):

   • itens  → os itens do checklist que você cadastra uma vez
              { id, nome, tipo: 'simples' | 'contador', meta, ordem,
                criadoEm: 'AAAA-MM-DD', arquivadoEm: null | 'AAAA-MM-DD',
                excluidoEm: 'AAAA-MM-DD' (só existe se você excluiu o item
                mantendo o histórico; ver excluirItemMantendoHistorico) }

   • dias   → um registro por dia
              { data: 'AAAA-MM-DD', sonho: '...', meuDia: '...',
                checklist: { [idDoItem]: { valor, meta } }, atualizadoEm }

   • config → ajustes do app, ex.: { chave: 'horaVirada', valor: 4 }

  O IndexedDB funciona com "eventos" (onsuccess, onerror). Para ficar
  mais simples de usar, as funções abaixo devolvem Promises, então nas
  outras partes do app basta escrever: const dia = await pegarDia(...)
*/

const NOME_BANCO = 'meu-diario';
const VERSAO_BANCO = 1; // aumente se um dia precisar mudar a estrutura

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
      };

      pedido.onsuccess = () => resolver(pedido.result);
      pedido.onerror = () => rejeitar(pedido.error);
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

// Todos os itens (inclusive arquivados), em ordem
export async function listarItens() {
  const itens = await listar('itens');
  return itens.sort((a, b) => a.ordem - b.ordem);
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

// ---------- Ajustes ----------

export async function pegarConfig(chave, valorPadrao) {
  const registro = await pegar('config', chave);
  return registro ? registro.valor : valorPadrao;
}

export function guardarConfig(chave, valor) {
  return guardar('config', { chave, valor });
}

// ---------- Backup ----------

// Lê tudo do banco (para exportar)
export async function lerTudo() {
  const [itens, dias, config] = await Promise.all([listar('itens'), listar('dias'), listar('config')]);
  return { itens, dias, config };
}

// Apaga tudo e grava os dados recebidos (para importar).
// Usa uma única transação: se der erro no meio, nada é alterado.
export async function substituirTudo({ itens, dias, config }) {
  const banco = await abrirBanco();
  const transacao = banco.transaction(['itens', 'dias', 'config'], 'readwrite');
  const gavetas = {
    itens: transacao.objectStore('itens'),
    dias: transacao.objectStore('dias'),
    config: transacao.objectStore('config'),
  };
  for (const gaveta of Object.values(gavetas)) gaveta.clear();
  itens.forEach(item => gavetas.itens.put(item));
  dias.forEach(dia => gavetas.dias.put(dia));
  config.forEach(registro => gavetas.config.put(registro));
  return esperarTransacao(transacao);
}
