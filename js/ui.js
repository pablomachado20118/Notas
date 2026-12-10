/*
  ui.js — pequenas ferramentas usadas por todas as telas.
*/

/*
  el() cria um elemento HTML de forma curta. Exemplo:
    el('button', { class: 'botao', onclick: fazerAlgo }, 'Salvar')
  cria <button class="botao">Salvar</button> que chama fazerAlgo ao tocar.

  Usamos isso em vez de escrever HTML em texto porque o que você digita
  (seus sonhos, nomes de itens) é sempre tratado como texto puro —
  nunca como código.
*/
export function el(tag, atributos = {}, ...filhos) {
  const elemento = document.createElement(tag);

  for (const [nome, valor] of Object.entries(atributos)) {
    if (valor === null || valor === undefined || valor === false) continue;
    if (nome.startsWith('on')) {
      elemento.addEventListener(nome.slice(2), valor); // onclick → 'click'
    } else if (nome === 'class') {
      elemento.className = valor;
    } else if (nome in elemento) {
      elemento[nome] = valor; // propriedades, ex.: value, checked, disabled, placeholder
    } else {
      elemento.setAttribute(nome, valor === true ? '' : valor);
    }
  }

  for (const filho of filhos.flat()) {
    if (filho === null || filho === undefined || filho === false) continue;
    elemento.append(filho instanceof Node ? filho : String(filho));
  }
  return elemento;
}

/*
  preencher() troca todo o conteúdo de um elemento. Como el(), ela pula
  valores false/null, o que permite escrever: condicao && el(...)
*/
export function preencher(alvo, ...filhos) {
  alvo.replaceChildren(...filhos.flat().filter(f => f !== null && f !== undefined && f !== false));
}

// Abre uma janela <dialog> por cima da tela. Ao fechar, ela se remove sozinha.
export function abrirJanela(...conteudo) {
  const janela = el('dialog', {}, ...conteudo);
  janela.addEventListener('close', () => janela.remove());
  document.body.append(janela);
  janela.showModal();
  return janela;
}

// Executa uma mudança no banco e avisa se algo der errado
export async function tentar(operacao) {
  try {
    await operacao();
    return true;
  } catch (erro) {
    console.error(erro);
    avisar('Não foi possível salvar. Nada foi alterado.');
    return false;
  }
}

/*
  Faz uma pergunta com vários botões e espera a resposta. Devolve o valor da
  opção escolhida, ou null se a janela for fechada ou cancelada.
*/
export function perguntar({ titulo, texto, opcoes }) {
  return new Promise(resolver => {
    let resposta = null;
    const janela = abrirJanela(
      el('h2', {}, titulo),
      el('p', {}, texto),
      el('div', { class: 'dialog-opcoes' },
        opcoes.map(o => el('button', {
          class: `botao ${o.classe || ''}`,
          onclick: () => { resposta = o.valor; janela.close(); },
        }, o.rotulo)),
        el('button', { class: 'botao discreto', autofocus: true, onclick: () => janela.close() }, 'Cancelar'),
      ),
    );
    janela.addEventListener('close', () => resolver(resposta));
  });
}

// Cria um ícone a partir de "caminhos" SVG
export function icone(...caminhos) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of caminhos) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

// Ícones usados em mais de um lugar
export const ICONES = {
  check: ['m5 12.5 4.5 4.5L19 7.5'],
  esquerda: ['m15 6-6 6 6 6'],
  direita: ['m9 6 6 6-6 6'],
  cima: ['m6 15 6-6 6 6'],
  baixo: ['m6 9 6 6 6-6'],
  editar: ['M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z', 'm13.5 6.5 4 4'],
  arquivar: ['M3.5 5h17v4h-17z', 'M5 9v10h14V9', 'M10 13h4'],
  restaurar: ['M4 12a8 8 0 1 0 2.4-5.7L4 8.5', 'M4 4v4.5h4.5'],
  mais: ['M12 5v14', 'M5 12h14'],
  menos: ['M5 12h14'],
  investir: ['m4 16 5-5 4 4 7-8', 'M15 7h5v5'],
  duplicar: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  calendario: ['M4 6h16v14H4z', 'M4 10.5h16', 'M8 3.5v4', 'M16 3.5v4'],
  excluir: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v5', 'M14 11v5'],
};

/*
  Mostra uma mensagem rápida na parte de baixo da tela.
  Opções: duracao (em milésimos de segundo) e desfazer (uma função; se
  existir, aparece o botão "Desfazer", que some junto com a mensagem).
*/
let temporizadorAviso;
export function avisar(mensagem, { duracao = 2600, desfazer } = {}) {
  const aviso = document.getElementById('aviso');
  const esconder = () => {
    clearTimeout(temporizadorAviso);
    aviso.classList.remove('visivel');
    aviso.querySelector('button')?.setAttribute('disabled', '');
  };
  preencher(aviso,
    el('span', {}, mensagem),
    desfazer && el('button', { onclick: () => { esconder(); desfazer(); } }, 'Desfazer'),
  );
  aviso.classList.add('visivel');
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(esconder, duracao);
}

// Uma vibração bem curtinha ao tocar (só no Android; no PC não faz nada)
export function vibrar() {
  if (navigator.vibrate) navigator.vibrate(8);
}
