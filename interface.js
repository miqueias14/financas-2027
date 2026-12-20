/*
 * ui.js — Interface: desenha as telas, abre os formulários e liga os botões.
 *
 * Não contém regra de negócio: toda conta e validação vem de Regras (regras.js),
 * e todo salvamento passa por Dados (dados.js).
 */
(function () {
  'use strict';

  const R = window.Regras;
  const D = window.Dados;
  const G = window.Graficos;


  window.addEventListener('storage', ev=>{
    if(ev.key==='poker-financas-nuvem' && JSON.parse(ev.newValue||'null')?.sessao?.user_id!==JSON.parse(ev.oldValue||'null')?.sessao?.user_id)location.reload();
  });
  if(!Nuvem.logado()){
    const login=document.getElementById('login');
    if(localStorage.getItem('legado-sem-conta') && localStorage.getItem('poker-financas-2027')){
      const chave='poker-financas-trava';
      login.insertAdjacentHTML('afterend','<details><summary>Recuperar dados locais anteriores</summary><p>Baixe o arquivo e importe em Ajustes após entrar na conta correta.</p><form class="form" id="legado">'+(localStorage.getItem(chave)?'<label>Senha local anterior<input type="password" required name="senha"></label>':'')+'<button class="btn">Baixar backup antigo</button></form></details>');
      document.getElementById('legado').onsubmit=async ev=>{
        ev.preventDefault();
        const trava=JSON.parse(localStorage.getItem(chave));
        if(trava && !(await Trava.conferir(ev.target.elements.senha.value,trava)))return alert('Senha local incorreta.');
        D.exportar(JSON.parse(localStorage.getItem('poker-financas-2027')));
        ev.target.reset();
      };
    }
    login.onsubmit=async ev=>{
      ev.preventDefault();
      const aviso=document.getElementById('aviso-login');
      const {email,senha}=Object.fromEntries(new FormData(login));
      const criar=ev.submitter?.value==='criar';
      if(criar && senha.length<8){aviso.textContent='Use pelo menos 8 caracteres.';return}
      login.querySelectorAll('button').forEach(b=>b.disabled=true);
      aviso.textContent='Conectando…';
      try{
        const r=criar?await Nuvem.criarConta(email.trim(),senha):await Nuvem.entrar(email.trim(),senha);
        if(r?.precisaConfirmar){aviso.textContent='Confirme o cadastro pelo e-mail e depois entre.';return}
        location.reload();
      }catch(err){aviso.textContent=err.message}
      finally{login.querySelectorAll('button').forEach(b=>b.disabled=false)}
    };
    return;
  }
  let estado = D.carregar();
  document.body.classList.remove('autenticando');

  /* ---------- utilidades ---------- */

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

  // Escapa texto digitado pelo usuário antes de colocar no HTML
  function esc(t) {
    return String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // Data de hoje no fuso do aparelho, no formato AAAA-MM-DD
  function hoje() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function dataBR(iso) {
    return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  }

  // Número para dentro de um campo: 150 -> "150", 12.5 -> "12,50"
  function paraCampo(v) {
    if (!v && v !== 0) return '';
    return Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ',');
  }

  function nomeMes(anoMes) {
    const [a, m] = anoMes.split('-').map(Number);
    const n = new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
    return n.charAt(0).toUpperCase() + n.slice(1) + ' de ' + a;
  }

  function salvarEstado(limpar=false) {
    if (!D.salvar(estado,limpar)) toast('Não consegui salvar neste aparelho. Exporte um backup em Ajustes.', { erro: true });
    window.Nuvem.agendar(); // envia para a nuvem se estiver conectada (sem internet, fica para depois)
  }

  /* ---------- aviso rápido (toast) ---------- */

  let timerToast;
  function toast(msg, { desfazer = false, erro = false } = {}) {
    const t = $('#toast');
    $('#toast-msg').textContent = msg;
    $('#toast-desfazer').hidden = !desfazer;
    t.classList.toggle('erro', erro);
    t.hidden = false;
    clearTimeout(timerToast);
    timerToast = setTimeout(() => { t.hidden = true; }, desfazer ? 6000 : 3500);
  }

  /* ---------- registrar / desfazer ---------- */

  function registrar(movimentos, mensagem) {
    const antigo=formAtual?.antigo;
    if(antigo){
      const grupo=estado.movimentos.filter(m=>m.grupo===antigo.grupo);
      estado.movimentos=estado.movimentos.filter(m=>m.grupo!==antigo.grupo);
      estado.removidos.push(...grupo.map(m=>m.id));
      estado.planos ||= {};
      const id='edicao-'+antigo.grupo;
      estado.planos[id]={id,tipo:'edicao',em:Date.now(),grupo};
      if(antigo.parcela)movimentos[0].parcela=antigo.parcela;
    }
    estado.movimentos.push(...movimentos);
    salvarEstado();
    renderTudo();
    toast('✓ ' + mensagem, { desfazer: !antigo });
  }

  function descrever(movs) {
    const m = movs[0];
    if (!m) return '';
    if (m.tipo === 'transferencia') return `transferência de ${R.moeda(Math.abs(m.valor))}`;
    return `${R.NOMES_TIPO[m.tipo].toLowerCase()} de ${R.moeda(Math.abs(m.valor))}`;
  }

  function desfazer() {
    const {removidos}=R.desfazerUltimo(movimentosDaArea());
    const movimentos=estado.movimentos.filter(m=>!removidos.includes(m));
    if (!removidos.length) return toast('Não há nada para desfazer.');
    estado.planos ||= {};
    const id='lixo-'+removidos[0].grupo;
    estado.planos[id]={id,tipo:'lixeira',grupo:removidos,em:Date.now()};
    estado.movimentos = movimentos;
    // guarda os ids desfeitos para que o desfazer também valha nos outros aparelhos
    estado.removidos = [...(estado.removidos || []), ...removidos.map((m) => m.id)];
    salvarEstado();
    renderTudo();
    $('#toast-desfazer').hidden = true;
    toast('Desfeito: ' + descrever(removidos));
  }

  /* ==========================================================================
     ÁREA FINANÇAS (Contas + Reserva: vida, salário, gastos)
     ========================================================================== */

  function alertasHTML(lista) {
    return lista.map(([cls, t, m]) =>
      `<div class="alerta ${cls}"><span>${cls === 'bom' ? '👋' : cls === 'aviso' ? '⚠️' : '🚨'}</span><div><b>${esc(t)}</b>${esc(m)}</div></div>`).join('');
  }

  function caixaHTML(k, valor, sub) {
    return `
      <div class="caixa c-${k}">
        <div><div class="rotulo">${R.NOMES_CAIXA[k]}</div><div class="valor ${valor < 0 ? 'neg' : ''}">${R.moeda(valor)}</div></div>
        <div class="sub">${esc(sub)}</div>
      </div>`;
  }

  // Cabeçalho comum: total geral e botão desfazer
  const pessoais=()=>R.pessoais(estado.movimentos);
  const movimentosDaArea=()=>estado.movimentos.filter(m=>R.daBanca(m)===(telaAtual==='poker'));
  function renderTopo() {
    const r = R.resumo(estado);
    $('#topo-total').textContent = telaAtual==='poker'?'Banca: '+R.moeda(r.saldos.banca):'Contas + Reserva: '+R.moeda(r.saldos.contas+r.saldos.reserva);
    $('#btn-desfazer').disabled = movimentosDaArea().length === 0;
  }

  function graficosPessoais(){
    const dias=Number($('.periodos [aria-pressed="true"]').dataset.dias);
    const mov=pessoais(), fim=hoje();
    const pontos=G.serieDiaria(mov,fim,dias);
    G.tendencia($('#evolucao-pessoal'),pontos);
    G.rosca($('#fatias-saidas'),R.resumoPeriodo(mov,pontos[0].data,fim).gastos);
  }

  function renderFinancas() {
    graficosPessoais();
    const r = R.resumo(estado);
    const c = estado.config;
    const s = r.saldos;
    $('#rotulo-diaria').textContent = `${R.moeda(c.diariaBruta - c.uber)} em Contas`;

    const alertas = [];
    if (pessoais().length === 0) {
      alertas.push(['bom', 'Bem-vindo!', 'Defina suas metas em Ajustes e registre o saldo inicial de Contas e Reserva em Entrada.']);
    } else {
      if (!r.reservaCompleta) {
        alertas.push(['aviso', 'Reserva incompleta',
          `Você tem ${R.percentual(r.progressoReserva, 0)} da reserva de ${R.numero(c.reservaMeses)} meses.`]);
      }
      if (s.contas < 0 || s.reserva < 0) alertas.push(['', 'Caixa negativa', 'Contas ou Reserva está negativa. Confira o histórico.']);
    }
    $('#alertas-financas').innerHTML = alertasHTML(alertas);

    $('#caixas-financas').innerHTML =
      caixaHTML('contas', s.contas, 'vida e contas') +
      caixaHTML('reserva', s.reserva, `${R.percentual(r.progressoReserva, 0)} do alvo`);

    // Mês atual
    const anoMes = hoje().slice(0, 7);
    const mes = R.resumoMes(pessoais(), anoMes);
    const progMeta = c.metaMensal > 0 ? Math.min(1, Math.max(0, mes.entradas / c.metaMensal)) : 0;
    const top = mes.gastos.slice(0, 3);
    $('#cartao-mes').innerHTML = `
      <h2>${esc(nomeMes(anoMes))}</h2>
      <div class="stats stats-mes">
        <div class="stat"><small>Entrou</small><b class="pos">${R.moeda(mes.entradas)}</b></div>
        <div class="stat"><small>Saiu</small><b class="neg">${R.moeda(mes.saidas)}</b></div>
        <div class="stat"><small>Sobrou</small><b class="${mes.saldo >= 0 ? 'pos' : 'neg'}">${R.moeda(mes.saldo)}</b></div>
      </div>
      <div class="linha-info" style="margin-top:.75rem"><span>Entradas x meta mensal</span><span>${R.moeda(mes.entradas)} de ${R.moeda(c.metaMensal)}</span></div>
      <div class="barra" style="--cor:var(--contas)"><div style="width:${progMeta * 100}%"></div></div>
      <div class="linha-info"><span>${top.length ? 'Maiores gastos: ' + top.map((g) => esc(g.nome.split(' (')[0]) + ' ' + R.moeda(g.valor)).join(' · ') : 'Sem gastos no mês'}</span></div>`;

    $('#cartao-reserva').innerHTML = `
      <h2>Reserva de emergência</h2>
      <div class="grande" style="color:var(--reserva)">${R.percentual(r.progressoReserva, 0)}</div>
      <div class="barra c-reserva"><div style="width:${r.progressoReserva * 100}%"></div></div>
      <div class="linha-info">
        <span>Alvo: ${R.moeda(r.reservaAlvo)} (${R.numero(c.reservaMeses)} meses da meta)</span>
        <span>${r.reservaCompleta ? '✓ Completa' : 'Faltam ' + R.moeda(r.faltaReserva)}</span>
      </div>`;

    // Gráficos da área Finanças
    const ano = escolherAno($('#g-ano'));
    const selMes = $('#g-mes');
    const mesSel = selMes.value && selMes.value.startsWith(String(ano)) ? selMes.value
      : (hoje().startsWith(String(ano)) ? hoje().slice(0, 7) : `${ano}-01`);
    selMes.innerHTML = G.MESES.map((n, i) => {
      const v = `${ano}-${String(i + 1).padStart(2, '0')}`;
      return `<option value="${v}" ${v === mesSel ? 'selected' : ''}>${n}/${String(ano).slice(2)}</option>`;
    }).join('');
    const fluxo = R.fluxoPorMes(pessoais(), ano);
    G.barrasMes($('#g-fluxo'), [
      { nome: 'Entradas', cor: G.COR.entradas, valores: fluxo.map((f) => f.entradas) },
      { nome: 'Saídas', cor: G.COR.saidas, valores: fluxo.map((f) => f.saidas) },
    ], { rotulo: 'Entradas e saídas por mês' });
    G.barrasHorizontais($('#g-gastos'), R.resumoMes(pessoais(), selMes.value).gastos);

    const ultimas = R.filtrar(pessoais(), { caixa: 'financas' }).slice(0, 5);
    $('#ultimas-financas').innerHTML = ultimas.length ? ultimas.map(itemMov).join('') : '<li class="vazio">Nada registrado ainda.</li>';
  }

  /* ==========================================================================
     ÁREA POKER (Banca, sessões, banca alvo, salário do jogo)
     ========================================================================== */

  let expandido=false;
  function renderPoker() {
    const r = R.resumo(estado);
    const c = estado.config;

    const alertas = [];
    if (r.bancaAbaixoAlvo) {
      alertas.push(['', 'Banca abaixo do alvo',
        `Faltam ${R.moeda(r.faltaBanca)} (${R.numero(r.faltaBancaBI)} buy-ins) para ${c.bancaAlvoBI} BI. Nada de salário saindo da banca por enquanto.`]);
    }
    if (!r.reservaCompleta && !r.bancaAbaixoAlvo) {
      alertas.push(['aviso', 'Não suba de ABI ainda', 'A reserva de emergência (área Finanças) ainda não está completa.']);
    }
    $('#alertas-poker').innerHTML = alertasHTML(alertas);

    $('#caixa-banca').innerHTML = caixaHTML('banca', r.saldos.banca, `${R.numero(r.bancaBI)} buy-ins de ${R.moeda(c.abi)}`);

    $('#cartao-banca-alvo').innerHTML = `
      <h2>Banca alvo</h2>
      <div class="grande" style="color:var(--banca)">${R.numero(r.bancaBI)} <small style="font-size:1rem;color:var(--suave)">de ${c.bancaAlvoBI} BI</small></div>
      <div class="barra c-banca"><div style="width:${r.progressoBanca * 100}%"></div></div>
      <div class="linha-info">
        <span>Alvo: ${R.moeda(r.bancaAlvo)} (ABI ${R.moeda(c.abi)})</span>
        <span>${r.bancaAbaixoAlvo ? 'Faltam ' + R.moeda(r.faltaBanca) : '✓ Alvo atingido'}</span>
      </div>`;

    const temLucro = r.lucroAcimaAlvo > 0;
    $('#cartao-lucro').innerHTML = `
      <h2>Lucro acima da banca alvo</h2>
      <div class="grande ${temLucro ? 'pos' : ''}">${R.moeda(r.lucroAcimaAlvo)}</div>
      <p class="dica">${temLucro
        ? `Pode virar salário ou reserva. Sugestão de salário: ${R.moeda(r.salarioSugerido)} (até a sua meta mensal).`
        : 'Salário do poker só sai do lucro que passar da banca alvo. Continue construindo a banca.'}</p>
      ${temLucro ? `<div class="linha-campos" style="margin-top:.75rem">
        <button class="btn btn-pequeno" data-salario="contas" style="border-color:var(--contas);color:var(--contas)">Salário → Contas</button>
        <button class="btn btn-pequeno" data-salario="reserva" style="border-color:var(--reserva);color:var(--reserva)">Lucro → Reserva</button>
      </div>` : ''}`;

    const p = r.poker;
    $('#stats-poker').innerHTML = [
      ['Sessões', R.numero(p.sessoes, 0), ''],
      ['Torneios', R.numero(p.torneios, 0), ''],
      ['ABI real', R.moeda(p.abiReal), ''],
      ['Investido', R.moeda(p.buyins), ''],
      ['Lucro total', R.moeda(p.lucro), p.lucro >= 0 ? 'pos' : 'neg'],
      ['ROI', R.percentual(p.roi), p.roi >= 0 ? 'pos' : 'neg'],
    ].map(([t, v, cls]) => `<div class="stat"><small>${t}</small><b class="${cls}">${v}</b></div>`).join('');

    // Gráficos da área Poker
    const ano = escolherAno($('#p-ano'));
    G.linha($('#g-banca'), R.evolucaoBanca(estado.movimentos).filter((x) => x.data.startsWith(String(ano))), R.bancaAlvoReais(c));
    G.barrasMes($('#g-lucro'), [{ nome: 'Lucro', cor: G.COR.banca, valores: R.porMes(estado.movimentos, ano).map((m) => m.lucroPoker) }],
      { corNegativa: G.COR.perigo, rotulo: 'Lucro do poker por mês' });

    const banco=estado.movimentos.filter(m=>R.daBanca(m) && (m.tipo!=='transferencia'||m.caixa==='banca'));
    const ultimas=R.ordenarRecentes(banco).slice(0, expandido?undefined:5);
    $('#ampliar').hidden=banco.length<=5;
    $('#ampliar').textContent=expandido?'Mostrar menos':'Ver tudo';
    const form=$('#ajuste-banca');
    for(const campo of ['abi','bancaAlvoBI'])form.elements[campo].value=paraCampo(c[campo]);
    const k=R.relatorio(estado.movimentos,ano+'-01-01',ano+'-12-31').poker;
    $('#arquivo-banca').insertAdjacentHTML('afterbegin',`      <article class="cartao">
        <h2>Resumo da banca · ${ano}</h2>
        <div class="r-linhas">
          ${linha('Sessões', `${R.numero(k.sessoes, 0)} (${R.numero(k.sessoesPositivas, 0)} no lucro)`)}
          ${linha('Torneios', R.numero(k.torneios, 0))}
          ${linha('ABI real', R.moeda(k.abiReal))}
          ${linha('Investido em buy-ins', R.moeda(k.buyins))}
          ${linha('Retorno', R.moeda(k.retorno))}
          ${linha('Lucro', R.moeda(k.lucro), sinal(k.lucro), true)}
          ${linha('ROI', k.buyins ? R.percentual(k.roi) : '—', sinal(k.roi))}
          ${k.melhor ? linha(`Melhor sessão (${dataBR(k.melhor.data)})`, R.moeda(k.melhor.valor), sinal(k.melhor.valor)) : ''}
          ${k.pior && k.sessoes > 1 ? linha(`Pior sessão (${dataBR(k.pior.data)})`, R.moeda(k.pior.valor), sinal(k.pior.valor)) : ''}
          ${linha('Tirado da banca (salário/reserva)', R.moeda(k.saquesDaBanca))}
        </div>
      </article>

`);
    $('#ultimas-poker').innerHTML = ultimas.length ? ultimas.map(itemMov).join('') : '<li class="vazio">Nenhuma sessão ainda.</li>';
  }

  // Preenche um seletor de ano e devolve o ano escolhido (padrão: o ano atual)
  function escolherAno(sel) {
    const anos = new Set([2027, Number(hoje().slice(0, 4))]);
    movimentosDaArea().forEach((m) => anos.add(Number(m.data.slice(0, 4))));
    const lista = [...anos].sort();
    const atual = Number(sel.value) || Number(hoje().slice(0, 4));
    sel.innerHTML = lista.map((a) => `<option ${a === atual ? 'selected' : ''}>${a}</option>`).join('');
    return Number(sel.value);
  }

  // Uma linha de movimento (usada no dashboard e no histórico)
  function itemMov(m) {
    const ex = m.extra || {};
    if(m.reservado)return '<li class="mov"><span></span><div>Transferência · '+R.NOMES_CAIXA[m.caixa]+'<div class="meta">'+dataBR(m.data)+'</div></div><b>'+R.moeda(m.valor)+'</b></li>';
    let titulo = R.NOMES_TIPO[m.tipo];
    let detalhe = '';
    if (m.tipo === 'diaria') detalhe = `Bruto ${R.moeda(ex.bruto)} − Uber ${R.moeda(ex.uber)} − alimentação ${R.moeda(ex.comida)}`;
    if (m.tipo === 'sessao') detalhe = `${ex.torneios} torneios · buy-ins ${R.moeda(ex.buyins)} · retorno ${R.moeda(ex.retorno)} · ROI ${R.percentual(ex.roi)}`;
    if (m.tipo === 'transferencia') titulo = `${R.NOMES_CAIXA[ex.de]} → ${R.NOMES_CAIXA[ex.para]}`;
    if (m.tipo === 'saida' && ex.categoria) titulo = (R.CATEGORIAS_SAIDA[ex.categoria] || 'Saída').split(' (')[0];
    if (m.tipo === 'outra_entrada' && ex.categoria) titulo = (R.CATEGORIAS_ENTRADA[ex.categoria] || {}).nome || titulo;
    const cls = m.valor >= 0 ? 'pos' : 'neg';
    return `
      <li class="mov c-${m.caixa}">
        <span class="tarja"></span>
        <div>
          <div class="titulo">${esc(titulo)}${m.forcado ? '<span class="selo forcado">FORÇADA</span>' : ''}</div>
          <div class="meta">${dataBR(m.data)} · <span class="selo caixa">${R.NOMES_CAIXA[m.caixa]}</span>${detalhe ? ' · ' + esc(detalhe) : ''}</div>
          ${m.nota ? `<div class="nota">${esc(m.nota)}</div>` : ''}
          ${(telaAtual==='historico'||telaAtual==='poker')?`<button class="mini" data-p="editar" data-id="${esc(m.id)}">Editar</button><button class="mini" data-p="excluir" data-id="${esc(m.grupo)}">Excluir</button>`:''}
        </div>
        <div class="v ${cls}">${m.valor >= 0 ? '+' : '−'} ${R.moeda(Math.abs(m.valor))}</div>
      </li>`;
  }

  /* ==========================================================================
     FORMULÁRIOS (folha que sobe de baixo)
     ========================================================================== */

  let formAtual = null; // { tipo, enviar(forcado) }

  function campoValor(nome, rotulo, valor = '', extra = '') {
    return `<label>${rotulo}<div class="campo-reais"><input name="${nome}" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${esc(paraCampo(valor))}" ${extra}></div></label>`;
  }
  function campoData(valor = hoje()) {
    return `<label>Data<input type="date" name="data" value="${valor}" required></label>`;
  }
  function campoNota(ph = 'Opcional') {
    return `<label>Nota<input name="nota" maxlength="140" autocomplete="off" placeholder="${esc(ph)}"></label>`;
  }
  function seletorCaixa(nome, marcada, titulo, caixas = telaAtual==='poker'?R.CAIXAS:['contas','reserva']) {
    return `<div><label style="margin-bottom:.3rem">${titulo}</label><div class="seletor ${caixas.length === 2 ? 'dois' : ''}">` + caixas.map((k) => `
      <input type="radio" name="${nome}" id="${nome}-${k}" value="${k}" ${k === marcada ? 'checked' : ''}>
      <label for="${nome}-${k}" class="c-${k}">${R.NOMES_CAIXA[k]}</label>`).join('') + '</div></div>';
  }
  function opcoes(obj, marcada, excluir = []) {
    return Object.entries(obj).filter(([k]) => !excluir.includes(k)).map(([k, v]) => `<option value="${k}" ${k === marcada ? 'selected' : ''}>${esc(typeof v === 'string' ? v : v.nome)}</option>`).join('');
  }
  const botaoSalvar = (txt) => `<p class="msg-erro" id="form-erro"></p><button class="btn btn-primario" type="submit">${txt}</button>`;

  // Lê os campos do formulário já convertidos
  function lerForm(form) {
    const dados = Object.fromEntries(new FormData(form).entries());
    return {
      ...dados,
      valor: R.lerValor(dados.valor),
      bruto: R.lerValor(dados.bruto),
      comida:R.lerValor(dados.comida||0), horas:R.lerValor(dados.horas||0),
      uber: R.lerValor(dados.uber),
      buyins: R.lerValor(dados.buyins),
      retorno: R.lerValor(dados.retorno),
      torneios: dados.torneios ? Number(String(dados.torneios).replace(/\D/g, '')) : NaN,
    };
  }

  const FORMULARIOS = {
    diaria: {
      titulo: 'Registrar diária',
      html: () => `
        <div class="linha-campos">
          ${campoValor('bruto', 'Diária bruta', estado.config.diariaBruta)}
          ${campoValor('uber', 'Uber', estado.config.uber)}
          ${campoValor('comida','Alimentação',0)}
        </div>
        <div class="previa" id="previa"></div>
        ${campoData()}
        ${campoNota('Ex.: evento no centro')}
        ${botaoSalvar('Salvar diária')}`,
      previa(f) {
        const v = lerForm(f);
        const liq = (v.bruto || 0) - (v.uber || 0) - (v.comida || 0);
        return `<span>Líquido que entra em <b style="color:var(--contas)">Contas</b></span><b>${R.moeda(liq)}</b>`;
      },
      enviar(f) {
        const v = lerForm(f);
        if(!Number.isFinite(v.comida)||v.comida<0||v.uber+v.comida>=v.bruto)return {ok:false,erro:'Confira os custos da diária.'};
        const val = R.validarDiaria(v);
        if (!val.ok) return val;
        registrar(R.criarDiaria(v), `Diária de ${R.moeda(v.bruto - v.uber - v.comida)} salva em Contas`);
        return { ok: true };
      },
    },

    sessao: {
      titulo: 'Registrar sessão de poker',
      html: () => `
        <label>Plataforma<input name="site" maxlength="60"></label>
        ${campoValor("horas","Duração em horas (1,5 = 1h30)",0)}
        <label>Torneios jogados<input name="torneios" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="Ex.: 12"></label>
        ${campoValor('buyins', 'Total gasto em buy-ins')}
        ${campoValor('retorno', 'Retorno (prêmios)', '', 'placeholder="0,00 se não premiou"')}
        <div class="previa" id="previa"></div>
        ${campoData()}
        ${campoNota('Ex.: grind de domingo')}
        <p class="dica">O resultado (retorno − buy-ins) entra ou sai da <b style="color:var(--banca)">Banca</b>.</p>
        ${botaoSalvar('Salvar sessão')}`,
      previa(f) {
        const v = lerForm(f);
        const b = v.buyins || 0, ret = v.retorno || 0, t = v.torneios || 0;
        const lucro = ret - b;
        return `<span>Lucro <b class="${lucro >= 0 ? 'pos' : 'neg'}">${R.moeda(lucro)}</b></span>
                <span>ROI <b class="${lucro >= 0 ? 'pos' : 'neg'}">${b ? R.percentual(lucro / b) : '—'}</b></span>
                <span>ABI <b>${t && b ? R.moeda(b / t) : '—'}</b></span>`;
      },
      enviar(f) {
        const v = lerForm(f);
        if (!Number.isFinite(v.retorno)) v.retorno = 0;
        if(!Number.isFinite(v.horas)||v.horas<0||v.horas>24)return {ok:false,erro:'Confira a duração.'};
        const val = R.validarSessao(v);
        if (!val.ok) return val;
        const lucro = v.retorno - v.buyins;
        registrar(R.criarSessao(v), `Sessão salva: ${lucro >= 0 ? 'lucro' : 'prejuízo'} de ${R.moeda(Math.abs(lucro))}`);
        return { ok: true };
      },
    },

    entrada: {
      titulo: 'Registrar entrada',
      html: (p = {}) => p.categoria === 'poker'
        // Área Poker: depósito vai sempre para a Banca
        ? `
        ${campoValor('valor', 'Valor depositado na banca', p.valor)}
        <input type="hidden" name="categoria" value="poker"><input type="hidden" name="caixa" value="banca">
        ${campoData()}
        ${campoNota('Ex.: depósito no site')}
        <p class="dica">Dinheiro novo entrando na <b style="color:var(--banca)">Banca</b>. Para levar dinheiro das Contas para a banca, use “Mover”.</p>
        ${botaoSalvar('Depositar')}`
        // Área Finanças: entradas da vida (salário, bicos, vendas...) para Contas ou Reserva
        : `
        ${campoValor('valor', 'Valor', p.valor)}
        <label>De onde veio<select name="categoria" id="sel-categoria">${opcoes(R.CATEGORIAS_ENTRADA, p.categoria || 'salario', ['poker'])}</select></label>
        ${seletorCaixa('caixa', p.caixa || 'contas', 'Vai para a caixa', ['contas', 'reserva'])}
        ${campoData()}
        ${campoNota()}
        <p class="dica">Para a diária use o botão “Diária”, que já desconta o Uber.</p>
        ${botaoSalvar('Salvar entrada')}`,
      montar(f) {
        // Ao trocar a categoria, sugere a caixa certa (ex.: rendimentos → Reserva)
        const sel = $('#sel-categoria', f);
        if (!sel) return;
        sel.addEventListener('change', (e) => {
          const radio = $(`#caixa-${R.CATEGORIAS_ENTRADA[e.target.value].caixa}`, f);
          if (radio) radio.checked = true;
        });
      },
      enviar(f) {
        const v = lerForm(f);
        if (!Number.isFinite(v.valor) || v.valor <= 0) return { ok: false, erro: 'Digite um valor maior que zero.' };
        registrar(R.criarEntrada(v), `Entrada de ${R.moeda(v.valor)} em ${R.NOMES_CAIXA[v.caixa]}`);
        return { ok: true };
      },
    },

    saida: {
      titulo: 'Registrar saída',
      html: (p = {}) => `
        ${campoValor('valor', 'Valor', p.valor)}
        <label>Com o quê<select name="categoria">${opcoes(R.CATEGORIAS_SAIDA, p.categoria || 'contas_casa',telaAtual==='poker'?[]:['poker'])}</select></label>
        ${seletorCaixa('caixa', p.caixa || 'contas', 'Sai da caixa')}
        ${campoData()}
        ${campoNota('Ex.: conta de luz de janeiro')}
        ${botaoSalvar('Salvar saída')}`,
      enviar(f, forcado) {
        const v = lerForm(f);
        if (!forcado) {
          const val = R.validarSaida(formAtual.antigo?{...estado,movimentos:estado.movimentos.filter(m=>m.grupo!==formAtual.antigo.grupo)}:estado, v);
          if (!val.ok) return val;
        } else if (!Number.isFinite(v.valor) || v.valor <= 0) {
          return { ok: false, erro: 'Digite um valor maior que zero.' };
        }
        registrar(R.criarSaida({ ...v, forcado }), `Saída de ${R.moeda(v.valor)} de ${R.NOMES_CAIXA[v.caixa]}${forcado ? ' (forçada)' : ''}`);
        return { ok: true };
      },
    },

    mover: {
      titulo: 'Mover entre caixas',
      html: (p = {}) => `
        ${campoValor('valor', 'Valor', p.valor)}
        ${seletorCaixa('de', p.de || 'contas', 'De')}
        <div class="seta">↓</div>
        ${seletorCaixa('para', p.para || 'reserva', 'Para')}
        <div class="previa" id="previa"></div>
        ${campoData()}
        ${campoNota(p.nota || 'Ex.: salário de janeiro')}
        ${botaoSalvar('Mover')}`,
      previa(f) {
        const v = lerForm(f);
        const s = R.saldos(estado.movimentos);
        return `<span>Saldo em ${R.NOMES_CAIXA[v.de]}</span><b>${R.moeda(s[v.de])}</b>` +
          (v.de === 'banca' ? `<span>Pode sacar sem ferir o alvo</span><b>${R.moeda(R.resumo(estado).lucroAcimaAlvo)}</b>` : '');
      },
      enviar(f, forcado) {
        const v = lerForm(f);
        if (!forcado) {
          const val = R.validarTransferencia(formAtual.antigo?{...estado,movimentos:estado.movimentos.filter(m=>m.grupo!==formAtual.antigo.grupo)}:estado, v);
          if (!val.ok) return val;
        } else if (!Number.isFinite(v.valor) || v.valor <= 0) {
          return { ok: false, erro: 'Digite um valor maior que zero.' };
        }
        registrar(R.criarTransferencia({ ...v, forcado }),
          `${R.moeda(v.valor)} movidos de ${R.NOMES_CAIXA[v.de]} para ${R.NOMES_CAIXA[v.para]}${forcado ? ' (forçado)' : ''}`);
        return { ok: true };
      },
    },
  };

  function esconderToast() { $('#toast').hidden = true; }

  function abrirFolha(tipo, preset) {
    esconderToast();
    const def = FORMULARIOS[tipo];
    const form = $('#folha-form');
    $('#folha-titulo').textContent = preset && preset.titulo ? preset.titulo : def.titulo;
    form.innerHTML = def.html(preset);
    formAtual = { tipo, def };
    if (def.montar) def.montar(form);
    atualizarPrevia();
    $('#fundo-folha').hidden = false;
    // Foca o primeiro campo vazio (abre o teclado numérico no celular)
    const primeiro = $$('input[inputmode]', form).find((i) => !i.value) || $('input[inputmode]', form);
    if (primeiro && window.matchMedia('(pointer: fine)').matches) primeiro.focus();
  }

  function fecharFolha() {
    $('#fundo-folha').hidden = true;
    formAtual = null;
  }

  function atualizarPrevia() {
    const el = $('#previa');
    if (el && formAtual && formAtual.def.previa) el.innerHTML = formAtual.def.previa($('#folha-form'));
  }

  function enviarForm(forcado = false) {
    const form = $('#folha-form');
    const antigo=formAtual.antigo;
    if(antigo&&!estado.movimentos.some(m=>m.id===antigo.id))return fecharFolha();
    const res = formAtual.def.enviar(form, forcado);
    $$('input', form).forEach((i) => i.classList.remove('erro'));
    if (res.ok) return fecharFolha();
    if (res.bloqueio) return abrirBloqueio(res.bloqueio);
    $('#form-erro').textContent = res.erro;
    const campo = $('input[name="valor"], input[name="torneios"], input[name="bruto"]', form);
    if (campo) campo.classList.add('erro');
  }

  /* ---------- janela de bloqueio (regra violada) ---------- */

  function abrirBloqueio({ titulo, mensagem }) {
    esconderToast();
    $('#bloqueio-titulo').textContent = titulo;
    $('#bloqueio-msg').textContent = mensagem;
    $('#bloqueio-check').checked = false;
    $('#bloqueio-forcar').disabled = true;
    $('#fundo-bloqueio').hidden = false;
    $('#bloqueio-cancelar').focus();
  }
  function fecharBloqueio() { $('#fundo-bloqueio').hidden = true; }

  /* ==========================================================================
     HISTÓRICO
     ========================================================================== */

  const filtro = { texto: '', caixa: 'todas', periodo: 'tudo', tipo: 'todos', de: '', ate: '' };

  function intervaloPeriodo() {
    const h = hoje();
    const [a, m] = h.split('-').map(Number);
    const fimMes = (ano, mes) => `${ano}-${String(mes).padStart(2, '0')}-${String(new Date(ano, mes, 0).getDate()).padStart(2, '0')}`;
    switch (filtro.periodo) {
      case 'sete': return {de:new Date(Date.parse(h)-6*86400000).toISOString().slice(0,10),ate:h};
      case 'mes': return { de: h.slice(0, 7) + '-01', ate: fimMes(a, m) };
      case 'mes-passado': {
        const am = m === 1 ? a - 1 : a, mm = m === 1 ? 12 : m - 1;
        return { de: `${am}-${String(mm).padStart(2, '0')}-01`, ate: fimMes(am, mm) };
      }
      case '30': {
        const d = new Date(); d.setDate(d.getDate() - 30);
        return { de: d.toISOString().slice(0, 10), ate: h };
      }
      case 'ano': return { de: `${a}-01-01`, ate: `${a}-12-31` };
      case 'custom': return { de: filtro.de, ate: filtro.ate };
      default: return {};
    }
  }

  function renderHistorico() {
    const lista = R.filtrar(pessoais(), { ...filtro, ...intervaloPeriodo() });
    const soma = R.centavos(lista.reduce((a, m) => a + m.valor, 0));
    $('#resumo-filtro').textContent = `${lista.length} movimentaç${lista.length === 1 ? 'ão' : 'ões'} · soma ${R.moeda(soma)}`;
    $('#historico').innerHTML = lista.length ? lista.map(itemMov).join('') : '<li class="vazio">Nenhuma movimentação encontrada.</li>';
  }

  /* ==========================================================================
     RELATÓRIOS
     ========================================================================== */

  const rel = { tipo: 'mes', mes: hoje().slice(0, 7), ano: Number(hoje().slice(0, 4)) };

  function linha(rotulo, valor, cls = '', forte = false) {
    return `<div class="r-linha ${forte ? 'forte' : ''}"><span>${esc(rotulo)}</span><b class="${cls}">${valor}</b></div>`;
  }
  const sinal = (v) => (v >= 0 ? 'pos' : 'neg');

  function periodoRelatorio() {
    if (rel.tipo === 'ano') return { de: `${rel.ano}-01-01`, ate: `${rel.ano}-12-31`, nome: `Ano de ${rel.ano}` };
    return { de: `${rel.mes}-01`, ate: R.fimDoMes(rel.mes), nome: nomeMes(rel.mes) };
  }

  function renderRelatorios() {
    $('#r-mes').value = rel.mes;
    const anos = new Set([2027, Number(hoje().slice(0, 4)), rel.ano]);
    movimentosDaArea().forEach((m) => anos.add(Number(m.data.slice(0, 4))));
    $('#r-ano').innerHTML = [...anos].sort().map((a) => `<option ${a === rel.ano ? 'selected' : ''}>${a}</option>`).join('');
    $('#r-campo-mes').classList.toggle('oculto', rel.tipo !== 'mes');
    $('#r-campo-ano').classList.toggle('oculto', rel.tipo !== 'ano');

    const p = periodoRelatorio();
    const r = R.relatorio(pessoais(), p.de, p.ate);
    const f = r.financas, d = r.diarias, k = r.poker, pt = r.patrimonio;
    const meta = estado.config.metaMensal * (rel.tipo === 'ano' ? 12 : 1);

    const origens = Object.entries(f.origens).map(([cat, v]) => {
      const nome = cat === 'diaria' ? 'Diárias' : cat === 'transferencia_externa' ? 'Transferências' : ((R.CATEGORIAS_ENTRADA[cat] || {}).nome || cat);
      return { nome, v };
    }).sort((a, b) => b.v - a.v);

    let html = `<p class="r-titulo">${esc(p.nome)} · ${dataBR(p.de)} a ${dataBR(p.ate)} · ${r.movimentos.length} movimentações</p>`;

    if (!r.movimentos.length) {
      $('#relatorio').innerHTML = html + '<article class="cartao"><p class="vazio">Nenhuma movimentação neste período.</p></article>';
      return;
    }

    html += `
      <article class="cartao">
        <h2>💙 Finanças (Contas + Reserva)</h2>
        <div class="r-linhas">
          ${linha('Entrou', R.moeda(f.entradas), 'pos')}
          ${linha('Saiu', R.moeda(f.saidas), 'neg')}
          ${linha('Sobrou', R.moeda(f.saldo), sinal(f.saldo), true)}
          ${linha('Quanto da renda sobrou', f.entradas ? R.percentual(f.taxaPoupanca) : '—', sinal(f.taxaPoupanca))}
          ${linha(`Meta de renda (${rel.tipo === 'ano' ? '12 meses' : 'mês'})`, `${R.moeda(f.entradas)} de ${R.moeda(meta)} (${R.percentual(meta ? f.entradas / meta : 0, 0)})`)}
        </div>
      </article>

      <div class="grade-2">
        <article class="cartao">
          <h2>De onde veio o dinheiro</h2>
          <div class="r-linhas">${origens.length ? origens.map((o) => linha(o.nome, R.moeda(o.v))).join('') : '<p class="dica">Sem entradas.</p>'}</div>
        </article>
        <article class="cartao">
          <h2>Para onde foi</h2>
          <div class="r-linhas">${f.gastos.length ? f.gastos.map((g) => linha(g.nome.split(' (')[0], `${R.moeda(g.valor)} <small class="dica">${R.percentual(g.valor / f.saidas, 0)}</small>`)).join('') : '<p class="dica">Sem saídas.</p>'}</div>
        </article>
      </div>

      <article class="cartao">
        <h2>Diárias</h2>
        <div class="r-linhas">
          ${linha('Dias trabalhados', R.numero(d.dias, 0))}
          ${linha('Bruto', R.moeda(d.bruto))}
          ${linha('Alimentação', '− ' + R.moeda(d.comida), 'neg')}
          ${linha('Uber', '− ' + R.moeda(d.uber), 'neg')}
          ${linha('Líquido', R.moeda(d.liquido), 'pos', true)}
          ${linha('Média líquida por dia', d.dias ? R.moeda(d.liquido / d.dias) : '—')}
        </div>
      </article>

      <article class="cartao">
        <h2>Patrimônio</h2>
        <div class="tabela-rolagem"><table class="tabela">
          <thead><tr><th></th><th>Início</th><th>Fim</th></tr></thead>
          <tbody>
            ${['contas','reserva'].map((c) => `<tr><td><span class="selo caixa c-${c}">${R.NOMES_CAIXA[c]}</span></td><td>${R.moeda(pt.inicio[c])}</td><td>${R.moeda(pt.fim[c])}</td></tr>`).join('')}
          </tbody>
          <tfoot><tr><td>Total</td><td>${R.moeda(pt.totalInicio)}</td><td>${R.moeda(pt.totalFim)}</td></tr></tfoot>
        </table></div>
        <div class="r-linhas" style="margin-top:.5rem">${linha('Variação no período', (pt.variacao >= 0 ? '+ ' : '− ') + R.moeda(Math.abs(pt.variacao)), sinal(pt.variacao), true)}</div>
      </article>`;

    if (rel.tipo === 'ano') {
      const meses = R.relatorioAno(pessoais(), rel.ano);
      const soma = (k2) => meses.reduce((t, m) => t + m[k2], 0);
      html += `
        <article class="cartao">
          <h2>Mês a mês</h2>
          <div class="tabela-rolagem"><table class="tabela">
            <thead><tr><th>Mês</th><th>Entrou</th><th>Saiu</th><th>Sobrou</th><th>Patrimônio</th></tr></thead>
            <tbody>${meses.map((m) => `<tr><td>${G.MESES[m.mes - 1]}</td><td>${R.moeda(m.entradas)}</td><td>${R.moeda(m.saidas)}</td>
              <td class="${sinal(m.sobra)}">${R.moeda(m.sobra)}</td><td>${R.moeda(m.patrimonio)}</td></tr>`).join('')}</tbody>
            <tfoot><tr><td>Total</td><td>${R.moeda(soma('entradas'))}</td><td>${R.moeda(soma('saidas'))}</td>
              <td class="${sinal(soma('sobra'))}">${R.moeda(soma('sobra'))}</td><td></td></tr></tfoot>
          </table></div>
        </article>`;
    }
    $('#relatorio').innerHTML = html;
  }

  function baixarCsv(banca=false) {
    const p = periodoRelatorio();
    const r = R.relatorio(pessoais(), p.de, p.ate);
    if(banca)r.movimentos=movimentosDaArea().filter(m=>m.caixa==='banca'||m.tipo!=='transferencia');
    if (!r.movimentos.length) return toast('Não há movimentações neste período.');
    const blob = new Blob([R.csvMovimentos(r.movimentos,!banca)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = banca?"banca.csv":`financas-${rel.tipo === 'ano' ? rel.ano : rel.mes}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('✓ Planilha baixada (abre no Excel ou Google Planilhas)');
  }

  /* ==========================================================================
     AJUSTES
     ========================================================================== */

  function renderAjustes() {
    renderSenha();
    renderNuvem();
    const f = $('#form-config');
    for (const [k, v] of Object.entries(estado.config)) if (f.elements[k]) f.elements[k].value = paraCampo(v);
    previaConfig();
  }

  /* ---------- senha do app ---------- */

  function renderSenha() {
    const T = window.Trava;
    const el = $('#cartao-senha');
    $('#btn-travar').hidden = !T.ligada();
    if (!T.disponivel()) {
      el.innerHTML = '<h2>🔒 Senha do app</h2><p class="dica">A senha funciona no app publicado (link do GitHub Pages).</p>';
      return;
    }
    const tempos = [[0, 'Na hora'], [1, '1 minuto'], [5, '5 minutos'], [15, '15 minutos']];
    if (!T.ligada()) {
      el.innerHTML = `
        <h2>🔒 Senha do app</h2>
        <p class="dica">Pede uma senha para abrir o app neste aparelho. Ele trava sozinho quando você sai dele.</p>
        <label>Nova senha<input type="password" id="s-nova" autocomplete="new-password"></label>
        <label>Repita a senha<input type="password" id="s-repete" autocomplete="new-password"></label>
        <p class="msg-erro" id="s-erro"></p>
        <button class="btn btn-primario" type="button" id="s-ligar">Ligar senha</button>`;
      return;
    }
    el.innerHTML = `
      <h2>🔒 Senha do app: ligada</h2>
      <label>Travar quando sair do app depois de
        <select id="s-tempo">${tempos.map(([v, t]) => `<option value="${v}" ${v === T.minutos() ? 'selected' : ''}>${t}</option>`).join('')}</select>
      </label>
      <label>Senha atual (para trocar ou desligar)<input type="password" id="s-atual" autocomplete="current-password"></label>
      <label>Nova senha (deixe vazio para só desligar)<input type="password" id="s-nova" autocomplete="new-password"></label>
      <p class="msg-erro" id="s-erro"></p>
      <div class="linha-campos">
        <button class="btn btn-primario" type="button" id="s-trocar">Trocar senha</button>
        <button class="btn btn-perigo" type="button" id="s-desligar">Desligar senha</button>
      </div>`;
  }

  async function acaoSenha(id) {
    const T = window.Trava;
    const erro = (m) => { $('#s-erro').textContent = m; };
    try {
      if (id === 's-ligar') {
        const nova = $('#s-nova').value, rep = $('#s-repete').value;
        if (nova !== rep) return erro('As senhas não são iguais.');
        await T.definir(nova, 1);
        toast('✓ Senha ligada. O app vai pedir a senha ao abrir.');
      }
      if (id === 's-trocar') {
        if (!(await T.conferir($('#s-atual').value))) return erro('Senha atual incorreta.');
        await T.definir($('#s-nova').value, T.minutos());
        toast('✓ Senha trocada');
      }
      if (id === 's-desligar') {
        await T.remover($('#s-atual').value);
        toast('Senha desligada');
      }
      renderSenha();
    } catch (e) {
      erro(e.message);
    }
  }

  /* ---------- sincronização na nuvem (Supabase) ---------- */

  function renderNuvem() {
    const N = window.Nuvem;
    const info = N.info();
    const el = $('#cartao-nuvem');
    if (!N.configurada()) {
      el.innerHTML = `
        <h2>☁ Usar no PC e no celular</h2>
        <p class="dica">Conecte um projeto grátis do Supabase para ter os mesmos dados em todos os aparelhos. O passo a passo está no arquivo GUIA-NUVEM.md. Sem isso, o app funciona normalmente, só neste aparelho.</p>
        <label>URL do projeto<input id="n-url" placeholder="https://xxxx.supabase.co" autocomplete="off" inputmode="url"></label>
        <label>Chave pública (publishable ou anon)<input id="n-chave" placeholder="sb_publishable_… ou eyJ…" autocomplete="off"></label>
        <p class="msg-erro" id="n-erro"></p>
        <button class="btn btn-primario" type="button" id="n-salvar">Salvar conexão</button>`;
      return;
    }
    if (!N.logado()) {
      el.innerHTML = `
        <h2>☁ Sincronizar PC e celular</h2>
        <p class="dica">Entre com sua conta para ter os mesmos dados em todos os aparelhos. Sem internet, tudo continua salvo aqui e sobe depois.</p>
        <label>E-mail<input id="n-email" type="email" autocomplete="username" inputmode="email"></label>
        <label>Senha<input id="n-senha" type="password" autocomplete="current-password"></label>
        <p class="msg-erro" id="n-erro"></p>
        <div class="linha-campos">
          <button class="btn btn-primario" type="button" id="n-entrar">Entrar</button>
          <button class="btn" type="button" id="n-criar">Criar conta</button>
        </div>
        <p class="dica">Primeira vez? Toque em “Criar conta” (só no primeiro aparelho). Nos outros, use “Entrar” com o mesmo e-mail e senha.</p>`;
      return;
    }
    el.innerHTML = `
      <h2>☁ Sincronização ligada</h2>
      <p class="dica">Conta: <b>${esc(info.email || '')}</b><br><span id="n-status">${esc(info.status.texto)}</span></p>
      <p class="dica">Tudo é salvo primeiro neste aparelho e enviado para a nuvem quando há internet. Faça login com a mesma conta no outro aparelho.</p>
      <div class="linha-campos">
        <button class="btn btn-primario" type="button" id="n-sinc">Sincronizar agora</button>
        <button class="btn" type="button" id="n-sair">Sair</button>
      </div>`;
  }

  function mostrarStatusNuvem(st) {
    const el = $('#topo-nuvem');
    el.dataset.tipo = st.tipo;
    el.textContent = st.tipo === 'local' ? '' : '☁ ' + st.texto;
    const n = $('#n-status');
    if (n) n.textContent = st.texto;
  }

  async function acaoNuvem(id) {
    const N = window.Nuvem;
    const erro = (m) => { const e = $('#n-erro'); if (e) e.textContent = m; };
    const botao = $('#' + id);
    try {
      if (botao) botao.disabled = true;
      if (id === 'n-salvar') { N.configurar($('#n-url').value, $('#n-chave').value); }
      if (id === 'n-entrar' || id === 'n-criar') {
        const email = $('#n-email').value.trim(), senha = $('#n-senha').value;
        if (!email || !senha) { erro('Preencha e-mail e senha.'); return; }
        if (id === 'n-entrar') {
          await N.entrar(email, senha);
          toast('✓ Conectado. Seus dados estão sincronizados.');
        } else {
          const r = await N.criarConta(email, senha);
          if (r.precisaConfirmar) { erro('Conta criada! Abra o e-mail de confirmação e depois toque em "Entrar".'); return; }
          toast('✓ Conta criada e dados enviados para a nuvem.');
        }
      }
      if (id === 'n-sinc') { await N.sincronizar(); }
      if (id === 'n-sair') { if (!confirm('Sair da conta? Os dados continuam neste aparelho, mas param de sincronizar.')) return; N.sair(); }
      if (id === 'n-desconectar') { N.desconectar(); }
      renderNuvem();
    } catch (e) {
      erro(e.message || 'Algo deu errado. Confira a internet e tente de novo.');
    } finally {
      if (botao && document.body.contains(botao)) botao.disabled = false;
    }
  }

  function previaConfig() {
    const f = $('#form-config');
    const meta = R.lerValor(f.elements.metaMensal.value) || 0;
    const meses = R.lerValor(f.elements.reservaMeses.value) || 0;
    $('#config-preview').innerHTML = `Reserva alvo: <b style="color:var(--reserva)">${R.moeda(meta * meses)}</b>`;
  }

  function salvarConfig(e) {
    e.preventDefault();
    const f = e.target;
    const nova = {...estado.config};
    for (const k of Object.keys(R.CONFIG_PADRAO)) {
      if(!f.elements[k])continue;
      const v = R.lerValor(f.elements[k].value);
      if (!Number.isFinite(v) || v < 0 || (k !== 'uber' && v === 0)) {
        f.elements[k].classList.add('erro');
        f.elements[k].focus();
        return toast('Confira o campo destacado: ele precisa de um número maior que zero.', { erro: true });
      }
      f.elements[k].classList.remove('erro');
      nova[k] = v;
    }
    estado.config = nova;
    estado.configEm = Date.now();
    salvarEstado();
    renderTudo();
    toast('✓ Ajustes salvos');
  }

  /* ==========================================================================
     NAVEGAÇÃO E EVENTOS
     ========================================================================== */

  let telaAtual = 'financas';
  function mostrarTela(nome) {
    esconderToast();
    telaAtual = nome;
    renderTopo();
    $$('.tela').forEach((t) => t.classList.toggle('ativa', t.id === 'tela-' + nome));
    $$('.nav button').forEach((b, i) => {
      const ativa = b.dataset.tela === nome;
      b.classList.toggle('ativo', ativa);
      if (ativa) {
        b.setAttribute('aria-current','page');
        b.parentElement.style.setProperty('--aba',i);
      } else b.removeAttribute('aria-current');
    });
    $('.rapido').open=false;
    renderTela();
    window.scrollTo(0, 0);
  }

  function renderTela() {
    extras(telaAtual);
    if (telaAtual === 'financas') renderFinancas();
    if (telaAtual === 'poker') renderPoker();
    if (telaAtual === 'historico') renderHistorico();
    if (telaAtual === 'relatorios') renderRelatorios();
    if (telaAtual === 'ajustes') renderAjustes();
    Movimento.exibir(telaAtual);
  }

  function renderTudo() {
    renderTopo(); // mantém o total e o botão desfazer sempre atualizados
    renderTela();
  }

  function ligarEventos() {
    $('.periodos').addEventListener('click',ev=>{
      const btn=ev.target.closest('[data-dias]');
      if(!btn)return;
      $$('.periodos button').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
      graficosPessoais();
    });
    $$('.nav button').forEach((b) => b.addEventListener('click', () => mostrarTela(b.dataset.tela)));
    document.addEventListener('click', (e) => {
      // "Ver tudo" de cada área abre o histórico já filtrado por ela
      const hist = e.target.closest('[data-historico]');
      if (hist) {
        filtro.caixa = 'todas';
        $$('#f-caixa button').forEach((x) => x.classList.toggle('ativo', x.dataset.v === filtro.caixa));
        mostrarTela('historico');
      }
      const acao = e.target.closest('[data-acao]');
      if (acao) {
        $('.rapido').open=false;
        const tipo = acao.dataset.acao;
        if(tipo==='aporte-banca')abrirFolha('mover',{de:'contas',para:'banca'});
        else if(tipo==='custo-banca')abrirFolha('saida',{caixa:'banca',categoria:'poker'});
        else if (tipo === 'deposito') {
          abrirFolha('entrada', { titulo: 'Depositar na banca', categoria: 'poker', caixa: 'banca' });
        } else if (tipo === 'saque') {
          abrirFolha('mover', { titulo: 'Sacar da banca', de: 'banca', para: 'contas', nota: 'Salário do poker' });
        } else {
          abrirFolha(tipo);
        }
      }
      const sal = e.target.closest('[data-salario]');
      if (sal) {
        const r = R.resumo(estado);
        const paraContas = sal.dataset.salario === 'contas';
        abrirFolha('mover', {
          titulo: paraContas ? 'Sacar salário do poker' : 'Lucro do poker → Reserva',
          de: 'banca', para: sal.dataset.salario,
          valor: paraContas ? r.salarioSugerido : r.lucroAcimaAlvo,
          nota: paraContas ? 'Salário do mês' : 'Lucro para a reserva',
        });
      }
    });

    // Folha de formulário
    $('#folha-fechar').addEventListener('click', fecharFolha);
    $('#fundo-folha').addEventListener('click', (e) => { if (e.target.id === 'fundo-folha') fecharFolha(); });
    $('#folha-form').addEventListener('input', atualizarPrevia);
    $('#folha-form').addEventListener('change', atualizarPrevia);
    $('#folha-form').addEventListener('submit', (e) => { e.preventDefault(); enviarForm(false); });

    // Bloqueio
    $('#bloqueio-check').addEventListener('change', (e) => { $('#bloqueio-forcar').disabled = !e.target.checked; });
    $('#bloqueio-cancelar').addEventListener('click', fecharBloqueio);
    $('#bloqueio-forcar').addEventListener('click', () => {
      if (!$('#bloqueio-check').checked) return;
      fecharBloqueio();
      enviarForm(true);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('#fundo-bloqueio').hidden) fecharBloqueio();
      else if (!$('#fundo-folha').hidden) fecharFolha();
    });

    // Desfazer
    $('#btn-desfazer').addEventListener('click', desfazer);
    $('#toast-desfazer').addEventListener('click', desfazer);

    // Filtros do histórico
    $('#f-texto').addEventListener('input', (e) => { filtro.texto = e.target.value; renderHistorico(); });
    $$('#f-caixa button').forEach((b) => b.addEventListener('click', () => {
      filtro.caixa = b.dataset.v;
      $$('#f-caixa button').forEach((x) => x.classList.toggle('ativo', x === b));
      renderHistorico();
    }));
    $('#f-periodo').addEventListener('change', (e) => {
      filtro.periodo = e.target.value;
      $('#f-datas').classList.toggle('oculto', filtro.periodo !== 'custom');
      renderHistorico();
    });
    $('#f-tipo').addEventListener('change', (e) => { filtro.tipo = e.target.value; renderHistorico(); });
    $('#f-de').addEventListener('change', (e) => { filtro.de = e.target.value; renderHistorico(); });
    $('#f-ate').addEventListener('change', (e) => { filtro.ate = e.target.value; renderHistorico(); });

    // Gráficos
    $('#g-ano').addEventListener('change', renderFinancas);
    $('#g-mes').addEventListener('change', renderFinancas);
    $('#p-ano').addEventListener('change',renderTudo);
    $('#ajuste-banca').addEventListener('submit',salvarConfig);
    $('#ampliar').onclick=()=>{expandido=!expandido;renderTudo()};
    $('#csv-banca').onclick=()=>baixarCsv(true);

    // Relatórios
    $$('#r-tipo button').forEach((b) => b.addEventListener('click', () => {
      rel.tipo = b.dataset.v;
      $$('#r-tipo button').forEach((x) => x.classList.toggle('ativo', x === b));
      renderRelatorios();
    }));
    $('#r-mes').addEventListener('change', (e) => { if (e.target.value) { rel.mes = e.target.value; renderRelatorios(); } });
    $('#r-ano').addEventListener('change', (e) => { rel.ano = Number(e.target.value); renderRelatorios(); });
    $('#r-csv').addEventListener('click', ()=>baixarCsv(false));
    $('#r-pdf').addEventListener('click', () => window.print());

    // Ajustes
    $('#cartao-senha').addEventListener('click', (e) => {
      const b = e.target.closest('button[id^="s-"]');
      if (b) acaoSenha(b.id);
    });
    $('#cartao-senha').addEventListener('change', (e) => {
      if (e.target.id === 's-tempo') { window.Trava.mudarTempo(Number(e.target.value)); toast('✓ Tempo de trava salvo'); }
    });
    $('#btn-travar').addEventListener('click', () => window.Trava.travar());
    $('#cartao-nuvem').addEventListener('click', (e) => {
      const b = e.target.closest('button[id^="n-"]');
      if (b) acaoNuvem(b.id);
    });
    $('#form-config').addEventListener('submit', salvarConfig);
    $('#form-config').addEventListener('input', previaConfig);
    $('#btn-exportar').addEventListener('click', () => { D.exportar(estado); toast('✓ Backup exportado'); });
    $('#arquivo-importar').addEventListener('change', async (e) => {
      const arq = e.target.files[0];
      e.target.value = '';
      if (!arq) return;
      try {
        const novo = await D.importar(arq);
        if (!confirm(`Importar ${novo.movimentos.length} movimentações? Elas serão juntadas com as que já estão aqui (sem duplicar).`)) return;
        estado = R.mesclar(estado, novo);
        salvarEstado();
        renderTudo();
        toast('✓ Backup importado');
      } catch (err) {
        toast('Não consegui ler esse arquivo: ' + err.message, { erro: true });
      }
    });
    $('#btn-apagar').addEventListener('click', () => {
      const aviso = window.Nuvem.logado()
        ? 'Apagar TODOS os dados? Como a nuvem está conectada, eles somem também nos outros aparelhos. Exporte um backup antes, se quiser guardar.'
        : 'Apagar TODOS os dados deste aparelho? Exporte um backup antes, se quiser guardar.';
      if (!confirm(aviso)) return;
      // marca tudo como removido (para a nuvem também apagar) e volta a config ao padrão
      const ids = estado.movimentos.map((m) => m.id);
      const planos=Object.fromEntries(Object.keys(estado.planos||{}).map(id=>[id,{id,excluido:true,em:Date.now()}]));
      estado = { ...D.estadoVazio(), planos, removidos: [...(estado.removidos || []), ...ids], configEm: Date.now() };
      for(let i=0;i<3;i++)localStorage.removeItem(D.copia(i));
      salvarEstado(true);
      renderTudo();
      toast('Dados apagados');
    });
  }


  function editar(id){
    const m=estado.movimentos.find(x=>x.id===id);
    if(!m)return;
    const tipo=({outra_entrada:'entrada',poker:'entrada',transferencia:'mover'})[m.tipo]||m.tipo;
    abrirFolha(tipo,{...m.extra,caixa:m.caixa,titulo:'Editar lançamento'});
    formAtual.antigo=m;
    const f=$('#folha-form');
    for(const [k,v] of Object.entries({...m.extra,valor:Math.abs(m.valor),data:m.data,nota:m.nota,caixa:m.caixa})){
      const input=f.elements.namedItem(k);
      if(input)input.value=v;
    }
    atualizarPrevia();
  }
  $('#tela-poker .area-topo').insertAdjacentHTML('afterend','<div id="analise"></div>');
  const extras=criarPainel({obter:()=>estado,salvar:salvarEstado,render:renderTudo,hoje,esc,dataBR,linha,toast,opcoes,editar});
  ligarEventos();
  const inicio=localStorage.getItem(D.CHAVE+':inicio');
  if(['planos','trabalho','poker','historico','relatorios'].includes(inicio))mostrarTela(inicio);
  renderTudo();
  $('#btn-travar').hidden = !window.Trava.ligada();
  window.Trava.iniciar({ aoDestravar: renderTudo });

  // Sincronização opcional com a nuvem
  window.Nuvem.iniciar({
    obterEstado: () => estado,
    aplicarEstado: (novo) => {
      estado = novo;
      D.salvar(estado);
      renderTudo();
    },
    aoMudarStatus: mostrarStatusNuvem,
  });
})();

