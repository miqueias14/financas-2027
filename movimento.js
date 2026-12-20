/* Efeitos visuais locais. Não alteram os dados nem atrasam a navegação. */
const Movimento = (() => {
  const raiz = document.documentElement;
  const preferencia = matchMedia('(prefers-reduced-motion: reduce)');
  const modos = {auto:'Automático · seguir o aparelho', animado:'Animado', suave:'Suave', desligado:'Sem animações'};
  const chave = 'financas-movimento';
  let escolhido = localStorage.getItem(chave);
  if (!Object.hasOwn(modos, escolhido)) escolhido = 'auto';
  let anterior = '';
  let saldoAnterior;
  const curva = 'cubic-bezier(.18,.78,.23,1)';

  function aplicar() {
    const modo = escolhido === 'auto' ? (preferencia.matches ? 'desligado' : 'animado') : escolhido;
    raiz.dataset.movimento = modo;
    raiz.toggleAttribute('data-reducao-automatica',escolhido==='auto' && preferencia.matches);
    if (modo !== 'animado') {
      document.getAnimations?.().forEach(a => {
        if (a.id === 'financas') a.cancel();
      });
    }
    const aviso = document.getElementById('estado-movimento');
    if (aviso) aviso.textContent = 'Em uso · ' + modos[modo];
  }
  aplicar();
  preferencia.addEventListener('change', aplicar);

  function efeito(el, frames, duracao, atraso=0) {
    if (!el?.animate || raiz.dataset.movimento !== 'animado') return;
    el.animate(frames,{duration:duracao,delay:atraso,easing:curva,fill:'backwards',id:'financas'});
  }

  function exibir(nome) {
    const tela = document.getElementById('tela-'+nome);
    const mudou = anterior !== nome;
    anterior = nome;
    if (mudou && raiz.dataset.movimento === 'animado') {
      const itens = tela.querySelectorAll(':scope > .cartao, :scope > .area-topo, :scope > h1, .contorno > article, .acoes > button, #analise > article, #versoes > article, :scope > .caixas');
      [...itens].slice(0,10).forEach((el,i) => {
        efeito(el,[{opacity:0,translate:'0 16px'},{opacity:1,translate:'0 0'}],390,Math.min(i,7)*38);
      });
    }
    const saldo = tela.querySelector('[data-saldo]');
    if (!saldo) return;
    const atual = saldo.dataset.saldo;
    if (mudou || atual !== saldoAnterior) {
      // Exibe apenas os dígitos reais. A largura fica reservada durante toda a transição.
      const texto = saldo.textContent;
      if (raiz.dataset.movimento === 'animado') {
        saldo.setAttribute('aria-label',texto);
        const digitos = document.createElement('span');
        digitos.setAttribute('aria-hidden','true');
        let ordem = 0;
        for (const caractere of texto) {
          if (!/\d/.test(caractere)) {digitos.append(caractere);continue}
          const n = document.createElement('span');
          n.textContent = caractere;
          n.className = 'digito';
          digitos.append(n);
          efeito(n,[{opacity:0,transform:'translateY(.45em)'},{opacity:1,transform:'translateY(0)'}],350,(mudou?95:0)+ordem++*26);
        }
        saldo.replaceChildren(digitos);
        if (!mudou) efeito(saldo,[{color:'#b3fbe6'},{color:'#fff'}],560);
      }
      saldoAnterior = atual;
    }
  }

  function seletor() {
    const options = Object.entries(modos).map(([valor,nome]) =>
      '<option value="'+valor+'"'+(valor===escolhido?' selected':'')+'>'+nome+'</option>').join('');
    return '<label class="form animacao-config">Animações<select id="movimento">'+options+'</select></label>'+
      '<p class="dica" id="estado-movimento" aria-live="polite">Em uso · '+modos[raiz.dataset.movimento]+'</p>';
  }
  document.addEventListener('click',e=>{
    if(!e.target.closest('#ativar-efeitos'))return;
    escolhido='animado';
    localStorage.setItem(chave,escolhido);
    aplicar();
    anterior='';
    exibir('financas');
  });
  document.addEventListener('change',e=>{
    if (e.target.id !== 'movimento') return;
    escolhido = e.target.value;
    localStorage.setItem(chave,escolhido);
    aplicar();
    efeito(e.target.closest('.cartao'),[{transform:'scale(.985)'},{transform:'scale(1)'}],320);
  });

  document.addEventListener('pointerdown', e=>{
    if (raiz.dataset.movimento !== 'animado' || !e.isPrimary || e.button !== 0) return;
    const alvo = e.target.closest('button:not(:disabled),.rapido summary');
    if (!alvo || !alvo.animate) return;
    const r = alvo.getBoundingClientRect();
    const pulso = document.createElement('span');
    pulso.className = 'pulso';
    pulso.setAttribute('aria-hidden','true');
    pulso.style.cssText = 'left:'+r.left+'px;top:'+r.top+'px;width:'+r.width+'px;height:'+r.height+'px;border-radius:'+getComputedStyle(alvo).borderRadius;
    const luz = document.createElement('span');
    luz.style.left = (e.clientX-r.left)+'px';
    luz.style.top = (e.clientY-r.top)+'px';
    pulso.append(luz);
    document.body.append(pulso);
    const onda = luz.animate([{transform:'scale(0)',opacity:.36},{transform:'scale(1)',opacity:0}],{duration:430,easing:'ease-out',id:'financas'});
    onda.onfinish = onda.oncancel = () => pulso.remove();
  },{passive:true});
  return {exibir,seletor};
})();
