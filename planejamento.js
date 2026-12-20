(function(root){
  const R = root.Regras;
  function vencimento(data, i) {
    const [ano, mes, dia] = data.split('-').map(Number);
    const fim = new Date(Date.UTC(ano, mes+i, 0));
    fim.setUTCDate(Math.min(dia, fim.getUTCDate()));
    return fim.toISOString().slice(0,10);
  }
  const soma = (lista, fn = x => x.valor) => R.centavos(lista.reduce((s,x)=>s+fn(x),0));
  function painel(estado, hoje) {
    const mes = hoje.slice(0,7), fim = R.fimDoMes(mes);
    const ativos = Object.values(estado.planos || {}).filter(p => !p.excluido);
    const mov = estado.movimentos;
    const pagos = new Set(mov.map(m=>m.parcela));
    const agenda = ativos.filter(p=>p.tipo==='conta').flatMap(p=>
      Array.from({length:p.vezes}, (_,i)=>({...p, data:vencimento(p.data,i), parcela:p.id+'-'+i, numero:i+1}))
    ).filter(p=>!pagos.has(p.parcela)).sort((a,b)=>a.data.localeCompare(b.data));
    const pendentes = agenda.filter(p=>p.data<=fim);
    const pagar = soma(pendentes.filter(p=>p.fluxo==='saida'));
    const receber = soma(pendentes.filter(p=>p.fluxo==='entrada'));
    const atual = mov.filter(m=>m.data<=hoje);
    const contas = soma(atual.filter(m=>m.caixa==='contas'));
    const futuros = mov.filter(m=>m.caixa==='contas' && m.data>hoje && m.data<=fim);
    const livre = R.centavos(contas - pagar + soma(futuros.filter(m=>m.valor<0)));
    const previsto = R.centavos(livre + receber + soma(futuros.filter(m=>m.valor>0)));
    const periodo = atual.filter(m=>m.data.startsWith(mes));
    const gastos = cat=>soma(periodo, m=>m.tipo==='saida' && m.extra.categoria===cat ? -m.valor :
      m.tipo==='diaria' ? (cat==='transporte'?m.extra.uber:cat==='alimentacao'?m.extra.comida||0:0):0);
    return {ativos,agenda,pagar,receber,livre,previsto,periodo,gastos,contas,variacao:soma(periodo),total:soma(atual)};
  }
  function juntar(a={},b={}) {
    const planos = {...a};
    for(const [id,p] of Object.entries(b)) {
      if(!Object.hasOwn(planos,id) || planos[id].em<p.em ||
        (planos[id].em===p.em && JSON.stringify(p)>JSON.stringify(planos[id]))) planos[id]=p;
    }
    return planos;
  }
  root.Planejamento = {painel,juntar,soma,vencimento};
})(globalThis);

