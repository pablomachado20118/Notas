/*
  fundo.js — as imagens de fundo: preparar a foto escolhida e mostrá-la.

  Uma foto do celular tem vários MB. Antes de guardar, nós a redesenhamos
  num tamanho menor, do formato da tela. Isso traz três vantagens:
   • ocupa pouco espaço (no máximo uns 350 KB);
   • abre rápido;
   • os dados escondidos na foto, como a localização, são descartados.

  Cada registro da gaveta "fundos":
    { tela: 'hoje', imagem: Blob, escurecer: 0.7, atualizadoEm }
*/
import { pegarFundo } from './db.js';

// Telas que podem ter fundo. "todas" vale para as que não têm uma própria.
export const TELAS_COM_FUNDO = {
  todas: 'Todas as telas',
  hoje: 'Hoje',
  diario: 'Diário',
  checklist: 'Checklist',
  financas: 'Finanças',
  historico: 'Histórico',
  anotacoes: 'Anotações',
  ajustes: 'Ajustes',
};

const LARGURA_MAXIMA = 1080;
const TAMANHO_MAXIMO = 350 * 1024;
// Depois de escurecida, a imagem não pode ter brilho acima disto (de 0 a 255).
// Com esse limite, e com as letras mais claras definidas no estilo.css (procure
// por "com-fundo"), o contraste continua bom mesmo com uma foto toda branca.
const BRILHO_MAXIMO = 76;

// ================= Preparar a foto =================

function abrirFoto(arquivo) {
  return new Promise((resolver, rejeitar) => {
    const endereco = URL.createObjectURL(arquivo);
    const foto = new Image();
    foto.onload = () => resolver({ foto, endereco });
    foto.onerror = () => {
      URL.revokeObjectURL(endereco);
      rejeitar(new Error('Não consegui abrir esta imagem. Tente outra, em JPG ou PNG.'));
    };
    foto.src = endereco;
  });
}

const gerarArquivo = (tela, tipo, qualidade) => new Promise(resolver => tela.toBlob(resolver, tipo, qualidade));

// Recebe o arquivo escolhido e devolve { imagem, escurecer }
export async function prepararFoto(arquivo) {
  const { foto, endereco } = await abrirFoto(arquivo);
  try {
    // Recorta o centro da foto no formato da tela do celular (em pé)
    const proporcao = Math.min(screen.width, screen.height) / Math.max(screen.width, screen.height);
    const { naturalWidth: L, naturalHeight: A } = foto;
    const corteL = Math.min(L, A * proporcao);
    const corteA = corteL / proporcao;

    const largura = Math.max(1, Math.round(Math.min(LARGURA_MAXIMA, corteL)));
    const altura = Math.max(1, Math.round(largura / proporcao));
    // Um <canvas> é uma folha onde o JavaScript desenha
    const folha = document.createElement('canvas');
    folha.width = largura;
    folha.height = altura;
    const pincel = folha.getContext('2d');
    pincel.fillStyle = '#0c0c0e'; // por trás de imagens com partes transparentes
    pincel.fillRect(0, 0, largura, altura);
    pincel.imageSmoothingQuality = 'high';
    pincel.drawImage(foto, (L - corteL) / 2, (A - corteA) / 2, corteL, corteA, 0, 0, largura, altura);

    // Comprime, baixando a qualidade aos poucos até caber no tamanho máximo
    let imagem;
    for (const qualidade of [0.82, 0.7, 0.58, 0.46, 0.34]) {
      imagem = await gerarArquivo(folha, 'image/webp', qualidade);
      if (imagem && imagem.size <= TAMANHO_MAXIMO) break;
    }
    if (!imagem) throw new Error('Não consegui comprimir esta imagem.');
    return { imagem, escurecer: calcularEscurecimento(folha) };
  } finally {
    URL.revokeObjectURL(endereco);
  }
}

/*
  Quanto de preto colocar por cima: fotos claras precisam de mais, fotos
  escuras de menos. Olhamos uma miniatura e usamos o brilho das partes mais
  claras dela (ignorando os 3% mais extremos).
*/
function calcularEscurecimento(folha) {
  const mini = document.createElement('canvas');
  mini.width = 40;
  mini.height = 80;
  const pincel = mini.getContext('2d', { willReadFrequently: true });
  pincel.drawImage(folha, 0, 0, mini.width, mini.height);
  const pontos = pincel.getImageData(0, 0, mini.width, mini.height).data; // vermelho, verde, azul, opacidade...
  const brilhos = [];
  for (let i = 0; i < pontos.length; i += 4) {
    brilhos.push(0.2126 * pontos[i] + 0.7152 * pontos[i + 1] + 0.0722 * pontos[i + 2]);
  }
  brilhos.sort((a, b) => a - b);
  const claro = brilhos[Math.floor(brilhos.length * 0.97)] || 1;
  return Math.round(Math.min(0.85, Math.max(0.15, 1 - BRILHO_MAXIMO / claro)) * 100) / 100;
}

// ================= Mostrar =================
let mostrado = null; // { chave, endereco } da imagem que está na tela
let pedido = 0;      // evita que uma tela anterior, mais lenta, troque o fundo depois

export async function aplicarFundo(tela) {
  const numero = ++pedido;
  const fundo = await pegarFundo(tela) || await pegarFundo('todas');
  if (numero !== pedido) return;

  const chave = fundo ? `${fundo.tela} ${fundo.atualizadoEm}` : null;
  if (chave === (mostrado?.chave ?? null)) return; // já é essa

  const camada = document.getElementById('fundo');
  const anterior = mostrado;
  if (fundo) {
    const endereco = URL.createObjectURL(fundo.imagem);
    camada.style.setProperty('--escurecer', fundo.escurecer);
    camada.style.setProperty('--imagem', `url("${endereco}")`);
    mostrado = { chave, endereco };
  } else {
    camada.style.removeProperty('--imagem');
    mostrado = null;
  }
  document.body.classList.toggle('com-fundo', Boolean(fundo));
  if (anterior) URL.revokeObjectURL(anterior.endereco); // libera a memória da antiga
}
