/* academy_video (24/12) : lecteur des leçons en clips, bloc du jour, clip ouvert sur place depuis une page. */
(function () {
  'use strict';
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- lecteur : étapes calées sur le clip, barre d'avancement, pause ---- */
  function player(root) {
    var v = root.querySelector('video');
    if (!v) return;
    var steps = [].slice.call(document.querySelectorAll('.av-step'));
    var bar = root.querySelector('.av-bar i');
    var pp = root.querySelector('.av-pp');
    function label() { if (pp) pp.textContent = v.paused ? 'Play' : 'Pause'; }
    function toggle() { if (v.paused) v.play().catch(function () {}); else v.pause(); }
    v.addEventListener('timeupdate', function () {
      var t = v.currentTime, cur = -1;
      steps.forEach(function (s, i) { if (t >= parseFloat(s.dataset.t) - 0.05) cur = i; });
      steps.forEach(function (s, i) {
        s.classList.toggle('on', i === cur);
        s.classList.toggle('done', i < cur);
        if (i === cur) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current');
      });
      if (bar && v.duration) bar.style.width = (100 * t / v.duration).toFixed(2) + '%';
    });
    v.addEventListener('play', label);
    v.addEventListener('pause', label);
    v.addEventListener('click', toggle);
    if (pp) pp.addEventListener('click', toggle);
    steps.forEach(function (s) {
      s.addEventListener('click', function () {
        v.currentTime = parseFloat(s.dataset.t) + 0.1;
        v.play().catch(function () {});
      });
    });
    if (!calm) v.play().catch(function () {});
    label();
  }

  /* ---- bloc du jour : le vrai bloc de la vraie page, lu sans compter une visite ---- */
  function text(e) { return (e.textContent || '').replace(/\s+/g, ' ').trim(); }

  // Une carte se reconnaît à son style calculé. Le document lu est inerte : on rejoue la chaîne
  // des parents (balise, classes, style) dans un coin caché de la page pour lire ce style.
  function cardAround(el, stop) {
    var chain = [];
    for (var e = el; e && e.nodeType === 1 && e.tagName !== 'HTML'; e = e.parentElement) chain.unshift(e);
    var host = document.createElement('div');
    host.hidden = true;
    document.body.appendChild(host);
    var at = host, twins = [];
    chain.forEach(function (src) {
      var c = document.createElement(src.tagName === 'BODY' ? 'div' : src.tagName);
      [].slice.call(src.attributes).forEach(function (at) {   // classes, id, data-* : ce que les règles de style visent
        if (!/^(on|src|href|srcset|action)/i.test(at.name)) { try { c.setAttribute(at.name, at.value); } catch (_) {} }
      });
      at.appendChild(c); at = c; twins.push(c);
    });
    var found = null;
    for (var i = chain.length - 1; i >= 0 && chain[i] !== stop; i--) {
      var cs = getComputedStyle(twins[i]);
      var edge = parseFloat(cs.borderTopWidth) > 0 || (cs.boxShadow && cs.boxShadow !== 'none');
      if (parseFloat(cs.borderTopLeftRadius) >= 9 && edge) { found = chain[i]; break; }
    }
    host.remove();
    return found;
  }

  function pick(doc, spec) {
    var main = doc.querySelector('main') || doc.body;
    var kind = spec.slice(0, 6);
    if (kind !== 'carte:' && kind !== 'table:') return main.querySelector(spec.replace(/^main /, '')) || doc.querySelector(spec);
    var want = spec.slice(6), exact = want.charAt(0) === '=';
    if (exact) want = want.slice(1);
    var all = main.querySelectorAll('h1,h2,h3,h4,p,span,div,a,summary,button,th');
    var hit = null;
    for (var i = 0; i < all.length; i++) {
      var t = text(all[i]);
      if ((exact ? t === want : t.indexOf(want) === 0) && (!hit || hit.contains(all[i]))) hit = all[i];
    }
    if (!hit) return null;
    if (kind === 'carte:') return cardAround(hit, main);
    var tables = main.querySelectorAll('table');
    for (var j = 0; j < tables.length; j++) {
      if (hit.compareDocumentPosition(tables[j]) & Node.DOCUMENT_POSITION_FOLLOWING) return tables[j];
    }
    return null;
  }

  function live(box) {
    var body = box.querySelector('.av-live-body');
    fetch(box.dataset.url, { credentials: 'same-origin', headers: { 'x-pi-prepared': '1' } })
      .then(function (r) { if (!r.ok || r.redirected) throw new Error('page'); return r.text(); })
      .then(function (html) {
        var src = pick(new DOMParser().parseFromString(html, 'text/html'), box.dataset.pick);
        if (!src) return;
        var node = document.importNode(src, true);
        var rows = parseInt(box.dataset.rows || '0', 10);
        if (rows) [].slice.call(node.querySelectorAll('tbody tr')).forEach(function (tr, i) { if (i >= rows) tr.remove(); });
        [].slice.call(node.querySelectorAll('script,style,form,dialog,[hidden],.hidden')).forEach(function (e) {
          // « hidden sm:table-cell » reste : la colonne est visible sur ordinateur
          if (!e.classList.contains('hidden') || !/(^|\s)(sm|md|lg|xl):/.test(e.className)) e.remove();
        });
        [node].concat([].slice.call(node.querySelectorAll('*'))).forEach(function (e) {
          [].slice.call(e.attributes).forEach(function (a) {
            if (/^(on|hx-)/i.test(a.name) || a.name === 'id') e.removeAttribute(a.name);
          });
          if (/^(BUTTON|INPUT|SELECT)$/.test(e.tagName)) { e.disabled = true; e.tabIndex = -1; }
        });
        if (!text(node)) return;
        body.appendChild(node);
        box.hidden = false;
      })
      .catch(function () {});   // donnée absente ou page fermée : le bloc reste masqué
  }

  /* ---- sur une page de l'app : « How to read this page » ouvre le clip sur place ---- */
  function how(btn) {
    var h1 = document.querySelector('main h1') || document.querySelector('h1');
    var dlg = document.getElementById('av-modal');
    if (!h1 || !dlg || !dlg.showModal) return;
    h1.appendChild(btn);
    var v = dlg.querySelector('video');
    btn.addEventListener('click', function () {
      if (!v.getAttribute('src')) v.src = v.dataset.src;
      dlg.showModal();
      v.currentTime = 0;
      v.play().catch(function () {});
      fetch('/academy/played/' + btn.dataset.slug, { credentials: 'same-origin' }).catch(function () {});
    });
    function close() { v.pause(); if (dlg.open) dlg.close(); }
    dlg.querySelector('.av-x').addEventListener('click', close);
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    dlg.addEventListener('close', function () { v.pause(); });
  }

  function start() {
    var p = document.querySelector('.av-player');
    if (p) player(p);
    var l = document.getElementById('av-live');
    if (l) live(l);
    var b = document.getElementById('av-how');
    if (b) how(b);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
