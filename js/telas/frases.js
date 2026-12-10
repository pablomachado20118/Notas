/*
  frases.js (tela) — cadastrar, editar e excluir as suas frases do dia.
  A regra que escolhe a frase de cada dia fica em js/frases.js.
*/
import { el, preencher, abrirJanela, tentar, icone, ICONES, avisar } from '../ui.js';
import { novoId, listarFrases, guardarFrase, apagarFrase, atualizarConfig } from '../db.js';
import { hoje } from '../datas.js';
import { escolherFrase } from '../frases.js';

// A frase de hoje, ou null se não houver nenhuma cadastrada (usada na tela Hoje)
export async function fraseDoDia() {
  const frases = await listarFrases();
  let escolhida = null;
  await atualizarConfig('fraseDoDia', estado => {
    const resultado = escolherFrase(frases, estado, hoje());
    escolhida = resultado.frase;
    return resultado.estado;
  });
  return escolhida;
}

export async function criarFrases() {
  const raiz = el('div');

  async function excluir(frase) {
    if (!await tentar(() => apagarFrase(frase.id))) return;
    avisar('Frase excluída', {
      duracao: 6000,
      desfazer: async () => { if (await tentar(() => guardarFrase(frase))) await desenhar(); },
    });
    await desenhar();
  }

  async function desenhar() {
    const frases = await listarFrases();
    const deHoje = await fraseDoDia();
    preencher(raiz,
      el('p', { class: 'dica dica-topo' }, 'Uma frase aparece por dia na tela Hoje. Nenhuma se repete até todas terem aparecido.'),
      el('button', { class: 'botao largo', onclick: () => abrirFrase(null, desenhar) }, '+ Nova frase'),
      frases.length === 0 && el('div', { class: 'cartao estado-vazio lista-frases' }, 'Nenhuma frase ainda. Escreva algo que você queira ler de manhã.'),
      el('div', { class: 'lista-ajustes lista-frases' }, frases.map(frase => el('div', { class: 'linha-ajuste' },
        el('span', { class: 'item-nome' }, frase.texto,
          frase.autor && el('small', {}, frase.autor),
          frase.id === deHoje?.id && el('small', { class: 'selo-hoje' }, 'Frase de hoje')),
        el('button', { class: 'botao-icone', 'aria-label': `Editar: ${frase.texto}`, onclick: () => abrirFrase(frase, desenhar) }, icone(...ICONES.editar)),
        el('button', { class: 'botao-icone perigo', 'aria-label': `Excluir: ${frase.texto}`, onclick: () => excluir(frase) }, icone(...ICONES.excluir)),
      ))),
    );
  }

  await desenhar();
  return raiz;
}

// Criar (sem frase) ou editar
function abrirFrase(frase, aoSalvar) {
  const campoTexto = el('textarea', { class: 'campo-anotacao', rows: 4, maxLength: 300, 'aria-label': 'Frase', placeholder: 'Escreva a frase', value: frase?.texto || '' });
  const campoAutor = el('input', { type: 'text', maxLength: 60, autocomplete: 'off', placeholder: 'Opcional', value: frase?.autor || '' });
  const erro = el('p', { class: 'erro', role: 'alert' });
  let salvando = false;

  const janela = abrirJanela(el('form', {
    onsubmit: async evento => {
      evento.preventDefault();
      if (salvando) return;
      const texto = campoTexto.value.trim();
      if (!texto) { erro.textContent = 'Escreva a frase.'; return; }
      salvando = true;
      const base = frase || { id: novoId(), criadaEm: new Date().toISOString() };
      const deuCerto = await tentar(() => guardarFrase({ ...base, texto, autor: campoAutor.value.trim() }));
      salvando = false;
      if (!deuCerto) return;
      janela.close();
      avisar(frase ? 'Frase atualizada' : 'Frase salva');
      await aoSalvar();
    },
  },
    el('h2', {}, frase ? 'Editar frase' : 'Nova frase'),
    campoTexto,
    el('label', { class: 'campo' }, el('span', {}, 'Autor'), campoAutor),
    erro,
    el('div', { class: 'dialog-botoes' },
      el('button', { type: 'button', class: 'botao secundario', onclick: () => janela.close() }, 'Cancelar'),
      el('button', { type: 'submit', class: 'botao' }, 'Salvar'),
    ),
  ));
  if (!frase) campoTexto.focus();
}
