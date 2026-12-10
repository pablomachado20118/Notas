/*
  horarios.js — as REGRAS do cronograma, sem nada de tela nem de banco
  (como o dinheiro.js faz para as finanças).

  Um modelo é um "dia típico":
    { id, nome, ordem, dias: [1, 2, 3, 4, 5], blocos: [...] }
    "dias" são os dias da semana em que ele vale (0 = domingo ... 6 = sábado)

  Um bloco:
    { id, nome, inicio: '08:00', fim: '09:30', cor: 'azul' }
    Se o fim for menor que o início (23:00 → 07:00), ele passa da meia-noite.

  No registro do dia (gaveta "dias") fica o campo "cronograma":
    { modelo: id (ou null = sem cronograma), nome, trocado,
      blocos: [...], feitos: { [idDoBloco]: true } }
    • trocado: você escolheu outro modelo só para esse dia
    • blocos:  uma CÓPIA dos blocos, feita quando você marca algum. É ela que
               protege o passado: mudar o modelo depois não muda o dia antigo.

  Os horários viram minutos para facilitar as contas: 08:30 = 510. "virada" é
  a hora em que o dia do app muda (4 = 4h, ver Ajustes). Como o dia vai das 4h
  até as 4h do outro, 01:00 conta como 25:00 e fica no FIM do dia.
*/
import { deChave } from './datas.js';

const DIA = 24 * 60;

export const CORES = {
  azul: 'Azul', laranja: 'Laranja', agua: 'Verde-água', amarelo: 'Amarelo',
  rosa: 'Rosa', verde: 'Verde', violeta: 'Violeta', vermelho: 'Vermelho',
};

export const HORA_DE_DORMIR = { nome: 'Hora de dormir', inicio: '23:00', fim: '07:00', cor: 'violeta' };

export function temHoraDeDormir(modelo) {
  return modelo.blocos.some(bloco => /dormir|sono/i.test(bloco.nome));
}

// '08:30' → 510
export function emMinutos(horario) {
  const [hora, minuto] = horario.split(':').map(Number);
  return hora * 60 + minuto;
}

// 510 → '08:30' (1500 = 25:00 → '01:00')
export function emHorario(minutos) {
  const m = ((minutos % DIA) + DIA) % DIA;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

// 95 → '1 h 35 min'
export function escreverDuracao(minutos) {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return [horas > 0 && `${horas} h`, (resto > 0 || horas === 0) && `${resto} min`].filter(Boolean).join(' ');
}

export function passaDaMeiaNoite(bloco) {
  return emMinutos(bloco.fim) < emMinutos(bloco.inicio);
}

export function duracao(bloco) {
  return (emMinutos(bloco.fim) - emMinutos(bloco.inicio) + DIA) % DIA;
}

// Onde o bloco começa e termina, em minutos contados dentro do dia do app
export function faixa(bloco, virada) {
  let inicio = emMinutos(bloco.inicio);
  if (inicio < virada * 60) inicio += DIA;
  return { inicio, fim: inicio + duracao(bloco) };
}

export function ordenarBlocos(blocos, virada) {
  return [...blocos].sort((a, b) => {
    const [x, y] = [faixa(a, virada), faixa(b, virada)];
    return x.inicio - y.inicio || x.fim - y.fim;
  });
}

// Que minuto é agora, dentro do dia do app
export function minutoAtual(virada, relogio = new Date()) {
  const minuto = relogio.getHours() * 60 + relogio.getMinutes();
  return minuto < virada * 60 ? minuto + DIA : minuto;
}

export function estaAcontecendo(bloco, agora, virada) {
  const { inicio, fim } = faixa(bloco, virada);
  return inicio <= agora && agora < fim;
}

// Blocos de ontem que ainda não acabaram (ex.: dormir 23:00–07:00, às 5h)
export function sobrasDeOntem(blocosDeOntem, agora, virada) {
  return blocosDeOntem.filter(bloco => faixa(bloco, virada).fim - DIA > agora);
}

// Outros blocos do modelo que ocupam o mesmo horário
export function blocosNoMesmoHorario(bloco, blocos, virada) {
  const a = faixa(bloco, virada);
  return blocos.filter(outro => {
    if (outro.id === bloco.id) return false;
    const b = faixa(outro, virada);
    // Compara também com o dia anterior e o seguinte, por causa dos que viram a noite
    return [-DIA, 0, DIA].some(salto => a.inicio < b.fim + salto && b.inicio + salto < a.fim);
  });
}

const quantosFeitos = registro => Object.keys(registro?.feitos || {}).length;

/*
  Descobre o cronograma de um dia. Devolve null quando não há nenhum, ou
    { modelo, nome, trocado, blocos, feitos }

  • Dias passados: vale só a cópia guardada naquele dia.
  • Hoje e dias futuros: vale o modelo como está agora, primeiro o escolhido
    só para aquele dia e, se não houver, o padrão do dia da semana.
  • Se você já marcou algo no dia, ele continua com o mesmo modelo, mesmo que
    o padrão da semana mude ou que o modelo seja excluído.

  "hoje" é a chave do dia atual.
*/
export function cronogramaDoDia({ data, dia, modelos, hoje }) {
  const registro = dia.cronograma;
  const feitos = registro?.feitos || {};

  if (data < hoje) {
    if (!registro?.blocos) return null;
    return { modelo: registro.modelo, nome: registro.nome, trocado: Boolean(registro.trocado), blocos: registro.blocos, feitos };
  }

  if (quantosFeitos(registro) > 0) {
    const modelo = modelos.find(m => m.id === registro.modelo);
    return {
      modelo: registro.modelo,
      nome: modelo ? modelo.nome : registro.nome,
      trocado: Boolean(registro.trocado),
      blocos: modelo ? juntarFeitos(modelo.blocos, registro) : registro.blocos,
      feitos,
    };
  }

  if (registro?.trocado && registro.modelo === null) return null; // "Sem cronograma"
  const escolhido = registro?.trocado && modelos.find(m => m.id === registro.modelo);
  const modelo = escolhido || modeloPadrao(modelos, data);
  if (!modelo) return null;
  return { modelo: modelo.id, nome: modelo.nome, trocado: Boolean(escolhido), blocos: modelo.blocos, feitos };
}

export function modeloPadrao(modelos, data) {
  const diaDaSemana = deChave(data).getDay();
  return modelos.find(m => m.dias.includes(diaDaSemana)) || null;
}

// Os blocos atuais do modelo + os que já foram feitos no dia e depois saíram dele
function juntarFeitos(blocosDoModelo, registro) {
  const sumidos = registro.blocos.filter(b => registro.feitos[b.id] && !blocosDoModelo.some(m => m.id === b.id));
  return [...blocosDoModelo, ...sumidos];
}

// Marca ou desmarca um bloco no registro do dia, guardando a cópia dos blocos
export function marcarBloco(dia, cronograma, idDoBloco, feito) {
  const feitos = { ...cronograma.feitos };
  if (feito) feitos[idDoBloco] = true;
  else delete feitos[idDoBloco];
  const { modelo, nome, trocado, blocos } = cronograma;
  dia.cronograma = { modelo, nome, trocado, blocos, feitos };
}

// Escolhe o modelo só deste dia. Sem "escolha", o dia volta ao padrão da semana.
export function trocarModeloDoDia(dia, escolha) {
  if (!escolha) delete dia.cronograma;
  else dia.cronograma = { modelo: escolha.id, nome: escolha.nome, trocado: true };
}

// O modelo foi editado: atualiza a cópia de HOJE, sem perder o que já foi feito
export function atualizarCopia(dia, modelo) {
  const registro = dia.cronograma;
  if (registro?.modelo !== modelo.id || !registro.blocos) return;
  dia.cronograma = { ...registro, nome: modelo.nome, blocos: juntarFeitos(modelo.blocos, { ...registro, feitos: registro.feitos || {} }) };
}

/*
  Define os dias da semana de um modelo. Cada dia tem um modelo só, então os
  dias escolhidos saem dos outros. Devolve apenas os modelos que mudaram.
*/
export function definirDias(modelos, id, dias) {
  return modelos
    .map(m => ({ ...m, dias: m.id === id ? [...dias].sort() : m.dias.filter(d => !dias.includes(d)) }))
    .filter((m, i) => m.dias.join() !== modelos[i].dias.join());
}

// Modelos oferecidos na primeira vez
export function modelosIniciais(gerarId) {
  const criar = (nome, ordem, dias) => ({
    id: gerarId(), nome, ordem, dias, blocos: [{ id: gerarId(), ...HORA_DE_DORMIR }],
  });
  return [criar('Dia de semana', 0, [1, 2, 3, 4, 5]), criar('Fim de semana', 1, [0, 6])];
}
