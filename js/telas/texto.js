/*
  texto.js — o editor de texto do "Sonho" e do "Meu dia", usado na tela
  Diário e no Histórico. A caixa cresce conforme o texto.

  Ele salva sozinho: depois que você para de digitar por um instante,
  o texto é gravado no banco. Também salva quando você sai do campo,
  troca de aba ou minimiza o app.
*/
import { el } from '../ui.js';
import { pegarDia, atualizarDia } from '../db.js';

// Salvamentos que ainda estão esperando o "instante sem digitar".
// Guardamos aqui para poder forçar o salvamento ao trocar de tela.
const pendentes = new Map();

export async function salvarPendentes() {
  await Promise.all([...pendentes.values()].map(salvar => salvar()));
}

function contarPalavras(texto) {
  const palavras = texto.trim().split(/\s+/).filter(Boolean).length;
  if (palavras === 0) return '';
  return palavras === 1 ? '1 palavra' : `${palavras} palavras`;
}

/*
  Opções:
    data        → 'AAAA-MM-DD' do dia
    campo       → 'sonho' ou 'meuDia'
    placeholder → texto cinza dentro da caixa vazia
    aoSalvar    → função chamada depois de cada salvamento (opcional)
*/
export async function criarEditorTexto({ data, campo, placeholder, aoSalvar }) {
  const dia = await pegarDia(data);

  const caixa = el('textarea', {
    class: 'escrita',
    placeholder,
    value: dia[campo] || '',
    'aria-label': campo === 'sonho' ? 'Sonho' : 'Meu dia',
    spellcheck: true,
  });
  const status = el('span');
  const contagem = el('span', {}, contarPalavras(caixa.value));

  const chave = `${data}|${campo}`;
  let ultimoTextoSalvo = caixa.value;
  let temporizador;

  async function salvar() {
    clearTimeout(temporizador);
    pendentes.delete(chave);
    const texto = caixa.value;
    if (texto === ultimoTextoSalvo) {
      status.replaceChildren(el('span', { class: 'ok' }, 'Salvo ✓'));
      return;
    }
    try {
      await atualizarDia(data, registro => { registro[campo] = texto; });
      ultimoTextoSalvo = texto;
      status.replaceChildren(el('span', { class: 'ok' }, 'Salvo ✓'));
      if (aoSalvar) aoSalvar();
    } catch (erro) {
      console.error(erro);
      status.textContent = 'Erro ao salvar!';
    }
  }

  // A caixa cresce para caber todo o texto. Navegadores recentes fazem isso
  // sozinhos (field-sizing, no estilo.css); nos antigos, calculamos a altura.
  function ajustarAltura() {
    if (CSS.supports('field-sizing', 'content')) return;
    caixa.style.height = 'auto';
    caixa.style.height = caixa.scrollHeight + 4 + 'px';
  }

  caixa.addEventListener('input', () => {
    status.textContent = 'Salvando…';
    contagem.textContent = contarPalavras(caixa.value);
    ajustarAltura();
    clearTimeout(temporizador);
    temporizador = setTimeout(salvar, 700); // 0,7 s depois de parar de digitar
    pendentes.set(chave, salvar);
  });
  caixa.addEventListener('blur', () => {
    if (pendentes.has(chave)) salvar();
  });

  // Ajusta a altura assim que a caixa aparecer na tela
  requestAnimationFrame(ajustarAltura);

  return el('div', {},
    caixa,
    el('div', { class: 'status-salvo' }, status, contagem),
  );
}
