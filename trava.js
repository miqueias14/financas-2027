/*
 * trava.js — Senha para abrir o app (bloqueio de tela).
 *
 * - A senha nunca é guardada: só um "hash" PBKDF2-SHA256 com sal aleatório (padrão da WebCrypto).
 * - Com a senha ligada, o app abre travado e trava sozinho quando você sai dele
 *   (troca de app, bloqueia o celular, minimiza) por mais tempo que o escolhido.
 * - Os dados na nuvem ficam protegidos separadamente pelo login do Supabase (e-mail + senha)
 *   e pelas regras de segurança da tabela (cada conta só vê os próprios dados).
 */
(function (raiz) {
  'use strict';

  const CHAVE = Dados.CHAVE+':trava';
  if(!localStorage.getItem('legado-sem-conta') && Nuvem.logado() && localStorage.getItem('poker-financas-trava') && !localStorage.getItem(CHAVE)){
    localStorage.setItem(CHAVE,localStorage.getItem('poker-financas-trava'));
    localStorage.removeItem('poker-financas-trava');
  }
  const ITERACOES = 210000;
  let config = ler();          // { sal, hash, iteracoes, minutos }
  let saiuEm = null;
  let aoDestravar = () => {};

  function ler() {
    try { return JSON.parse(raiz.localStorage.getItem(CHAVE)) || null; } catch (e) { return null; }
  }

  // Esconde o app antes de desenhar qualquer valor na tela
  if (config && config.hash) document.documentElement.classList.add('travado');

  const disponivel = () => !!(raiz.crypto && raiz.crypto.subtle);
  const ligada = () => !!(config && config.hash);

  const paraB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const deB64 = (txt) => Uint8Array.from(atob(txt), (c) => c.charCodeAt(0));

  async function derivar(senha, sal, iteracoes) {
    const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteracoes }, chave, 256);
    return paraB64(bits);
  }

  // Comparação em tempo constante (não revela quantos caracteres batem)
  function iguais(a, b) {
    if (a.length !== b.length) return false;
    let dif = 0;
    for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return dif === 0;
  }

  async function conferir(senha, alvo=config) {
    if (!alvo) return true;
    const h = await derivar(senha, deB64(alvo.sal), alvo.iteracoes);
    return iguais(h, alvo.hash);
  }

  async function definir(senha, minutos = 1) {
    if (!disponivel()) throw new Error('A senha só funciona no app publicado (link do GitHub Pages).');
    if (String(senha).length < 4) throw new Error('Use pelo menos 4 caracteres.');
    const sal = crypto.getRandomValues(new Uint8Array(16));
    config = { sal: paraB64(sal), hash: await derivar(senha, sal, ITERACOES), iteracoes: ITERACOES, minutos };
    raiz.localStorage.setItem(CHAVE, JSON.stringify(config));
  }

  function mudarTempo(minutos) {
    if (!ligada()) return;
    config.minutos = minutos;
    raiz.localStorage.setItem(CHAVE, JSON.stringify(config));
  }

  async function remover(senhaAtual) {
    if (!(await conferir(senhaAtual))) throw new Error('Senha atual incorreta.');
    config = null;
    raiz.localStorage.removeItem(CHAVE);
  }

  /* ---------- tela de bloqueio ---------- */

  function travar() {
    if (!ligada()) return;
    document.documentElement.classList.add('travado');
    const tela = document.getElementById('tela-trava');
    tela.hidden = false;
    document.getElementById('trava-erro').textContent = '';
    const campo = document.getElementById('trava-senha');
    campo.value = '';
    setTimeout(() => campo.focus(), 50);
  }

  function destravar() {
    document.documentElement.classList.remove('travado');
    document.getElementById('tela-trava').hidden = true;
    aoDestravar();
  }

  async function tentar(e) {
    e.preventDefault();
    const campo = document.getElementById('trava-senha');
    const botao = document.getElementById('trava-entrar');
    botao.disabled = true;
    try {
      if (await conferir(campo.value)) destravar();
      else {
        document.getElementById('trava-erro').textContent = 'Senha incorreta.';
        campo.select();
      }
    } finally {
      botao.disabled = false;
    }
  }

  function iniciar(opcoes = {}) {
    aoDestravar = opcoes.aoDestravar || aoDestravar;
    document.getElementById('trava-form').addEventListener('submit', tentar);
    document.getElementById('trava-esqueci').addEventListener('click', () => {
      document.getElementById('trava-ajuda').hidden = false;
    });
    document.getElementById('trava-apagar').addEventListener('click', () => {
      if (!confirm('Apagar os dados e a senha DESTE aparelho? Se a nuvem estiver conectada, depois é só entrar de novo em Ajustes que tudo volta.')) return;
      Object.keys(raiz.localStorage).filter((k) => k===Dados.CHAVE || k.startsWith(Dados.CHAVE+':') || k==='poker-financas-nuvem').forEach((k) => raiz.localStorage.removeItem(k));
      raiz.location.reload();
    });
    // Trava ao voltar para o app depois do tempo escolhido
    document.addEventListener('visibilitychange', () => {
      if (!ligada()) return;
      if (document.visibilityState === 'hidden') {
        saiuEm = Date.now();
        if ((config.minutos || 0) === 0) travar();
      } else if (saiuEm && Date.now() - saiuEm >= (config.minutos || 0) * 60000) {
        travar();
      }
    });
    if (ligada()) travar();
  }

  raiz.Trava = { iniciar, definir, remover, conferir, travar, mudarTempo, ligada, disponivel, minutos: () => (config && config.minutos) || 0 };
})(window);

