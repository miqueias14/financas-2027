/*
 * graficos.js — Gráficos simples em SVG, sem bibliotecas externas
 * (funciona offline e abre rápido no celular).
 */
(function (raiz) {
  'use strict';

  const R = raiz.Regras;
  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const COR = {
    banca: '#20b8a2', perigo: '#ed6981', entradas: '#8174ed', saidas: '#ed6981', gasto: '#8578ed', alvo: '#9ba6b4',
  };

  // Valor curto para os eixos: 1.500 -> "1,5 mil"
  function curto(v) {
    const a = Math.abs(v);
    if (a >= 1000) return (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
    return Math.round(v).toLocaleString('pt-BR');
  }

  function escapar(t) {
    return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function vazio(el, msg) {
    el.innerHTML = `<p class="vazio">${escapar(msg)}</p>`;
  }

  // Calcula 4 linhas de grade "redondas" entre min e max
  function escala(min, max) {
    if (min === max) { max = min + 1; }
    const passoBruto = (max - min) / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(passoBruto)));
    const passo = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((p) => p >= passoBruto);
    const ini = Math.floor(min / passo) * passo;
    const fim = Math.ceil(max / passo) * passo;
    const marcas = [];
    for (let v = ini; v <= fim + passo / 2; v += passo) marcas.push(Math.round(v * 100) / 100);
    return { ini, fim, marcas };
  }

  /* Linha: evolução da banca, com a linha tracejada da banca alvo */
  function linha(el, pontos, alvo) {
    if (pontos.length === 0) return vazio(el, 'Sem movimentos na banca neste ano.');
    const W = 480, H = 220, E = 52, D = 12, T = 12, B = 26;
    const valores = pontos.map((p) => p.saldo).concat([alvo, 0]);
    const { ini, fim, marcas } = escala(Math.min(...valores), Math.max(...valores));
    const y = (v) => T + (H - T - B) * (1 - (v - ini) / (fim - ini));
    const n = pontos.length;
    const x = (i) => E + (n === 1 ? (W - E - D) / 2 : (W - E - D) * (i / (n - 1)));

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução da banca">`;
    for (const m of marcas) {
      svg += `<line class="grade" x1="${E}" x2="${W - D}" y1="${y(m)}" y2="${y(m)}"/>`;
      svg += `<text x="${E - 6}" y="${y(m) + 4}" text-anchor="end">${curto(m)}</text>`;
    }
    svg += `<line x1="${E}" x2="${W - D}" y1="${y(alvo)}" y2="${y(alvo)}" stroke="${COR.alvo}" stroke-dasharray="6 5" stroke-width="1.5"/>`;
    const caminho = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.saldo).toFixed(1)}`).join(' ');
    svg += `<path d="${caminho} L${x(n - 1)},${y(Math.max(ini, 0))} L${x(0)},${y(Math.max(ini, 0))} Z" fill="${COR.banca}" opacity=".12"/>`;
    svg += `<path d="${caminho}" pathLength="1" fill="none" stroke="${COR.banca}" stroke-width="2.5" stroke-linejoin="round"/>`;
    const ult = pontos[n - 1];
    svg += `<circle cx="${x(n - 1)}" cy="${y(ult.saldo)}" r="4.5" fill="${COR.banca}"/>`;
    // datas do primeiro e do último ponto no eixo X
    const fmt = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);
    svg += `<text x="${x(0)}" y="${H - 8}" text-anchor="${n === 1 ? 'middle' : 'start'}">${fmt(pontos[0].data)}</text>`;
    if (n > 1) svg += `<text x="${x(n - 1)}" y="${H - 8}" text-anchor="end">${fmt(ult.data)}</text>`;
    svg += '</svg>';
    svg += `<div class="legenda"><span><i style="background:${COR.banca}"></i>Banca (${escapar(R.moeda(ult.saldo))})</span>` +
      `<span><i style="background:${COR.alvo}"></i>Banca alvo (${escapar(R.moeda(alvo))})</span></div>`;
    el.innerHTML = svg;
  }

  /* Barras por mês. series = [{ nome, cor, valores[12] }]; valores negativos ficam vermelhos se corNegativa */
  function barrasMes(el, series, { corNegativa, rotulo } = {}) {
    const todos = series.flatMap((s) => s.valores);
    if (todos.every((v) => v === 0)) return vazio(el, 'Ainda não há dados neste ano.');
    const W = 480, H = 220, E = 52, D = 6, T = 12, B = 24;
    const { ini, fim, marcas } = escala(Math.min(0, ...todos), Math.max(0, ...todos));
    const y = (v) => T + (H - T - B) * (1 - (v - ini) / (fim - ini));
    const larguraMes = (W - E - D) / 12;
    const larguraBarra = Math.min(22, (larguraMes * 0.7) / series.length);

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapar(rotulo || 'Gráfico por mês')}">`;
    for (const m of marcas) {
      svg += `<line class="grade" x1="${E}" x2="${W - D}" y1="${y(m)}" y2="${y(m)}"/>`;
      svg += `<text x="${E - 6}" y="${y(m) + 4}" text-anchor="end">${curto(m)}</text>`;
    }
    for (let i = 0; i < 12; i++) {
      const cx = E + larguraMes * i + larguraMes / 2;
      const inicio = cx - (larguraBarra * series.length) / 2;
      series.forEach((s, k) => {
        const v = s.valores[i];
        if (!v) return;
        const cor = v < 0 && corNegativa ? corNegativa : s.cor;
        const y0 = y(0), y1 = y(v);
        svg += `<rect style="--atraso:${i*28+k*35}ms" x="${inicio + k * larguraBarra}" y="${Math.min(y0, y1)}" width="${larguraBarra - 2}" ` +
          `height="${Math.max(1, Math.abs(y1 - y0))}" rx="3" ${v<0?'data-negativo':''} fill="${cor}"><title>${MESES[i]}: ${escapar(R.moeda(v))}</title></rect>`;
      });
      svg += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${MESES[i]}</text>`;
    }
    svg += `<line x1="${E}" x2="${W - D}" y1="${y(0)}" y2="${y(0)}" stroke="#4b5563"/>`;
    svg += '</svg>';
    if (series.length > 1 || corNegativa) {
      svg += '<div class="legenda">' + series.map((s) => `<span><i style="background:${s.cor}"></i>${escapar(s.nome)}</span>`).join('') +
        (corNegativa ? `<span><i style="background:${corNegativa}"></i>Prejuízo</span>` : '') + '</div>';
    }
    el.innerHTML = svg;
  }

  /* Barras horizontais: gastos por categoria */
  function barrasHorizontais(el, itens) {
    if (!itens.length) return vazio(el, 'Nenhuma saída registrada neste mês.');
    const total = itens.reduce((a, b) => a + b.valor, 0);
    const max = Math.max(...itens.map((i) => i.valor));
    el.innerHTML = itens.map((i) => `
      <div class="hbarra">
        <div class="hbarra-txt"><span>${escapar(i.nome)}</span><b>${escapar(R.moeda(i.valor))} <small>${escapar(R.percentual(i.valor / total, 0))}</small></b></div>
        <div class="barra" style="--cor:${COR.gasto}"><div style="width:${(i.valor / max) * 100}%"></div></div>
      </div>`).join('');
  }

  // Datas civis em UTC para manter intervalos de um dia mesmo em mudanças de horário.
  function serieDiaria(movimentos, hoje, dias) {
    const fim = Date.parse(hoje);
    const datas = Array.from({length:dias}, (_,i) =>
      new Date(fim - (dias-1-i)*86400000).toISOString().slice(0,10));
    const deltas = new Map();
    let saldo = 0;
    for (const m of movimentos) {
      if (m.caixa==='banca' || m.data>hoje) continue;
      const centavos = Math.round(m.valor*100);
      if (m.data<datas[0]) saldo+=centavos;
      else deltas.set(m.data,(deltas.get(m.data)||0)+centavos);
    }
    return datas.map(data=>{
      saldo+=deltas.get(data)||0;
      return {data,valor:saldo/100};
    });
  }

  function serieTrabalho(movimentos, hoje) {
    const [ano,mes] = hoje.split('-').map(Number);
    const totais = new Map();
    for(const m of movimentos){
      if(m.tipo!=='diaria'||m.data>hoje)continue;
      const chave=m.data.slice(0,7);
      totais.set(chave,(totais.get(chave)||0)+Math.round(m.valor*100));
    }
    return Array.from({length:6},(_,i)=>{
      const data=new Date(Date.UTC(ano,mes-6+i,1)).toISOString().slice(0,7);
      return {data,valor:(totais.get(data)||0)/100};
    });
  }

  function tendencia(el,pontos,mensal=false) {
    const valores=pontos.map(p=>p.valor);
    const n=pontos.length-1;
    const min=Math.min(...valores), max=Math.max(...valores);
    const margem=Math.max(.01,(max-min)*.12,min===max?Math.max(1,Math.abs(min)*.05):0);
    const piso=mensal?0:min-margem, teto=max+margem;
    const x=i=>12+356*i/n;
    const y=v=>146-130*(v-piso)/(teto-piso);
    const rotulo=data=>mensal?MESES[Number(data.slice(5))-1]+'/'+data.slice(2,4):data.slice(8)+'/'+data.slice(5,7);
    const curva=valores.map((v,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(v).toFixed(2)).join(' ');
    const id='cor-'+el.id;
    const marcas=mensal?[0,1,2,3,4,5]:[0,Math.floor(n/2),n];
    const grade=[16,81,146].map(h=>`<path class="grade" d="M12 ${h}H368"/>`).join('');
    el.innerHTML=`
      <div class="leitura"><b></b><span></span></div>
      <div class="trilha">
        <svg viewBox="0 0 380 178" aria-hidden="true">
          <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#9176ff" stop-opacity=".55"/><stop offset="1" stop-color="#8055ff" stop-opacity=".02"/></linearGradient></defs>
          ${grade}
          <path d="${curva}L368 148H12Z" fill="url(#${id})"/>
          <path d="${curva}" pathLength="1" fill="none" stroke="#a18aff" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/>
          <line stroke="#aa9bfa" stroke-dasharray="3 4" y2="148"/>
          <circle r="5" fill="#d6cbff" stroke="#7452ed" stroke-width="3"/>
          ${marcas.map(i=>`<text x="${x(i)}" y="171" text-anchor="${i===0?'start':i===n?'end':'middle'}">${rotulo(pontos[i].data)}</text>`).join('')}
        </svg>
        <input type="range" min="0" max="${n}" value="${n}" aria-label="${mensal?'Mês de trabalho':'Data do patrimônio'}">
      </div>
      <p class="dica">Mínimo ${R.moeda(min)} · Máximo ${R.moeda(max)}</p>`;
    const slider=el.querySelector('input'), marcador=el.querySelector('circle'), guia=el.querySelector('line');
    const valor=el.querySelector('b'), data=el.querySelector('.leitura span');
    function atualizar(){
      const i=Number(slider.value), pt=pontos[i];
      valor.textContent=R.moeda(pt.valor);
      data.textContent=rotulo(pt.data)+(i===n?(mensal?' · até hoje':' · hoje'):'');
      slider.setAttribute('aria-valuetext',data.textContent+' '+valor.textContent);
      marcador.setAttribute('cx',x(i));marcador.setAttribute('cy',y(pt.valor));
      guia.setAttribute('x1',x(i));guia.setAttribute('x2',x(i));guia.setAttribute('y1',y(pt.valor));
    }
    slider.oninput=atualizar;
    slider.onpointermove=ev=>{
      if(ev.pointerType!=='mouse'||ev.buttons)return;
      const r=slider.getBoundingClientRect();
      slider.value=Math.round(n*(ev.clientX-r.left)/r.width);
      atualizar();
    };
    atualizar();
  }

  function rosca(el,itens){
    const cores=['#9b83ff','#52d9bc','#ff829b','#f2be63','#5cb8ff','#dc8aff','#7ce1ee','#f59d74','#b7d56d','#fface1','#8a9efa','#b1b5cb'];
    const total=R.centavos(itens.reduce((s,i)=>s+i.valor,0));
    let pos=0;
    const fatias=itens.map((item,i)=>{
      const pct=item.valor*100/total;
      const arco=`<circle data-indice="${i}" pathLength="100" cx="60" cy="60" r="49" stroke="${cores[i%cores.length]}" stroke-dasharray="${pct} ${100-pct}" stroke-dashoffset="${-pos}"/>`;
      pos+=pct;
      return arco;
    }).join('');
    el.innerHTML=`<div class="anel">
      <svg viewBox="0 0 120 120" fill="none" stroke-width="14" aria-hidden="true">
        <circle cx="60" cy="60" r="49" stroke="var(--cartao-2)"/>${fatias}
      </svg>
      <div><span>Total</span><b>${R.moeda(total)}</b></div>
    </div>
    <div class="categorias">${itens.map((item,i)=>`<button type="button" aria-pressed="false" data-indice="${i}">
      <i style="background:${cores[i%cores.length]}"></i><span>${escapar(item.nome.split(' (')[0])}</span>
      <small>${R.percentual(item.valor/total,1)}</small><b>${R.moeda(item.valor)}</b></button>`).join('')||'<p class="dica">Nenhuma saída neste período.</p>'}</div>`;
    let selecionado=null;
    el.onclick=ev=>{
      const alvo=ev.target.closest('[data-indice]');
      if(!alvo)return;
      selecionado=selecionado===alvo.dataset.indice?null:alvo.dataset.indice;
      const item=itens[selecionado];
      el.querySelector('.anel span').textContent=item?R.percentual(item.valor/total,1):'Total';
      el.querySelector('.anel b').textContent=R.moeda(item?item.valor:total);
      el.querySelectorAll('circle[data-indice]').forEach(c=>c.style.opacity=!item||c.dataset.indice===selecionado?1:.2);
      el.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.indice===selecionado)));
    };
  }

  raiz.Graficos = { serieDiaria, serieTrabalho, tendencia, rosca, linha, barrasMes, barrasHorizontais, MESES, COR };
})(window);

