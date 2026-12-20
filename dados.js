/*
 * dados.js — Camada de dados: salva e carrega o estado no próprio aparelho.
 *
 * Usa o localStorage do navegador (os dados ficam no celular/PC, sem servidor).
 * Também permite exportar/importar um arquivo JSON de backup, que serve para
 * levar os dados de um aparelho para outro.
 */
(function (raiz) {
  'use strict';

  const anterior = 'poker-financas-2027';
  const sessao = JSON.parse(localStorage.getItem('poker-financas-nuvem')||'null')?.sessao;
  const CHAVE = anterior + ':' + sessao?.user_id;
  const copia = i=>CHAVE+':copia'+i;
  // Só a sessão já existente antes da atualização pode herdar o armazenamento antigo.
  if(!sessao?.user_id && localStorage.getItem(anterior))localStorage.setItem('legado-sem-conta','1');
  if(!localStorage.getItem('legado-sem-conta') && sessao?.user_id && !localStorage.getItem(CHAVE) && localStorage.getItem(anterior)){
    localStorage.setItem(CHAVE,localStorage.getItem(anterior));
    localStorage.removeItem(anterior);
  }
  const VERSAO = 1;

  function estadoVazio() {
    return { versao: VERSAO, config: { ...raiz.Regras.CONFIG_PADRAO }, configEm: 0, movimentos: [], removidos: [] };
  }

  // Garante que um estado lido (do disco ou de um backup) tem todos os campos esperados
  function normalizar(bruto) {
    const vazio = estadoVazio();
    if (!bruto || typeof bruto !== 'object') return vazio;
    const config = { ...vazio.config, ...(bruto.config || {}) };
    for (const k of Object.keys(vazio.config)) {
      const n = Number(config[k]);
      config[k] = Number.isFinite(n) && n >= 0 ? n : vazio.config[k];
    }
    const movimentos = Array.isArray(bruto.movimentos)
      ? bruto.movimentos.filter((m) => m && raiz.Regras.CAIXAS.includes(m.caixa) && Number.isFinite(m.valor) && typeof m.data === 'string')
      : [];
    const removidos = Array.isArray(bruto.removidos) ? bruto.removidos.filter((x) => typeof x === 'string') : [];
    return { planos: Object.fromEntries(Object.entries(bruto.planos||{}).filter(([id,p])=>p && p.id===id && (p.tipo!=="conta" || (Number.isInteger(p.vezes)&&p.vezes>0&&p.vezes<=360&&Number.isFinite(Date.parse(p.data)))) )), versao: VERSAO, config, configEm: Number(bruto.configEm) || 0, movimentos, removidos };
  }

  function carregar() {
    try {
      const texto = raiz.localStorage.getItem(CHAVE);
      return texto ? normalizar(JSON.parse(texto)) : estadoVazio();
    } catch (e) {
      console.error('Falha ao carregar dados', e);
      return estadoVazio();
    }
  }

  function salvar(estado, limpar=false) {
    if(!limpar)try {
      const antigo=localStorage.getItem(CHAVE);
      if(antigo && antigo!==JSON.stringify(estado)){
        for(let i=2;i>0;i--){
          const v=localStorage.getItem(copia(i-1));
          if(v)localStorage.setItem(copia(i),v);
        }
        localStorage.setItem(copia(0),JSON.stringify({em:Date.now(),dados:JSON.parse(antigo)}));
      }
    }catch(err){console.warn('Versão local indisponível',err)}
    try {
      raiz.localStorage.setItem(CHAVE, JSON.stringify(estado));
      return true;
    } catch (e) {
      if(e.name==='QuotaExceededError'){
        for(let i=2;i>=0;i--){
          localStorage.removeItem(copia(i));
          try{localStorage.setItem(CHAVE,JSON.stringify(estado));return true}catch{}
        }
      }
      console.error('Falha ao salvar dados', e);
      return false;
    }
  }

  // Gera e baixa um arquivo .json com todos os dados
  function exportar(estado) {
    const blob = new Blob([JSON.stringify(estado, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `financas-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Lê um arquivo de backup escolhido pelo usuário
  function importar(arquivo) {
    return arquivo.text().then((texto) => {
      const dados = JSON.parse(texto);
      if (!dados || !Array.isArray(dados.movimentos)) throw new Error('Arquivo não parece ser um backup deste app.');
      return normalizar(dados);
    });
  }

  function apagarTudo() {
    raiz.localStorage.removeItem(CHAVE);
    return estadoVazio();
  }

  raiz.Dados = { CHAVE, copia, carregar, salvar, exportar, importar, apagarTudo, estadoVazio, normalizar };
})(window);

