/* BERLIOZ — bascule CLAIR / SOMBRE
   À charger dans <head>, après le <style> de la page et avant </head> :
   le thème est posé sur <html data-theme> avant le premier rendu (aucun flash).

   Principe : inversion tricolore stricte. Le papier devient l'encre, l'encre
   devient le papier, l'orange sécurité ne change pas. Le ciel (seule zone
   polychrome) reste piloté par l'heure réelle : la fenêtre ne s'éteint pas.

   Tokens ajoutés par le patch dans chaque page :
     --ink-rgb  composantes de l'encre (pour les rgba() de hachure/filets)
     --line     filets 1px (= encre en clair, gris chaud en sombre)
     --shadow   ombres dures (= encre en clair, noir en sombre)
*/
(function () {
  var KEY = 'berlioz.theme';
  var root = document.documentElement;

  /* ---------- 1. Feuille sombre ---------- */
  var CSS = [
    /* garde-fou : si la page n'a pas encore les tokens du patch */
    ':root{--ink-rgb:23,22,20;--shadow-rgb:23,22,20;--shadow:var(--ink)}',

    ':root[data-theme="dark"]{',
    '--paper:#0C0B0A;',      /* fond général : plus sombre que le ciel de nuit, la fenêtre reste lumineuse */
    '--paper-2:#171614;',    /* cartes, zones surélevées */
    '--ink:#EDEBE4;',        /* texte, pleins, événements */
    '--ink-rgb:237,235,228;',
    '--line:#423E37;',       /* filets 1px : jamais du blanc pur */
    '--orange:#FF4A00;',
    '--shadow-rgb:0,0,0;--shadow:#000;',
    '--del:#F06A72;--add:#59C47F;',   /* vue diff : mêmes rôles, relevés pour le fond sombre */
    'color-scheme:dark;',
    '}',

    /* pleins d'encre de grande surface : on ne peint pas un pavé blanc */
    '[data-theme="dark"] .doc pre{background:#08090A;color:var(--ink);border:1px solid var(--line)}',
    '[data-theme="dark"] .pv--img{background:#2B2823}',
    '[data-theme="dark"] .pv--img::after{border-color:rgba(var(--ink-rgb),.5)}',
    '[data-theme="dark"] ::selection{background:var(--orange);color:#0E0D0C}',

    /* réglages : le damier garde son rythme, en deux valeurs sombres */
    '[data-theme="dark"] .tile{--bg:#0C0B0A}',
    '[data-theme="dark"] .tile--ink{background:#1C1B18;color:var(--ink);--bg:#1C1B18}',

    /* rideau de chargement : il reste sombre, c'est son état d'origine */
    '[data-theme="dark"] .boot{color:var(--ink)}',
    '[data-theme="dark"] .boot-veil{background:#0C0B0A}',
    '[data-theme="dark"] .boot-clock.fly{color:var(--fg,var(--ink))}',
    '[data-theme="dark"] .boot-steps span.on{background:var(--ink);color:#0C0B0A}',

    /* ---------- 2. Interrupteur (cellule de header) ---------- */
    '.thsw{font:inherit;display:flex;align-items:center;gap:9px;padding:0 18px;',
    'border:0;border-left:1px solid var(--line);background:var(--paper-2);color:var(--ink);',    'cursor:pointer;font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;',
    'flex:none;align-self:stretch;-webkit-appearance:none;appearance:none}',
    '.thsw i{width:10px;height:10px;background:var(--ink);flex:none;display:block}',
    '.thsw:hover{background:var(--ink);color:var(--paper)}',
    '.thsw:hover i{background:var(--paper)}',
    '.thsw:focus-visible{outline:2px solid var(--orange);outline-offset:-3px}',
    '.thsw--float{position:fixed;right:0;top:0;z-index:200;height:34px;',
    'border-left:1px solid var(--line);border-bottom:1px solid var(--line)}',

    /* fondu court au basculement, coupé si l'utilisateur refuse le mouvement */
    '[data-theming] *{transition:background-color .18s linear,border-color .18s linear,color .18s linear,fill .18s linear,box-shadow .18s linear!important}',
    '@media (prefers-reduced-motion:reduce){[data-theming] *{transition:none!important}}'
  ].join('');

  var style = document.createElement('style');
  style.id = 'berlioz-theme';
  style.textContent = CSS;
  (document.head || root).appendChild(style);

  /* ---------- 3. État ---------- */
  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function apply(mode, animate) {
    if (animate) {
      root.setAttribute('data-theming', '');
      clearTimeout(apply._t);
      apply._t = setTimeout(function () { root.removeAttribute('data-theming'); }, 240);
    }
    if (mode === 'sombre') root.setAttribute('data-theme', 'dark');
    else root.removeAttribute('data-theme');
    sync(mode);
  }
  var mode = stored() === 'sombre' ? 'sombre' : 'clair';
  apply(mode, false);

  /* ---------- 4. Interrupteur ---------- */
  var btn = null;
  function sync(m) {
    if (!btn) return;
    var dark = m === 'sombre';
    btn.querySelector('span').textContent = dark ? 'Clair' : 'Sombre';
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    btn.title = (dark ? 'Repasser en mode clair' : 'Passer en mode sombre') + ' — Alt+T';
  }
  function toggle() {
    mode = mode === 'sombre' ? 'clair' : 'sombre';
    try { localStorage.setItem(KEY, mode); } catch (e) {}
    apply(mode, true);
  }
  function mount() {
    var host = document.querySelector('header .head-right') || document.querySelector('header');
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'thsw';
    btn.className = 'thsw' + (host ? '' : ' thsw--float');
    btn.setAttribute('aria-label', 'Thème');
    btn.innerHTML = '<i></i><span>Sombre</span>';
    btn.addEventListener('click', toggle);
    if (host && host.classList.contains('head-right')) host.insertBefore(btn, host.firstChild);
    else (host || document.body).appendChild(btn);
    sync(mode);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();

  document.addEventListener('keydown', function (e) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 't' || e.key === 'T')) {
      e.preventDefault(); toggle();
    }
  });

  /* les onglets ouverts suivent le même thème */
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return;
    mode = e.newValue === 'sombre' ? 'sombre' : 'clair';
    apply(mode, true);
  });

  window.berliozTheme = { get: function () { return mode; }, set: function (m) { mode = m === 'sombre' ? 'clair' : 'sombre'; toggle(); }, toggle: toggle };
})();
