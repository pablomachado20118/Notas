/*
  historico.js — calendário do mês + o dia escolhido logo abaixo.

  Bolinhas embaixo de cada dia mostram o que foi registrado:
   roxa    = escreveu o sonho
   verde   = checklist completo (só o contorno = feito em parte)
   laranja = escreveu o "Meu dia"

  Tocando num dia, aparecem o sonho, o checklist e o texto daquele dia,
  e você pode ler ou editar.
*/
import { el, preencher, icone, ICONES } from '../ui.js';
import { listarItens, listarDias, diaVazio } from '../db.js';
import {
  hoje, paraChave, deChave, formatarLonga, nomeDoMes, diasNoMes, diaDaSemanaDoPrimeiro,
} from '../datas.js';
import { criarEditorTexto, salvarPendentes } from './texto.js';
import { criarChecklist, itensDoDia, metaNoDia } from './checklist.js';
import { criarCronogramaDoDia } from './cronograma.js';

// Lembra o mês e o dia escolhidos enquanto o app está aberto
let estado = null;

function irParaHoje() {
  const dataHoje = deChave(hoje());
  estado = { ano: dataHoje.getFullYear(), mes: dataHoje.getMonth(), selecionado: hoje() };
}

// Calcula quais bolinhas um dia deve ter
function pontosDoDia(dia, itens, data) {
  const pontos = [];
  if (dia.sonho && dia.sonho.trim()) pontos.push('sonho');

  const visiveis = itensDoDia(itens, dia, data);
  const feitos = visiveis.filter(item => {
    const registro = dia.checklist[item.id];
    return registro && registro.valor >= metaNoDia(item, registro, data);
  }).length;
  const algumMarcado = visiveis.some(item => dia.checklist[item.id]?.valor > 0);
  if (visiveis.length > 0 && feitos === visiveis.length) pontos.push('checklist');
  else if (algumMarcado) pontos.push('checklist parcial');

  if (dia.meuDia && dia.meuDia.trim()) pontos.push('meudia');
  return pontos;
}

export async function criarHistorico() {
  if (!estado) irParaHoje();

  const calendario = el('div', { class: 'cartao calendario' });
  const detalhe = el('div', { class: 'dia-detalhe' });

  // ----- Calendário -----
  async function desenharCalendario() {
    const { ano, mes } = estado;
    const chaveHoje = hoje();
    const primeiro = paraChave(new Date(ano, mes, 1));
    const ultimo = paraChave(new Date(ano, mes, diasNoMes(ano, mes)));

    const [itens, dias] = await Promise.all([listarItens(), listarDias(primeiro, ultimo)]);
    const diasPorData = Object.fromEntries(dias.map(d => [d.data, d]));

    const ehMesAtual = chaveHoje.slice(0, 7) <= primeiro.slice(0, 7);

    const grade = el('div', { class: 'cal-grade' });
    // Espaços vazios antes do dia 1 (para o dia 1 cair no dia da semana certo)
    for (let i = 0; i < diaDaSemanaDoPrimeiro(ano, mes); i++) grade.append(el('span'));

    for (let numero = 1; numero <= diasNoMes(ano, mes); numero++) {
      const chave = paraChave(new Date(ano, mes, numero));
      const dia = diasPorData[chave] || diaVazio(chave);
      const classes = ['cal-dia'];
      if (chave === chaveHoje) classes.push('hoje');
      if (chave === estado.selecionado) classes.push('selecionado');

      grade.append(el('button', {
        class: classes.join(' '),
        disabled: chave > chaveHoje, // não dá para abrir dias futuros
        'aria-label': formatarLonga(chave),
        onclick: () => selecionar(chave),
      },
        el('span', {}, numero),
        el('span', { class: 'pontos' }, pontosDoDia(dia, itens, chave).map(p => el('span', { class: 'ponto ' + p }))),
      ));
    }

    calendario.replaceChildren(
      el('div', { class: 'cal-topo' },
        el('button', { class: 'botao-icone', 'aria-label': 'Mês anterior', onclick: () => mudarMes(-1) }, icone(...ICONES.esquerda)),
        el('h2', {}, nomeDoMes(ano, mes)),
        el('button', { class: 'botao-icone', 'aria-label': 'Próximo mês', disabled: ehMesAtual, onclick: () => mudarMes(1) }, icone(...ICONES.direita)),
      ),
      el('div', { class: 'cal-semana' }, ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map(letra => el('span', {}, letra))),
      grade,
      el('div', { class: 'legenda' },
        el('span', {}, el('span', { class: 'ponto sonho' }), 'Sonho'),
        el('span', {}, el('span', { class: 'ponto checklist' }), 'Checklist'),
        el('span', {}, el('span', { class: 'ponto meudia' }), 'Meu dia'),
      ),
    );
  }

  // ----- Detalhe do dia escolhido -----
  async function desenharDetalhe() {
    const data = estado.selecionado;
    const ehHoje = data === hoje();
    const aoMudar = () => desenharCalendario(); // atualiza as bolinhas

    const [sonho, checklist, cronograma, meuDia] = await Promise.all([
      criarEditorTexto({ data, campo: 'sonho', placeholder: 'Nenhum sonho registrado.', aoSalvar: aoMudar }),
      criarChecklist({ data, compacto: true, aoMudar }),
      criarCronogramaDoDia({ data }), // null se o dia não tem cronograma
      criarEditorTexto({ data, campo: 'meuDia', placeholder: 'Nada escrito sobre este dia.', aoSalvar: aoMudar }),
    ]);

    preencher(detalhe,
      el('h2', {}, formatarLonga(data)),
      el('p', { class: 'dica' }, ehHoje ? 'Hoje' : 'Você pode ler e editar este dia.'),
      !ehHoje && el('p', {}, el('button', { class: 'botao secundario', onclick: voltarParaHoje }, 'Voltar para hoje')),
      el('section', { class: 'secao-dia sonho' }, el('h3', {}, 'Sonho'), sonho),
      el('section', { class: 'secao-dia checklist' }, el('h3', {}, 'Checklist'), checklist),
      cronograma && el('section', { class: 'secao-dia cronograma' }, el('h3', {}, 'Cronograma'), cronograma),
      el('section', { class: 'secao-dia meudia' }, el('h3', {}, 'Meu dia'), meuDia),
    );
  }

  async function selecionar(chave) {
    await salvarPendentes(); // não perder o que estava sendo digitado
    estado.selecionado = chave;
    await Promise.all([desenharCalendario(), desenharDetalhe()]);
  }

  async function mudarMes(quantidade) {
    const data = new Date(estado.ano, estado.mes + quantidade, 1);
    estado.ano = data.getFullYear();
    estado.mes = data.getMonth();
    await desenharCalendario();
  }

  async function voltarParaHoje() {
    await salvarPendentes();
    irParaHoje();
    await Promise.all([desenharCalendario(), desenharDetalhe()]);
  }

  await Promise.all([desenharCalendario(), desenharDetalhe()]);
  return el('div', {}, calendario, detalhe);
}

// Usado pelo app ao virar o dia com o app aberto
export function reiniciarHistorico() {
  estado = null;
}
