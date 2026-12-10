/*
  modelos.js — a tela "Meus modelos": criar, editar, duplicar e excluir os
  modelos de dia e os blocos de horário de cada um.
*/
import { el, preencher, abrirJanela, perguntar, tentar, icone, ICONES, avisar } from '../ui.js';
import { novoId, listarModelos, gravarModelos } from '../db.js';
import { hoje, obterHoraVirada } from '../datas.js';
import {
  CORES, HORA_DE_DORMIR, temHoraDeDormir, emMinutos, emHorario, duracao, passaDaMeiaNoite, ordenarBlocos,
  blocosNoMesmoHorario, definirDias, modelosIniciais, atualizarCopia,
} from '../horarios.js';

const DIAS = [
  { letra: 'D', curto: 'dom', nome: 'domingo' }, { letra: 'S', curto: 'seg', nome: 'segunda-feira' },
  { letra: 'T', curto: 'ter', nome: 'terça-feira' }, { letra: 'Q', curto: 'qua', nome: 'quarta-feira' },
  { letra: 'Q', curto: 'qui', nome: 'quinta-feira' }, { letra: 'S', curto: 'sex', nome: 'sexta-feira' },
  { letra: 'S', curto: 'sáb', nome: 'sábado' },
];
const TEMPO_DESFAZER = 6000;

// Modelos que estão abertos na tela (para continuarem abertos ao redesenhar)
const abertos = new Set();

/*
  Guarda modelos. Se hoje já tem blocos marcados de um deles, a cópia do dia de
  hoje é atualizada na mesma transação (os dias passados nunca mudam).
*/
function salvar(...modelos) {
  return tentar(() => gravarModelos({
    guardar: modelos,
    data: hoje(),
    ajustarDia: dia => modelos.forEach(modelo => atualizarCopia(dia, modelo)),
  }));
}

export async function criarModelosIniciais() {
  const novos = modelosIniciais(novoId);
  abertos.add(novos[0].id);
  return salvar(...novos);
}

export async function criarModelos() {
  const raiz = el('div');

  async function desenhar() {
    const modelos = await listarModelos();
    preencher(raiz,
      modelos.length === 0 && el('div', { class: 'cartao estado-vazio' }, 'Nenhum modelo ainda. Crie o primeiro, por exemplo "Dia de semana".'),
      modelos.map(modelo => cartaoDoModelo(modelo, modelos, desenhar)),
      el('button', { class: 'botao largo', onclick: () => abrirNome(null, modelos, desenhar) }, '+ Novo modelo'),
    );
  }

  await desenhar();
  return raiz;
}

// ================= Um modelo =================
function cartaoDoModelo(modelo, modelos, redesenhar) {
  const virada = obterHoraVirada();
  const blocos = ordenarBlocos(modelo.blocos, virada);

  async function alternarDia(numero) {
    const dias = modelo.dias.includes(numero) ? modelo.dias.filter(d => d !== numero) : [...modelo.dias, numero];
    const anterior = modelos.find(m => m.id !== modelo.id && m.dias.includes(numero));
    if (await salvar(...definirDias(modelos, modelo.id, dias)) && anterior) {
      avisar(`O dia (${DIAS[numero].nome}) saiu de "${anterior.nome}"`);
    }
    await redesenhar();
  }

  async function duplicar() {
    const copia = {
      ...modelo,
      id: novoId(),
      nome: `${modelo.nome} (cópia)`,
      ordem: Math.max(...modelos.map(m => m.ordem)) + 1,
      dias: [], // cada dia da semana tem um modelo só
      blocos: modelo.blocos.map(bloco => ({ ...bloco, id: novoId() })),
    };
    abertos.delete(modelo.id);
    abertos.add(copia.id);
    if (await salvar(copia)) avisar('Modelo duplicado. Escolha os dias dele.');
    await redesenhar();
  }

  async function excluir() {
    const ok = await perguntar({
      titulo: `Excluir "${modelo.nome}"?`,
      texto: (modelo.dias.length > 0 ? `Dias que passam a não ter cronograma: ${modelo.dias.map(d => DIAS[d].curto).join(', ')}. ` : '')
        + 'Os dias em que você já marcou blocos continuam no histórico.',
      opcoes: [{ rotulo: 'Excluir o modelo', valor: true, classe: 'perigo' }],
    });
    if (!ok) return;
    if (await tentar(() => gravarModelos({ apagar: [modelo.id] }))) {
      avisar('Modelo excluído', {
        duracao: TEMPO_DESFAZER,
        desfazer: async () => { if (await salvar(modelo)) await redesenhar(); },
      });
    }
    await redesenhar();
  }

  return el('details', {
    class: 'cartao modelo',
    open: abertos.has(modelo.id),
    ontoggle: evento => { if (evento.target.open) abertos.add(modelo.id); else abertos.delete(modelo.id); },
  },
    el('summary', {}, el('span', { class: 'item-nome' }, modelo.nome, el('small', {},
      `${modelo.dias.length ? modelo.dias.map(d => DIAS[d].curto).join(', ') : 'Nenhum dia da semana'} · ${blocos.length === 1 ? '1 bloco' : `${blocos.length} blocos`}`)),
      icone(...ICONES.baixo)),

    el('p', { class: 'rotulo' }, 'Vale nestes dias'),
    el('div', { class: 'dias-da-semana' }, DIAS.map((dia, numero) => el('button', {
      'aria-label': dia.nome,
      'aria-pressed': String(modelo.dias.includes(numero)),
      onclick: () => alternarDia(numero),
    }, dia.letra))),

    el('p', { class: 'rotulo' }, 'Blocos'),
    el('div', { class: 'linha-do-tempo' }, blocos.map(bloco => el('button', {
      class: `bloco cor-${bloco.cor}`,
      onclick: () => abrirBloco({ modelo, bloco, redesenhar }),
    },
      el('span', { class: 'bloco-horario' }, el('strong', {}, bloco.inicio), bloco.fim),
      el('span', { class: 'item-nome' }, bloco.nome, passaDaMeiaNoite(bloco) && el('small', {}, 'termina no dia seguinte')),
      icone(...ICONES.editar),
    ))),
    el('div', { class: 'dialog-opcoes' },
      el('button', { class: 'botao', onclick: () => abrirBloco({ modelo, redesenhar }) }, '+ Novo bloco'),
      !temHoraDeDormir(modelo) && el('button', {
        class: 'botao secundario',
        onclick: () => abrirBloco({ modelo, sugestao: HORA_DE_DORMIR, redesenhar }),
      }, 'Sugestão: adicionar "Hora de dormir"'),
    ),

    el('div', { class: 'acoes-modelo' },
      el('button', { onclick: () => abrirNome(modelo, modelos, redesenhar) }, icone(...ICONES.editar), 'Renomear'),
      el('button', { onclick: duplicar }, icone(...ICONES.duplicar), 'Duplicar'),
      el('button', { class: 'perigo', onclick: excluir }, icone(...ICONES.excluir), 'Excluir'),
    ),
  );
}

// ================= Criar ou renomear um modelo =================
function abrirNome(modelo, modelos, redesenhar) {
  const campo = el('input', { type: 'text', maxLength: 40, autocomplete: 'off', placeholder: 'Ex.: Dia de prova', value: modelo?.nome || '' });
  const comDormir = el('input', { type: 'checkbox', checked: true });
  const erro = el('p', { class: 'erro', role: 'alert' });
  let salvando = false;

  const janela = abrirJanela(el('form', {
    onsubmit: async evento => {
      evento.preventDefault();
      if (salvando) return;
      const nome = campo.value.trim();
      if (!nome) { erro.textContent = 'Digite um nome.'; return; }
      salvando = true;
      const novo = modelo ? { ...modelo, nome } : {
        id: novoId(),
        nome,
        ordem: Math.max(-1, ...modelos.map(m => m.ordem)) + 1,
        dias: [],
        blocos: comDormir.checked ? [{ id: novoId(), ...HORA_DE_DORMIR }] : [],
      };
      const deuCerto = await salvar(novo);
      salvando = false;
      if (!deuCerto) return;
      if (!modelo) abertos.add(novo.id);
      janela.close();
      await redesenhar();
    },
  },
    el('h2', {}, modelo ? 'Renomear modelo' : 'Novo modelo'),
    el('label', { class: 'campo' }, el('span', {}, 'Nome'), campo),
    !modelo && el('label', { class: 'caixa-marcar' }, comDormir,
      `Já incluir "${HORA_DE_DORMIR.nome}" (${HORA_DE_DORMIR.inicio}–${HORA_DE_DORMIR.fim})`),
    erro,
    el('div', { class: 'dialog-botoes' },
      el('button', { type: 'button', class: 'botao secundario', onclick: () => janela.close() }, 'Cancelar'),
      el('button', { type: 'submit', class: 'botao' }, 'Salvar'),
    ),
  ));
  campo.focus();
}

// ================= Criar, editar, duplicar ou excluir um bloco =================

// Um bloco novo começa quando o último termina, e dura 1 hora
function horarioSugerido(modelo) {
  const ultimo = ordenarBlocos(modelo.blocos, obterHoraVirada()).filter(b => !passaDaMeiaNoite(b)).at(-1);
  const inicio = ultimo ? ultimo.fim : '08:00';
  return { nome: '', inicio, fim: emHorario(emMinutos(inicio) + 60), cor: 'azul' };
}

function abrirBloco({ modelo, bloco, sugestao, redesenhar }) {
  const valores = bloco || sugestao || horarioSugerido(modelo);
  const campoNome = el('input', { type: 'text', maxLength: 60, autocomplete: 'off', placeholder: 'Ex.: Estudar', value: valores.nome });
  const campoInicio = el('input', { type: 'time', value: valores.inicio });
  const campoFim = el('input', { type: 'time', value: valores.fim });
  const cores = Object.entries(CORES).map(([cor, nome]) => ({
    nome, cor,
    botao: el('input', { type: 'radio', name: 'cor', value: cor, checked: cor === valores.cor, 'aria-label': nome }),
  }));
  const aviso = el('p', { class: 'dica' });
  const erro = el('p', { class: 'erro', role: 'alert' });

  const ler = () => ({
    id: bloco?.id || null,
    nome: campoNome.value.trim(),
    inicio: campoInicio.value,
    fim: campoFim.value,
    cor: cores.find(c => c.botao.checked).cor,
  });

  // Mostra a duração e avisa se bate com outro bloco (é permitido, só avisa)
  function atualizar() {
    const b = ler();
    erro.textContent = '';
    if (!b.inicio || !b.fim || b.inicio === b.fim) { aviso.textContent = ''; return; }
    const iguais = blocosNoMesmoHorario(b, modelo.blocos, obterHoraVirada());
    aviso.textContent = [
      passaDaMeiaNoite(b) && 'Termina no dia seguinte.',
      iguais.length > 0 && `Atenção: mesmo horário de ${iguais.map(i => `"${i.nome}" (${i.inicio}–${i.fim})`).join(', ')}.`,
    ].filter(Boolean).join(' ');
  }

  async function guardar(blocos, mensagem, desfazer) {
    if (!await salvar({ ...modelo, blocos })) return;
    janela.close();
    avisar(mensagem, desfazer && { duracao: TEMPO_DESFAZER, desfazer });
    await redesenhar();
  }

  let salvando = false;
  async function enviar(evento) {
    evento.preventDefault();
    const b = ler();
    if (!b.nome) erro.textContent = 'Digite o nome do bloco.';
    else if (!b.inicio || !b.fim) erro.textContent = 'Preencha o início e o fim.';
    else if (b.inicio === b.fim) erro.textContent = 'O início e o fim não podem ser iguais.';
    if (erro.textContent || salvando) return;
    salvando = true;
    if (bloco) await guardar(modelo.blocos.map(x => x.id === bloco.id ? b : x), 'Bloco atualizado');
    else await guardar([...modelo.blocos, { ...b, id: novoId() }], 'Bloco criado');
    salvando = false;
  }

  // Abre um bloco novo já preenchido, começando onde este termina
  function duplicar() {
    const b = { ...bloco, inicio: bloco.fim, fim: emHorario(emMinutos(bloco.fim) + duracao(bloco)) };
    janela.close();
    abrirBloco({ modelo, sugestao: b, redesenhar });
  }

  const excluir = () => guardar(modelo.blocos.filter(b => b.id !== bloco.id), 'Bloco excluído', async () => {
    if (await salvar(modelo)) await redesenhar();
  });

  const janela = abrirJanela(el('form', { noValidate: true, oninput: atualizar, onsubmit: enviar },
    el('h2', {}, bloco ? 'Editar bloco' : 'Novo bloco'),
    el('label', { class: 'campo' }, el('span', {}, 'Nome'), campoNome),
    el('div', { class: 'duas-colunas' },
      el('label', { class: 'campo' }, el('span', {}, 'Início'), campoInicio),
      el('label', { class: 'campo' }, el('span', {}, 'Fim'), campoFim),
    ),
    el('div', { class: 'campo' },
      el('span', {}, 'Cor'),
      el('div', { class: 'escolher-cor' }, cores.map(c => el('label', { class: `cor-${c.cor}`, title: c.nome }, c.botao, el('span', {}, icone(...ICONES.check))))),
    ),
    aviso,
    erro,
    bloco && el('div', { class: 'acoes-modelo' },
      el('button', { type: 'button', onclick: duplicar }, icone(...ICONES.duplicar), 'Duplicar'),
      el('button', { type: 'button', class: 'perigo', onclick: excluir }, icone(...ICONES.excluir), 'Excluir'),
    ),
    el('div', { class: 'dialog-botoes' },
      el('button', { type: 'button', class: 'botao secundario', onclick: () => janela.close() }, 'Cancelar'),
      el('button', { type: 'submit', class: 'botao' }, 'Salvar'),
    ),
  ));
  atualizar();
  if (!bloco && !sugestao) campoNome.focus();
}
