/*
  datas.js — funções para lidar com datas.

  Cada dia é guardado como um texto no formato "AAAA-MM-DD"
  (ex.: "2026-12-07"). Chamamos isso de "chave" do dia.
  Esse formato é fácil de ler e, ordenado em ordem alfabética,
  já fica em ordem de data.
*/

// Hora em que o "dia" vira. 4 = às 4h da manhã.
// Assim, se você escrever à 0h30, ainda conta como o dia anterior.
// O valor real é carregado dos Ajustes quando o app abre (ver app.js).
let horaVirada = 4;

export function definirHoraVirada(hora) {
  horaVirada = Number(hora) || 0;
}

export function obterHoraVirada() {
  return horaVirada;
}

// Transforma um objeto Date em "AAAA-MM-DD" (no fuso do celular)
export function paraChave(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0'); // getMonth() começa em 0
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

// Faz o contrário: "AAAA-MM-DD" vira um objeto Date (meio-dia, para evitar
// problemas com horário de verão)
export function deChave(chave) {
  const [ano, mes, dia] = chave.split('-').map(Number);
  return new Date(ano, mes - 1, dia, 12);
}

// A chave do dia de "hoje", respeitando a hora em que o dia vira
export function hoje() {
  const agora = new Date();
  agora.setHours(agora.getHours() - horaVirada);
  return paraChave(agora);
}

// Das 18h até a hora em que o dia vira
export function ehNoite() {
  const hora = new Date().getHours();
  return hora >= 18 || hora < horaVirada;
}

// Soma (ou subtrai, se negativo) dias a uma chave
export function somarDias(chave, quantidade) {
  const data = deChave(chave);
  data.setDate(data.getDate() + quantidade);
  return paraChave(data);
}

/*
  Soma meses a uma chave. Se o mês de destino for mais curto, cai no último
  dia dele: 31 de janeiro + 1 mês = 28 de fevereiro. "dia" é o dia desejado;
  guardando o 31 original, março volta a cair no dia 31.
*/
export function somarMeses(chave, quantidade, dia = Number(chave.slice(8))) {
  const [ano, mes] = chave.split('-').map(Number);
  const destino = new Date(ano, mes - 1 + quantidade, 1, 12);
  destino.setDate(Math.min(dia, diasNoMes(destino.getFullYear(), destino.getMonth())));
  return paraChave(destino);
}

// "domingo, 7 de dezembro" (e o ano, se não for o ano atual)
export function formatarLonga(chave) {
  const data = deChave(chave);
  const opcoes = { weekday: 'long', day: 'numeric', month: 'long' };
  if (data.getFullYear() !== new Date().getFullYear()) opcoes.year = 'numeric';
  return data.toLocaleDateString('pt-BR', opcoes);
}

// "dezembro de 2026"
export function nomeDoMes(ano, mes) {
  return new Date(ano, mes, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

// Quantos dias tem o mês (mes vai de 0 a 11)
export function diasNoMes(ano, mes) {
  return new Date(ano, mes + 1, 0).getDate();
}

// Dia da semana do dia 1 do mês (0 = domingo ... 6 = sábado)
export function diaDaSemanaDoPrimeiro(ano, mes) {
  return new Date(ano, mes, 1).getDay();
}
