/*
 * sw.js — Service worker: guarda os arquivos do app no aparelho para ele abrir
 * mesmo sem internet (depois de instalado pela página publicada no GitHub Pages).
 * As chamadas ao Supabase NUNCA passam pelo cache.
 * Ao mudar qualquer arquivo do app, aumente a VERSAO para os aparelhos baixarem a nova.
 */
const VERSAO = 'financas-2027-v11';
const ARQUIVOS = ['./', 'index.html', 'visual.css', 'movimento.js', "regras.js","dados.js","graficos.js","nuvem.js","trava.js","interface.js","planejamento.js","painel.js", 'manifest.json', 'icone-192.png', 'icone-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((chaves) => Promise.all(chaves.filter((k) => k.startsWith('financas-2027-') && k !== VERSAO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Arquivos do app: tenta a rede primeiro (pega atualizações) e usa o cache quando estiver sem internet
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // Supabase e outros: direto na rede
  e.respondWith(
    fetch(e.request)
      .then((resp) => {
        const copia = resp.clone();
        caches.open(VERSAO).then((c) => c.put(e.request, copia));
        return resp;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
