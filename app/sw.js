/*
  Toada — o service worker do app (entrega 1, PR 5; DEC-132 no toada-sistema).
  Registrado por caminho relativo (app.js), com o escopo em app/ (DEC-103): nada começa na raiz do domínio.
  - As telas, o estilo, as fontes e os ícones ficam guardados para o app abrir sem internet. Cada versão nova do site
    troca o nome do guardado (VERSAO), e o antigo sai.
  - As telas (HTML) vêm primeiro da rede, para a pessoa ver sempre a versão nova; sem rede, a guardada.
  - O resto vem do guardado e se atualiza por trás.
  - A API (o n8n, outro endereço) nunca passa por aqui: só o que é deste site e só GET.
  - Os avisos (Web Push) entram no PR 25.
*/
'use strict';
var VERSAO = 'toada-app-1';
var BASE = [
  './', 'index.html', 'entrar.html', 'codigo.html', 'app.js', 'manifest.webmanifest',
  '../assets/config.js', '../assets/design/toada.js', '../assets/design/tokens.css', '../assets/design/componentes.css',
  '../assets/icones/phosphor.svg', '../assets/marca/favicon.svg', '../assets/marca/icone-192.png',
  '../assets/fontes/inter-latin-wght-normal.woff2', '../assets/fontes/plus-jakarta-sans-latin-wght-normal.woff2',
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSAO).then(function (c) { return c.addAll(BASE); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (nomes) {
    return Promise.all(nomes.filter(function (n) { return n.indexOf('toada-app-') === 0 && n !== VERSAO; }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (r) {
      var copia = r.clone();
      if (r.ok) caches.open(VERSAO).then(function (c) { c.put(req, copia); });
      return r;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); });
    }));
    return;
  }
  e.respondWith(caches.match(req).then(function (guardado) {
    var rede = fetch(req).then(function (r) {
      if (r.ok) { var copia = r.clone(); caches.open(VERSAO).then(function (c) { c.put(req, copia); }); }
      return r;
    }).catch(function () { return guardado; });
    return guardado || rede;
  }));
});
