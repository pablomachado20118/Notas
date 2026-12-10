/*
  app.js — o ponto de partida do app.

  O que ele faz:
   1. Carrega os ajustes salvos (ex.: a hora em que o dia vira)
   2. Registra o service worker (para funcionar offline)
   3. Mostra a tela certa e troca de tela quando você toca nas abas
   4. Percebe quando o dia virou com o app aberto
   5. Esconde as abas quando o teclado está aberto

  O endereço guarda a tela atual depois do "#": ...index.html#checklist.
  Assim o botão "voltar" do Android funciona ao sair dos Ajustes.
*/
import { hoje, ehNoite, formatarLonga, definirHoraVirada } from './datas.js';
import { pegarConfig } from './db.js';
import { el } from './ui.js';
import { criarHoje, atualizarHoje } from './telas/hoje.js';
import { criarEditorTexto, salvarPendentes } from './telas/texto.js';
import { criarChecklist } from './telas/checklist.js';
import { criarCronograma, reiniciarCronograma } from './telas/cronograma.js';
import { criarModelos } from './telas/modelos.js';
import { criarHistorico, reiniciarHistorico } from './telas/historico.js';
import { criarAjustes } from './telas/ajustes.js';
import { criarFinancas, reiniciarFinancas } from './telas/financas.js';
import { criarFundos } from './telas/fundos.js';
import { criarFrases } from './telas/frases.js';
import { aplicarFundo } from './fundo.js';
import { criarAnotacoes, abrirJanelaAnotacao, contarPendencias } from './telas/anotacoes.js';

// ---------- As telas do app ----------
const TELA_INICIAL = 'hoje';

const TELAS = {
  hoje: {
    titulo: 'Hoje',
    criar: () => criarHoje(ABRIR),
  },
  diario: {
    titulo: 'Diário',
    criar: () => criarDiario(),
    aoMostrar: () => posicionarDiario(),
  },
  checklist: {
    titulo: 'Checklist',
    criar: () => criarAreaChecklist(),
    aoMostrar: () => irParaBlocoAtual(),
  },
  modelos: {
    titulo: 'Modelos',
    subtitulo: 'Dias típicos do seu cronograma',
    pai: 'checklist', // a aba que fica acesa na barra de baixo
    criar: () => criarModelos(),
  },
  financas: {
    titulo: 'Finanças',
    subtitulo: 'Seu dinheiro, mês a mês',
    criar: () => criarFinancas(),
  },
  historico: {
    titulo: 'Histórico',
    subtitulo: 'Toque num dia para ver',
    criar: () => criarHistorico(),
  },
  anotacoes: {
    titulo: 'Anotações',
    subtitulo: 'Ideias e tarefas para depois',
    criar: () => criarAnotacoes(),
  },
  ajustes: {
    titulo: 'Ajustes',
    subtitulo: 'Itens, backup e preferências',
    criar: () => criarAjustes(),
  },
  // "pai" é a tela de onde estas são abertas; elas usam a imagem de fundo dela
  frases: { titulo: 'Frases', subtitulo: 'Para ler na tela Hoje', pai: 'ajustes', criar: () => criarFrases() },
  fundos: { titulo: 'Fundos', subtitulo: 'Uma foto por tela', pai: 'ajustes', criar: () => criarFundos() },
};

// Para onde os cards da tela Hoje levam. Mudar o "#" cria histórico, então o
// "voltar" do Android traz de volta para Hoje.
const ABRIR = {
  tela: nome => { location.hash = '#' + nome; },
  checklist: parte => { parteChecklist = parte; location.hash = '#checklist'; },
  diario: (secao, escrever) => { alvoDiario = { secao, escrever }; location.hash = '#diario'; },
};

// Quando o Diário é aberto por um card: qual parte mostrar ('sonho' ou
// 'meudia') e se já é para colocar o cursor na caixa
let alvoDiario = null;

function posicionarDiario() {
  // Sem card: à noite, se o sonho for comprido, já desce até o "Meu dia"
  const { secao, escrever } = alvoDiario || { secao: ehNoite() ? 'meudia' : 'sonho', escrever: false };
  alvoDiario = null;
  const elemento = conteudo.querySelector(`.secao-dia.${secao}`);
  elemento.scrollIntoView({ block: 'nearest' });
  if (escrever) elemento.querySelector('textarea').focus();
}

// Tela Diário: o sonho em cima e o resumo do dia embaixo
async function criarDiario() {
  const data = hoje();
  const [sonho, meuDia] = await Promise.all([
    criarEditorTexto({ data, campo: 'sonho', placeholder: 'O que você sonhou esta noite? Escreva enquanto ainda se lembra…' }),
    criarEditorTexto({ data, campo: 'meuDia', placeholder: 'Como foi o seu dia? O que aconteceu, como você se sentiu…' }),
  ]);
  return el('div', { class: 'diario' },
    el('section', { class: 'secao-dia sonho' }, el('h3', {}, 'Sonho'), sonho),
    el('section', { class: 'secao-dia meudia' }, el('h3', {}, 'Meu dia'), meuDia),
  );
}

// Tela Checklist: duas partes, escolhidas pelos botões do topo
const PARTES_CHECKLIST = {
  itens: { nome: 'Itens', criar: () => criarChecklist({ data: hoje() }) },
  cronograma: { nome: 'Cronograma', criar: () => criarCronograma() },
};
let parteChecklist = 'itens'; // lembra a última enquanto o app está aberto

async function criarAreaChecklist() {
  const corpo = el('div');
  const botoes = Object.entries(PARTES_CHECKLIST).map(([parte, { nome }]) =>
    el('button', { onclick: () => mostrarParte(parte), 'data-parte': parte }, nome));

  async function mostrarParte(parte) {
    parteChecklist = parte;
    for (const botao of botoes) botao.setAttribute('aria-pressed', String(botao.dataset.parte === parte));
    const elemento = await PARTES_CHECKLIST[parte].criar();
    if (parte !== parteChecklist) return; // tocou na outra enquanto esta carregava
    corpo.replaceChildren(elemento);
    if (corpo.isConnected) irParaBlocoAtual();
  }

  await mostrarParte(parteChecklist);
  return el('div', {}, el('div', { class: 'partes' }, botoes), corpo);
}

// Rola a tela até o bloco que está acontecendo agora (ou a linha "Agora livre")
function irParaBlocoAtual() {
  conteudo.querySelector('.bloco.atual, .agora-livre')?.scrollIntoView({ block: 'center' });
}

const conteudo = document.getElementById('conteudo');
const titulo = document.getElementById('titulo-tela');
const subtitulo = document.getElementById('subtitulo-tela');

let telaAtual = null;
let diaMostrado = null;   // o "hoje" de quando a tela foi desenhada
let contadorDesenhos = 0; // evita misturar telas se você tocar rápido em várias abas

async function mostrarTela(nome) {
  if (!TELAS[nome]) nome = TELA_INICIAL;
  const tela = TELAS[nome];
  const numero = ++contadorDesenhos;

  await salvarPendentes(); // salva o texto que estava sendo digitado

  diaMostrado = hoje();
  document.body.dataset.tela = nome; // muda a cor de destaque (ver estilo.css)
  titulo.textContent = tela.titulo;
  // "quarta, 9 de dezembro": sem o "-feira", a data cabe numa linha ao lado do brasão
  subtitulo.textContent = tela.subtitulo || formatarLonga(diaMostrado).replace('-feira', '');
  for (const aba of document.querySelectorAll('.aba')) {
    aba.classList.toggle('ativa', aba.dataset.tela === (tela.pai || nome));
  }
  atualizarContador();
  aplicarFundo(tela.pai || nome).catch(erro => console.error('Imagem de fundo', erro));

  try {
    const elemento = await tela.criar();
    if (numero !== contadorDesenhos) return; // outra tela foi pedida enquanto esta carregava
    conteudo.replaceChildren(elemento);
    conteudo.scrollTop = 0;
    telaAtual = nome;
    if (tela.aoMostrar) tela.aoMostrar();
  } catch (erro) {
    console.error(erro);
    conteudo.replaceChildren(el('div', { class: 'estado-vazio' },
      el('p', {}, 'Algo deu errado ao abrir esta tela.'),
      el('p', { class: 'dica' }, String(erro && erro.message || erro)),
    ));
  }
}

// O número em cima do ícone de anotações
async function atualizarContador() {
  const quantas = await contarPendencias().catch(() => 0);
  const contador = document.getElementById('contador-anotacoes');
  contador.textContent = quantas > 99 ? '99+' : quantas;
  contador.hidden = quantas === 0;
  document.getElementById('botao-anotacoes').setAttribute('aria-label',
    quantas === 0 ? 'Anotações' : `Anotações, ${quantas} pendente${quantas === 1 ? '' : 's'}`);
}

function telaDoEndereco() {
  return location.hash.slice(1);
}

// ---------- Navegação ----------
function configurarNavegacao() {
  // Tocar numa aba troca o "#" do endereço SEM criar histórico
  // (para o "voltar" do Android não ficar passando por todas as abas)
  for (const aba of document.querySelectorAll('.aba')) {
    aba.addEventListener('click', () => {
      const destino = '#' + aba.dataset.tela;
      if (location.hash === destino) conteudo.scrollTo({ top: 0, behavior: 'smooth' });
      else location.replace(destino);
    });
  }

  // Os botões do topo CRIAM histórico: o "voltar" do Android volta para a
  // aba anterior. De um para o outro, só trocamos (não empilha).
  const telasDoTopo = ['historico', 'anotacoes', 'ajustes'];
  for (const nome of telasDoTopo) {
    document.getElementById(`botao-${nome}`).addEventListener('click', () => {
      const atual = telaDoEndereco();
      if (atual === nome || TELAS[atual]?.pai === nome) history.back();
      else if (telasDoTopo.includes(atual)) location.replace('#' + nome);
      else location.hash = '#' + nome;
    });
  }

  document.getElementById('botao-anotar').addEventListener('click', () => abrirJanelaAnotacao());

  // Uma anotação mudou (ver anotacoes.js): atualiza o número no topo e, se
  // um item do checklist foi criado ou removido, a tela que mostra o checklist
  window.addEventListener('anotacoes-mudaram', evento => {
    atualizarContador();
    if (telaAtual === 'hoje') atualizarHoje();
    if (evento.detail.checklist && ['checklist', 'historico'].includes(telaAtual)) mostrarTela(telaAtual);
  });

  // Sempre que o "#" mudar, mostramos a tela correspondente
  window.addEventListener('hashchange', () => mostrarTela(telaDoEndereco()));
}

// ---------- O dia virou com o app aberto? ----------
function verificarVirada() {
  if (!telaAtual || hoje() === diaMostrado) return;
  if (document.activeElement && document.activeElement.tagName === 'TEXTAREA') return; // não atrapalha quem está digitando
  if (document.querySelector('dialog[open]')) return; // nem quem está preenchendo uma janela
  reiniciarHistorico();
  reiniciarFinancas();
  reiniciarCronograma();
  mostrarTela(telaAtual);
}

// ---------- Teclado aberto? ----------
// Quando o teclado abre, a área visível da tela fica bem menor.
// Comparamos com a maior altura já vista para saber se ele está aberto.
function detectarTeclado() {
  const vv = window.visualViewport;
  if (!vv) return;
  let alturaSemTeclado = vv.height;
  let larguraAnterior = vv.width;
  vv.addEventListener('resize', () => {
    if (vv.width !== larguraAnterior) { // girou o celular: recomeça a medida
      larguraAnterior = vv.width;
      alturaSemTeclado = vv.height;
    }
    alturaSemTeclado = Math.max(alturaSemTeclado, vv.height);
    document.body.classList.toggle('teclado-aberto', vv.height < alturaSemTeclado * 0.78);
  });
}

// ---------- Início ----------
async function iniciar() {
  // O banco precisa ser atualizado, mas o app antigo está aberto em outro lugar
  window.addEventListener('banco-ocupado', () => {
    conteudo.replaceChildren(el('div', { class: 'estado-vazio' },
      el('p', {}, 'O app está sendo atualizado.'),
      el('p', {}, 'Feche as outras janelas e abas do Meu Diário para continuar. Seus dados estão guardados.'),
    ));
  });

  try {
    definirHoraVirada(await pegarConfig('horaVirada', 4));
  } catch (erro) {
    console.error('Não foi possível abrir o banco de dados', erro);
  }

  configurarNavegacao();
  detectarTeclado();

  // Salvar o que estiver pendente quando o app vai para segundo plano
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') salvarPendentes();
    else verificarVirada();
  });
  window.addEventListener('pagehide', () => salvarPendentes());
  setInterval(verificarVirada, 60 * 1000); // confere a cada minuto

  // Pede ao navegador para não apagar nossos dados quando faltar espaço
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }

  // Registra o service worker (o "modo offline")
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(erro => console.warn('Service worker não registrado', erro));
  }

  // Abre a tela do endereço ou, se não houver, a tela Hoje
  const nome = TELAS[telaDoEndereco()] ? telaDoEndereco() : TELA_INICIAL;
  history.replaceState(null, '', '#' + nome);
  mostrarTela(nome);
}

iniciar();
