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
import { hoje, formatarLonga, definirHoraVirada, obterHoraVirada } from './datas.js';
import { pegarConfig } from './db.js';
import { el } from './ui.js';
import { criarEditorTexto, salvarPendentes } from './telas/texto.js';
import { criarChecklist } from './telas/checklist.js';
import { criarHistorico, reiniciarHistorico } from './telas/historico.js';
import { criarAjustes } from './telas/ajustes.js';

// ---------- As telas do app ----------
const TELAS = {
  sonho: {
    titulo: 'Sonho',
    criar: () => criarEditorTexto({
      data: hoje(),
      campo: 'sonho',
      pergunta: 'O que você sonhou esta noite?',
      placeholder: 'Escreva enquanto ainda se lembra…',
    }),
  },
  checklist: {
    titulo: 'Checklist',
    criar: () => criarChecklist({ data: hoje() }),
  },
  meudia: {
    titulo: 'Meu dia',
    criar: () => criarEditorTexto({
      data: hoje(),
      campo: 'meuDia',
      pergunta: 'Como foi o seu dia?',
      placeholder: 'O que aconteceu, como você se sentiu…',
    }),
  },
  historico: {
    titulo: 'Histórico',
    subtitulo: 'Toque num dia para ver ou editar',
    criar: () => criarHistorico(),
  },
  ajustes: {
    titulo: 'Ajustes',
    subtitulo: 'Itens, backup e preferências',
    criar: () => criarAjustes(),
  },
};

const conteudo = document.getElementById('conteudo');
const titulo = document.getElementById('titulo-tela');
const subtitulo = document.getElementById('subtitulo-tela');

let telaAtual = null;
let diaMostrado = null;   // o "hoje" de quando a tela foi desenhada
let contadorDesenhos = 0; // evita misturar telas se você tocar rápido em várias abas

async function mostrarTela(nome) {
  if (!TELAS[nome]) nome = telaInicial();
  const tela = TELAS[nome];
  const numero = ++contadorDesenhos;

  await salvarPendentes(); // salva o texto que estava sendo digitado

  diaMostrado = hoje();
  document.body.dataset.tela = nome; // muda a cor de destaque (ver estilo.css)
  titulo.textContent = tela.titulo;
  subtitulo.textContent = tela.subtitulo || formatarLonga(diaMostrado);
  for (const aba of document.querySelectorAll('.aba')) {
    aba.classList.toggle('ativa', aba.dataset.tela === nome);
  }

  try {
    const elemento = await tela.criar();
    if (numero !== contadorDesenhos) return; // outra tela foi pedida enquanto esta carregava
    conteudo.replaceChildren(elemento);
    conteudo.scrollTop = 0;
    telaAtual = nome;
  } catch (erro) {
    console.error(erro);
    conteudo.replaceChildren(el('div', { class: 'estado-vazio' },
      el('p', {}, 'Algo deu errado ao abrir esta tela.'),
      el('p', { class: 'dica' }, String(erro && erro.message || erro)),
    ));
  }
}

// Qual tela abrir primeiro, conforme a hora:
// manhã → Sonho, noite → Meu dia, resto do dia → Checklist
function telaInicial() {
  const hora = new Date().getHours();
  if (hora >= obterHoraVirada() && hora < 12) return 'sonho';
  if (hora >= 18 || hora < obterHoraVirada()) return 'meudia';
  return 'checklist';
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

  // Ajustes CRIA histórico: o "voltar" do Android volta para a aba anterior
  document.getElementById('botao-ajustes').addEventListener('click', () => {
    if (telaDoEndereco() === 'ajustes') history.back();
    else location.hash = '#ajustes';
  });

  // Sempre que o "#" mudar, mostramos a tela correspondente
  window.addEventListener('hashchange', () => mostrarTela(telaDoEndereco()));
}

// ---------- O dia virou com o app aberto? ----------
function verificarVirada() {
  if (!telaAtual || hoje() === diaMostrado) return;
  if (document.activeElement && document.activeElement.tagName === 'TEXTAREA') return; // não atrapalha quem está digitando
  reiniciarHistorico();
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

  // Abre a tela do endereço, ou a tela da hora do dia
  const nome = TELAS[telaDoEndereco()] ? telaDoEndereco() : telaInicial();
  history.replaceState(null, '', '#' + nome);
  mostrarTela(nome);
}

iniciar();
