/*
  dinheiro.js — as REGRAS das finanças: centavos, parcelas e somas.

  Aqui não há nada de tela nem de banco de dados. As funções só recebem
  dados e devolvem outros, o que facilita entender e testar cada uma.

  Por que centavos? O computador erra contas com vírgula: 0.1 + 0.2 dá
  0.30000000000000004. Com números inteiros isso não acontece, então
  R$ 12,50 é guardado como 1250 e só vira "R$ 12,50" na hora de mostrar.

  Um lançamento é assim:
    { id, tipo: 'gasto' | 'ganho' | 'investimento', centavos, descricao,
      data: 'AAAA-MM-DD', criadoEm }
  Gastos têm também:
    { categoria: idDaCategoria, pagamento: 'pix' | 'dinheiro' | 'cartao' }
  E compras no cartão:
    { compra: código que liga as parcelas, parcela: 2, parcelas: 10,
      diaCompra: 31 (o dia do mês em que as parcelas caem) }
*/
import { somarMeses } from './datas.js';

export const PAGAMENTOS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão' };
export const MAXIMO_PARCELAS = 99;

const formatador = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

// 1250 → "R$ 12,50"
export function formatarReais(centavos) {
  return formatador.format(centavos / 100);
}

// "R$ 12,50" → 1250 (aproveita só os algarismos, como nos apps de banco)
export function lerCentavos(texto) {
  return Number(texto.replace(/\D/g, '').replace(/^0+/, '').slice(0, 11));
}

export function ehParcelado(lancamento) {
  return lancamento.pagamento === 'cartao' && lancamento.parcelas > 1;
}

/*
  Transforma o que foi preenchido no formulário em lançamentos.
  Quase sempre é um só. No cartão, cria desde a parcela que está sendo paga
  até a última: pagando a 2 de 10, saem 9 lançamentos (2, 3, ... 10).
*/
export function montarLancamentos(dados, { gerarId, id = gerarId(), criadoEm = new Date().toISOString() }) {
  const { tipo, centavos, descricao, data, categoria, pagamento, parcela, parcelas } = dados;
  const base = { id, tipo, centavos, descricao, data, criadoEm };
  if (tipo !== 'gasto') return [base];
  if (pagamento !== 'cartao') return [{ ...base, categoria, pagamento }];

  const compra = gerarId();
  const diaCompra = Number(data.slice(8));
  const lista = [];
  for (let numero = parcela; numero <= parcelas; numero++) {
    lista.push({
      ...base,
      id: numero === parcela ? id : gerarId(),
      data: somarMeses(data, numero - parcela, diaCompra),
      categoria, pagamento, compra, parcela: numero, parcelas, diaCompra,
    });
  }
  return lista;
}

/*
  Calcula o que precisa mudar ao editar um lançamento. Devolve duas listas:
  o que guardar e o que apagar. Quem grava de fato é o db.js.

    alvo     → o lançamento que está sendo editado
    daCompra → todas as parcelas da mesma compra (inclusive o alvo)
    alcance  → 'esta' ou 'proximas' (esta e as próximas)

  As parcelas anteriores nunca mudam de valor nem de data: já foram pagas.
*/
export function planejarEdicao({ alvo, daCompra, dados, alcance, gerarId }) {
  if (!ehParcelado(alvo)) {
    return { guardar: montarLancamentos(dados, { gerarId, id: alvo.id, criadoEm: alvo.criadoEm }), apagar: [] };
  }

  const novos = { centavos: dados.centavos, descricao: dados.descricao, categoria: dados.categoria };
  if (alcance === 'esta') return { guardar: [{ ...alvo, ...novos, data: dados.data }], apagar: [] };

  const total = dados.parcelas;
  const mudouData = dados.data !== alvo.data;
  const diaCompra = mudouData ? Number(dados.data.slice(8)) : alvo.diaCompra;
  const dataDa = numero => somarMeses(dados.data, numero - alvo.parcela, diaCompra);
  const guardar = [];
  const apagar = [];

  for (const p of daCompra) {
    if (p.parcela < alvo.parcela) {
      if (total !== p.parcelas) guardar.push({ ...p, parcelas: total }); // só o "de 10" muda
    } else if (p.parcela > total) {
      apagar.push(p.id); // diminuiu o número de parcelas
    } else {
      const data = p.id === alvo.id ? dados.data : mudouData ? dataDa(p.parcela) : p.data;
      guardar.push({ ...p, ...novos, data, parcelas: total, diaCompra });
    }
  }
  for (let numero = alvo.parcelas + 1; numero <= total; numero++) { // aumentou
    guardar.push({ ...alvo, ...novos, id: gerarId(), data: dataDa(numero), parcela: numero, parcelas: total, diaCompra });
  }
  return { guardar, apagar };
}

export function somar(lancamentos, tipo) {
  return lancamentos.filter(l => l.tipo === tipo).reduce((total, l) => total + l.centavos, 0);
}

// Os totais de um mês. Saldo = ganhei − gastei − investi
export function resumir(lancamentos) {
  const ganho = somar(lancamentos, 'ganho');
  const gasto = somar(lancamentos, 'gasto');
  const investimento = somar(lancamentos, 'investimento');
  return { ganho, gasto, investimento, saldo: ganho - gasto - investimento };
}

// Soma os gastos por um critério e devolve [[chave, centavos], ...]
function agruparGastos(lancamentos, criterio) {
  const totais = new Map();
  for (const l of lancamentos) {
    if (l.tipo !== 'gasto') continue;
    const chave = criterio(l);
    totais.set(chave, (totais.get(chave) || 0) + l.centavos);
  }
  return [...totais];
}

// Do maior para o menor
export function gastosPorCategoria(lancamentos) {
  return agruparGastos(lancamentos, l => l.categoria).sort((a, b) => b[1] - a[1]);
}

// Quanto já está preso em parcelas em cada mês: [['2027-01', 5000], ...]
export function comprometidoPorMes(lancamentosFuturos) {
  return agruparGastos(lancamentosFuturos.filter(ehParcelado), l => l.data.slice(0, 7))
    .sort((a, b) => a[0].localeCompare(b[0]));
}
