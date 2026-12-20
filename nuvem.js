/*
 * nuvem.js — Sincronização opcional com o Supabase (plano grátis).
 *
 * O app continua 100% local: tudo é salvo primeiro no aparelho.
 * Se a nuvem estiver configurada e houver internet, os dados são mesclados
 * com os da nuvem (Regras.mesclar) e enviados de volta. Sem internet, nada
 * quebra: a sincronização acontece quando a conexão voltar.
 *
 * Usa só fetch() com a API REST do Supabase, sem bibliotecas externas.
 * Tabela usada: public.financas (user_id, dados jsonb, atualizado_em). Ver supabase.sql.
 */
(function (raiz) {
  'use strict';

  const CHAVE_CONEXAO = 'poker-financas-nuvem';

  // Projeto Supabase do Miquéias. A chave "publishable" é feita para ficar no navegador:
  // quem protege os dados é o login (e-mail + senha) e as regras de segurança (RLS) da tabela.
  const CONEXAO_PADRAO = {
    url: 'https://zpikyrzejhympuefkqfp.supabase.co',
    chave: 'sb_publishable_4cxZaZ9I7ceAkvJ4zQfn1Q_1IRgxJC8',
  };

  // { url, chave, sessao: { access_token, refresh_token, expires_at, email, user_id } }
  let conexao = ler();
  let ouvinteStatus = () => {};
  let obterEstado = () => null;
  let aplicarEstado = () => {};
  let rodando = false, pendente = false, timer = null;
  let status = { tipo: 'local', texto: 'Só neste aparelho' };

  function ler() {
    let c = {};
    try { c = JSON.parse(raiz.localStorage.getItem(CHAVE_CONEXAO)) || {}; } catch (e) { /* ignora */ }
    // Sem projeto escolhido, usa o projeto padrão: só falta entrar com e-mail e senha
    return c.url && c.chave ? c : { ...CONEXAO_PADRAO, ...c, url: CONEXAO_PADRAO.url, chave: CONEXAO_PADRAO.chave };
  }
  function gravar() { raiz.localStorage.setItem(CHAVE_CONEXAO, JSON.stringify(conexao)); }

  function mudarStatus(tipo, texto) {
    status = { tipo, texto };
    ouvinteStatus(status);
  }

  const configurada = () => !!(conexao.url && conexao.chave);
  const logado = () => configurada() && !!(conexao.sessao && conexao.sessao.access_token);

  /* ---------- chamadas HTTP ---------- */

  async function pedir(caminho, { metodo = 'GET', corpo, token, cabecalhos = {} } = {}) {
    const resp = await fetch(conexao.url.replace(/\/+$/, '') + caminho, {
      method: metodo, keepalive:caminho.startsWith('/auth/v1/logout'),
      headers: {
        apikey: conexao.chave,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...cabecalhos,
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const texto = await resp.text();
    let json = null;
    try { json = texto ? JSON.parse(texto) : null; } catch (e) { /* resposta sem JSON */ }
    if (!resp.ok) {
      const msg = (json && (json.msg || json.message || json.error_description || json.error)) || `Erro ${resp.status}`;
      const erro = new Error(traduzir(msg));
      erro.status = resp.status;
      throw erro;
    }
    return json;
  }

  // Mensagens do Supabase em português simples
  function traduzir(msg) {
    const m = String(msg).toLowerCase();
    if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
    if (m.includes('email not confirmed')) return 'Confirme seu e-mail (veja a caixa de entrada) ou desligue "Confirm email" no Supabase.';
    if (m.includes('already registered') || m.includes('already been registered')) return 'Esse e-mail já tem conta. Use "Entrar".';
    if (m.includes('password should be at least')) return 'A senha precisa ter pelo menos 6 caracteres.';
    if (m.includes('signups not allowed') || m.includes('signup is disabled')) return 'Cadastro de novas contas está desligado neste projeto.';
    if (m.includes('invalid api key') || m.includes('no api key')) return 'Chave do projeto inválida. Confira em Ajustes.';
    if (m.includes('relation') && m.includes('does not exist')) return 'A tabela "financas" não existe. Rode o arquivo supabase.sql no Supabase.';
    return msg;
  }

  function guardarSessao(s, email) {
    conexao.sessao = {
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600),
      email: (s.user && s.user.email) || email,
      user_id: s.user && s.user.id,
    };
    gravar();
  }

  // Garante um token válido, renovando se estiver perto de vencer
  async function token() {
    const s = conexao.sessao;
    if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    const novo = await pedir('/auth/v1/token?grant_type=refresh_token', { metodo: 'POST', corpo: { refresh_token: s.refresh_token } });
    if(conexao.sessao!==s || ler().sessao?.user_id!==s.user_id)throw Error('Sessão encerrada');
    guardarSessao(novo, s.email);
    return conexao.sessao.access_token;
  }

  /* ---------- conta ---------- */

  function configurar(url, chave) {
    url = String(url || '').trim();
    if (!/^(https:\/\/[^/]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)/.test(url)) throw new Error('A URL do projeto deve começar com https:// (ex.: https://abcd.supabase.co).');
    if (!String(chave || '').trim()) throw new Error('Cole a chave pública (publishable/anon) do projeto.');
    conexao = { url: url.replace(/\/+$/, ''), chave: String(chave).trim() };
    gravar();
    mudarStatus('local', 'Conexão salva. Agora entre com seu e-mail.');
  }

  async function entrar(email, senha) {
    const s = await pedir('/auth/v1/token?grant_type=password', { metodo: 'POST', corpo: { email, password: senha } });
    guardarSessao(s, email);
    return;
  }

  async function criarConta(email, senha) {
    const s = await pedir('/auth/v1/signup', { metodo: 'POST', corpo: { email, password: senha } });
    if (s && s.access_token) {
      guardarSessao(s, email);

      return { precisaConfirmar: false };
    }
    return { precisaConfirmar: true };
  }

  function sair() {
    if(conexao.sessao?.access_token)pedir('/auth/v1/logout?scope=local',{metodo:'POST',token:conexao.sessao.access_token}).catch(()=>{});
    clearTimeout(timer);
    document.body.classList.add('autenticando');
    delete conexao.sessao;
    gravar();
    location.reload();
  }

  function desconectar() {
    raiz.localStorage.removeItem(CHAVE_CONEXAO);
    conexao = { ...CONEXAO_PADRAO };
    mudarStatus('local', 'Só neste aparelho');
  }

  /* ---------- sincronização ---------- */

  async function sincronizar() {
    if (!logado()) return mudarStatus('local', 'Só neste aparelho');
    if (!navigator.onLine) return mudarStatus('offline', 'Sem internet: salvo no aparelho');
    if (rodando) { pendente = true; return; }
    rodando = true;
    mudarStatus('sincronizando', 'Sincronizando…');
    try {
      const t = await token();
      const uid = conexao.sessao.user_id;
      const linhas = await pedir(`/rest/v1/financas?select=dados,atualizado_em&user_id=eq.${encodeURIComponent(uid)}`, { token: t });
      if(!logado() || ler().sessao?.user_id!==uid)return;
      const remoto = linhas && linhas[0] ? linhas[0].dados : null;
      const local = obterEstado();
      const mesclado = raiz.Regras.mesclar(local, remoto);
      // Trouxe novidade da nuvem? Atualiza a tela.
      if (!raiz.Regras.mesmoConteudo(mesclado, local)) aplicarEstado(mesclado);
      // Tem novidade deste aparelho? Envia.
      if (!raiz.Regras.mesmoConteudo(mesclado, remoto)) {
        const anterior=linhas?.[0];
        const condicao=anterior?.atualizado_em?'eq.'+encodeURIComponent(anterior.atualizado_em):'is.null';
        const rota=anterior?'/rest/v1/financas?user_id=eq.'+encodeURIComponent(uid)+'&atualizado_em='+condicao:'/rest/v1/financas?on_conflict=user_id';
        const salvo=await pedir(rota, {
          metodo: anterior?'PATCH':'POST', token:t,
          cabecalhos:{Prefer:anterior?'return=representation':'resolution=ignore-duplicates,return=representation'},
          corpo: { user_id: uid, dados: mesclado, atualizado_em: new Date().toISOString() },
        });
        if(!salvo?.length){pendente=true;return}
      }
      const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      mudarStatus('ok', `Sincronizado às ${hora}`);
    } catch (e) {
      console.error('Falha na sincronização', e);
      if (e.status === 401 || (e.status === 400 && /refresh/i.test(e.message))) {
        sair();
        mudarStatus('erro', 'Sessão expirou. Entre de novo em Ajustes.');
      } else {
        mudarStatus('erro', navigator.onLine ? 'Não sincronizou: ' + e.message : 'Sem internet: salvo no aparelho');
      }
    } finally {
      rodando = false;
      if (pendente) { pendente = false; agendar(500); }
    }
  }

  // Chamado depois de cada alteração local: espera um pouco e sincroniza
  function agendar(ms = 1500) {
    if (!logado()) return;
    clearTimeout(timer);
    timer = setTimeout(sincronizar, ms);
  }

  /*
   * iniciar({ obterEstado, aplicarEstado, aoMudarStatus })
   *   obterEstado():   devolve o estado atual do app
   *   aplicarEstado(): recebe o estado mesclado vindo da nuvem
   */
  function iniciar(opcoes) {
    obterEstado = opcoes.obterEstado;
    aplicarEstado = opcoes.aplicarEstado;
    ouvinteStatus = opcoes.aoMudarStatus || ouvinteStatus;
    raiz.addEventListener('online', () => agendar(300));
    raiz.addEventListener('offline', () => logado() && mudarStatus('offline', 'Sem internet: salvo no aparelho'));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') agendar(300); });
    setInterval(() => { if (document.visibilityState === 'visible') sincronizar(); }, 60000);
    if (logado()) sincronizar(); else mudarStatus('local', 'Só neste aparelho');
  }

  raiz.Nuvem = {
    iniciar, configurar, entrar, criarConta, sair, desconectar, sincronizar, agendar,
    configurada, logado,
    info: () => ({ url: conexao.url || '', email: conexao.sessao && conexao.sessao.email, status }),
  };
})(window);

