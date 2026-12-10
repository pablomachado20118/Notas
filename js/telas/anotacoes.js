/*
  anotacoes.js — "Anotações rápidas": uma caixa de entrada para ideias e
  tarefas que você não pode resolver na hora.

  O caminho de uma anotação:
    botão "+"  →  Pendentes  →  concluir (some, com "Desfazer")
                             →  mandar para um dia (vira item do checklist)

  A tela tem duas partes:
   • Pendentes         → o que ainda está na caixa de entrada
   • Com data marcada  → o que virou item de um dia e ainda não foi feito.
                         Fica aqui para você não perder de vista os itens
                         futuros e os que ficaram atrasados.
*/
import { el, preencher, icone, ICONES, avisar, vibrar } from '../ui.js';
import {
  novoId, listarAnotacoes, guardarAnotacao, apagarAnotacao, mandarAnotacaoParaDia,
  devolverParaAnotacoes, mudarDataDoItem, listarItensComData, guardarItem, excluirItemComHistorico,
} from '../db.js';
import { hoje, somarDias, formatarLonga } from '../datas.js';

const TAMANHO_MAXIMO = 300;
const TEMPO_DESFAZER = 6000; // 6 segundos

// Função que redesenha a tela de anotações (só existe depois que ela é aberta)
let redesenharTela = null;

/*
  Chamada depois de qualquer mudança. Ela redesenha esta tela e avisa o
  app.js por um "evento", para ele atualizar o número no topo e, se algum
  item do checklist mudou, redesenhar o checklist também.
*/
async function mudou({ checklist = false } = {}) {
  window.dispatchEvent(new CustomEvent('anotacoes-mudaram', { detail: { checklist } }));
  if (redesenharTela) await redesenharTela();
}

// Executa uma mudança no banco e mostra um aviso se algo der errado
async function tentar(operacao) {
  try {
    await operacao();
    return true;
  } catch (erro) {
    console.error(erro);
    avisar('Não foi possível salvar. Tente de novo.');
    return false;
  }
}

// O número mostrado no topo: pendentes + itens atrasados
export async function contarPendencias() {
  const [anotacoes, comData] = await Promise.all([listarAnotacoes(), listarItensComData()]);
  return anotacoes.length + comData.filter(item => item.dataUnica < hoje()).length;
}

// "hoje", "amanhã" ou "sexta-feira, 11 de dezembro"
function descreverDia(data) {
  if (data === hoje()) return 'hoje';
  if (data === somarDias(hoje(), 1)) return 'amanhã';
  return formatarLonga(data);
}

// Abre uma janela <dialog> que se remove sozinha ao fechar
function abrirJanela(...conteudo) {
  const janela = el('dialog', {}, ...conteudo);
  janela.addEventListener('close', () => janela.remove());
  document.body.append(janela);
  janela.showModal();
  return janela;
}

// ================= Escrever ou corrigir uma anotação =================

// Se a janela fechar sem querer (ex.: botão "voltar"), o texto fica guardado
// aqui e reaparece no próximo toque no "+"
let rascunho = '';

export function abrirJanelaAnotacao(anotacao = null) {
  if (document.querySelector('dialog[open]')) return; // já há uma janela aberta
  let guardarRascunho = !anotacao;

  const campo = el('textarea', {
    class: 'campo-anotacao',
    rows: 3,
    maxLength: TAMANHO_MAXIMO,
    placeholder: 'Ex.: mandar o pix para o barbeiro',
    'aria-label': 'Anotação',
    enterkeyhint: 'done',
    value: anotacao ? anotacao.texto : rascunho,
  });

  const formulario = el('form', {},
    el('h2', {}, anotacao ? 'Editar anotação' : 'Anotação rápida'),
    campo,
    el('div', { class: 'dialog-botoes' },
      el('button', {
        type: 'button', class: 'botao secundario',
        onclick: () => { guardarRascunho = false; rascunho = ''; janela.close(); },
      }, 'Cancelar'),
      el('button', { type: 'submit', class: 'botao' }, 'Salvar'),
    ),
  );

  let salvando = false; // evita salvar duas vezes com um toque duplo
  formulario.addEventListener('submit', async evento => {
    evento.preventDefault();
    const texto = campo.value.replace(/\s+/g, ' ').trim(); // uma linha só
    if (!texto) { campo.focus(); return; }
    if (salvando) return;
    salvando = true;

    const deuCerto = await tentar(() => guardarAnotacao(anotacao
      ? { ...anotacao, texto }
      : { id: novoId(), texto, criadaEm: new Date().toISOString() }));
    salvando = false;
    if (!deuCerto) return; // a janela continua aberta, com o texto

    if (!anotacao) rascunho = '';
    guardarRascunho = false;
    janela.close();
    avisar(anotacao ? 'Anotação atualizada' : 'Anotado ✓');
    await mudou();
  });

  // A tecla Enter do teclado salva, em vez de pular linha
  campo.addEventListener('keydown', evento => {
    if (evento.key === 'Enter' && !evento.isComposing) {
      evento.preventDefault();
      formulario.requestSubmit();
    }
  });

  const janela = abrirJanela(formulario);
  janela.addEventListener('close', () => { if (guardarRascunho) rascunho = campo.value; });
  campo.focus(); // já abre o teclado
  campo.setSelectionRange(campo.value.length, campo.value.length);
}

// ================= Escolher um dia =================
function abrirJanelaDia(texto, aoEscolher) {
  const escolher = data => { janela.close(); aoEscolher(data); };
  const amanha = somarDias(hoje(), 1);
  const campoData = el('input', { type: 'date', min: hoje(), max: '2099-12-31', required: true });

  const janela = abrirJanela(
    el('h2', {}, 'Para qual dia?'),
    el('p', { class: 'trecho' }, texto),
    el('div', { class: 'dialog-opcoes' },
      el('button', { class: 'botao', onclick: () => escolher(hoje()) }, 'Hoje'),
      el('button', { class: 'botao', onclick: () => escolher(amanha) }, 'Amanhã'),
    ),
    el('form', {
      class: 'escolher-data',
      onsubmit: evento => { evento.preventDefault(); escolher(campoData.value); },
    },
      el('label', { class: 'campo' }, el('span', {}, 'Ou escolha a data'), campoData),
      el('button', { type: 'submit', class: 'botao secundario largo' }, 'Usar esta data'),
    ),
    el('button', { class: 'botao discreto largo', onclick: () => janela.close() }, 'Cancelar'),
  );
}

// ================= Ações =================

// Anotações concluídas há poucos segundos. É uma lista porque, se você
// concluir duas seguidas sem querer, o "Desfazer" traz as duas de volta.
let concluidas = [];
let temporizadorConcluidas;

async function concluir(anotacao) {
  vibrar();
  if (concluidas.some(a => a.id === anotacao.id)) return;
  concluidas.push(anotacao);
  if (!await tentar(() => apagarAnotacao(anotacao.id))) {
    concluidas = concluidas.filter(a => a.id !== anotacao.id);
    return;
  }

  clearTimeout(temporizadorConcluidas);
  temporizadorConcluidas = setTimeout(() => { concluidas = []; }, TEMPO_DESFAZER);

  const quantas = concluidas.length;
  avisar(quantas === 1 ? 'Anotação concluída' : `${quantas} anotações concluídas`, {
    duracao: TEMPO_DESFAZER,
    desfazer: async () => {
      const voltar = concluidas;
      concluidas = [];
      if (await tentar(() => Promise.all(voltar.map(guardarAnotacao)))) await mudou();
    },
  });
  await mudou();
}

function mandarParaDia(anotacao) {
  abrirJanelaDia(anotacao.texto, async data => {
    if (!await tentar(() => mandarAnotacaoParaDia(anotacao, data))) return;
    avisar(`No checklist de ${descreverDia(data)}`, {
      duracao: TEMPO_DESFAZER,
      desfazer: async () => {
        const item = { id: anotacao.id, nome: anotacao.texto, anotadoEm: anotacao.criadaEm, dataUnica: data };
        if (await tentar(() => devolverParaAnotacoes(item))) await mudou({ checklist: true });
      },
    });
    await mudou({ checklist: true });
  });
}

// O que dá para fazer com um item que já tem data
function abrirOpcoesDoItem(item) {
  const acao = funcao => () => { janela.close(); funcao(); };

  const mudarDia = () => abrirJanelaDia(item.nome, async data => {
    if (!await tentar(() => mudarDataDoItem(item, data))) return;
    avisar(`Mudou para ${descreverDia(data)}`);
    await mudou({ checklist: true });
  });

  const devolver = async () => {
    if (!await tentar(() => devolverParaAnotacoes(item))) return;
    avisar('Voltou para as anotações');
    await mudou({ checklist: true });
  };

  const excluir = async () => {
    if (!await tentar(() => excluirItemComHistorico(item.id))) return;
    avisar('Item excluído', {
      duracao: TEMPO_DESFAZER,
      desfazer: async () => {
        if (await tentar(() => guardarItem(item))) await mudou({ checklist: true });
      },
    });
    await mudou({ checklist: true });
  };

  const janela = abrirJanela(
    el('h2', {}, item.nome),
    el('p', { class: 'dica' }, `Marcado para ${descreverDia(item.dataUnica)}.`),
    el('div', { class: 'dialog-opcoes' },
      el('button', { class: 'botao', onclick: acao(mudarDia) }, 'Mudar o dia'),
      el('button', { class: 'botao secundario', onclick: acao(devolver) }, 'Voltar para as anotações'),
      el('button', { class: 'botao perigo', onclick: acao(excluir) }, 'Excluir'),
      el('button', { class: 'botao discreto', onclick: () => janela.close() }, 'Cancelar'),
    ),
  );
}

// ================= A tela =================
export async function criarAnotacoes() {
  const raiz = el('div');

  const linhaPendente = anotacao => el('div', { class: 'linha-anotacao' },
    el('button', { class: 'botao-concluir', 'aria-label': `Concluir: ${anotacao.texto}`, onclick: () => concluir(anotacao) },
      el('span', { class: 'marcador' })),
    el('button', { class: 'texto-anotacao', onclick: () => abrirJanelaAnotacao(anotacao) }, anotacao.texto),
    el('button', { class: 'botao-icone', 'aria-label': `Mandar para um dia: ${anotacao.texto}`, onclick: () => mandarParaDia(anotacao) },
      icone(...ICONES.calendario)),
  );

  const linhaComData = item => {
    const atrasado = item.dataUnica < hoje();
    return el('button', { class: 'linha-anotacao com-data', onclick: () => abrirOpcoesDoItem(item) },
      el('span', { class: 'item-nome' }, item.nome,
        el('small', { class: atrasado ? 'atrasado' : '' },
          atrasado ? `Atrasado: era para ${formatarLonga(item.dataUnica)}` : descreverDia(item.dataUnica))),
      icone(...ICONES.direita),
    );
  };

  async function desenhar() {
    const [pendentes, comData] = await Promise.all([listarAnotacoes(), listarItensComData()]);
    preencher(raiz,
      el('section', { class: 'secao-ajustes' },
        el('h2', {}, `Pendentes (${pendentes.length})`),
        pendentes.length === 0
          ? el('div', { class: 'cartao estado-vazio' }, 'Nada pendente. Toque no + para anotar uma ideia ou tarefa.')
          : el('div', { class: 'lista-ajustes' }, pendentes.map(linhaPendente)),
        pendentes.length > 0 && el('p', { class: 'dica' }, 'Toque no círculo para concluir, no texto para editar ou no calendário para mandar para um dia.'),
      ),
      comData.length > 0 && el('section', { class: 'secao-ajustes' },
        el('h2', {}, `Com data marcada (${comData.length})`),
        el('div', { class: 'lista-ajustes' }, comData.map(linhaComData)),
      ),
    );
  }

  redesenharTela = desenhar;
  await desenhar();
  return raiz;
}
