/*
  frases.js — a REGRA da frase do dia, sem tela e sem banco.

  • A frase é a mesma o dia inteiro.
  • Nenhuma se repete até todas terem aparecido.

  Para isso, guardamos um pequeno "estado" nos ajustes (gaveta config):
    { data: 'AAAA-MM-DD', id: frase de hoje, vistas: [ids que já saíram nesta rodada] }
*/

/*
  Devolve { frase, estado }. Se nada mudou, o estado é o mesmo que entrou.
  "sortear" recebe um número n e devolve um inteiro de 0 a n - 1.
*/
export function escolherFrase(frases, estado, hoje, sortear = n => Math.floor(Math.random() * n)) {
  if (frases.length === 0) return { frase: null, estado };

  // A de hoje já foi escolhida? (Se ela foi excluída, escolhemos outra)
  const deHoje = estado?.data === hoje && frases.find(f => f.id === estado.id);
  if (deHoje) return { frase: deHoje, estado };

  let vistas = (estado?.vistas || []).filter(id => frases.some(f => f.id === id));
  let candidatas = frases.filter(f => !vistas.includes(f.id));
  if (candidatas.length === 0) {
    // Todas já apareceram: começa outra rodada, sem repetir a última em seguida
    vistas = [];
    candidatas = frases.length > 1 ? frases.filter(f => f.id !== estado.id) : frases;
  }

  const frase = candidatas[sortear(candidatas.length)];
  return { frase, estado: { data: hoje, id: frase.id, vistas: [...vistas, frase.id] } };
}
