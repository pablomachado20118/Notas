/*
  financas.js — a tela Finanças: resumo do mês, lançamentos e categorias.

  As contas (somas, parcelas, centavos) ficam no dinheiro.js, e a gravação
  fica no db.js. Aqui cuidamos só do que aparece na tela.
*/
import { el, preencher, abrirJanela, icone, ICONES, avisar } from '../ui.js';
import {
  novoId, listarLancamentosDoMes, listarLancamentosDepoisDoMes, listarParcelasDaCompra, gravarLancamentos,
  listarCategorias, guardarCategoria, excluirCategoria, contarGastosDaCategoria,
} from '../db.js';
import { hoje, somarDias, somarMeses, formatarLonga, nomeDoMes } from '../datas.js';
import {
  PAGAMENTOS, MAXIMO_PARCELAS, formatarReais, lerCentavos, ehParcelado, montarLancamentos, planejarEdicao,
  somar, resumir, gastosPorCategoria, comprometidoPorMes,
} from '../dinheiro.js';

const TIPOS = {
  gasto: { botao: 'Gastei', titulo: 'Gasto', icone: ICONES.menos, sinal: '− ', exemplo: 'Ex.: almoço' },
  ganho: { botao: 'Ganhei', titulo: 'Ganho', icone: ICONES.mais, sinal: '+ ', exemplo: 'Ex.: salário' },
  investimento: { botao: 'Investi', titulo: 'Investimento', icone: ICONES.investir, sinal: '', exemplo: 'Ex.: Tesouro Direto' },
};
const TEMPO_DESFAZER = 6000;

// O mês que está na tela ('AAAA-MM'). null = mês atual
let mesEscolhido = null;

// Usado pelo app quando o dia vira com ele aberto
export function reiniciarFinancas() {
  mesEscolhido = null;
}

const mesAtual = () => hoje().slice(0, 7);
const mesVizinho = (mes, quantidade) => somarMeses(`${mes}-01`, quantidade).slice(0, 7);
function escreverMes(mes) {
  const [ano, numero] = mes.split('-').map(Number);
  return nomeDoMes(ano, numero - 1);
}
function escreverDia(data) {
  if (data === hoje()) return 'hoje';
  if (data === somarDias(hoje(), -1)) return 'ontem';
  return formatarLonga(data);
}
const plural = (quantidade, um, varios) => `${quantidade} ${quantidade === 1 ? um : varios}`;

// Executa uma mudança no banco e avisa se algo der errado
async function tentar(operacao) {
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
function perguntar({ titulo, texto, opcoes }) {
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

// ================= A tela =================
export async function criarFinancas() {
  const raiz = el('div');

  async function desenhar() {
    const mes = mesEscolhido || mesAtual();
    const ehMesAtual = mes === mesAtual();
    const [lancamentos, futuros, categorias] = await Promise.all([
      listarLancamentosDoMes(mes), listarLancamentosDepoisDoMes(mesAtual()), listarCategorias(),
    ]);
    const nomeCategoria = id => categorias.find(c => c.id === id)?.nome || 'Sem categoria';
    const irPara = novoMes => { mesEscolhido = novoMes === mesAtual() ? null : novoMes; return desenhar(); };

    // Depois de salvar, mostra o mês em que o lançamento caiu
    const abrir = (tipo, lancamento) => abrirFormulario({
      tipo, lancamento, categorias,
      aoMudar: data => irPara(data ? data.slice(0, 7) : mes),
    });

    preencher(raiz,
      el('div', { class: 'mes-topo' },
        el('button', { class: 'botao-icone', 'aria-label': 'Mês anterior', onclick: () => irPara(mesVizinho(mes, -1)) }, icone(...ICONES.esquerda)),
        el('h2', {}, escreverMes(mes)),
        el('button', { class: 'botao-icone', 'aria-label': 'Próximo mês', onclick: () => irPara(mesVizinho(mes, 1)) }, icone(...ICONES.direita)),
      ),
      !ehMesAtual && el('button', { class: 'botao secundario largo voltar-mes', onclick: () => irPara(mesAtual()) }, 'Voltar para o mês atual'),
      cartaoResumo(lancamentos, ehMesAtual),
      el('div', { class: 'botoes-lancar' },
        Object.entries(TIPOS).map(([tipo, t]) =>
          el('button', { class: `botao-lancar ${tipo}`, onclick: () => abrir(tipo) }, icone(...t.icone), t.botao)),
      ),
      cartaoCategorias(lancamentos, nomeCategoria, () => abrirCategorias(desenhar)),
      cartaoComprometido(futuros, irPara),
      secaoLancamentos(lancamentos, nomeCategoria, abrir),
    );
  }

  await desenhar();
  return raiz;
}

const linhaValor = (nome, centavos, classe = '') =>
  el('div', { class: `linha-valor ${classe}` }, el('span', {}, nome), el('strong', {}, formatarReais(centavos)));

function cartaoResumo(lancamentos, ehMesAtual) {
  const total = resumir(lancamentos);
  const gastoHoje = somar(lancamentos.filter(l => l.data === hoje()), 'gasto');
  return el('div', { class: 'cartao cartao-financas' },
    el('p', { class: 'rotulo' }, 'Saldo do mês'),
    el('p', { class: `saldo ${total.saldo < 0 ? 'negativo' : ''}` }, formatarReais(total.saldo)),
    linhaValor('Ganhei', total.ganho),
    linhaValor('Gastei', total.gasto),
    linhaValor('Investi', total.investimento),
    ehMesAtual && linhaValor('Gastei hoje', gastoHoje, 'separada'),
  );
}

function cartaoCategorias(lancamentos, nomeCategoria, aoGerenciar) {
  const grupos = gastosPorCategoria(lancamentos);
  const total = somar(lancamentos, 'gasto');
  const maior = grupos.length ? grupos[0][1] : 1;
  return el('div', { class: 'cartao cartao-financas' },
    el('h3', {}, 'Gastos por categoria'),
    grupos.length === 0 && el('p', { class: 'dica' }, 'Nenhum gasto neste mês.'),
    grupos.map(([id, centavos]) => el('div', { class: 'categoria' },
      el('div', { class: 'linha-valor' },
        el('span', {}, nomeCategoria(id)),
        el('span', {}, el('strong', {}, formatarReais(centavos)), ` · ${Math.round(centavos / total * 100)}%`)),
      // A maior categoria ocupa a barra toda; as outras são proporcionais a ela
      el('div', { class: 'barra-categoria', 'aria-hidden': 'true' }, el('span', { style: `width:${centavos / maior * 100}%` })),
    )),
    el('button', { class: 'botao secundario largo', onclick: aoGerenciar }, 'Gerenciar categorias'),
  );
}

// Parcelas que caem nos meses depois do atual
function cartaoComprometido(futuros, irPara) {
  const meses = comprometidoPorMes(futuros);
  if (meses.length === 0) return null;
  const total = meses.reduce((soma, [, centavos]) => soma + centavos, 0);
  return el('div', { class: 'cartao cartao-financas' },
    el('h3', {}, 'Já comprometido'),
    el('p', { class: 'total-comprometido' }, formatarReais(total)),
    el('p', { class: 'dica' }, `Em parcelas do cartão, depois de ${escreverMes(mesAtual())}.`),
    el('details', {},
      el('summary', {}, `Ver por mês (${meses.length})`),
      meses.map(([mes, centavos]) => el('button', {
        class: 'linha-valor linha-mes',
        onclick: () => { irPara(mes); document.getElementById('conteudo').scrollTop = 0; },
      }, el('span', {}, escreverMes(mes)), el('strong', {}, formatarReais(centavos)))),
    ),
  );
}

function secaoLancamentos(lancamentos, nomeCategoria, abrir) {
  // Do dia mais novo para o mais antigo; no mesmo dia, o último lançado primeiro
  const ordenados = [...lancamentos].sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm));
  const dias = [...new Set(ordenados.map(l => l.data))];

  const detalhes = l => l.tipo !== 'gasto' ? TIPOS[l.tipo].botao : [
    nomeCategoria(l.categoria),
    PAGAMENTOS[l.pagamento],
    ehParcelado(l) && `${l.parcela}/${l.parcelas}`,
  ].filter(Boolean).join(' · ');

  return el('section', { class: 'secao-ajustes' },
    el('h2', {}, 'Lançamentos'),
    dias.length === 0 && el('div', { class: 'cartao estado-vazio' }, 'Nada lançado neste mês.'),
    dias.map(data => {
      const doDia = ordenados.filter(l => l.data === data);
      const gasto = somar(doDia, 'gasto');
      return el('div', { class: 'dia-financas' },
        el('div', { class: 'linha-valor' }, el('span', {}, escreverDia(data)), gasto > 0 && el('span', {}, `gastei ${formatarReais(gasto)}`)),
        el('div', { class: 'lista-ajustes' }, doDia.map(l => el('button', { class: 'linha-lancamento', onclick: () => abrir(l.tipo, l) },
          el('span', { class: `selo ${l.tipo}` }, icone(...TIPOS[l.tipo].icone)),
          el('span', { class: 'item-nome' }, l.descricao || TIPOS[l.tipo].titulo, el('small', {}, detalhes(l))),
          el('strong', {}, TIPOS[l.tipo].sinal + formatarReais(l.centavos)),
        ))),
      );
    }),
  );
}

// ================= Formulário (criar, editar e excluir) =================
async function abrirFormulario({ tipo, lancamento, categorias, aoMudar }) {
  const ehGasto = tipo === 'gasto';
  const parcelado = Boolean(lancamento) && ehParcelado(lancamento);
  const daCompra = parcelado ? await listarParcelasDaCompra(lancamento.compra) : [];
  const proximas = daCompra.filter(p => p.parcela > lancamento.parcela);

  // ----- Campos -----
  const campoValor = el('input', {
    type: 'text', inputMode: 'numeric', autocomplete: 'off', class: 'campo-valor',
    placeholder: formatarReais(0), value: lancamento ? formatarReais(lancamento.centavos) : '',
  });
  const campoDescricao = el('input', {
    type: 'text', maxLength: 80, autocomplete: 'off', placeholder: TIPOS[tipo].exemplo, value: lancamento?.descricao || '',
  });
  const campoData = el('input', { type: 'date', required: true, min: '2000-01-01', max: '2099-12-31', value: lancamento?.data || hoje() });
  const campoCategoria = el('select', {}, categorias.map(c =>
    el('option', { value: c.id, selected: c.id === lancamento?.categoria }, c.nome)));
  const pagamentos = Object.entries(PAGAMENTOS).map(([valor, nome]) => ({
    nome,
    botao: el('input', {
      type: 'radio', name: 'pagamento', value: valor,
      checked: valor === (lancamento?.pagamento || 'pix'),
      disabled: parcelado, // compra parcelada continua no cartão
    }),
  }));
  const campoNumero = valor => el('input', { type: 'number', inputMode: 'numeric', min: '1', max: String(MAXIMO_PARCELAS), value: String(valor) });
  const campoParcela = campoNumero(lancamento?.parcela || 1);
  const campoParcelas = campoNumero(lancamento?.parcelas || 1);
  campoParcela.disabled = parcelado;

  const rotuloValor = el('span');
  const previa = el('p', { class: 'dica' });
  const erro = el('p', { class: 'erro', role: 'alert' });
  const areaCartao = el('div', {},
    el('div', { class: 'duas-colunas' },
      el('label', { class: 'campo' }, el('span', {}, 'Parcela que estou pagando'), campoParcela),
      el('label', { class: 'campo' }, el('span', {}, 'Total de parcelas'), campoParcelas),
    ),
    previa,
  );

  function lerFormulario() {
    const pagamento = pagamentos.find(p => p.botao.checked).botao.value;
    return {
      tipo,
      centavos: lerCentavos(campoValor.value),
      descricao: campoDescricao.value.trim(),
      data: campoData.value,
      categoria: campoCategoria.value,
      pagamento,
      parcela: Number(campoParcela.value),
      parcelas: Number(campoParcelas.value),
    };
  }

  // Devolve a mensagem do primeiro problema encontrado (ou null)
  function acharErro(d) {
    if (d.centavos === 0) return 'Digite o valor.';
    if (!d.data || !campoData.checkValidity()) return 'Escolha uma data válida.';
    if (!ehGasto || d.pagamento !== 'cartao') return null;
    const inteiro = n => Number.isInteger(n) && n >= 1 && n <= MAXIMO_PARCELAS;
    if (!inteiro(d.parcela) || !inteiro(d.parcelas)) return `As parcelas vão de 1 a ${MAXIMO_PARCELAS}.`;
    if (d.parcela > d.parcelas) return `A parcela ${d.parcela} é maior que o total (${d.parcelas}).`;
    return null;
  }

  // Atualiza a parte do cartão e mostra o que vai ser criado
  function atualizar() {
    const d = lerFormulario();
    const cartao = ehGasto && d.pagamento === 'cartao';
    areaCartao.hidden = !cartao;
    rotuloValor.textContent = cartao && d.parcelas > 1 ? 'Valor da parcela' : 'Valor';
    erro.textContent = '';
    if (!cartao || acharErro(d)) { previa.textContent = ''; return; }
    if (parcelado) {
      previa.textContent = 'Ao salvar, você escolhe se muda só esta parcela ou também as próximas.';
      return;
    }
    const lista = montarLancamentos(d, { gerarId: () => '' });
    previa.textContent = lista.length === 1
      ? (d.parcelas === 1 ? 'À vista no cartão.' : 'Esta é a última parcela.')
      : `Vou lançar da parcela ${d.parcela} à ${d.parcelas}: ${lista.length} × ${formatarReais(d.centavos)} = `
        + `${formatarReais(lista.length * d.centavos)}, de ${escreverMes(d.data.slice(0, 7))} a ${escreverMes(lista.at(-1).data.slice(0, 7))}.`;
  }

  campoValor.addEventListener('input', () => {
    const centavos = lerCentavos(campoValor.value);
    campoValor.value = centavos ? formatarReais(centavos) : '';
  });

  // ----- Salvar -----
  let salvando = false;
  async function salvar() {
    const dados = lerFormulario();
    erro.textContent = acharErro(dados) || '';
    if (erro.textContent) { erro.scrollIntoView({ block: 'nearest' }); return; }

    let mudanca;
    if (!lancamento) {
      mudanca = { guardar: montarLancamentos(dados, { gerarId: novoId }) };
    } else {
      const alcance = await escolherAlcanceDaEdicao(dados);
      if (!alcance) return; // cancelou a pergunta: o formulário continua aberto
      mudanca = planejarEdicao({ alvo: lancamento, daCompra, dados, alcance, gerarId: novoId });
    }
    if (!await tentar(() => gravarLancamentos(mudanca))) return;
    janela.close();
    avisar(lancamento ? 'Alteração salva'
      : mudanca.guardar.length > 1 ? `${mudanca.guardar.length} parcelas lançadas` : 'Lançado ✓');
    await aoMudar(dados.data);
  }

  async function escolherAlcanceDaEdicao(dados) {
    if (!parcelado) return 'esta';
    const total = dados.parcelas;
    if (total !== lancamento.parcelas) {
      const diferenca = total - lancamento.parcelas;
      return perguntar({
        titulo: `Mudar de ${lancamento.parcelas} para ${total} parcelas?`,
        texto: (diferenca > 0
          ? `O app vai criar mais ${plural(diferenca, 'parcela', 'parcelas')} no fim.`
          : `As parcelas depois da ${total} serão apagadas.`)
          + ' As outras mudanças valem para esta e as próximas. As anteriores continuam com o mesmo valor.',
        opcoes: [{ rotulo: 'Mudar a compra', valor: 'proximas' }],
      });
    }
    if (proximas.length === 0) return 'esta';
    return perguntar({
      titulo: 'Mudar também as próximas?',
      texto: `Esta é a parcela ${lancamento.parcela} de ${lancamento.parcelas}. As anteriores não mudam.`,
      opcoes: [
        { rotulo: `Esta e as próximas (${proximas.length + 1})`, valor: 'proximas' },
        { rotulo: 'Só esta', valor: 'esta', classe: 'secundario' },
      ],
    });
  }

  // ----- Excluir -----
  async function excluir() {
    let apagados = [lancamento];
    if (proximas.length > 0) {
      const alcance = await perguntar({
        titulo: 'Excluir também as próximas?',
        texto: `Esta é a parcela ${lancamento.parcela} de ${lancamento.parcelas}. As anteriores não são apagadas.`,
        opcoes: [
          { rotulo: `Excluir esta e as próximas (${proximas.length + 1})`, valor: 'proximas', classe: 'perigo' },
          { rotulo: 'Excluir só esta', valor: 'esta', classe: 'perigo' },
        ],
      });
      if (!alcance) return;
      if (alcance === 'proximas') apagados = [lancamento, ...proximas];
    }
    if (!await tentar(() => gravarLancamentos({ apagar: apagados.map(l => l.id) }))) return;
    janela.close();
    avisar(apagados.length === 1 ? 'Lançamento excluído' : `${apagados.length} parcelas excluídas`, {
      duracao: TEMPO_DESFAZER,
      desfazer: async () => {
        if (await tentar(() => gravarLancamentos({ guardar: apagados }))) await aoMudar(lancamento.data);
      },
    });
    await aoMudar();
  }

  // Não deixa um toque duplo salvar ou excluir duas vezes
  const umaVez = funcao => async () => {
    if (salvando) return;
    salvando = true;
    try { await funcao(); } finally { salvando = false; }
  };

  const formulario = el('form', {
    noValidate: true, // as mensagens de erro são as nossas, em acharErro()
    oninput: atualizar,
    onsubmit: evento => { evento.preventDefault(); umaVez(salvar)(); },
  },
    el('h2', {}, lancamento ? `Editar ${TIPOS[tipo].titulo.toLowerCase()}` : TIPOS[tipo].botao),
    el('label', { class: 'campo' }, rotuloValor, campoValor),
    el('label', { class: 'campo' }, el('span', {}, 'Descrição'), campoDescricao),
    ehGasto && el('label', { class: 'campo' }, el('span', {}, 'Categoria'), campoCategoria),
    ehGasto && el('div', { class: 'campo' },
      el('span', {}, 'Forma de pagamento'),
      el('div', { class: 'opcoes-tipo tres' }, pagamentos.map(p => el('label', {}, p.botao, p.nome))),
    ),
    el('label', { class: 'campo' }, el('span', {}, 'Data'), campoData),
    areaCartao,
    erro,
    el('div', { class: 'dialog-botoes' },
      lancamento && el('button', { type: 'button', class: 'botao perigo', onclick: umaVez(excluir) }, 'Excluir'),
      el('button', { type: 'button', class: 'botao secundario', onclick: () => janela.close() }, 'Cancelar'),
      el('button', { type: 'submit', class: 'botao' }, 'Salvar'),
    ),
  );
  atualizar();
  const janela = abrirJanela(formulario);
  if (!lancamento) campoValor.focus();
}

// ================= Categorias =================
function abrirCategorias(aoMudar) {
  const lista = el('div', { class: 'lista-ajustes' });

  async function desenhar() {
    const categorias = await listarCategorias();
    preencher(lista, categorias.map(categoria => el('div', { class: 'linha-ajuste' },
      el('span', { class: 'item-nome' }, categoria.nome),
      el('button', { class: 'botao-icone', 'aria-label': `Renomear ${categoria.nome}`, onclick: () => abrirNome(categoria) }, icone(...ICONES.editar)),
      el('button', {
        class: 'botao-icone perigo', 'aria-label': `Excluir ${categoria.nome}`,
        disabled: categorias.length === 1, // precisa sobrar pelo menos uma
        onclick: () => excluir(categoria, categorias),
      }, icone(...ICONES.excluir)),
    )));
  }
  const atualizarTudo = () => Promise.all([desenhar(), aoMudar()]);

  // Criar (sem categoria) ou renomear
  function abrirNome(categoria) {
    const campo = el('input', { type: 'text', maxLength: 30, autocomplete: 'off', value: categoria?.nome || '' });
    const erro = el('p', { class: 'erro', role: 'alert' });
    let salvando = false;
    const janela = abrirJanela(el('form', {
      onsubmit: async evento => {
        evento.preventDefault();
        if (salvando) return;
        const nome = campo.value.trim();
        if (!nome) { erro.textContent = 'Digite um nome.'; return; }
        salvando = true;
        const categorias = await listarCategorias();
        if (categorias.some(c => c.id !== categoria?.id && c.nome.toLowerCase() === nome.toLowerCase())) {
          erro.textContent = 'Já existe uma categoria com esse nome.';
          salvando = false;
          return;
        }
        const nova = categoria || { id: novoId(), ordem: Math.max(-1, ...categorias.map(c => c.ordem)) + 1 };
        const deuCerto = await tentar(() => guardarCategoria({ ...nova, nome }));
        salvando = false;
        if (!deuCerto) return;
        janela.close();
        await atualizarTudo();
      },
    },
      el('h2', {}, categoria ? 'Renomear categoria' : 'Nova categoria'),
      el('label', { class: 'campo' }, el('span', {}, 'Nome'), campo),
      erro,
      el('div', { class: 'dialog-botoes' },
        el('button', { type: 'button', class: 'botao secundario', onclick: () => janela.close() }, 'Cancelar'),
        el('button', { type: 'submit', class: 'botao' }, 'Salvar'),
      ),
    ));
    campo.focus();
  }

  async function excluir(categoria, categorias) {
    const quantos = await contarGastosDaCategoria(categoria.id);
    const outras = categorias.filter(c => c.id !== categoria.id);
    // Sugere "Outros" como destino, se existir
    const sugerida = outras.find(c => c.nome.toLowerCase() === 'outros') || outras[0];
    const destino = el('select', {}, outras.map(c => el('option', { value: c.id, selected: c === sugerida }, c.nome)));

    const janela = abrirJanela(
      el('h2', {}, `Excluir "${categoria.nome}"?`),
      quantos === 0
        ? el('p', {}, 'Nenhum gasto usa esta categoria.')
        : el('div', {},
          el('p', {}, `${plural(quantos, 'gasto usa', 'gastos usam')} esta categoria, contando as parcelas. Nenhum será apagado.`),
          el('label', { class: 'campo' }, el('span', {}, 'Passar para'), destino)),
      el('div', { class: 'dialog-opcoes' },
        el('button', {
          class: 'botao perigo',
          onclick: async () => {
            janela.close();
            if (await tentar(() => excluirCategoria(categoria.id, destino.value))) avisar('Categoria excluída');
            await atualizarTudo();
          },
        }, quantos === 0 ? 'Excluir' : 'Passar os gastos e excluir'),
        el('button', { class: 'botao discreto', autofocus: true, onclick: () => janela.close() }, 'Cancelar'),
      ),
    );
  }

  const janela = abrirJanela(
    el('h2', {}, 'Categorias'),
    lista,
    el('div', { class: 'dialog-opcoes' },
      el('button', { class: 'botao', onclick: () => abrirNome() }, '+ Nova categoria'),
      el('button', { class: 'botao secundario', onclick: () => janela.close() }, 'Fechar'),
    ),
  );
  desenhar();
}
