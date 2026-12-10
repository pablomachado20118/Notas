/*
  ajustes.js — cadastrar itens do checklist, escolher a hora em que o dia
  vira e fazer backup (exportar/importar).
*/
import { el, preencher, perguntar, icone, ICONES, avisar } from '../ui.js';
import {
  listarItens, guardarItem, novoId, pegarConfig, guardarConfig,
  contarDiasMarcados, excluirItemMantendoHistorico, excluirItemComHistorico,
} from '../db.js';
import { hoje, definirHoraVirada, obterHoraVirada } from '../datas.js';
import {
  exportarBaixando, exportarCompartilhando, podeCompartilhar, calcularTamanhos, lerArquivoDeBackup, aplicarBackup,
} from '../backup.js';
import { escreverTamanho } from './fundos.js';

// Pergunta a versão ao service worker (o número só fica escrito no sw.js).
// Se ele não responder em 1 segundo, seguimos sem mostrar a versão.
function versaoInstalada() {
  const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
  if (!sw) return Promise.resolve(null);
  return new Promise(resolver => {
    const canal = new MessageChannel(); // um "fio" para receber a resposta
    canal.port1.onmessage = evento => resolver(evento.data);
    sw.postMessage('versao', [canal.port2]);
    setTimeout(() => resolver(null), 1000);
  });
}

// "há 3 dias (07/12/2026)"
function descreverData(iso) {
  const data = new Date(iso);
  const dias = Math.floor((Date.now() - data.getTime()) / 86400000);
  const quando = dias <= 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`;
  return `${quando} (${data.toLocaleDateString('pt-BR')})`;
}

// Uma linha da confirmação de importar. O que não veio no backup é mantido.
const linhaDoResumo = (quantos, nome, assunto) =>
  quantos === undefined ? `• Sem ${assunto}: o que está no aparelho continua\n` : `• ${quantos} ${nome}\n`;

/*
  Se houver imagens de fundo, pergunta se elas entram no backup. Devolve as
  opções para exportar, ou null se você cancelar.
*/
async function perguntarSobreImagens() {
  const { quantas, sem, com } = await calcularTamanhos();
  if (quantas === 0) return { comImagens: false };
  const resposta = await perguntar({
    titulo: 'Incluir as imagens de fundo?',
    texto: 'Seus textos, checklist, finanças e todo o resto entram nas duas opções.',
    opcoes: [
      { rotulo: `Com as imagens (${escreverTamanho(com)})`, valor: 'com' },
      { rotulo: `Sem as imagens (${escreverTamanho(sem)})`, valor: 'sem', classe: 'secundario' },
    ],
  });
  return resposta && { comImagens: resposta === 'com' };
}

export async function criarAjustes() {
  const raiz = el('div');

  // ================= Itens do checklist =================
  const secaoItens = el('section', { class: 'secao-ajustes' });
  let arquivadosAbertos = false; // lembra se a lista de arquivados estava aberta

  async function desenharItens() {
    const todos = await listarItens();
    // Itens únicos de um dia (dataUnica) ficam na tela de Anotações, não aqui
    const ativos = todos.filter(item => !item.arquivadoEm && !item.dataUnica);
    const arquivados = todos.filter(item => item.arquivadoEm && !item.excluidoEm);

    // Troca a posição de um item com o vizinho (para cima = -1, para baixo = +1)
    async function mover(indice, direcao) {
      const novaOrdem = [...ativos];
      [novaOrdem[indice], novaOrdem[indice + direcao]] = [novaOrdem[indice + direcao], novaOrdem[indice]];
      await Promise.all(novaOrdem.map((item, posicao) => guardarItem({ ...item, ordem: posicao })));
      await desenharItens();
    }

    async function arquivar(item) {
      const ok = confirm(`Arquivar "${item.nome}"?\n\nEle sai do checklist a partir de hoje, mas tudo o que você já marcou continua no histórico. Dá para restaurar depois.`);
      if (!ok) return;
      await guardarItem({ ...item, arquivadoEm: hoje() });
      avisar('Item arquivado');
      await desenharItens();
    }

    async function restaurar(item) {
      const maiorOrdem = Math.max(-1, ...todos.map(i => i.ordem));
      // Guarda o período em que ficou arquivado. Sem isso, o app acharia que você
      // deixou de fazer o item em todos esses dias, e o nível cairia.
      const pausas = [...(item.pausas || []), { de: item.arquivadoEm, ate: hoje() }];
      await guardarItem({ ...item, arquivadoEm: null, pausas, ordem: maiorOrdem + 1 });
      avisar('Item restaurado');
      await desenharItens();
    }

    const descricao = item => item.tipo === 'contador' ? `Contador · meta ${item.meta}` : 'Marcar como feito';

    const linhasAtivas = ativos.map((item, indice) => el('div', { class: 'linha-ajuste' },
      el('span', { class: 'item-nome' }, item.nome, el('small', {}, descricao(item))),
      el('button', { class: 'botao-icone', 'aria-label': 'Mover para cima', disabled: indice === 0, onclick: () => mover(indice, -1) }, icone(...ICONES.cima)),
      el('button', { class: 'botao-icone', 'aria-label': 'Mover para baixo', disabled: indice === ativos.length - 1, onclick: () => mover(indice, 1) }, icone(...ICONES.baixo)),
      el('button', { class: 'botao-icone', 'aria-label': 'Editar', onclick: () => abrirJanelaItem(item, todos, desenharItens) }, icone(...ICONES.editar)),
      el('button', { class: 'botao-icone', 'aria-label': 'Arquivar', onclick: () => arquivar(item) }, icone(...ICONES.arquivar)),
    ));

    preencher(secaoItens,
      el('h2', {}, 'Itens do checklist'),
      ativos.length === 0 && el('p', { class: 'dica' }, 'Nenhum item ainda. Toque em "Novo item" para começar — por exemplo "Meditar" ou "Beber água" (com contador 0/3).'),
      el('div', { class: 'lista-ajustes' }, linhasAtivas),
      el('button', { class: 'botao largo', onclick: () => abrirJanelaItem(null, todos, desenharItens) }, '+ Novo item'),
      arquivados.length > 0 && el('details', {
        class: 'arquivados',
        open: arquivadosAbertos,
        ontoggle: evento => { arquivadosAbertos = evento.target.open; },
      },
        el('summary', {}, `Itens arquivados (${arquivados.length})`),
        el('div', { class: 'lista-ajustes' }, arquivados.map(item => el('div', { class: 'linha-ajuste' },
          el('span', { class: 'item-nome' }, item.nome, el('small', {}, descricao(item))),
          el('button', { class: 'botao-icone', 'aria-label': 'Restaurar', onclick: () => restaurar(item) }, icone(...ICONES.restaurar)),
          el('button', { class: 'botao-icone perigo', 'aria-label': `Excluir ${item.nome}`, onclick: () => abrirJanelaExcluir(item, desenharItens) }, icone(...ICONES.excluir)),
        ))),
      ),
    );
  }

  // ================= Personalizar =================
  const atalho = (tela, nome, detalhe) => el('button', { class: 'linha-ajuste atalho', onclick: () => { location.hash = '#' + tela; } },
    el('span', { class: 'item-nome' }, nome, el('small', {}, detalhe)), icone(...ICONES.direita));
  const secaoPersonalizar = el('section', { class: 'secao-ajustes' },
    el('h2', {}, 'Personalizar'),
    el('div', { class: 'lista-ajustes' },
      atalho('frases', 'Frases do dia', 'Uma por dia na tela Hoje'),
      atalho('fundos', 'Imagens de fundo', 'Uma foto sua em cada tela'),
    ),
  );

  // ================= Hora em que o dia vira =================
  const seletorHora = el('select', {
    onchange: async () => {
      const hora = Number(seletorHora.value);
      definirHoraVirada(hora);
      await guardarConfig('horaVirada', hora);
      avisar(hora === 0 ? 'O dia agora vira à meia-noite' : `O dia agora vira às ${hora}h`);
    },
  }, [0, 1, 2, 3, 4, 5, 6].map(hora =>
    el('option', { value: String(hora), selected: hora === obterHoraVirada() }, hora === 0 ? 'Meia-noite' : `${hora}h da manhã`),
  ));

  const secaoDia = el('section', { class: 'secao-ajustes' },
    el('h2', {}, 'Quando o dia vira'),
    el('div', { class: 'cartao' },
      el('label', { class: 'campo' }, el('span', {}, 'Um novo dia começa às'), seletorHora),
      el('p', { class: 'dica' }, 'Se você escreve depois da meia-noite, o texto ainda conta para o dia anterior até essa hora.'),
    ),
  );

  // ================= Backup =================
  const infoBackup = el('p', { class: 'info-backup' });
  const infoArmazenamento = el('p', { class: 'dica' });

  async function atualizarInfoBackup() {
    const ultimo = await pegarConfig('ultimoBackup', null);
    infoBackup.textContent = ultimo
      ? `Último backup: ${descreverData(ultimo)}`
      : 'Você ainda não fez nenhum backup.';
  }

  async function atualizarInfoArmazenamento() {
    if (!navigator.storage || !navigator.storage.persisted) return;
    const protegido = await navigator.storage.persisted();
    infoArmazenamento.textContent = protegido
      ? '🔒 Armazenamento protegido: o Android não apaga seus dados sozinho.'
      : 'Armazenamento ainda não protegido. Instalar o app na tela inicial costuma resolver. Faça backups!';
  }

  async function baixar() {
    try {
      const opcoes = await perguntarSobreImagens();
      if (!opcoes) return;
      const nome = await exportarBaixando(opcoes);
      avisar(`Backup salvo: ${nome}`);
      await atualizarInfoBackup();
    } catch (erro) {
      console.error(erro);
      avisar('Não foi possível exportar.');
    }
  }

  async function compartilhar() {
    try {
      const opcoes = await perguntarSobreImagens();
      if (!opcoes) return;
      await exportarCompartilhando(opcoes);
      avisar('Backup enviado');
      await atualizarInfoBackup();
    } catch (erro) {
      // AbortError = você fechou o menu de compartilhar sem escolher; não é erro
      if (erro.name !== 'AbortError') {
        console.error(erro);
        avisar('Não foi possível compartilhar.');
      }
    }
  }

  // Campo de arquivo escondido: o botão "Importar" abre a escolha de arquivo
  const escolherArquivo = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  escolherArquivo.addEventListener('change', async () => {
    const arquivo = escolherArquivo.files[0];
    escolherArquivo.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    try {
      const { dados, resumo } = await lerArquivoDeBackup(arquivo);
      const quando = resumo.exportadoEm ? new Date(resumo.exportadoEm).toLocaleString('pt-BR') : 'data desconhecida';
      const ok = confirm(
        `Importar este backup?\n\n` +
        `• Feito em: ${quando}\n• ${resumo.dias} dia(s) registrados\n• ${resumo.itens} item(ns) de checklist\n` +
        linhaDoResumo(resumo.anotacoes, 'anotação(ões) pendente(s)', 'anotações') +
        linhaDoResumo(resumo.lancamentos, 'lançamento(s) de finanças', 'finanças') +
        linhaDoResumo(resumo.modelos, 'modelo(s) de cronograma', 'modelos de cronograma') +
        linhaDoResumo(resumo.frases, 'frase(s)', 'frases') +
        linhaDoResumo(resumo.fundos, 'imagem(ns) de fundo', 'imagens de fundo') + '\n' +
        `ATENÇÃO: isso SUBSTITUI os dados atuais deste aparelho. ` +
        `Se estiver em dúvida, cancele e exporte um backup antes.`,
      );
      if (!ok) return;
      await aplicarBackup(dados);
      avisar('Backup importado! Recarregando…');
      setTimeout(() => location.reload(), 1200); // recarrega para usar os dados novos
    } catch (erro) {
      console.error(erro);
      alert(`Não foi possível importar.\n\n${erro.message}`);
    }
  });

  const secaoBackup = el('section', { class: 'secao-ajustes' },
    el('h2', {}, 'Backup'),
    el('div', { class: 'cartao' },
      infoBackup,
      el('div', { class: 'botoes-linha' },
        el('button', { class: 'botao', onclick: baixar }, 'Exportar'),
        el('button', { class: 'botao secundario', onclick: () => escolherArquivo.click() }, 'Importar'),
      ),
      podeCompartilhar() && el('button', { class: 'botao secundario largo', style: 'margin-top:10px', onclick: compartilhar }, 'Enviar backup para… (Drive, e-mail)'),
      escolherArquivo,
      infoArmazenamento,
    ),
  );

  const textoSobre = el('p', { class: 'dica' });
  async function atualizarSobre() {
    const versao = await versaoInstalada().catch(() => null);
    textoSobre.textContent = `Meu Diário${versao ? ` · versão ${versao}` : ''}. ` +
      'Seus dados ficam só neste aparelho, nunca vão para a internet.';
  }
  const secaoSobre = el('section', { class: 'secao-ajustes' }, el('h2', {}, 'Sobre'), textoSobre);

  await Promise.all([desenharItens(), atualizarInfoBackup(), atualizarInfoArmazenamento(), atualizarSobre()]);
  raiz.append(secaoItens, secaoPersonalizar, secaoDia, secaoBackup, secaoSobre);
  return raiz;
}

// ================= Janela para excluir um item arquivado =================
// O confirm() do navegador só tem dois botões (OK e Cancelar). Como aqui são
// três escolhas, montamos a nossa própria janela com <dialog>.
async function abrirJanelaExcluir(item, aoExcluir) {
  const dias = await contarDiasMarcados(item.id);
  const textoDias = dias === 1 ? '1 dia' : `${dias} dias`;

  const janela = el('dialog');

  async function excluir(operacao, mensagem) {
    janela.close();
    try {
      await operacao();
      avisar(mensagem);
    } catch (erro) {
      console.error(erro);
      avisar('Não foi possível excluir. Nada foi alterado.');
    }
    await aoExcluir();
  }

  const manter = () => excluir(
    () => excluirItemMantendoHistorico(item, hoje()),
    'Item excluído. O histórico foi mantido.',
  );

  const apagar = () => {
    // Segunda confirmação: esta opção não tem volta
    const ok = confirm(`Apagar "${item.nome}" e as marcações dele em todos os dias?\n\nDias marcados: ${dias}\n\nIsso não pode ser desfeito.`);
    if (!ok) return;
    excluir(() => excluirItemComHistorico(item.id), 'Item e histórico apagados.');
  };

  janela.append(
    el('h2', {}, `Excluir "${item.nome}"?`),
    el('p', {}, dias === 0 ? 'Você nunca marcou este item.' : `Você marcou este item em ${textoDias}.`),
    el('p', { class: 'dica' }, 'O que fazer com o histórico dele? Nas duas opções, o item não poderá mais ser restaurado.'),
    el('div', { class: 'dialog-opcoes' },
      el('button', { class: 'botao', onclick: manter }, 'Excluir e manter o histórico'),
      el('button', { class: 'botao perigo', onclick: apagar }, 'Excluir e apagar o histórico'),
      el('button', { class: 'botao secundario', autofocus: true, onclick: () => janela.close() }, 'Cancelar'),
    ),
  );
  janela.addEventListener('close', () => janela.remove());
  document.body.append(janela);
  janela.showModal();
}

// ================= Janela para criar/editar um item =================
function abrirJanelaItem(item, todos, aoSalvar) {
  const ehNovo = !item;

  const nome = el('input', { type: 'text', value: item?.nome || '', placeholder: 'Ex.: Beber água', maxLength: 60, required: true, autocomplete: 'off' });
  const tipoSimples = el('input', { type: 'radio', name: 'tipo', value: 'simples', checked: !item || item.tipo !== 'contador' });
  const tipoContador = el('input', { type: 'radio', name: 'tipo', value: 'contador', checked: item?.tipo === 'contador' });
  const meta = el('input', { type: 'number', min: '1', max: '99', value: String(item?.tipo === 'contador' ? item.meta : 3), inputMode: 'numeric' });
  const campoMeta = el('label', { class: 'campo' }, el('span', {}, 'Quantas vezes por dia?'), meta);

  const mostrarOuEsconderMeta = () => { campoMeta.hidden = !tipoContador.checked; };
  tipoSimples.addEventListener('change', mostrarOuEsconderMeta);
  tipoContador.addEventListener('change', mostrarOuEsconderMeta);
  mostrarOuEsconderMeta();

  const janela = el('dialog');
  const formulario = el('form', {
    onsubmit: async evento => {
      evento.preventDefault();
      const texto = nome.value.trim();
      if (!texto) { nome.focus(); return; }
      const ehContador = tipoContador.checked;
      const valorMeta = Math.min(99, Math.max(1, parseInt(meta.value, 10) || 1));

      if (ehNovo) {
        const maiorOrdem = Math.max(-1, ...todos.map(i => i.ordem));
        await guardarItem({
          id: novoId(),
          nome: texto,
          tipo: ehContador ? 'contador' : 'simples',
          meta: ehContador ? valorMeta : 1,
          ordem: maiorOrdem + 1,
          criadoEm: hoje(),
          arquivadoEm: null,
        });
        avisar('Item criado');
      } else {
        await guardarItem({ ...item, nome: texto, tipo: ehContador ? 'contador' : 'simples', meta: ehContador ? valorMeta : 1 });
        avisar('Item atualizado');
      }
      janela.close();
      await aoSalvar();
    },
  },
    el('h2', {}, ehNovo ? 'Novo item' : 'Editar item'),
    el('label', { class: 'campo' }, el('span', {}, 'Nome'), nome),
    el('div', { class: 'campo' },
      el('span', {}, 'Tipo'),
      el('div', { class: 'opcoes-tipo' },
        el('label', {}, tipoSimples, 'Marcar'),
        el('label', {}, tipoContador, 'Contador'),
      ),
    ),
    campoMeta,
    el('div', { class: 'dialog-botoes' },
      el('button', { type: 'button', class: 'botao secundario', onclick: () => janela.close() }, 'Cancelar'),
      el('button', { type: 'submit', class: 'botao' }, 'Salvar'),
    ),
  );

  janela.append(formulario);
  janela.addEventListener('close', () => janela.remove());
  document.body.append(janela);
  janela.showModal();
  if (ehNovo) nome.focus();
}
