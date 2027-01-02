// Reco 9 (05/12, flag keys_pro) : le clavier comme sur les outils pros. Remplace, quand le flag est allumé, le
// petit script j/k de base.html (qui ne tourne plus alors) et s'appuie sur la recherche existante (window.openCmdk).
//   /        ouvre la recherche (Cmd/Ctrl+K reste à la palette)
//   j / k    ligne suivante / précédente dans les tables et listes de noms de la page ; le focus va sur le lien
//   Entrée   ouvre la fiche de la ligne (le lien a le focus : le navigateur l'ouvre lui-même)
//   ?        l'aide des touches (_keys_help.html), seulement les touches qui marchent sur cette page
//   Échap    ferme l'aide ; la palette se ferme elle-même ; le focus revient où il était
// Rien ne part dans un champ, une zone de texte, une liste, un élément éditable, ni avec Cmd, Ctrl ou Alt tenus.
// /chart garde ses propres touches (/, ?, j...) : ce fichier n'y fait rien.
(function () {
  if (/^\/chart(\/|$)/.test(location.pathname)) return;
  var help = document.getElementById('pi-keys'), cmdk = document.getElementById('cmdk');
  var box = help && help.querySelector('[role="dialog"]');
  var main = document.getElementById('main') || document.body;
  var helpBack = null, cmdkBack = null, lastFocus = null, sel = null;

  function typing(e) {
    var a = e.target && e.target.nodeType === 1 ? e.target : document.activeElement;
    if (!a) return false;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable;
  }
  function open(el) { return !!el && !el.hidden && !el.classList.contains('hidden'); }
  function visible(el) { return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length); }

  // ---- rows: every visible name link inside the page, one entry per table row or list item ----
  function rows() {
    var seen = [], out = [];
    Array.prototype.forEach.call(main.querySelectorAll('a[href^="/name/"]'), function (a) {
      if (!visible(a) || (help && help.contains(a))) return;
      var row = a.closest('tr') || a.closest('li') || a;
      if (seen.indexOf(row) >= 0) return;
      seen.push(row); out.push({ row: row, link: a });
    });
    return out;
  }
  function mark(it) {
    if (sel && sel.row !== it.row) sel.row.classList.remove('pi-kb-row');
    sel = it; it.row.classList.add('pi-kb-row');
    try { it.link.focus({ preventScroll: true }); } catch (_) { it.link.focus(); }
    it.row.scrollIntoView({ block: 'nearest' });
  }
  function step(d) {
    var list = rows(); if (!list.length) return false;
    // start from the row that holds the focus, else from the row picked last, else from the top
    var i = -1, a = document.activeElement, n;
    for (n = 0; n < list.length && i < 0; n++) if (a && a !== document.body && list[n].row.contains(a)) i = n;
    for (n = 0; n < list.length && i < 0; n++) if (sel && list[n].row === sel.row) i = n;
    mark(list[i < 0 ? (d > 0 ? 0 : list.length - 1) : Math.max(0, Math.min(list.length - 1, i + d))]);
    return true;
  }

  // ---- help ----
  var MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  function works(need) {
    if (need === 'search') return !!cmdk && typeof window.openCmdk === 'function';
    if (need === 'rows') return rows().length > 0;
    if (need === 'chart') return !!document.querySelector('script[src*="/static/pi-key-c.js"]');
    if (need === 'flip') return !!document.querySelector('[title^="Up and down arrows move through the list"]');
    return true;
  }
  function focusables() {
    return Array.prototype.filter.call(box.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])'), visible);
  }
  function showHelp() {
    if (!help) return;
    Array.prototype.forEach.call(help.querySelectorAll('[data-kb-need]'), function (r) { r.hidden = !works(r.getAttribute('data-kb-need')); });
    Array.prototype.forEach.call(help.querySelectorAll('[data-kb-mod]'), function (m) { m.textContent = MAC ? '⌘' : 'Ctrl'; });
    helpBack = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    help.hidden = false;
    box.focus();
  }
  function hideHelp() {
    if (!open(help)) return;
    help.hidden = true;
    var b = helpBack; helpBack = null;
    if (b && document.contains(b)) { try { b.focus({ preventScroll: true }); } catch (_) { b.focus(); } }
  }
  if (help) {
    Array.prototype.forEach.call(help.querySelectorAll('[data-kb-close]'), function (x) { x.addEventListener('click', hideHelp); });
    // focus trap: Tab and Shift+Tab stay inside the dialog
    help.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var f = focusables(); if (!f.length) { e.preventDefault(); return; }
      var first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (e.shiftKey && (a === first || a === box)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (a === last || !box.contains(a))) { e.preventDefault(); first.focus(); }
    });
  }

  // ---- search: remember where the focus was, give it back when the palette closes ----
  // The search box of the top bar counts too (plan app p4, 12/12): the Tab that lands on it no longer opens the palette
  // (base.html), so Enter there opens it and Escape gives the focus back to the box, Tab then goes on to the menu.
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if ((cmdk && cmdk.contains(t)) || (help && help.contains(t))) return;
    lastFocus = t;
    if (sel && !sel.row.contains(t)) { sel.row.classList.remove('pi-kb-row'); sel = null; }   // Tab or a click moved on
  });
  document.addEventListener('focusout', function (e) { if (!e.relatedTarget && !open(cmdk) && !open(help)) lastFocus = null; });
  if (cmdk && window.MutationObserver) {
    var was = open(cmdk);
    new MutationObserver(function () {
      var now = open(cmdk);
      if (now && !was) cmdkBack = lastFocus;
      if (!now && was) {
        var b = cmdkBack; cmdkBack = null;
        if (b && document.contains(b)) { try { b.focus({ preventScroll: true }); } catch (_) { b.focus(); } }
        else if (document.activeElement && cmdk.contains(document.activeElement)) document.activeElement.blur();
      }
      was = now;
    }).observe(cmdk, { attributes: true, attributeFilter: ['class'] });
  }

  document.addEventListener('keydown', function (e) {
    if (open(help)) {
      if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); hideHelp(); }
      return;   // nothing else runs behind the help
    }
    if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || typing(e) || open(cmdk)) return;
    var k = e.key;
    if (k === '/' && cmdk && typeof window.openCmdk === 'function') { e.preventDefault(); window.openCmdk(); return; }
    if (k === '?') { if (help) { e.preventDefault(); showHelp(); } return; }
    if (e.shiftKey) return;   // j, k and Enter never run with Shift held
    if (k === 'j' || k === 'k') { if (step(k === 'j' ? 1 : -1)) e.preventDefault(); return; }
    if (k === 'Enter') {
      // a focused link or button opens itself; the side panel of a board has its own selected row
      var a = document.activeElement;
      if (a && a !== document.body) return;
      var act = main.querySelector('.uxp2-row.uxp2-active[data-ticker]');
      if (act) { e.preventDefault(); location.href = '/name/' + encodeURIComponent(act.getAttribute('data-ticker')); }
    }
  });
})();
