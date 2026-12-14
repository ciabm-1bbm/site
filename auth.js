/* Acesso restrito ao efetivo do 1º BBM.
   Cada página carrega este arquivo logo no <head>: sem login válido neste
   aparelho, a página nem aparece e vai para login.html. */
(function () {
  var CHAVE = 'cia1bbm_acesso', DIAS = 30;
  var raiz = (document.currentScript && document.currentScript.src || '').replace(/auth\.js.*$/, '');
  var a = null;
  try { a = JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) {}
  var ok = a && a.ok === 'ebe97999c2d2-v2' && /^\d{7}$/.test(a.id) && a.exp > Date.now();
  if (!ok) {
    document.documentElement.style.display = 'none';
    location.replace(raiz + 'login.html?volta=' + encodeURIComponent(location.pathname + location.search + location.hash));
    return;
  }
  window.CIA_USUARIO = a.id;
  window.ciaSair = function () {
    try { localStorage.removeItem(CHAVE); } catch (e) {}
    location.replace(raiz + 'login.html');
  };
  // renova a validade enquanto o militar continua usando
  if (a.exp - Date.now() < (DIAS - 1) * 864e5) {
    a.exp = Date.now() + DIAS * 864e5;
    try { localStorage.setItem(CHAVE, JSON.stringify(a)); } catch (e) {}
  }
})();
