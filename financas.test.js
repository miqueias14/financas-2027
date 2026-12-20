const test=require('node:test');
const assert=require('node:assert/strict');
const R=global.Regras=require('./regras');
require('./planejamento');
const {painel,vencimento}=Planejamento;
const data='2027-02-15';
const conta={tipo:'conta',id:'luz',fluxo:'saida',valor:120,data:'2027-01-31',vezes:3,em:1};
test('vencimentos preservam o dia original inclusive em ano bissexto',()=>{
  assert.equal(vencimento(conta.data,1),'2027-02-28');
  assert.equal(vencimento(conta.data,2),'2027-03-31');
  assert.equal(vencimento('2028-01-31',1),'2028-02-29');
});
test('atrasos, recebíveis, transferências e baixa sem duplicar',()=>{
  const e={planos:{luz:conta,r:{...conta,id:'r',fluxo:'entrada',vezes:1}},movimentos:[
    ...R.criarEntrada({caixa:'contas',valor:500,data}),
    ...R.criarTransferencia({de:'contas',para:'banca',valor:100,data}),
    ...R.criarSaida({caixa:'contas',valor:30,data:'2027-02-20'})
  ]};
  const p=painel(e,data);
  assert.equal(p.variacao,500);
  assert.equal(p.livre,130);
  assert.equal(p.previsto,250);
  const [m]=R.criarSaida({caixa:'contas',valor:120,data});
  e.movimentos.push({...m,parcela:'luz-0'});
  assert.equal(painel(e,data).previsto,250);
  assert.equal(painel(e,data).pagar,120);
});
test('custos de trabalho entram no orçamento uma vez',()=>{
  const movimentos=R.criarDiaria({data,bruto:200,uber:25,comida:10});
  const p=painel({movimentos},data);
  assert.equal(p.gastos('alimentacao'),10);
  assert.equal(p.gastos('transporte'),25);
  assert.equal(p.livre,165);
  assert.equal(R.relatorio(movimentos,data,data).diarias.comida,10);
});
test('mescla dos planos mantém exclusões mesmo com backup anterior',()=>{
  const a={planos:{luz:conta}}, b={planos:{luz:{id:'luz',em:2,excluido:true}}};
  assert.deepEqual(R.mesclar(a,b).planos,b.planos);
  assert.deepEqual(R.mesclar(b,a).planos,b.planos);
  assert.equal(R.mesmoConteudo(a,b),false);
});
test('contas usam saldos e versões independentes',()=>{
  const vm=require('node:vm'), fs=require('node:fs');
  const m=new Map();
  const localStorage={getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
  function abrir(user_id){
    localStorage.setItem('poker-financas-nuvem',JSON.stringify({sessao:{user_id}}));
    const window={localStorage,Regras:R};
    vm.runInNewContext(fs.readFileSync('dados.js','utf8'),{window,localStorage});
    return window.Dados;
  }
  const a=abrir('A');
  a.salvar(a.estadoVazio());
  a.salvar({...a.estadoVazio(),movimentos:R.criarEntrada({data,caixa:'contas',valor:10})});
  const b=abrir('B');
  assert.equal(b.carregar().movimentos.length,0);
  assert.equal(localStorage.getItem(b.copia(0)),null);
  assert.equal(abrir('A').carregar().movimentos.length,1);
});

test('relatórios pessoais preservam o saldo sem detalhes da banca',()=>{
  const registros=[
    ...R.criarEntrada({data,valor:500,caixa:'contas'}),
    ...R.criarEntrada({data,valor:200,caixa:'banca',categoria:'poker'}),
    ...R.criarSessao({data,torneios:1,buyins:20,retorno:40}),
    ...R.criarTransferencia({data,de:'contas',para:'banca',valor:50,nota:'poker'}),
    ...R.criarTransferencia({data,de:'banca',para:'reserva',valor:25,nota:'banca'})
  ];
  const lista=R.pessoais(registros);
  assert.equal(lista.length,3);
  assert.deepEqual(R.saldos(lista),{contas:450,reserva:25,banca:0});
  assert.equal(R.saldos(registros).banca,245);
  assert.doesNotMatch(R.csvMovimentos(lista,true),/poker|banca|buy-in|torneios/i);
  assert.equal(R.resumoMes(lista,'2027-02').saldo,475);
});

test('gráficos preservam saldo anterior, transferências e virada de ano',()=>{
  const window={Regras:R};
  require('node:vm').runInNewContext(require('node:fs').readFileSync('graficos.js','utf8'),{window});
  const mov=[
    ...R.criarEntrada({caixa:'contas',valor:500,data:'2026-12-01'}),
    ...R.criarTransferencia({de:'contas',para:'reserva',valor:100,data:'2026-12-31'}),
    ...R.criarDiaria({data:'2027-01-01',bruto:190,uber:30,comida:10}),
    ...R.criarDiaria({data:'2027-01-03',bruto:190,uber:30}),
    ...R.criarEntrada({caixa:'banca',valor:700,data:'2027-01-02'})
  ];
  const g=window.Graficos;
  const pontos=g.serieDiaria(mov,'2027-01-02',4);
  assert.deepEqual(Array.from(pontos,p=>p.valor),[500,500,650,650]);
  const meses=g.serieTrabalho(mov,'2027-01-02');
  assert.equal(meses[0].data,'2026-08');
  assert.equal(meses[5].valor,150);
});
