/*
  sw.js — o "service worker": um script que o navegador roda por trás do app.

  Na primeira visita, ele guarda uma cópia de todos os arquivos do app
  (o "cache"). Depois, quando você abre o app, os arquivos vêm dessa
  cópia, então ele abre mesmo sem internet.

  IMPORTANTE: quando você alterar qualquer arquivo do app e publicar,
  aumente o número em VERSAO. Assim o celular percebe que há uma versão
  nova, baixa os arquivos de novo e apaga a cópia antiga.
  (A nova versão aparece na próxima vez que você abrir o app.)

  Como numerar:
    • mudança pequena (ajuste, correção) → 1.0 → 1.1 → 1.2 ...
    • mudança grande (função nova importante) → 2.0
  Este é o ÚNICO lugar onde a versão fica escrita; a tela de Ajustes
  mostra este mesmo número.

  Obs.: seus textos NÃO ficam aqui; eles ficam no IndexedDB.
*/
const VERSAO = '2.0';
const NOME_CACHE = `meu-diario-${VERSAO}`;

const ARQUIVOS = [
  './',
  './index.html',
  './manifest.json',
  './css/estilo.css',
  './fontes/Cinzel.ttf',
  './imagens/ferro.webp',
  './imagens/carnotauro-filhote.svg',
  './imagens/carnotauro-jovem.svg',
  './imagens/carnotauro-adulto.svg',
  './imagens/carnotauro-furioso.svg',
  './imagens/tubarao.svg',
  './js/app.js',
  './js/datas.js',
  './js/db.js',
  './js/ui.js',
  './js/backup.js',
  './js/dinheiro.js',
  './js/horarios.js',
  './js/frases.js',
  './js/nivel.js',
  './js/fundo.js',
  './js/telas/hoje.js',
  './js/telas/texto.js',
  './js/telas/checklist.js',
  './js/telas/historico.js',
  './js/telas/ajustes.js',
  './js/telas/anotacoes.js',
  './js/telas/financas.js',
  './js/telas/cronograma.js',
  './js/telas/modelos.js',
  './js/telas/fundos.js',
  './js/telas/frases.js',
  './icones/icone.svg',
  './icones/icone-192.png',
  './icones/icone-512.png',
];

// No PC (localhost) buscamos sempre a versão mais nova dos arquivos,
// para você ver suas alterações na hora enquanto desenvolve.
const DESENVOLVENDO = ['localhost', '127.0.0.1'].includes(self.location.hostname);

// 1. Instalação: guarda todos os arquivos no cache
self.addEventListener('install', evento => {
  evento.waitUntil(
    caches.open(NOME_CACHE)
      // cache: 'reload' = baixar do site de verdade, sem aproveitar cópias que o
      // navegador guardou há poucos minutos. Evita misturar arquivos de duas versões.
      .then(cache => cache.addAll(ARQUIVOS.map(arquivo => new Request(arquivo, { cache: 'reload' }))))
      .then(() => self.skipWaiting()), // ativa a versão nova sem esperar
  );
});

// 2. Ativação: apaga caches de versões antigas
self.addEventListener('activate', evento => {
  evento.waitUntil(
    caches.keys()
      .then(nomes => Promise.all(
        nomes.filter(nome => nome.startsWith('meu-diario-') && nome !== NOME_CACHE)
          .map(nome => caches.delete(nome)),
      ))
      .then(() => self.clients.claim()),
  );
});

// A tela de Ajustes pergunta "qual a versão?" e o service worker responde
self.addEventListener('message', evento => {
  if (evento.data === 'versao' && evento.ports[0]) evento.ports[0].postMessage(VERSAO);
});

// 3. Cada vez que o app pede um arquivo
self.addEventListener('fetch', evento => {
  const pedido = evento.request;
  if (pedido.method !== 'GET' || new URL(pedido.url).origin !== self.location.origin) return;

  if (DESENVOLVENDO) {
    // Servidor primeiro; se falhar, usa o cache. O 'no-cache' confere sempre se o
    // arquivo mudou, para não misturar arquivos novos com cópias velhas do navegador.
    evento.respondWith(
      fetch(pedido, { cache: 'no-cache' })
        .then(resposta => {
          const copia = resposta.clone();
          caches.open(NOME_CACHE).then(cache => cache.put(pedido, copia));
          return resposta;
        })
        .catch(() => caches.match(pedido, { ignoreSearch: true })),
    );
    return;
  }

  // No celular: cache primeiro (rápido e offline); se não tiver, busca na internet
  evento.respondWith(
    caches.match(pedido, { ignoreSearch: true })
      .then(resposta => resposta || fetch(pedido)),
  );
});
