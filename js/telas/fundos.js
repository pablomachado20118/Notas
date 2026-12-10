/*
  fundos.js — a tela "Fundos": escolher, trocar e remover a imagem de fundo
  de cada tela. O preparo da foto fica no fundo.js.
*/
import { el, preencher, tentar, icone, ICONES, avisar } from '../ui.js';
import { listarFundos, guardarFundo, apagarFundo } from '../db.js';
import { TELAS_COM_FUNDO, prepararFoto, aplicarFundo } from '../fundo.js';

export function escreverTamanho(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export async function criarFundos() {
  const raiz = el('div');
  let telaEscolhida = null; // para qual tela é a foto que está sendo escolhida
  let enderecos = [];       // miniaturas na memória, para liberar depois

  // Um campo de arquivo escondido serve para todas as linhas
  const escolherFoto = el('input', { type: 'file', accept: 'image/*', hidden: true });
  escolherFoto.addEventListener('change', async () => {
    const arquivo = escolherFoto.files[0];
    const tela = telaEscolhida;
    escolherFoto.value = '';
    if (!arquivo) return;
    avisar('Preparando a imagem…', { duracao: 20000 });
    let pronta;
    try {
      pronta = await prepararFoto(arquivo);
    } catch (erro) {
      console.error(erro);
      avisar(erro.message, { duracao: 5000 });
      return;
    }
    if (await tentar(() => guardarFundo({ tela, ...pronta, atualizadoEm: new Date().toISOString() }))) {
      avisar(`Imagem salva (${escreverTamanho(pronta.imagem.size)})`);
      await mudou();
    }
  });

  const mudou = () => Promise.all([desenhar(), aplicarFundo('ajustes')]);

  async function remover(fundo) {
    if (!await tentar(() => apagarFundo(fundo.tela))) return;
    avisar('Imagem removida', {
      duracao: 6000,
      desfazer: async () => { if (await tentar(() => guardarFundo(fundo))) await mudou(); },
    });
    await mudou();
  }

  async function desenhar() {
    const fundos = Object.fromEntries((await listarFundos()).map(f => [f.tela, f]));
    const antigos = enderecos;
    enderecos = [];

    const linhas = Object.entries(TELAS_COM_FUNDO).map(([tela, nome]) => {
      const fundo = fundos[tela];
      let miniatura = el('span', { class: 'miniatura' });
      if (fundo) {
        const endereco = URL.createObjectURL(fundo.imagem);
        enderecos.push(endereco);
        miniatura = el('img', { class: 'miniatura', src: endereco, alt: '' });
      }
      const situacao = fundo ? escreverTamanho(fundo.imagem.size)
        : tela === 'todas' ? 'Vale para as telas sem imagem própria'
        : fundos.todas ? 'Usando a de todas as telas' : 'Sem imagem';
      return el('div', { class: 'linha-ajuste linha-fundo' },
        miniatura,
        el('span', { class: 'item-nome' }, nome, el('small', {}, situacao)),
        fundo && el('button', { class: 'botao-icone perigo', 'aria-label': `Remover imagem: ${nome}`, onclick: () => remover(fundo) }, icone(...ICONES.excluir)),
        el('button', {
          class: 'botao secundario', 'aria-label': `${fundo ? 'Trocar' : 'Escolher'} imagem: ${nome}`,
          onclick: () => { telaEscolhida = tela; escolherFoto.click(); },
        }, fundo ? 'Trocar' : 'Escolher'),
      );
    });

    preencher(raiz,
      el('p', { class: 'dica dica-topo' }, 'O app recorta o centro da foto, comprime e escurece para o texto continuar legível. As imagens ficam só neste aparelho.'),
      el('div', { class: 'lista-ajustes' }, linhas),
      escolherFoto,
    );
    antigos.forEach(endereco => URL.revokeObjectURL(endereco));
  }

  await desenhar();
  return raiz;
}
