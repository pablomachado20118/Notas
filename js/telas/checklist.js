/*
  checklist.js — a lista de itens do dia.

  Os itens são cadastrados uma vez (em Ajustes). O que você marca fica
  guardado no registro do DIA, então cada dia novo começa zerado e os
  dias antigos ficam no histórico.

  Dois tipos de item:
   • simples  → toca para marcar/desmarcar
   • contador → botões − e + (ex.: beber água 2/3); fica "feito" ao
                atingir a meta (e pode passar dela)
*/
import { el, icone, ICONES, vibrar } from '../ui.js';
import { listarItens, pegarDia, atualizarDia } from '../db.js';
import { hoje } from '../datas.js';

/*
  Quais itens aparecem num determinado dia?
   • os que já existiam naquele dia e não estavam arquivados (nem pausados,
     ou seja, arquivados e restaurados depois);
   • nos dias passados, também qualquer item que tenha sido marcado
     naquele dia (mesmo que hoje esteja arquivado);
   • os itens únicos (que vieram de uma anotação), só no dia deles.
  Usado também pelo calendário do Histórico.
*/
export function itensDoDia(itens, dia, data) {
  const ehPassado = data < hoje();
  return itens.filter(item => {
    if (item.dataUnica) return item.dataUnica === data;
    const pausado = item.pausas?.some(pausa => pausa.de <= data && data < pausa.ate);
    const existia = item.criadoEm <= data && (!item.arquivadoEm || data < item.arquivadoEm) && !pausado;
    const registro = dia.checklist[item.id];
    return existia || (ehPassado && registro && registro.valor > 0);
  });
}

// A meta usada num dia: nos dias passados, a meta que valia naquele dia
export function metaNoDia(item, registro, data) {
  if (data < hoje() && registro && registro.meta) return registro.meta;
  return item.tipo === 'contador' ? item.meta : 1;
}

// Quantos itens de um dia foram feitos. Usado pela tela Hoje e pelo Histórico.
export function progressoDoChecklist(itens, dia, data) {
  const visiveis = itensDoDia(itens, dia, data);
  const feitos = visiveis.filter(item => {
    const registro = dia.checklist[item.id];
    return registro && registro.valor >= metaNoDia(item, registro, data);
  }).length;
  return { feitos, total: visiveis.length, algumMarcado: visiveis.some(item => dia.checklist[item.id]?.valor > 0) };
}

/*
  Opções:
    data     → 'AAAA-MM-DD'
    compacto → true no Histórico (sem o cartão de resumo)
    aoMudar  → função chamada depois de cada mudança (opcional)
*/
export async function criarChecklist({ data, compacto = false, aoMudar }) {
  const [itens, dia] = await Promise.all([listarItens(), pegarDia(data)]);
  const visiveis = itensDoDia(itens, dia, data);

  if (visiveis.length === 0) {
    return el('div', { class: compacto ? 'cartao estado-vazio' : 'estado-vazio' },
      el('p', {}, compacto ? 'Nenhum item neste dia.' : 'Você ainda não cadastrou itens no checklist.'),
      !compacto && el('button', { class: 'botao', onclick: () => { location.hash = '#ajustes'; } }, 'Cadastrar itens'),
    );
  }

  // Valores atuais de cada item (começam em 0 se não houver registro)
  const valores = {};
  for (const item of visiveis) valores[item.id] = dia.checklist[item.id]?.valor || 0;

  // ----- Cartão de resumo ("3 de 5 feitos" + barra) -----
  const textoResumo = el('strong');
  const textoPorcentagem = el('span');
  const preenchimento = el('span');
  const resumo = el('div', { class: 'cartao resumo' },
    el('div', { class: 'resumo-linha' }, textoResumo, textoPorcentagem),
    el('div', { class: 'barra' }, preenchimento),
  );

  function estaFeito(item) {
    return valores[item.id] >= metaNoDia(item, dia.checklist[item.id], data);
  }

  function atualizarResumo() {
    const feitos = visiveis.filter(estaFeito).length;
    const porcentagem = Math.round((feitos / visiveis.length) * 100);
    textoResumo.textContent = `${feitos} de ${visiveis.length} feitos`;
    textoPorcentagem.textContent = feitos === visiveis.length ? 'Tudo feito! 🎉' : `${porcentagem}%`;
    preenchimento.style.width = porcentagem + '%';
  }

  // Grava o novo valor de um item no registro do dia
  async function gravar(item, valor) {
    valores[item.id] = valor;
    const meta = metaNoDia(item, dia.checklist[item.id], data);
    dia.checklist[item.id] = { valor, meta };
    atualizarResumo();
    await atualizarDia(data, registro => { registro.checklist[item.id] = { valor, meta }; });
    if (aoMudar) aoMudar();
  }

  // ----- Um item na tela -----
  function criarLinha(item) {
    const marcador = el('span', { class: 'marcador' }, icone(...ICONES.check));

    if (item.tipo !== 'contador') {
      // Item simples: a linha inteira é um botão
      const linha = el('button', { class: 'item', role: 'checkbox' },
        marcador,
        el('span', { class: 'item-nome' }, item.nome, item.dataUnica && el('small', {}, 'Só neste dia')),
      );
      const atualizar = () => {
        const feito = estaFeito(item);
        linha.classList.toggle('feito', feito);
        linha.setAttribute('aria-checked', String(feito));
      };
      linha.addEventListener('click', () => {
        vibrar();
        gravar(item, valores[item.id] > 0 ? 0 : 1);
        atualizar();
      });
      atualizar();
      return linha;
    }

    // Item com contador
    const meta = metaNoDia(item, dia.checklist[item.id], data);
    const valor = el('span', { class: 'contador-valor', 'aria-live': 'polite' });
    const menos = el('button', { class: 'botao-contador', 'aria-label': `Diminuir ${item.nome}` }, '−');
    const mais = el('button', { class: 'botao-contador', 'aria-label': `Aumentar ${item.nome}` }, '+');
    const linha = el('div', { class: 'item' },
      marcador,
      el('span', { class: 'item-nome' }, item.nome, el('small', {}, `Meta: ${meta} por dia`)),
      el('div', { class: 'contador' }, menos, valor, mais),
    );
    const atualizar = () => {
      valor.textContent = `${valores[item.id]}/${meta}`;
      menos.disabled = valores[item.id] === 0;
      linha.classList.toggle('feito', estaFeito(item));
    };
    menos.addEventListener('click', () => {
      vibrar();
      gravar(item, Math.max(0, valores[item.id] - 1));
      atualizar();
    });
    mais.addEventListener('click', () => {
      vibrar();
      gravar(item, Math.min(999, valores[item.id] + 1));
      atualizar();
    });
    atualizar();
    return linha;
  }

  atualizarResumo();
  return el('div', {},
    !compacto && resumo,
    el('div', { class: 'lista-itens' }, visiveis.map(criarLinha)),
  );
}
