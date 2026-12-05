/*
  Toada — a base do app real (entrega 1, PR 5; DEC-132 no toada-sistema).
  Vale para todas as telas de app/. O protótipo (prototipo/) continua com o prototipo.js; nada daqui vai para lá.

  1. A API: o endereço vem do assets/config.js (vazio no repositório; a Action "Publicar o site" grava o do segredo
     N8N_URL, DEC-128). Sem endereço, o app não chama nada e diz que não deu.
  2. A sessão: o token que o workflow 10 devolve fica só neste aparelho e vai no cabeçalho Authorization. Sessão
     recusada pelo porteiro (workflow 03): o token sai daqui e o app volta ao e-mail ("Sessão acabou").
  3. A fila sem internet: o que a pessoa registrar sem conexão fica guardado aqui e sobe quando a conexão voltar, na
     ordem, um por vez (voz.md, 6.5, "Sem internet"). Recusado de vez (4xx), sai da fila e não volta.
  4. O service worker (sw.js): instalar na Tela de Início e abrir sem internet. Caminhos sempre relativos (DEC-103).
  5. As telas da entrada: o e-mail (passo 15) e o código (passo 16), pelos webhooks do workflow 10 (DEC-126).
  Nenhum dado de saúde vai para log, console ou endereço da página.
*/
(function () {
  'use strict';
  var T = window.Toada = window.Toada || {};

  // ---------- Armazenamento deste aparelho (sem ele, vale só agora) ----------
  function ler(chave, guardado) {
    try { var v = (guardado || localStorage).getItem(chave); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function gravar(chave, valor, guardado) {
    try {
      if (valor === null || valor === undefined) (guardado || localStorage).removeItem(chave);
      else (guardado || localStorage).setItem(chave, JSON.stringify(valor));
    } catch (e) { /* sem armazenamento: segue só nesta tela */ }
  }
  T.ler = ler; T.gravar = gravar;

  // ---------- 1. A API ----------
  var API = String((window.TOADA_CONFIG && window.TOADA_CONFIG.api) || '').replace(/\/+$/, '');
  var CAMINHO = '/webhook/';   // o endereço do servidor só existe no que vai para o Pages
  var ESPERA_MS = 20000;

  // Devolve sempre { ok, motivo, status, ... }: nunca lança. motivo "sem_internet" quando o aparelho está sem rede,
  // "erro" quando o servidor não respondeu ou respondeu algo que não se lê.
  T.chamar = function (caminho, corpo, opcoes) {
    opcoes = opcoes || {};
    if (!API) return Promise.resolve({ ok: false, motivo: 'erro', status: 0 });
    if (navigator.onLine === false) return Promise.resolve({ ok: false, motivo: 'sem_internet', status: 0 });
    var cab = { 'Content-Type': 'application/json' };
    var s = T.sessao();
    if (opcoes.comSessao !== false && s && s.token) cab.Authorization = 'Bearer ' + s.token;
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var relogio = ctl ? setTimeout(function () { ctl.abort(); }, ESPERA_MS) : null;
    return fetch(API + CAMINHO + caminho, {
      method: 'POST', headers: cab, body: JSON.stringify(corpo || {}), credentials: 'omit', cache: 'no-store',
      signal: ctl ? ctl.signal : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        var res = j && typeof j === 'object' ? j : {};
        res.status = r.status;
        if (typeof res.ok !== 'boolean') res.ok = r.ok;
        if (!res.ok && !res.motivo) res.motivo = 'erro';
        if (r.status === 401 && opcoes.comSessao !== false) T.sessaoAcabou();
        return res;
      });
    }).catch(function () {
      return { ok: false, motivo: navigator.onLine === false ? 'sem_internet' : 'erro', status: 0 };
    }).then(function (res) { if (relogio) clearTimeout(relogio); return res; });
  };

  // ---------- 2. A sessão ----------
  var SESSAO = 'toada-sessao';
  T.sessao = function () { var s = ler(SESSAO); return s && typeof s.token === 'string' ? s : null; };
  T.guardarSessao = function (r) {
    gravar(SESSAO, { token: r.token, faixa_etaria: r.faixa_etaria || null, estado: r.estado || null, desde: new Date().toISOString() });
  };
  T.esquecerSessao = function () { gravar(SESSAO, null); };
  // O porteiro recusou: o token não vale mais. Os dados da pessoa continuam no servidor; a fila continua aqui.
  T.sessaoAcabou = function () {
    T.esquecerSessao();
    if (document.documentElement.dataset.tela !== 'passo-15') location.replace('entrar.html?sessao=acabou');
  };

  // ---------- 3. A fila sem internet ----------
  var FILA = 'toada-fila';
  var subindo = false;
  T.fila = {
    // caminho: o webhook (sem o começo do endereço); corpo: o registro. Devolve o tamanho da fila.
    adicionar: function (caminho, corpo) {
      var f = ler(FILA) || [];
      f.push({ caminho: caminho, corpo: corpo, quando: new Date().toISOString() });
      gravar(FILA, f);
      T.fila.subir();
      return f.length;
    },
    tamanho: function () { return (ler(FILA) || []).length; },
    subir: function () {
      if (subindo || !T.sessao() || navigator.onLine === false) return Promise.resolve();
      var f = ler(FILA) || [];
      if (!f.length) return Promise.resolve();
      subindo = true;
      return T.chamar(f[0].caminho, f[0].corpo).then(function (r) {
        subindo = false;
        // Subiu, ou o servidor recusou de vez (dado inválido): sai da fila. Sem internet, sem sessão ou o servidor
        // fora: fica, e tenta de novo depois.
        var deVez = r.ok || (r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 408 && r.status !== 429);
        if (!deVez) return;
        var atual = ler(FILA) || [];
        atual.shift();
        gravar(FILA, atual);
        return T.fila.subir();
      });
    },
  };
  window.addEventListener('online', function () { T.fila.subir(); });

  // ---------- 4. O service worker ----------
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () {}); });
  }

  // ---------- Ajudas das telas ----------
  function mostrarErro(campo, texto) {
    var caixa = campo.closest('.campo');
    var erro = caixa.querySelector('.campo__erro');
    erro.querySelector('[data-texto]').textContent = texto;
    caixa.classList.add('campo--erro');
    campo.setAttribute('aria-invalid', 'true');
    campo.setAttribute('aria-describedby', (campo.dataset.ajuda ? campo.dataset.ajuda + ' ' : '') + erro.id);
  }
  function limparErro(campo) {
    var caixa = campo.closest('.campo');
    caixa.classList.remove('campo--erro');
    campo.removeAttribute('aria-invalid');
    if (campo.dataset.ajuda) campo.setAttribute('aria-describedby', campo.dataset.ajuda); else campo.removeAttribute('aria-describedby');
  }
  function ocupado(botao, sim, texto) {
    if (sim) {
      botao.dataset.texto = botao.dataset.texto || botao.querySelector('[data-rotulo]').textContent;
      botao.setAttribute('aria-busy', 'true'); botao.disabled = true;
      if (botao.querySelector('[data-girando]')) botao.querySelector('[data-girando]').hidden = false;
      botao.querySelector('[data-rotulo]').textContent = texto;
    } else {
      botao.removeAttribute('aria-busy'); botao.disabled = false;
      if (botao.querySelector('[data-girando]')) botao.querySelector('[data-girando]').hidden = true;
      if (botao.dataset.texto) botao.querySelector('[data-rotulo]').textContent = botao.dataset.texto;
    }
  }
  T.tela = { mostrarErro: mostrarErro, limparErro: limparErro, ocupado: ocupado };

  // Os textos de erro da entrada (voz.md, 6.5). Um por motivo do workflow 10.
  var TEXTOS = {
    email_invalido: 'Confira o e-mail: falta o @ ou o ponto.',
    pedido_invalido: 'Confira o e-mail: falta o @ ou o ponto.',
    muitos_pedidos: 'Já mandamos muitos códigos para esse e-mail. Espere uma hora e peça outro.',
    bloqueado: 'Muitas tentativas. Espere 15 minutos para tentar de novo.',
    codigo_errado: 'Esse código não bate. Confira o último e-mail do Toada.',
    codigo_vencido: 'Esse código venceu (vale 10 minutos).',
    sem_conta: 'Não achamos uma conta com esse e-mail.',
    conta_excluindo: "Esta conta está sendo excluída. Para desfazer, use o 'Desfazer' do e-mail que confirmou o pedido (vale 7 dias).",
    nao_saiu: 'Não deu para mandar o código agora.',
    nao_entrou: 'Não deu para carregar agora.',
  };
  function textoDoMotivo(r, padrao) {
    if (r.motivo === 'muitos_pedidos_rede') {
      return (Number(r.espera_minutos) || 0) > 60
        ? 'Muitos pedidos de código saíram desta rede hoje. Tente de novo mais tarde ou de outra rede, como os dados do celular.'
        : 'Muitos pedidos de código saíram desta rede agora. Espere alguns minutos e tente de novo.';
    }
    return TEXTOS[r.motivo] || TEXTOS[padrao];
  }

  // As respostas do começo ficam neste aparelho até a conta existir (entrada.md: "Até aqui, nada saiu do seu
  // aparelho"). As telas do Começo (PR 7) gravam aqui; a confirmação do código manda só o que o workflow 10 usa.
  var COMECO = 'toada-comeco';
  T.comeco = function () { return ler(COMECO) || null; };
  T.guardarComeco = function (c) { gravar(COMECO, c); };
  T.esquecerComeco = function () { gravar(COMECO, null); };
  var EMAIL = 'toada-email';

  // Para onde vai quem acabou de entrar. Conta nova de 14 a 17: o convite ao responsável (passo 17). O resto: o Hoje.
  T.depoisDeEntrar = function (r) {
    if (r.nova && r.faixa_etaria === '14-17') return 'responsavel.html';
    return 'hoje.html';
  };

  function aparelho() {
    var ua = navigator.userAgent || '';
    var nome = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Navegador';
    return nome + (navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches) ? ' (app)' : '');
  }

  // ---------- 5a. Passo 15: o e-mail ----------
  function telaEmail() {
    var campo = document.getElementById('email');
    var botao = document.getElementById('mandar');
    var pedido = new URLSearchParams(location.search);
    if (pedido.get('sessao') === 'acabou') document.getElementById('sessao-acabou').hidden = false;
    var antes = ler(EMAIL, sessionStorage);
    if (antes) campo.value = antes;
    var conferir = function () { botao.disabled = campo.value.trim() === ''; };
    campo.addEventListener('input', function () { limparErro(campo); conferir(); });
    conferir();
    document.getElementById('form-email').addEventListener('submit', function (e) {
      e.preventDefault();
      var email = campo.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { mostrarErro(campo, TEXTOS.email_invalido); campo.focus(); return; }
      ocupado(botao, true, 'Mandando o código…');
      T.chamar('entrar/codigo', { email: email }, { comSessao: false }).then(function (r) {
        if (r.ok) { gravar(EMAIL, email, sessionStorage); location.href = 'codigo.html'; return; }
        ocupado(botao, false);
        mostrarErro(campo, textoDoMotivo(r, 'nao_saiu'));
      });
    });
  }

  // ---------- 5b. Passo 16: o código ----------
  function telaCodigo() {
    var email = ler(EMAIL, sessionStorage);
    if (!email) { location.replace('entrar.html'); return; }
    document.getElementById('para-quem').textContent = email;
    var campo = document.getElementById('codigo');
    var reenviar = document.getElementById('reenviar');
    var semConta = document.getElementById('sem-conta');
    var c = T.comeco();
    if (c && c.faixa_etaria === '14-17') document.getElementById('teste-adolescente').hidden = false;
    var mandando = false;
    function confirmar(codigo) {
      if (mandando) return;
      mandando = true;
      campo.setAttribute('aria-busy', 'true');
      var dados = { email: email, codigo: codigo, aparelho: aparelho() };
      var comeco = T.comeco();
      if (comeco) { dados.data_nascimento = comeco.data_nascimento || ''; dados.nome = comeco.nome || ''; }
      T.chamar('entrar/confirmar', dados, { comSessao: false }).then(function (r) {
        mandando = false; campo.removeAttribute('aria-busy');
        if (r.ok && r.token) {
          T.guardarSessao(r);
          gravar(EMAIL, null, sessionStorage);
          location.replace(T.depoisDeEntrar(r));
          return;
        }
        campo.value = '';
        if (r.motivo === 'menos_de_14') { T.esquecerComeco(); location.replace('index.html'); return; }
        mostrarErro(campo, textoDoMotivo(r, 'nao_entrou'));
        semConta.hidden = r.motivo !== 'sem_conta';
        reenviar.hidden = r.motivo === 'sem_conta';
        campo.focus();
      });
    }
    campo.addEventListener('input', function () {
      campo.value = campo.value.replace(/\D/g, '').slice(0, 6);
      limparErro(campo); semConta.hidden = true; reenviar.hidden = false;
      if (campo.value.length === 6) confirmar(campo.value);
    });
    reenviar.addEventListener('click', function () {
      ocupado(reenviar, true, 'Mandando o código…');
      T.chamar('entrar/codigo', { email: email }, { comSessao: false }).then(function (r) {
        ocupado(reenviar, false);
        if (r.ok) { limparErro(campo); semConta.hidden = true; campo.value = ''; campo.focus(); return; }
        mostrarErro(campo, textoDoMotivo(r, 'nao_saiu'));
      });
    });
  }

  var tela = document.documentElement.dataset.tela;
  if (tela === 'passo-15') telaEmail();
  if (tela === 'passo-16') telaCodigo();
  T.fila.subir();
})();
