/*
 * regras.js — Regras de negócio (sem interface, sem armazenamento).
 *
 * Tudo aqui é função pura: recebe o estado (config + movimentos) e devolve
 * números, validações ou novos movimentos. Isso permite testar as regras
 * isoladamente (ver testes/regras.test.js) e reutilizá-las em qualquer tela.
 *
 * Modelo de um movimento:
 *   {
 *     id, data: 'AAAA-MM-DD', criadoEm: timestamp,
 *     tipo: 'diaria' | 'poker' | 'outra_entrada' | 'saida' | 'transferencia' | 'sessao',
 *     caixa: 'banca' | 'contas' | 'reserva',
 *     valor: número com sinal (+ entra na caixa, − sai da caixa),
 *     nota: texto,
 *     grupo: id que liga movimentos de uma mesma operação (ex.: as 2 pernas de uma transferência),
 *     forcado: true quando o usuário forçou uma operação bloqueada,
 *     extra: dados específicos do tipo (bruto/uber da diária, torneios/buyins/retorno da sessão...)
 *   }
 */
(function (raiz) {
  'use strict';

  const CAIXAS = ['banca', 'contas', 'reserva'];

  const NOMES_CAIXA = { banca: 'Banca', contas: 'Contas', reserva: 'Reserva' };

  const NOMES_TIPO = {
    diaria: 'Diária',
    poker: 'Entrada de poker',
    outra_entrada: 'Outra entrada',
    saida: 'Saída',
    transferencia: 'Transferência',
    sessao: 'Sessão de poker',
  };

  // Categorias de entrada (de onde veio o dinheiro) e caixa sugerida para cada uma
  const CATEGORIAS_ENTRADA = {
    salario:   { nome: 'Salário / emprego', caixa: 'contas' },
    saldo_inicial: { nome: 'Saldo inicial (dinheiro que já tenho)', caixa: 'contas' },
    freela:    { nome: 'Bico / freela',     caixa: 'contas' },
    poker:     { nome: 'Poker (depósito/saque de site)', caixa: 'banca' },
    vendas:    { nome: 'Vendas',            caixa: 'contas' },
    presente:  { nome: 'Presente / ajuda',  caixa: 'contas' },
    rendimento:{ nome: 'Rendimentos',       caixa: 'reserva' },
    outros:    { nome: 'Outros',            caixa: 'contas' },
  };

  // Categorias de saída (para onde foi o dinheiro)
  const CATEGORIAS_SAIDA = {
    moradia:     'Moradia (aluguel, condomínio)',
    contas_casa: 'Contas da casa (luz, água, internet)',
    alimentacao: 'Alimentação / mercado',
    transporte:  'Transporte',
    saude:       'Saúde',
    educacao:    'Educação',
    lazer:       'Lazer',
    compras:     'Compras / roupas',
    dividas:     'Dívidas / parcelas',
    familia:     'Família',
    poker:       'Poker (despesa do jogo)',
    outros:      'Outros',
  };

  const CONFIG_PADRAO = {
    abi: 20,              // buy-in médio (R$)
    metaMensal: 4500,     // renda mensal desejada (R$)
    bancaAlvoBI: 200,     // banca alvo, em buy-ins
    reservaMeses: 3,      // reserva alvo, em meses da meta mensal
    diariaBruta: 200,     // valor padrão da diária
    uber: 50,             // custo padrão do Uber por diária
  };

  /* ---------- utilidades numéricas ---------- */

  // Arredonda em centavos para evitar 0,1 + 0,2 = 0,30000000004
  function centavos(v) {
    return Math.round((Number(v) || 0) * 100) / 100;
  }

  // Converte texto digitado em reais ("1.234,56", "1234.56", "R$ 50") em número
  function lerValor(texto) {
    if (typeof texto === 'number') return texto;
    if (texto == null) return NaN;
    let s = String(texto).replace(/[R$\s]/g, '').trim();
    if (!s) return NaN;
    const temVirgula = s.includes(',');
    if (temVirgula) {
      // padrão brasileiro: ponto = milhar, vírgula = decimal
      s = s.replace(/\./g, '').replace(',', '.');
    } else if ((s.match(/\./g) || []).length > 1 || /^\d{1,3}\.\d{3}$/.test(s)) {
      // "1.000.000" ou "4.500": no Brasil o ponto com 3 dígitos depois é separador de milhar
      s = s.replace(/\./g, '');
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  /* ---------- cálculos de saldo e indicadores ---------- */

  function saldos(movimentos) {
    const s = { banca: 0, contas: 0, reserva: 0 };
    for (const m of movimentos) s[m.caixa] = centavos(s[m.caixa] + m.valor);
    return s;
  }

  function bancaAlvoReais(config) {
    return centavos(config.abi * config.bancaAlvoBI);
  }

  function reservaAlvoReais(config) {
    return centavos(config.metaMensal * config.reservaMeses);
  }

  // Estatísticas das sessões de poker registradas
  function estatisticasPoker(movimentos) {
    let torneios = 0, buyins = 0, retorno = 0, sessoes = 0;
    for (const m of movimentos) {
      if (m.tipo !== 'sessao' || !m.extra) continue;
      sessoes += 1;
      torneios += m.extra.torneios;
      buyins += m.extra.buyins;
      retorno += m.extra.retorno;
    }
    const lucro = centavos(retorno - buyins);
    return {
      sessoes,
      torneios,
      buyins: centavos(buyins),
      retorno: centavos(retorno),
      lucro,
      abiReal: torneios ? centavos(buyins / torneios) : 0,
      roi: buyins ? lucro / buyins : 0, // fração (0,15 = 15%)
    };
  }

  // Resumo completo usado pelo dashboard
  function resumo(estado) {
    const { config, movimentos } = estado;
    const s = saldos(movimentos);
    const alvoBanca = bancaAlvoReais(config);
    const alvoReserva = reservaAlvoReais(config);
    const bancaBI = config.abi > 0 ? s.banca / config.abi : 0;
    const lucroAcimaAlvo = centavos(Math.max(0, s.banca - alvoBanca));
    return {
      saldos: s,
      total: centavos(s.banca + s.contas + s.reserva),
      bancaBI,
      bancaAlvoBI: config.bancaAlvoBI,
      bancaAlvo: alvoBanca,
      faltaBanca: centavos(Math.max(0, alvoBanca - s.banca)),
      faltaBancaBI: Math.max(0, config.bancaAlvoBI - bancaBI),
      progressoBanca: alvoBanca > 0 ? Math.min(1, Math.max(0, s.banca / alvoBanca)) : 0,
      bancaAbaixoAlvo: s.banca < alvoBanca,
      lucroAcimaAlvo,
      // Sugestão de salário: o lucro acima do alvo, limitado à meta mensal
      salarioSugerido: centavos(Math.min(lucroAcimaAlvo, config.metaMensal)),
      reservaAlvo: alvoReserva,
      progressoReserva: alvoReserva > 0 ? Math.min(1, Math.max(0, s.reserva / alvoReserva)) : 0,
      faltaReserva: centavos(Math.max(0, alvoReserva - s.reserva)),
      reservaCompleta: s.reserva >= alvoReserva,
      poker: estatisticasPoker(movimentos),
    };
  }

  /* ---------- validação de operações ---------- */

  /*
   * Cada validação devolve:
   *   { ok: true }                                    -> pode salvar
   *   { ok: false, erro: '...' }                      -> erro simples (não pode forçar)
   *   { ok: false, bloqueio: { titulo, mensagem } }   -> regra bloqueou, mas o usuário pode forçar
   */

  function validarValor(valor) {
    if (!Number.isFinite(valor) || valor <= 0) {
      return { ok: false, erro: 'Digite um valor maior que zero.' };
    }
    return null;
  }

  // Saída de uma caixa (conta, despesa, retirada)
  function validarSaida(estado, { caixa, valor, categoria }) {
    const e = validarValor(valor);
    if (e) return e;
    const s = saldos(estado.movimentos);
    if (valor > s[caixa] + 0.001) {
      return { ok: false, erro: `Saldo insuficiente em ${NOMES_CAIXA[caixa]}: há só ${moeda(s[caixa])}.` };
    }
    // Da banca só pode sair dinheiro para o próprio poker (saque de site, despesa do jogo)
    if (caixa === 'banca' && categoria !== 'poker') {
      return {
        ok: false,
        bloqueio: {
          titulo: 'A banca não paga contas',
          mensagem:
            'A banca é só para jogar. Se você está precisando tirar dinheiro dela para pagar conta, ' +
            'é sinal de que o seu ABI está alto demais para o seu momento. Considere baixar o ABI ' +
            'e pagar essa conta com o caixa Contas ou a Reserva.',
        },
      };
    }
    return { ok: true };
  }

  // Transferência entre caixas. Saindo da banca, é tratada como saque de salário/lucro.
  function validarTransferencia(estado, { de, para, valor }) {
    if (de === para) return { ok: false, erro: 'Escolha caixas diferentes para origem e destino.' };
    const e = validarValor(valor);
    if (e) return e;
    const s = saldos(estado.movimentos);
    if (valor > s[de] + 0.001) {
      return { ok: false, erro: `Saldo insuficiente em ${NOMES_CAIXA[de]}: há só ${moeda(s[de])}.` };
    }
    if (de === 'banca') {
      const alvo = bancaAlvoReais(estado.config);
      const depois = centavos(s.banca - valor);
      if (depois < alvo) {
        const disponivel = Math.max(0, centavos(s.banca - alvo));
        return {
          ok: false,
          bloqueio: {
            titulo: 'Salário só sai do lucro acima do alvo',
            mensagem:
              `Com esse saque a banca ficaria em ${moeda(depois)}, abaixo da banca alvo de ${moeda(alvo)} ` +
              `(${estado.config.bancaAlvoBI} buy-ins). Hoje você pode tirar no máximo ${moeda(disponivel)} ` +
              'sem enfraquecer a banca.',
          },
        };
      }
    }
    return { ok: true };
  }

  function validarSessao({ torneios, buyins, retorno }) {
    if (!Number.isInteger(torneios) || torneios <= 0) {
      return { ok: false, erro: 'Informe quantos torneios você jogou (número inteiro maior que zero).' };
    }
    if (!Number.isFinite(buyins) || buyins <= 0) {
      return { ok: false, erro: 'Informe o total gasto em buy-ins (maior que zero).' };
    }
    if (!Number.isFinite(retorno) || retorno < 0) {
      return { ok: false, erro: 'Informe o retorno da sessão (zero se não premiou).' };
    }
    return { ok: true };
  }

  function validarDiaria({ bruto, uber }) {
    if (!Number.isFinite(bruto) || bruto <= 0) return { ok: false, erro: 'Informe o valor bruto da diária.' };
    if (!Number.isFinite(uber) || uber < 0) return { ok: false, erro: 'O Uber não pode ser negativo.' };
    if (uber >= bruto) return { ok: false, erro: 'O Uber não pode ser maior ou igual à diária.' };
    return { ok: true };
  }

  /* ---------- criação de movimentos ---------- */

  let contador = 0;
  function novoId() {
    contador += 1;
    return Date.now().toString(36) + '-' + contador.toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  function base(data, nota, forcado) {
    return { data, nota: (nota || '').trim(), criadoEm: Date.now(), forcado: !!forcado };
  }

  // Cada "criar" devolve uma LISTA de movimentos que formam uma única operação (um grupo)
  function criarDiaria({ data, bruto, uber, comida=0, nota }) {
    const grupo = novoId();
    const liquido = centavos(bruto - uber - comida);
    return [{
      ...base(data, nota), id: novoId(), grupo, tipo: 'diaria', caixa: 'contas', valor: liquido,
      extra: { comida:centavos(comida), bruto: centavos(bruto), uber: centavos(uber) },
    }];
  }

  // Entrada avulsa. A categoria 'poker' vira o tipo 'poker'; as demais, 'outra_entrada'.
  function criarEntrada({ data, categoria = 'outros', caixa, valor, nota }) {
    const grupo = novoId();
    const tipo = categoria === 'poker' ? 'poker' : 'outra_entrada';
    return [{ ...base(data, nota), id: novoId(), grupo, tipo, caixa, valor: centavos(valor), extra: { categoria } }];
  }

  function criarSaida({ data, caixa, valor, categoria, nota, forcado }) {
    const grupo = novoId();
    return [{
      ...base(data, nota, forcado), id: novoId(), grupo, tipo: 'saida', caixa, valor: -centavos(valor),
      extra: { categoria },
    }];
  }

  function criarTransferencia({ data, de, para, valor, nota, forcado }) {
    const grupo = novoId();
    const v = centavos(valor);
    return [
      { ...base(data, nota, forcado), id: novoId(), grupo, tipo: 'transferencia', caixa: de, valor: -v, extra: { de, para } },
      { ...base(data, nota, forcado), id: novoId(), grupo, tipo: 'transferencia', caixa: para, valor: v, extra: { de, para } },
    ];
  }

  // A sessão entra na banca como um único movimento com o resultado (retorno − buy-ins)
  function criarSessao({ data, torneios, buyins, retorno, nota, site='', horas=0 }) {
    const grupo = novoId();
    const lucro = centavos(retorno - buyins);
    return [{
      ...base(data, nota), id: novoId(), grupo, tipo: 'sessao', caixa: 'banca', valor: lucro,
      extra: { site:site.trim(), horas, torneios, buyins: centavos(buyins), retorno: centavos(retorno), lucro, roi: buyins ? lucro / buyins : 0 },
    }];
  }

  // Desfazer: remove a operação (grupo) registrada por último.
  // Os movimentos são sempre acrescentados no fim da lista, então o último da lista é o mais recente.
  function desfazerUltimo(movimentos) {
    if (!movimentos.length) return { movimentos, removidos: [] };
    const ultimo = movimentos[movimentos.length - 1];
    const removidos = movimentos.filter((m) => m.grupo === ultimo.grupo);
    return { movimentos: movimentos.filter((m) => m.grupo !== ultimo.grupo), removidos };
  }

  /* ---------- histórico e gráficos ---------- */

  function ordenarRecentes(movimentos) {
    return [...movimentos].sort((a, b) => (b.data.localeCompare(a.data)) || (b.criadoEm - a.criadoEm));
  }

  function filtrar(movimentos, { texto, caixa, de, ate, tipo } = {}) {
    const t = (texto || '').trim().toLowerCase();
    return ordenarRecentes(movimentos).filter((m) => {
      if (caixa === 'financas') { if (m.caixa === 'banca') return false; }      // área Finanças = Contas + Reserva
      else if (caixa && caixa !== 'todas' && m.caixa !== caixa) return false;
      if (tipo && tipo !== 'todos' && m.tipo !== tipo) return false;
      if (de && m.data < de) return false;
      if (ate && m.data > ate) return false;
      if (t) {
        const alvo = [m.nota, NOMES_TIPO[m.tipo], NOMES_CAIXA[m.caixa], m.data, String(Math.abs(m.valor))]
          .join(' ').toLowerCase();
        if (!alvo.includes(t)) return false;
      }
      return true;
    });
  }

  // Saldo da banca ao fim de cada dia com movimento (para o gráfico de linha)
  function evolucaoBanca(movimentos) {
    const porDia = new Map();
    for (const m of movimentos) {
      if (m.caixa !== 'banca') continue;
      porDia.set(m.data, centavos((porDia.get(m.data) || 0) + m.valor));
    }
    const dias = [...porDia.keys()].sort();
    let acumulado = 0;
    return dias.map((d) => {
      acumulado = centavos(acumulado + porDia.get(d));
      return { data: d, saldo: acumulado };
    });
  }

  // Lucro do poker (sessões) e diárias líquidas por mês de um ano
  function porMes(movimentos, ano) {
    const meses = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, lucroPoker: 0, diarias: 0 }));
    for (const m of movimentos) {
      if (!m.data.startsWith(String(ano))) continue;
      const i = Number(m.data.slice(5, 7)) - 1;
      if (m.tipo === 'sessao') meses[i].lucroPoker = centavos(meses[i].lucroPoker + m.valor);
      if (m.tipo === 'diaria') meses[i].diarias = centavos(meses[i].diarias + m.valor);
    }
    return meses;
  }

  /* ---------- finanças do mês (visão geral, não só poker) ---------- */

  // Transferências não são renda nem gasto: só mudam o dinheiro de caixa.
  function ehEntrada(m) { return m.tipo === 'diaria' || m.tipo === 'poker' || m.tipo === 'outra_entrada'; }

  /*
   * Resumo de um mês ('AAAA-MM') da área FINANÇAS (caixas Contas e Reserva).
   * A Banca fica de fora: depósitos e sessões de poker não são renda da vida.
   * O que liga as duas áreas são as transferências:
   *   Banca -> Contas/Reserva  conta como entrada ("Salário do poker")
   *   Contas/Reserva -> Banca  conta como saída ("Enviado para a banca")
   * Transferência entre Contas e Reserva não é renda nem gasto.
   */
  function resumoMes(movimentos, anoMes) {
    return resumoPeriodo(movimentos, `${anoMes}-01`, `${anoMes}-31`);
  }

  // Mesmo resumo, para qualquer período (datas AAAA-MM-DD, inclusivas)
  function resumoPeriodo(movimentos, de, ate) {
    let entradas = 0, saidas = 0, poker = 0, diarias = 0;
    const gastos = {};
    const origens = {};
    const somar = (obj, k, v) => { obj[k] = centavos((obj[k] || 0) + v); };
    for (const m of movimentos) {
      if (m.data < de || m.data > ate) continue;
      const ex = m.extra || {};
      if (m.tipo === 'sessao') { poker += m.valor; continue; }
      if (m.caixa === 'banca') continue;
      if (ex.categoria === 'saldo_inicial') continue; // dinheiro que já existia, não é renda
      if (m.tipo === 'diaria' || m.tipo === 'outra_entrada' || m.tipo === 'poker') {
        entradas += m.valor;
        somar(origens, m.tipo === 'diaria' ? 'diaria' : ex.categoria || 'outros', m.valor);
        if (m.tipo === 'diaria') diarias += m.valor;
      } else if (m.tipo === 'saida') {
        saidas += -m.valor;
        somar(gastos, ex.categoria || 'outros', -m.valor);
      } else if (m.tipo === 'transferencia') {
        if (m.valor > 0 && ex.de === 'banca') { entradas += m.valor; somar(origens, 'salario_poker', m.valor); }
        if (m.valor < 0 && ex.para === 'banca') { saidas += -m.valor; somar(gastos, 'para_banca', -m.valor); }
      }
    }
    entradas = centavos(entradas); saidas = centavos(saidas);
    const nomeGasto = (cat) => cat==='transferencia_externa'?'Transferências': (cat === 'para_banca' ? 'Enviado para a banca' : CATEGORIAS_SAIDA[cat] || cat);
    const listaGastos = Object.entries(gastos).map(([cat, valor]) => ({ cat, nome: nomeGasto(cat), valor }))
      .sort((a, b) => b.valor - a.valor);
    return {
      entradas, saidas, saldo: centavos(entradas - saidas), lucroPoker: centavos(poker), diarias: centavos(diarias),
      gastos: listaGastos, origens,
    };
  }

  // Entradas e saídas por mês do ano (gráfico de fluxo)
  function fluxoPorMes(movimentos, ano) {
    return Array.from({ length: 12 }, (_, i) => {
      const r = resumoMes(movimentos, `${ano}-${String(i + 1).padStart(2, '0')}`);
      return { mes: i + 1, entradas: r.entradas, saidas: r.saidas, lucroPoker: r.lucroPoker };
    });
  }

  /* ---------- relatórios ---------- */

  // Último dia do mês ('AAAA-MM' -> 'AAAA-MM-DD')
  function fimDoMes(anoMes) {
    const [a, m] = anoMes.split('-').map(Number);
    return `${anoMes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`;
  }

  /*
   * Relatório completo de um período: finanças (Contas + Reserva), diárias, poker e patrimônio.
   * de/ate: 'AAAA-MM-DD' (inclusivos).
   */
  function relatorio(movimentos, de, ate) {
    const doPeriodo = movimentos.filter((m) => m.data >= de && m.data <= ate);
    const fin = resumoPeriodo(movimentos, de, ate);

    // Diárias: dias trabalhados, bruto, Uber e líquido
    const ds = doPeriodo.filter((m) => m.tipo === 'diaria');
    const diasTrabalhados = new Set(ds.map((m) => m.data)).size;
    const diarias = {
      quantidade: ds.length,
      dias: diasTrabalhados,
      bruto: centavos(ds.reduce((t, m) => t + ((m.extra && m.extra.bruto) || 0), 0)),
      comida: centavos(ds.reduce((t,m)=>t+(m.extra?.comida||0),0)),
      uber: centavos(ds.reduce((t, m) => t + ((m.extra && m.extra.uber) || 0), 0)),
      liquido: centavos(ds.reduce((t, m) => t + m.valor, 0)),
    };

    // Poker: estatísticas das sessões, melhor e pior sessão, salário tirado da banca
    const sessoes = doPeriodo.filter((m) => m.tipo === 'sessao');
    const ordenadas = [...sessoes].sort((x, y) => y.valor - x.valor);
    const salarioPoker = centavos(doPeriodo
      .filter((m) => m.tipo === 'transferencia' && m.caixa === 'banca' && m.valor < 0)
      .reduce((t, m) => t - m.valor, 0));
    const poker = {
      ...estatisticasPoker(sessoes),
      melhor: ordenadas[0] || null,
      pior: ordenadas.length ? ordenadas[ordenadas.length - 1] : null,
      sessoesPositivas: sessoes.filter((m) => m.valor > 0).length,
      saquesDaBanca: salarioPoker,
    };

    const inicio = saldos(movimentos.filter((m) => m.data < de));
    const fim = saldos(movimentos.filter((m) => m.data <= ate));
    const total = (x) => centavos(x.banca + x.contas + x.reserva);

    return {
      de, ate,
      financas: { ...fin, taxaPoupanca: fin.entradas > 0 ? fin.saldo / fin.entradas : 0 },
      diarias,
      poker,
      patrimonio: {
        inicio, fim,
        totalInicio: total(inicio),
        totalFim: total(fim),
        variacao: centavos(total(fim) - total(inicio)),
      },
      movimentos: ordenarRecentes(doPeriodo),
    };
  }

  // Tabela do ano, mês a mês
  function relatorioAno(movimentos, ano) {
    return Array.from({ length: 12 }, (_, i) => {
      const anoMes = `${ano}-${String(i + 1).padStart(2, '0')}`;
      const r = resumoMes(movimentos, anoMes);
      const fim = saldos(movimentos.filter((m) => m.data <= fimDoMes(anoMes)));
      return {
        mes: i + 1, entradas: r.entradas, saidas: r.saidas, sobra: r.saldo, lucroPoker: r.lucroPoker,
        patrimonio: centavos(fim.banca + fim.contas + fim.reserva),
      };
    });
  }

  // Planilha (CSV) no formato que o Excel em português abre direto: ";" e vírgula decimal
  function daBanca(m) {
    return m.caixa==='banca' || m.tipo==='sessao' || m.tipo==='poker' ||
      m.extra?.de==='banca' || m.extra?.para==='banca' || m.extra?.categoria==='poker';
  }

  // Preserva o impacto na conta pessoal sem expor os detalhes da outra área.
  function pessoais(movimentos) {
    return movimentos.filter(m=>m.caixa!=='banca').map(m=>{
      if(!daBanca(m))return m;
      return {...m, reservado:true, nota:'', tipo:m.valor<0?'saida':'outra_entrada',
        extra:{categoria:'transferencia_externa'}};
    });
  }

  function csvMovimentos(movimentos, pessoal=false) {
    const celula = (v) => {
      const t = String(v ?? '');
      return /[";\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    const num = (v) => (Number(v) || 0).toFixed(2).replace('.', ',');
    const linhas = [['Data', 'Tipo', 'Caixa', 'Categoria', 'Valor (R$)', 'Nota', 'Forçada', 'Torneios', 'Buy-ins (R$)', 'Retorno (R$)']];
    for (const m of [...movimentos].sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm - b.criadoEm)) {
      const ex = m.extra || {};
      let cat = '';
      if (m.tipo === 'saida') cat = CATEGORIAS_SAIDA[ex.categoria] || ex.categoria || '';
      else if (m.tipo === 'outra_entrada' || m.tipo === 'poker') cat = (CATEGORIAS_ENTRADA[ex.categoria] || {}).nome || '';
      else if (m.tipo === 'transferencia') cat = `${NOMES_CAIXA[ex.de]} → ${NOMES_CAIXA[ex.para]}`;
      else if (m.tipo === 'diaria') cat = `Bruto ${num(ex.bruto)} − Uber ${num(ex.uber)} − alimentação ${num(ex.comida)}`;
      if(m.reservado)cat='Transferência';
      linhas.push([
        m.data.split('-').reverse().join('/'), NOMES_TIPO[m.tipo], NOMES_CAIXA[m.caixa], cat, num(m.valor), m.nota || '',
        m.forcado ? 'sim' : '', m.tipo === 'sessao' ? ex.torneios : '', m.tipo === 'sessao' ? num(ex.buyins) : '',
        m.tipo === 'sessao' ? num(ex.retorno) : '',
      ]);
    }
    return '\ufeff' + linhas.map((l) => (pessoal?l.slice(0,7):l).map(celula).join(';')).join('\r\n');
  }

  /* ---------- sincronização entre aparelhos ---------- */

  /*
   * Junta o estado deste aparelho com o da nuvem sem perder nada:
   *  - movimentos: união pelos ids (o que foi lançado no PC e no celular fica tudo);
   *  - removidos: lista de ids desfeitos/apagados em qualquer aparelho ("lápides"),
   *    para que um desfazer no celular também some no PC;
   *  - config: vale a que foi alterada por último (configEm).
   */
  function mesclar(a, b) {
    if (!b) return a;
    if (!a) return b;
    const removidos = [...new Set([...(a.removidos || []), ...(b.removidos || [])])];
    const fora = new Set(removidos);
    const porId = new Map();
    for (const m of [...(a.movimentos || []), ...(b.movimentos || [])]) {
      const outro=porId.get(m.id);
      if (!fora.has(m.id) && (!outro || m.criadoEm>outro.criadoEm)) porId.set(m.id, m);
    }
    const movimentos = [...porId.values()].sort((x, y) => (x.criadoEm - y.criadoEm) || String(x.id).localeCompare(String(y.id)));
    const usarB = (b.configEm || 0) > (a.configEm || 0);
    return {
      versao: a.versao || b.versao,
      config: usarB ? b.config : a.config,
      configEm: usarB ? b.configEm || 0 : a.configEm || 0,
      planos: Planejamento.juntar(a.planos,b.planos),
      movimentos,
      removidos,
    };
  }

  // Compara dois estados pelo conteúdo (para saber se precisa enviar ou atualizar a tela)
  function mesmoConteudo(a, b) {
    if (!a || !b) return false;
    const chave = (e) => JSON.stringify([Object.entries(e.planos||{}).sort(),e.config, e.configEm || 0, (e.movimentos || []).map((m) => [m.id,m.criadoEm]), [...(e.removidos || [])].sort()]);
    return chave(a) === chave(b);
  }

  /* ---------- formatação ---------- */

  function moeda(v) {
    return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function percentual(fracao, casas = 1) {
    return ((Number(fracao) || 0) * 100).toLocaleString('pt-BR', {
      minimumFractionDigits: casas, maximumFractionDigits: casas,
    }) + '%';
  }

  function numero(v, casas = 1) {
    return (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas });
  }

  const Regras = { daBanca, pessoais,
    CAIXAS, NOMES_CAIXA, NOMES_TIPO, CONFIG_PADRAO, CATEGORIAS_ENTRADA, CATEGORIAS_SAIDA,
    resumoMes, resumoPeriodo, fluxoPorMes, relatorio, relatorioAno, csvMovimentos, fimDoMes,
    centavos, lerValor, saldos, bancaAlvoReais, reservaAlvoReais, estatisticasPoker, resumo,
    validarSaida, validarTransferencia, validarSessao, validarDiaria,
    criarDiaria, criarEntrada, criarSaida, criarTransferencia, criarSessao, desfazerUltimo, mesclar, mesmoConteudo,
    ordenarRecentes, filtrar, evolucaoBanca, porMes,
    moeda, percentual, numero,
  };

  // Funciona no navegador (window.Regras) e no Node (para os testes)
  if (typeof module !== 'undefined' && module.exports) module.exports = Regras;
  else raiz.Regras = Regras;
})(typeof window !== 'undefined' ? window : globalThis);

