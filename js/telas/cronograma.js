/*
  cronograma.js — a linha do tempo do dia: o que vem agora, o que vem depois
  e o que já foi feito. Aparece na aba Checklist e no Histórico.

  As regras (qual modelo vale, qual é o bloco atual) ficam no horarios.js.
  A criação e edição dos modelos fica no modelos.js.
*/
import { el, preencher, abrirJanela, perguntar, tentar, icone, ICONES, avisar, vibrar } from '../ui.js';
import { pegarDia, atualizarDia, listarModelos } from '../db.js';
import { hoje, somarDias, formatarLonga, obterHoraVirada } from '../datas.js';
import {
  cronogramaDoDia, marcarBloco, trocarModeloDoDia, modeloPadrao, ordenarBlocos, minutoAtual, faixa,
  estaAcontecendo, sobrasDeOntem, escreverDuracao,
} from '../horarios.js';
import { criarModelosIniciais } from './modelos.js';

// O dia que está na tela. null = hoje
let dataEscolhida = null;

// Usado pelo app quando o dia vira com ele aberto
export function reiniciarCronograma() {
  dataEscolhida = null;
}

// Lê do banco e descobre o cronograma de um dia. "referencia" é o dia tratado
// como hoje (ver sobras de ontem, mais abaixo).
async function carregar(data, referencia = hoje()) {
  const [dia, modelos] = await Promise.all([pegarDia(data), listarModelos()]);
  return { modelos, cronograma: cronogramaDoDia({ data, dia, modelos, hoje: referencia }) };
}

// Grava a marcação. O registro é lido de novo dentro da transação, para não
// apagar nada que tenha sido salvo no mesmo instante.
function gravarMarcacao({ data, referencia, modelos, idDoBloco, feito }) {
  return tentar(() => atualizarDia(data, dia => {
    const cronograma = cronogramaDoDia({ data, dia, modelos, hoje: referencia });
    if (cronograma) marcarBloco(dia, cronograma, idDoBloco, feito);
  }));
}

// Um bloco na linha do tempo. Sem "aoMarcar" (dias futuros), é só leitura.
function linhaDoBloco({ bloco, feito, situacao, atual, aoMarcar }) {
  return el(aoMarcar ? 'button' : 'div', {
    class: `bloco cor-${bloco.cor} ${feito ? 'feito' : ''} ${atual ? 'atual' : ''}`,
    role: aoMarcar && 'checkbox',
    'aria-checked': aoMarcar && String(feito),
    onclick: aoMarcar && (() => { vibrar(); aoMarcar(bloco.id, !feito); }),
  },
    el('span', { class: 'bloco-horario' }, el('strong', {}, bloco.inicio), bloco.fim),
    el('span', { class: 'item-nome' }, bloco.nome, situacao && el('small', {}, situacao)),
    aoMarcar && el('span', { class: 'marcador' }, icone(...ICONES.check)),
  );
}

// ================= No Histórico =================
// Devolve null se o dia não tem cronograma
export async function criarCronogramaDoDia({ data }) {
  const raiz = el('div', { class: 'linha-do-tempo' });

  async function desenhar() {
    const { modelos, cronograma } = await carregar(data);
    if (!cronograma || cronograma.blocos.length === 0) return false;
    const aoMarcar = async (idDoBloco, feito) => {
      await gravarMarcacao({ data, referencia: hoje(), modelos, idDoBloco, feito });
      await desenhar();
    };
    preencher(raiz, ordenarBlocos(cronograma.blocos, obterHoraVirada()).map(bloco =>
      linhaDoBloco({ bloco, feito: Boolean(cronograma.feitos[bloco.id]), aoMarcar })));
    return true;
  }

  return await desenhar() ? raiz : null;
}

// ================= Na aba Checklist =================
export async function criarCronograma() {
  const raiz = el('div');

  async function desenhar() {
    const virada = obterHoraVirada();
    const data = dataEscolhida || hoje();
    const ehHoje = data === hoje();
    const agora = minutoAtual(virada);
    const { modelos, cronograma } = await carregar(data);

    if (modelos.length === 0 && !cronograma) {
      preencher(raiz, boasVindas());
      return;
    }

    const irPara = novaData => { dataEscolhida = novaData === hoje() ? null : novaData; return desenhar(); };
    const aoMarcar = async (idDoBloco, feito) => {
      await gravarMarcacao({ data, referencia: hoje(), modelos, idDoBloco, feito });
      await desenhar();
    };

    const blocos = cronograma ? ordenarBlocos(cronograma.blocos, virada) : [];
    const feitos = blocos.filter(bloco => cronograma.feitos[bloco.id]).length;

    preencher(raiz,
      el('div', { class: 'mes-topo' },
        el('button', { class: 'botao-icone', 'aria-label': 'Dia anterior', disabled: ehHoje, onclick: () => irPara(somarDias(data, -1)) }, icone(...ICONES.esquerda)),
        el('h2', {}, ehHoje ? 'Hoje' : data === somarDias(hoje(), 1) ? 'Amanhã' : formatarLonga(data)),
        el('button', { class: 'botao-icone', 'aria-label': 'Próximo dia', onclick: () => irPara(somarDias(data, 1)) }, icone(...ICONES.direita)),
      ),
      !ehHoje && el('button', { class: 'botao secundario largo voltar-mes', onclick: () => irPara(hoje()) }, 'Voltar para hoje'),
      el('p', { class: 'nome-do-modelo' },
        cronograma ? el('strong', {}, cronograma.nome) : 'Sem cronograma neste dia.',
        cronograma?.trocado && ' · só neste dia',
        ehHoje && blocos.length > 0 && ` · ${feitos} de ${blocos.length} feitos`),
      ehHoje && await linhasDeOntem(agora, virada, desenhar),
      cronograma && blocos.length === 0 && el('div', { class: 'cartao estado-vazio' }, 'Este modelo ainda não tem blocos.'),
      el('div', { class: 'linha-do-tempo' }, ehHoje
        ? linhasDeHoje({ blocos, feitos: cronograma?.feitos, agora, virada, aoMarcar })
        : blocos.map(bloco => linhaDoBloco({ bloco }))),
      el('div', { class: 'dialog-opcoes' },
        el('button', { class: 'botao secundario', onclick: () => abrirTroca({ data, cronograma, modelos, aoMudar: desenhar }) }, 'Trocar o modelo deste dia'),
        el('button', { class: 'botao secundario', onclick: () => { location.hash = '#modelos'; } }, 'Meus modelos'),
      ),
    );
  }

  await desenhar();

  // Atualiza o "agora" quando o minuto muda, enquanto a tela estiver aberta
  let ultimoMinuto = minutoAtual(obterHoraVirada());
  const relogio = setInterval(() => {
    if (!raiz.isConnected) { clearInterval(relogio); return; }
    const minuto = minutoAtual(obterHoraVirada());
    if (minuto === ultimoMinuto || document.hidden) return;
    ultimoMinuto = minuto;
    desenhar();
  }, 5000);

  return raiz;
}

// Os blocos de hoje, com o atual destacado. Se nenhum estiver acontecendo,
// uma linha "Agora" mostra quanto falta para o próximo.
function linhasDeHoje({ blocos, feitos, agora, virada, aoMarcar }) {
  const temAtual = blocos.some(bloco => estaAcontecendo(bloco, agora, virada));
  const proximo = blocos.find(bloco => faixa(bloco, virada).inicio > agora);
  return blocos.flatMap(bloco => {
    const atual = estaAcontecendo(bloco, agora, virada);
    const linha = linhaDoBloco({
      bloco, atual, aoMarcar,
      feito: Boolean(feitos[bloco.id]),
      situacao: atual && `Agora · faltam ${escreverDuracao(faixa(bloco, virada).fim - agora)}`,
    });
    if (temAtual || bloco !== proximo) return [linha];
    return [el('p', { class: 'agora-livre' }, `Agora livre · próximo em ${escreverDuracao(faixa(bloco, virada).inicio - agora)}`), linha];
  });
}

// De manhã cedo, o "dormir" que começou ontem ainda está acontecendo
async function buscarSobras(agora, virada) {
  const ontem = somarDias(hoje(), -1);
  // Se ontem já tem a cópia guardada, usamos ela. Senão, olhamos para ontem como
  // se fosse hoje, para descobrir pelo modelo o que estava previsto.
  const referencia = (await carregar(ontem)).cronograma ? hoje() : ontem;
  const { modelos, cronograma } = await carregar(ontem, referencia);
  const sobras = cronograma ? sobrasDeOntem(cronograma.blocos, agora, virada) : [];
  return { ontem, referencia, modelos, cronograma, sobras };
}

const minutosDaSobra = (bloco, agora, virada) => faixa(bloco, virada).fim - 24 * 60 - agora;

/*
  O que está acontecendo e o que vem depois, para a tela Hoje:
    { temModelos, atuais: [{ bloco, faltam }], proximo: { bloco, em, amanha } | null }
  Se não houver mais nada hoje, o próximo é o primeiro bloco de amanhã.
*/
export async function situacaoAgora() {
  const virada = obterHoraVirada();
  const agora = minutoAtual(virada);
  const [{ modelos, cronograma }, { sobras }, amanha] = await Promise.all([
    carregar(hoje()), buscarSobras(agora, virada), carregar(somarDias(hoje(), 1)),
  ]);
  const blocos = ordenarBlocos(cronograma?.blocos || [], virada);

  const atuais = [
    ...sobras.map(bloco => ({ bloco, faltam: minutosDaSobra(bloco, agora, virada) })),
    ...blocos.filter(bloco => estaAcontecendo(bloco, agora, virada))
      .map(bloco => ({ bloco, faltam: faixa(bloco, virada).fim - agora })),
  ];

  const deHoje = blocos.find(bloco => faixa(bloco, virada).inicio > agora);
  const deAmanha = ordenarBlocos(amanha.cronograma?.blocos || [], virada)[0];
  const bloco = deHoje || deAmanha;
  let proximo = null;
  if (bloco) {
    const em = faixa(bloco, virada).inicio + (deHoje ? 0 : 24 * 60) - agora;
    // "Amanhã" aqui é o do calendário: às 2h da manhã, as 7h já são hoje
    proximo = { bloco, em, amanha: agora % (24 * 60) + em >= 24 * 60 };
  }
  return { temModelos: modelos.length > 0, atuais, proximo };
}

// As sobras pertencem a ontem, então a marcação também é salva em ontem
async function linhasDeOntem(agora, virada, aoMudar) {
  const { ontem, referencia, modelos, cronograma, sobras } = await buscarSobras(agora, virada);
  if (sobras.length === 0) return null;
  return el('div', { class: 'linha-do-tempo de-ontem' }, sobras.map(bloco => linhaDoBloco({
    bloco,
    atual: true,
    feito: Boolean(cronograma.feitos[bloco.id]),
    situacao: `Desde ontem · faltam ${escreverDuracao(minutosDaSobra(bloco, agora, virada))}`,
    aoMarcar: async (idDoBloco, feito) => {
      await gravarMarcacao({ data: ontem, referencia, modelos, idDoBloco, feito });
      await aoMudar();
    },
  })));
}

function boasVindas() {
  return el('div', { class: 'estado-vazio' },
    el('p', {}, 'Monte modelos de dia com blocos de horário, e o app mostra o que fazer em cada momento.'),
    el('div', { class: 'dialog-opcoes' },
      el('button', {
        class: 'botao',
        onclick: async () => { if (await criarModelosIniciais()) location.hash = '#modelos'; },
      }, 'Criar "Dia de semana" e "Fim de semana"'),
      el('button', { class: 'botao secundario', onclick: () => { location.hash = '#modelos'; } }, 'Começar do zero'),
    ),
  );
}

// ================= Trocar o modelo só de um dia =================
function abrirTroca({ data, cronograma, modelos, aoMudar }) {
  const padrao = modeloPadrao(modelos, data);
  const atual = cronograma?.modelo ?? null;
  const marcados = Object.keys(cronograma?.feitos || {}).length;

  // escolha: { id, nome } ou null para voltar ao padrão da semana
  async function escolher(id, escolha) {
    janela.close();
    if (id === atual) return;
    if (marcados > 0) {
      const ok = await perguntar({
        titulo: 'Trocar e desmarcar?',
        texto: `Você já marcou ${marcados === 1 ? '1 bloco' : `${marcados} blocos`} neste dia. Ao trocar o modelo, essas marcações são apagadas.`,
        opcoes: [{ rotulo: 'Trocar mesmo assim', valor: true, classe: 'perigo' }],
      });
      if (!ok) return;
    }
    if (await tentar(() => atualizarDia(data, dia => trocarModeloDoDia(dia, escolha)))) {
      avisar(escolha ? 'Trocado só neste dia' : 'Voltou ao padrão da semana');
    }
    await aoMudar();
  }

  const opcao = (id, nome, detalhe, escolha) => el('button', {
    class: `opcao-modelo ${id === atual ? 'escolhida' : ''}`,
    'aria-pressed': String(id === atual),
    onclick: () => escolher(id, escolha),
  }, el('span', { class: 'item-nome' }, nome, detalhe && el('small', {}, detalhe)), id === atual && icone(...ICONES.check));

  const janela = abrirJanela(
    el('h2', {}, 'Qual modelo usar?'),
    el('p', { class: 'dica' }, `Vale só para ${data === hoje() ? 'hoje' : formatarLonga(data)}. O padrão da semana não muda.`),
    el('div', { class: 'dialog-opcoes' },
      modelos.map(m => opcao(m.id, m.nome, m === padrao && 'Padrão deste dia da semana', m === padrao ? null : m)),
      // Se o padrão já é não ter cronograma, escolher isto é voltar ao padrão
      opcao(null, 'Sem cronograma', !padrao && 'Padrão deste dia da semana', padrao ? { id: null, nome: '' } : null),
      el('button', { class: 'botao discreto', onclick: () => janela.close() }, 'Cancelar'),
    ),
  );
}
