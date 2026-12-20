function criarPainel({obter, salvar, render, hoje, esc, dataBR, linha, toast, opcoes, editar}) {
  const R = Regras, {soma,painel} = Planejamento, real = R.moeda;
  const el = id=>document.getElementById(id);
  const card = (titulo,html)=>`<article class="cartao"><h2>${titulo}</h2>${html}</article>`;
  const item = (nome,v)=>linha(nome,real(v),v<0?'neg':'');
  const acao = (a,id,t)=>`<button class="mini" data-p="${a}" data-id="${esc(id)}">${t}</button>`;
  const campo = (nome,tipo,label,v='',attrs='')=>`<label>${label}<input required name="${nome}" type="${tipo}" value="${esc(v)}" ${attrs}></label>`;
  const dinheiro = (label,nome='valor',v='')=>campo(nome,'number',label,v,'min="0.01" step="0.01"');
  const categoria = `<label>Categoria da despesa<select name="categoria">${opcoes(R.CATEGORIAS_SAIDA,null,['poker'])}</select></label>`;
  const form = (tipo,titulo,html)=>`<details class="cartao"><summary>${titulo}</summary><form class="form" data-plano="${tipo}">${html}<button class="btn btn-primario">Salvar</button></form></details>`;
  const barra = (v,max)=>`<progress max="${esc(max)}" value="${Math.max(0,v)}"></progress>`;
  let periodo='', plataforma='', filtro='';
  function desenhar(tela) {
    const base=obter();
    const e=tela==='poker'?base:{...base,movimentos:R.pessoais(base.movimentos),
      planos:Object.fromEntries(Object.entries(base.planos||{}).filter(([,x])=>x.categoria!=='poker'))};
    const dia=hoje(), mes=dia.slice(0,7);
    const p=painel(e,dia);
    const lista=tipo=>p.ativos.filter(x=>x.tipo===tipo);
    const orcamentos=lista('orcamento');
    if(tela==='financas'){
      const anterior=Planejamento.vencimento(mes+'-01',-1).slice(0,7);
      const ate=Planejamento.vencimento(dia,-1);
      const antes=R.resumoPeriodo(e.movimentos,anterior+'-01',ate);
      const agora=R.resumoMes(p.periodo,mes);
      const sete=new Date(Date.parse(dia)+7*86400000).toISOString().slice(0,10);
      const perto=p.agenda.filter(x=>x.data<=sete);
      el('mes-atual').textContent=new Date(dia+'T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
      el('previsao').innerHTML=`<div class="contorno">
        <article class="cartao destaque"><svg class="ondas" viewBox="0 0 500 240" preserveAspectRatio="none" aria-hidden="true" fill="none" stroke="#fff" stroke-opacity=".14"><path d="M125 260 C360 120 308 162 530 15"/><path d="M137 260 C365 120 320 154 530 24"/><path d="M149 260 C370 120 332 146 530 33"/><path d="M161 260 C375 120 344 138 530 42"/><path d="M173 260 C380 120 356 130 530 51"/><path d="M185 260 C385 120 368 122 530 60"/><path d="M197 260 C390 120 380 114 530 69"/><path d="M209 260 C395 120 392 106 530 78"/><path d="M221 260 C400 120 404 98 530 87"/><path d="M233 260 C405 120 416 90 530 96"/><path d="M245 260 C410 120 428 82 530 105"/><path d="M257 260 C415 120 440 74 530 114"/><path d="M269 260 C420 120 452 66 530 123"/><path d="M281 260 C425 120 464 58 530 132"/><path d="M293 260 C430 120 476 50 530 141"/><path d="M305 260 C435 120 488 42 530 150"/></svg>
          <div><div class="rotulo"><svg class="icone" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h17v14H3ZM3 6l14-3v3M20 11h-6v4h6"/></svg> Disponível para gastar</div>
          <button id="ativar-efeitos" type="button">Ativar animações</button>
          <strong data-saldo="${p.livre}">${real(p.livre)}</strong></div>
          <div class="saldos"><span>Contas hoje<b>${real(p.contas)}</b></span>
          <span>Patrimônio hoje<b>${real(p.total)}</b></span></div>
        </article>
        <article class="cartao resumo-mes"><h2>Até o fim do mês</h2>
          ${linha('A pagar',real(p.pagar),'neg')}${linha('A receber',real(p.receber),'pos')}
          ${item('Saldo previsto',p.previsto)}
          ${p.previsto<0?item('Falta para cobrir as saídas',-p.previsto):''}
          ${acao('abrir','',perto.length?perto.length+' pendência'+(perto.length===1?'':'s')+' até '+dataBR(sete)+' →':'Ver planejamento →')}
        </article></div>
        <div class="notas">${perto.slice(0,3).map(x=>linha((x.data<dia?'Atraso · ':'')+dataBR(x.data)+' · '+x.nome,real(x.valor),x.fluxo==='saida'?'neg':'pos')).join('')}${orcamentos.filter(x=>p.gastos(x.categoria)>=x.valor*.8).map(x=>linha(R.CATEGORIAS_SAIDA[x.categoria],R.percentual(p.gastos(x.categoria)/x.valor)+' do limite','neg')).join('')}</div>
        <article class="cartao comparar">
        <details><summary>Como o saldo é calculado</summary><p class="dica">Do saldo em Contas, descontamos as saídas pendentes e futuras até o fim do mês, incluindo atrasos. A reserva fica fora do disponível. A previsão inclui também as entradas esperadas.</p>
        ${item('Variação do patrimônio no mês',p.variacao)}</details>
        <details><summary>Comparar com o mês anterior</summary>
          <small>Diferença entre este mês até hoje e o mês passado até ${dataBR(ate)}</small>
          ${item('Entradas pessoais',agora.entradas-antes.entradas)}
          ${item('Saídas pessoais',agora.saidas-antes.saidas)}
          ${item('Diárias líquidas',agora.diarias-antes.diarias)}
        </details>
        </article>`;
    }
    if(tela==='planos'){
      const agenda=p.agenda.filter(x=>!filtro||x.data.startsWith(filtro));
      el('tela-planos').innerHTML='<h1>Planejamento</h1>'+
        form('conta','+ Conta ou parcelamento',campo('nome','text','Descrição')+
          '<label>Em Contas<select name="fluxo"><option value="saida">A pagar</option><option value="entrada">A receber</option></select></label>'+categoria+
          dinheiro('Valor por vencimento (R$)')+campo('data','date','Primeiro vencimento',dia)+campo('vezes','number','Repetições mensais (1 para avulsa)',1,'min="1" max="360"'))+
        card('Agenda de vencimentos',`<label class="form">Mês (vazio mostra todos)<input type="month" id="filtro-agenda" value="${filtro}"></label>`+
          (agenda.map(x=>`<div class="registro">${linha(dataBR(x.data)+' · '+x.nome+' '+x.numero+'/'+x.vezes,real(x.valor),x.fluxo==='saida'?'neg':'pos')}
          ${x.data<dia?'<small class="neg">Em atraso </small>':''}${acao('baixar',x.parcela,x.fluxo==='saida'?'Pagar':'Receber')}${acao('cancelar',x.id,'Cancelar série')}</div>`).join('')||'<p class="dica">Nada pendente neste período.</p>'))+
        form('orcamento','+ Definir limite mensal',categoria+dinheiro('Limite mensal (R$)'))+
        card('Orçamento do mês',orcamentos.map(x=>{
          const g=p.gastos(x.categoria);
          return item(R.CATEGORIAS_SAIDA[x.categoria],g)+barra(g,x.valor)+linha('Limite '+real(x.valor),R.percentual(g/x.valor),g>=.8*x.valor?'neg':'pos')+acao('cancelar',x.id,'Remover');
        }).join('')||'Defina um limite por categoria para acompanhar os gastos.')+
        form('meta','+ Nova meta',campo('nome','text','Nome')+dinheiro('Objetivo (R$)')+campo('data','date','Prazo',dia)+campo('guardado','number','Já guardado (R$)',0,'min="0" step="0.01"'))+
        card('Metas pessoais',lista('meta').map(x=>{
          const falta=Math.max(0,x.valor-x.guardado);
          const meses=Math.max(1,Math.ceil((Date.parse(x.data)-Date.parse(dia))/2629800000));
          const ritmo=(x.guardado-x.inicial)/Math.max(1,(Date.now()-x.inicio)/2629800000);
          return linha(x.nome+' · '+dataBR(x.data),R.percentual(x.guardado/x.valor))+barra(x.guardado,x.valor)+
            item(real(x.guardado)+' de '+real(x.valor)+' · falta',falta)+
            (falta?item('Por mês até o prazo',falta/meses)+(ritmo>0?'Estimativa de '+Math.ceil(falta/ritmo)+' mês(es) pelo ritmo de aportes.':''):'Meta concluída')+
            '<div>'+acao('aporte',x.id,'Atualizar progresso')+acao('cancelar',x.id,'Remover')+'</div>';
        }).join('')+'<p class="dica">O progresso é manual e não movimenta as caixas.</p>');
    }
    if(tela==='trabalho'){
      const d=p.periodo.filter(m=>m.tipo==='diaria'), n=new Set(d.map(x=>x.data)).size;
      const media=d.length?soma(d)/d.length:e.config.diariaBruta-e.config.uber;
      el('tela-trabalho').innerHTML='<h1>Trabalho</h1><button class="btn btn-primario" data-acao="diaria">+ Registrar diária</button>'+
        card('Renda líquida · últimos 6 meses','<div class="grafico" id="renda-trabalho"></div>')+
        card('Diárias deste mês',linha('Dias trabalhados',n)+item('Bruto',soma(d,x=>x.extra.bruto))+item('Transporte',soma(d,x=>x.extra.uber))+item('Alimentação',soma(d,x=>x.extra.comida||0))+item('Líquido',soma(d))+item('Média por dia',n?soma(d)/n:0)+item('Meta mensal de Ajustes',e.config.metaMensal)+linha('Diárias restantes pela média',media>0?Math.ceil(Math.max(0,e.config.metaMensal-soma(d))/media):'—'));
      Graficos.tendencia(el('renda-trabalho'),Graficos.serieTrabalho(e.movimentos,dia),true);
    }
    if(tela==='poker'){
      const todos=e.movimentos.filter(m=>m.tipo==='sessao');
      const sites=[...new Set(todos.map(x=>x.extra.site||'Sem plataforma'))];
      const sessoes=todos.filter(x=>x.data.startsWith(periodo||mes)&&(!plataforma||(x.extra.site||'Sem plataforma')===plataforma)).sort((a,b)=>a.data.localeCompare(b.data)||a.criadoEm-b.criadoEm);
      const crono=sessoes.filter(x=>x.extra.horas>0), horas=soma(crono,x=>x.extra.horas);
      let saldo=0,pico=0,queda=0;
      for(const x of sessoes){saldo+=x.valor;pico=Math.max(pico,saldo);queda=Math.max(queda,pico-saldo)}
      const caixa=e.movimentos.filter(m=>m.data.startsWith(periodo||mes)&&m.caixa==='banca');
      const limite=lista('limite')[0];
      const totalHoras=soma(p.periodo.filter(x=>x.tipo==='sessao'),x=>x.extra.horas||0);
      const perda=Math.max(0,-soma(p.periodo.filter(x=>x.tipo==='sessao')));
      const stats=R.estatisticasPoker(sessoes);
      el('analise').innerHTML=card('Sessões por mês e plataforma',`<div class="form"><input aria-label="Mês" id="mes-site" type="month" value="${periodo||mes}"><select aria-label="Plataforma" id="site"><option value="">Todas</option>${sites.map(s=>'<option '+(s===plataforma?'selected':'')+'>'+esc(s)+'</option>').join('')}</select></div>`+
        item('Resultado das sessões',saldo)+item('Queda máxima acumulada',queda)+linha('ROI',stats.buyins?R.percentual(saldo/stats.buyins):'—')+item('Buy-in médio',stats.torneios?stats.buyins/stats.torneios:0)+linha('Horas registradas',R.numero(horas,2))+linha('Por hora · sessões com duração',horas?real(soma(crono)/horas):'—')+
        '<details><summary>Resultados por dia</summary>'+[...new Set(sessoes.map(x=>x.data))].map(d=>item(dataBR(d),soma(sessoes.filter(x=>x.data===d)))).join('')+'</details>')+
        card('Movimentações da banca · todas as plataformas',item('Depósitos externos',soma(caixa.filter(m=>m.tipo==='poker')))+item('Transferido para a banca',soma(caixa.filter(m=>m.tipo==='transferencia'&&m.valor>0)))+item('Sacado para outras caixas',-soma(caixa.filter(m=>m.tipo==='transferencia'&&m.valor<0))))+
        (limite?card('Limites do mês atual · todas as plataformas',linha('Horas',R.numero(totalHoras)+' / '+esc(limite.horas),totalHoras>=limite.horas?'neg':'')+linha('Perda líquida',real(perda)+' / '+real(limite.valor),perda>=limite.valor?'neg':'')):'')+
        form('limite','Definir alertas mensais',dinheiro('Horas','horas')+dinheiro('Perda líquida (R$)'));
    }
  }
  function gravar(x){
    const e=obter();
    e.planos ||= {};
    e.planos[x.id]={...x,em:Date.now()};
    salvar();
    render();
  }
  document.addEventListener('submit',ev=>{
    const tipo=ev.target.dataset.plano;
    if(!tipo)return;
    ev.preventDefault();
    const x=Object.fromEntries(new FormData(ev.target));
    for(const k of ['valor','horas','vezes','guardado'])if(k in x)x[k]=Number(x[k]);
    const id=tipo==='orcamento'?'orc-'+x.categoria:tipo==='limite'?tipo:crypto.randomUUID();
    gravar({...x,id,tipo,inicial:x.guardado,inicio:Date.now()});
  });
  document.addEventListener('change',ev=>{
    if(ev.target.id==='inicio'){localStorage.setItem(Dados.CHAVE+':inicio',ev.target.value);return}
    if(ev.target.id==='filtro-agenda')filtro=ev.target.value;
    else if(ev.target.id==='mes-site')periodo=ev.target.value;
    else if(ev.target.id==='site')plataforma=ev.target.value;
    else return;
    render();
  });
  document.addEventListener('click',ev=>{
    const b=ev.target.closest('[data-p]');
    if(!b)return;
    const {id,p}=b.dataset,e=obter(),x=e.planos?.[id];
    if(p==='abrir')document.querySelector('[data-tela="planos"]').click();
    if(p==='cancelar'&&x&&confirm('Remover este plano e seus vencimentos pendentes? Lançamentos realizados serão mantidos.'))gravar({id,excluido:true});
    if(p==='aporte'&&x){
      const valor=R.lerValor(prompt('Novo total guardado (R$)',x.guardado));
      if(Number.isFinite(valor)&&valor>=0)gravar({...x,guardado:R.centavos(valor)});
    }
    if(p==='baixar'){
      const c=painel(e,hoje()).agenda.find(a=>a.parcela===id);
      if(!c)return;
      const saida=c.fluxo==='saida';
      const v={caixa:'contas',data:hoje(),valor:c.valor,categoria:saida?c.categoria:'outros',nota:c.nome+' '+c.numero+'/'+c.vezes};
      if(saida && !R.validarSaida(e,v).ok)return toast('Confira o saldo de Contas antes de pagar.',{erro:true});
      if(!confirm('Registrar '+real(v.valor)+' em Contas hoje?'))return;
      const [m]=saida?R.criarSaida(v):R.criarEntrada(v);
      m.parcela=id;
      m.id='baixa-'+id+'-'+e.removidos.filter(k=>k.startsWith('baixa-'+id+'-')).length;
      e.movimentos.push(m);
      salvar();render();
    }
    if(p==='editar')editar(id);
    if(p==='excluir'&&confirm('Mover a operação inteira para a lixeira?')){
      const grupo=e.movimentos.filter(m=>m.grupo===id);
      e.movimentos=e.movimentos.filter(m=>m.grupo!==id);
      e.removidos.push(...grupo.map(m=>m.id));
      gravar({tipo:'lixeira',id:'lixo-'+id,grupo});
    }
    if(p==='restaurar'&&x?.tipo==='lixeira'){
      if(x.grupo.some(m=>m.parcela&&e.movimentos.some(n=>n.parcela===m.parcela)))return toast('Parcela já registrada.',{erro:true});
      const grupo='rec-'+id;
      e.movimentos.push(...x.grupo.map((m,i)=>({...m,grupo,id:'rec-'+id+'-'+i,criadoEm:Date.now()})));
      gravar({id,excluido:true});
    }
    if(p==='backup'&&[0,1,2].map(Dados.copia).includes(id))Dados.exportar(JSON.parse(localStorage.getItem(id)).dados);
    if(p==='tema'){
      localStorage.setItem('tema',document.body.classList.toggle('preto')?'preto':'grafite');
    }
    if(p==='ocultar')document.body.classList.toggle('privado');
  });
  document.body.classList.toggle('preto',localStorage.getItem('tema')!=='grafite');
  return tela=>{
    desenhar(tela);
    if(tela==='ajustes'||tela==='poker'){
      const arquivos=Object.values(obter().planos||{}).filter(x=>x.grupo?.some(R.daBanca)===(tela==='poker'));
      const historico=arquivos.filter(x=>x.tipo==='edicao').sort((a,b)=>b.em-a.em);
      const lixo=arquivos.filter(x=>x.tipo==='lixeira'&&!x.excluido);
      el(tela==='poker'?'arquivo-banca':'versoes').innerHTML=(tela==='poker'?'':card('Aparência',acao('tema','','Alternar preto / grafite')+Movimento.seletor()+'<label class="form">Tela inicial<select id="inicio">'+opcoes({financas:'Finanças',trabalho:'Trabalho',planos:'Planejamento',historico:'Histórico',relatorios:'Relatórios'},localStorage.getItem(Dados.CHAVE+':inicio'))+'</select></label>'))+
        card('Valores antes de editar',historico.map(x=>linha(new Date(x.em).toLocaleString('pt-BR')+' · '+(x.grupo[0].nota||x.grupo[0].tipo),real(x.grupo[0].valor))).join('')||'Nenhuma edição.')+
        card('Lixeira',lixo.map(x=>linha(dataBR(x.grupo[0].data)+' · '+(x.grupo[0].nota||x.grupo[0].tipo),real(x.grupo[0].valor))+acao('restaurar',x.id,'Restaurar')).join('')||'Nenhuma operação removida.')+
        (tela==='poker'?'':card('Versões locais anteriores','<p class="dica">Baixe uma cópia antes de importar. A importação combina registros e respeita exclusões.</p>'+
        [0,1,2].map(Dados.copia).map(k=>{
          const v=localStorage.getItem(k);
          return v?acao('backup',k,'Baixar · '+new Date(JSON.parse(v).em).toLocaleString('pt-BR')):'';
        }).join('')));
    }
  };
}