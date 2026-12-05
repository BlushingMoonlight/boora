/*
  Passo 17 (de 14 a 17; entrada.md, DEC-035, DEC-138): o e-mail do responsável, logo depois de entrar.
  Fala com o workflow 15 (POST /responsavel/convite), com a sessão do adolescente. O primeiro nome escrito no passo 4
  vai junto, para o convite dizer de quem é o pedido (DEC-137); nada mais do Começo sai do aparelho aqui.
*/
(function () {
  var T = window.Toada;
  var s = T.sessao();
  if (!s) { T.sessaoAcabou(); return; }
  // Só de 14 a 17: os outros seguem para o Hoje.
  if (s.faixa_etaria && s.faixa_etaria !== '14-17') { location.replace('hoje.html'); return; }
  var campo = document.getElementById('email-resp'), botao = document.getElementById('mandar');
  var TEXTOS = {
    sem_internet: 'Sem internet agora. Confira a conexão e tente de novo.',
    email_invalido: 'Confira o e-mail: falta o @ ou o ponto.',
    pedido_invalido: 'Confira o e-mail: falta o @ ou o ponto.',
    email_do_proprio: 'Esse é o seu e-mail. Escreva o do seu responsável.',
    muitos_convites: 'Já saíram 5 convites hoje. Tente de novo amanhã.',
    muitos_pedidos_rede: 'Muitos convites saíram desta rede agora. Espere alguns minutos e tente de novo.',
    email_falhou: 'Não deu para mandar o convite agora. Tente de novo em alguns minutos.',
    erro: 'Não deu para mandar o convite agora. Tente de novo.',
  };
  var texto = function (r) { return Object.prototype.hasOwnProperty.call(TEXTOS, r.motivo) ? TEXTOS[r.motivo] : TEXTOS.erro; };
  var conferir = function () { if (!botao.hasAttribute('aria-busy')) botao.disabled = campo.value.trim() === ''; };
  campo.addEventListener('input', function () { T.tela.limparErro(campo); conferir(); });
  conferir();
  document.getElementById('form-convite').addEventListener('submit', function (e) {
    e.preventDefault();
    if (botao.hasAttribute('aria-busy')) return;
    var email = campo.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { T.tela.mostrarErro(campo, TEXTOS.email_invalido); campo.focus(); return; }
    if (s.email && email === s.email) { T.tela.mostrarErro(campo, TEXTOS.email_do_proprio); campo.focus(); return; }
    T.tela.ocupado(botao, true, 'Mandando o convite');
    var c = T.comeco();
    T.chamar('responsavel/convite', { email: email, nome: (c && typeof c.nome === 'string') ? c.nome : '' }).then(function (r) {
      // Mandado, ou o responsável já confirmou (outro aparelho): segue para o Hoje.
      if (r.ok || r.motivo === 'ja_confirmado') { location.replace('hoje.html'); return; }
      T.tela.ocupado(botao, false); conferir();
      T.tela.mostrarErro(campo, texto(r)); campo.focus();
    });
  });
})();
