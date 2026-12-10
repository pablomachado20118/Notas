/*
  hoje.js — a tela inicial: um resumo de tudo, em cards. Cada card leva para
  a tela completa.

  Esta tela só LÊ os seus dados (a única coisa que ela anota é qual frase saiu
  hoje). As contas vêm das mesmas
  funções usadas nas outras telas, para os números nunca discordarem.
*/
import { el, preencher, icone, ICONES } from '../ui.js';
import { listar, diaVazio, listarItens, listarAnotacoes, listarItensComData, listarLancamentosDoMes } from '../db.js';
import { hoje, ehNoite } from '../datas.js';
import { escreverDuracao } from '../horarios.js';
import { calcularNivel, primeiroDia, faseDoCarnotauro } from '../nivel.js';
import { formatarReais, somar, resumir } from '../dinheiro.js';
import { progressoDoChecklist } from './checklist.js';
import { situacaoAgora } from './cronograma.js';
import { fraseDoDia } from './frases.js';

const QUANTAS_ANOTACOES = 3;

// A tela que está aberta agora, para o app poder pedir que ela se atualize
let telaAberta = null;

export function atualizarHoje() {
  if (telaAberta?.raiz.isConnected) telaAberta.desenhar();
}

/*
  "abrir" vem do app.js e sabe levar a cada lugar:
    abrir.diario(campo, escrever), abrir.checklist(parte), abrir.tela(nome)
*/
export async function criarHoje(abrir) {
  const raiz = el('div', { class: 'hoje' });

  async function desenhar() {
    const data = hoje();
    const [dias, itens, anotacoes, comData, lancamentos, agora, frase] = await Promise.all([
      listar('dias'), listarItens(), listarAnotacoes(), listarItensComData(),
      listarLancamentosDoMes(data.slice(0, 7)), situacaoAgora(), fraseDoDia(),
    ]);
    const diasPorData = new Map(dias.map(d => [d.data, d]));
    const progresso = chave => progressoDoChecklist(itens, diasPorData.get(chave) || diaVazio(chave), chave);
    const dia = diasPorData.get(data) || diaVazio(data);
    const inicio = primeiroDia(itens);
    const nivel = inicio && calcularNivel({ inicio, hoje: data, progresso });
    const atrasados = comData.filter(item => item.dataUnica < data).length;

    preencher(raiz,
      frase && el('figure', { class: 'frase' },
        el('blockquote', {}, frase.texto),
        frase.autor && el('figcaption', {}, frase.autor)),
      cardAgora(agora, abrir),
      el('div', { class: 'dupla' },
        cardTexto({ titulo: 'Sonho', classe: 'sonho', texto: dia.sonho, abrir: escrever => abrir.diario('sonho', escrever) }),
        cardTexto({ titulo: 'Meu dia', classe: 'meudia', texto: dia.meuDia, destacar: ehNoite(), abrir: escrever => abrir.diario('meudia', escrever) }),
      ),
      cardChecklist(progresso(data), nivel, abrir),
      cardAnotacoes(anotacoes, atrasados, abrir),
      cardFinancas(lancamentos, data, abrir),
    );
  }

  telaAberta = { raiz, desenhar };
  await desenhar();

  // O bloco atual e o tempo que falta mudam com o relógio
  let ultimoMinuto = new Date().getMinutes();
  const relogio = setInterval(() => {
    if (!raiz.isConnected) { clearInterval(relogio); return; }
    const minuto = new Date().getMinutes();
    if (minuto === ultimoMinuto || document.hidden) return;
    ultimoMinuto = minuto;
    desenhar();
  }, 5000);

  return raiz;
}

// O card inteiro é um botão. "extra" aparece à direita do título.
function card({ titulo, classe = '', extra, aoTocar }, ...conteudo) {
  return el('button', { class: `cartao card-hoje ${classe}`, onclick: aoTocar },
    el('span', { class: 'card-titulo' }, titulo, extra ? el('strong', {}, extra) : icone(...ICONES.direita)),
    ...conteudo,
  );
}

function cardAgora({ temModelos, atuais, proximo }, abrir) {
  const aoTocar = () => abrir.checklist('cronograma');
  if (!temModelos && atuais.length === 0 && !proximo) {
    return card({ titulo: 'Agora', classe: 'agora', aoTocar },
      el('span', { class: 'card-texto' }, 'Monte seu cronograma para ver aqui o que fazer em cada momento.'));
  }

  const linha = (bloco, rotulo, detalhe, classe = '') => el('span', { class: `bloco cor-${bloco.cor} ${classe}` },
    el('span', { class: 'item-nome' }, el('small', {}, rotulo), bloco.nome, el('small', {}, detalhe)));

  return card({ titulo: 'Agora', classe: 'agora', aoTocar },
    el('span', { class: 'linha-do-tempo' },
      atuais.map(({ bloco, faltam }) => linha(bloco, 'Acontecendo', `Até ${bloco.fim} · faltam ${escreverDuracao(faltam)}`, 'atual')),
      atuais.length === 0 && el('span', { class: 'card-texto' }, proximo ? 'Horário livre.' : 'Nada no cronograma por enquanto.'),
      proximo && linha(proximo.bloco, 'Próximo', `${proximo.amanha ? 'Amanhã às' : 'Às'} ${proximo.bloco.inicio} · em ${escreverDuracao(proximo.em)}`),
    ),
  );
}

// Sonho e Meu dia: mostra o começo do texto ou convida a escrever
function cardTexto({ titulo, classe, texto, destacar = false, abrir }) {
  const escrito = Boolean(texto && texto.trim());
  return card({
    titulo,
    classe: `${classe} ${destacar && !escrito ? 'destacado' : ''}`,
    aoTocar: () => abrir(!escrito),
  },
    escrito
      ? el('span', { class: 'card-trecho' }, texto.trim())
      : el('span', { class: 'card-texto' }, 'Ainda não escrevi.'),
    escrito
      ? el('span', { class: 'card-escrito' }, 'Escrito ✓')
      : el('span', { class: 'card-acao' }, 'Escrever'),
  );
}

// O carnotauro muda com o checklist de hoje; o nível, com os dias cumpridos
function cardChecklist({ feitos, total }, nivel, abrir) {
  const aoTocar = () => abrir.checklist('itens');
  const linhaNivel = nivel && el('span', { class: 'card-nivel' },
    el('span', { class: 'linha-valor' },
      el('span', {}, 'Nível de adaptação', nivel.sequencia > 1 && ` · ${nivel.sequencia} dias seguidos`),
      el('strong', {}, nivel.nivel)),
    el('span', { class: 'barra barra-nivel' }, el('span', { style: `width:${nivel.parte}%` })),
  );
  if (total === 0) {
    return card({ titulo: 'Checklist', classe: 'checklist', aoTocar },
      el('span', { class: 'card-texto' }, 'Nenhum item para hoje.'), linhaNivel);
  }
  const fase = faseDoCarnotauro(feitos, total);
  return card({ titulo: 'Checklist', classe: 'checklist', extra: `${feitos}/${total}`, aoTocar },
    el('img', { class: `carnotauro ${fase.nome.toLowerCase()}`, src: fase.imagem, alt: `Carnotauro ${fase.nome.toLowerCase()}`, width: 480, height: 350 }),
    el('span', { class: 'barra' }, el('span', { style: `width:${feitos / total * 100}%` })),
    el('span', { class: 'card-escrito' }, feitos === total ? `${fase.nome}: tudo feito!` : fase.nome),
    linhaNivel,
  );
}

function cardAnotacoes(anotacoes, atrasados, abrir) {
  const restantes = anotacoes.length - QUANTAS_ANOTACOES;
  return card({ titulo: 'Anotações pendentes', classe: 'anotacoes', extra: String(anotacoes.length), aoTocar: () => abrir.tela('anotacoes') },
    anotacoes.length === 0 && el('span', { class: 'card-texto' }, 'Nada pendente.'),
    anotacoes.slice(0, QUANTAS_ANOTACOES).map(a => el('span', { class: 'card-anotacao' }, a.texto)),
    restantes > 0 && el('span', { class: 'card-texto' }, `e mais ${restantes}`),
    atrasados > 0 && el('span', { class: 'card-alerta' }, atrasados === 1 ? '1 item com data está atrasado' : `${atrasados} itens com data estão atrasados`),
  );
}

function cardFinancas(lancamentos, data, abrir) {
  const gastoHoje = somar(lancamentos.filter(l => l.data === data), 'gasto');
  const { saldo } = resumir(lancamentos);
  return card({ titulo: 'Finanças', classe: 'financas', aoTocar: () => abrir.tela('financas') },
    el('span', { class: 'linha-valor' }, el('span', {}, 'Gastei hoje'), el('strong', {}, formatarReais(gastoHoje))),
    el('span', { class: 'linha-valor' }, el('span', {}, 'Saldo do mês'), el('strong', { class: saldo < 0 ? 'negativo' : '' }, formatarReais(saldo))),
  );
}
