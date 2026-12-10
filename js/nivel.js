/*
  nivel.js — as REGRAS do nível de adaptação e das fases do carnotauro, sem
  tela e sem banco.

  Nível de adaptação (muda de um dia para o outro):
   • dia com todos os itens do checklist feitos: ganha 1 nível
   • dia falhado: perde 30% de um nível, sem ficar abaixo de zero
   • dia sem itens: não conta
   • hoje só conta como falha depois que acabar

  Contamos em pontos: 100 pontos = 1 nível. Nada disso é guardado no banco: a
  conta é refeita a partir do histórico. Assim ela nunca fica errada, mesmo se
  você corrigir um dia passado ou importar um backup.

  Carnotauro (muda durante o dia): segue a porcentagem do checklist de hoje.
*/
import { somarDias } from './datas.js';

const PONTOS_POR_NIVEL = 100;
const GANHO = 100;
const PERDA = 30;

/*
  inicio    → o primeiro dia da conta ('AAAA-MM-DD')
  hoje      → o dia de hoje
  progresso → função que recebe um dia e devolve { feitos, total }

  Devolve { nivel, parte, sequencia }:
    parte     → quanto já andou para o próximo nível, de 0 a 99
    sequencia → dias cumpridos seguidos (dias sem itens não quebram)
*/
export function calcularNivel({ inicio, hoje, progresso }) {
  let pontos = 0;
  let sequencia = 0;
  for (let dia = inicio; dia <= hoje; dia = somarDias(dia, 1)) {
    const { feitos, total } = progresso(dia);
    if (total === 0) continue;
    if (feitos === total) {
      pontos += GANHO;
      sequencia++;
    } else if (dia < hoje) {
      pontos = Math.max(0, pontos - PERDA);
      sequencia = 0;
    }
  }
  return { nivel: Math.floor(pontos / PONTOS_POR_NIVEL), parte: pontos % PONTOS_POR_NIVEL, sequencia };
}

// O primeiro dia em que havia algo no checklist (ou null, se nunca houve)
export function primeiroDia(itens) {
  return itens.reduce((menor, item) => (!menor || item.criadoEm < menor ? item.criadoEm : menor), null);
}

// As fases, da maior porcentagem para a menor. O arquivo fica em imagens/.
const FASES = [
  { minimo: 100, nome: 'Furioso', imagem: 'imagens/carnotauro-furioso.svg' },
  { minimo: 67, nome: 'Adulto', imagem: 'imagens/carnotauro-adulto.svg' },
  { minimo: 34, nome: 'Jovem', imagem: 'imagens/carnotauro-jovem.svg' },
  { minimo: 0, nome: 'Filhote', imagem: 'imagens/carnotauro-filhote.svg' },
];

export function faseDoCarnotauro(feitos, total) {
  // Furioso é só com tudo feito: 199 de 200 arredondaria para 100%
  const porcentagem = feitos === total ? 100 : Math.min(99, Math.round(feitos / total * 100));
  return FASES.find(fase => porcentagem >= fase.minimo);
}
