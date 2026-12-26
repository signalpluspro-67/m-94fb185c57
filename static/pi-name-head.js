/* En-tête de fiche (flag name_head3, 24/12/2026). Deux rôles, rien d'autre :
   1. ranger : à partir de 1 024 px les boutons montent à droite du nom et reviennent dans la barre d'onglets quand elle
      colle en haut ; sous 1 024 px Key data passe sous les onglets ;
   2. dessiner : les bougies de la période choisie, sur la série de la carte Chart (window.PI_NAME_SERIES).
   Sans script, la page garde le dessin SVG, les rendements et les boutons dans la barre. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var head = $('name-head'), bar = $('name-bar'), act = $('nh-act'), side = $('nh-side');
  if (!head) return;

  /* 1. ranger */
  var row = bar && bar.querySelector('.nx-row'), wide = window.matchMedia('(min-width:1024px)');
  function place() {
    if (!bar) return;
    if (side) { if (wide.matches) { if (side.parentNode !== head) head.appendChild(side); } else if (side.parentNode === head) bar.after(side); }
    if (!row || !act) return;
    var up = wide.matches && !bar.classList.contains('is-stuck');
    if (up === (row.parentNode === act)) return;
    var f = document.activeElement;
    if (f && row.contains(f) && /^(INPUT|SELECT)$/.test(f.tagName)) return;   // une saisie en cours ne perd pas son champ
    bar.style.marginBottom = '';
    if (up) { act.appendChild(row); return; }
    var h = bar.offsetHeight;
    bar.insertBefore(row, bar.firstChild);
    if (wide.matches) bar.style.marginBottom = (parseFloat(getComputedStyle(bar).marginBottom) - (bar.offsetHeight - h)) + 'px';   // le contenu ne saute pas
  }
  place();
  if (wide.addEventListener) wide.addEventListener('change', place);
  if (bar && window.MutationObserver) new MutationObserver(place).observe(bar, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('click', function (e) {   // la barre ferme ses menus elle-même ; sortis d'elle, ils se ferment ici
    if (act) act.querySelectorAll('details.nx-menu[open]').forEach(function (d) { if (!d.contains(e.target)) d.removeAttribute('open'); });
  });

  /* 2. dessiner */
  var box = $('nh-chart'), per = $('nh-per'), hov = $('nh-hover'), done = false;
  if (!box) return;
  // période -> [série, nombre de barres] ; YTD part de la première barre de l'année
  var P = { '1M': ['daily', 22], '3M': ['daily', 64], '6M': ['daily', 127], YTD: ['weekly', 0], '1Y': ['weekly', 53], '5Y': ['weekly', 261], All: ['monthly', 1e4] };
  function week(t) { return Math.floor((Date.parse(t) / 864e5 + 3) / 7); }
  function month(t) { return t.slice(0, 7); }
  var KEY = { daily: function (t) { return t; }, weekly: week, monthly: month };

  function bars(S, k) {
    var src = (S[P[k][0]] || {}).candles || [], key = KEY[P[k][0]];
    var a = src.filter(function (b) { return b && b.time && b.close != null; });
    var L = window.__piLive;   // la séance en cours, même barre que la carte Chart
    if (L && L.bar && L.today && a.length) {
      var z = a[a.length - 1], b = L.bar;
      if (key(L.today) === key(z.time)) {
        a = a.slice(0, -1).concat({ time: z.time, open: P[k][0] === 'daily' ? b.o : z.open, high: Math.max(z.high, b.h), low: Math.min(z.low, b.l), close: b.c });
      } else if (L.today > z.time) a = a.concat({ time: L.today, open: b.o, high: b.h, low: b.l, close: b.c });
    }
    if (k === 'YTD') { var y = a.length ? week(a[a.length - 1].time.slice(0, 4) + '-01-01') : 0; return a.filter(function (b) { return week(b.time) >= y; }); }
    return a.slice(-P[k][1]);
  }
  function px(v) { return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: v < 1 ? 4 : 2 }); }

  function draw() {
    var S = window.PI_NAME_SERIES, LW = window.LightweightCharts, PC = window.PI_CHART;
    if (done || !S || !LW || !PC || !bars(S, '6M').length) return;
    done = true;
    var h = box.clientHeight || 330, w = box.clientWidth || 600, cur = [], base = 'daily';
    box.textContent = '';
    var chart = LW.createChart(box, PC.opts({ width: w, height: h, handleScroll: false, handleScale: false,
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.06 } },
      timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true } }));
    var s = chart.addSeries(LW.CandlestickSeries, Object.assign(PC.candles(), { priceLineVisible: true, lastValueVisible: true }));
    PC.track(chart, function () { s.applyOptions(PC.candles()); });

    function say(i) {
      if (i < 0) { hov.textContent = ''; return; }
      var b = cur[i], d = new Date(b.time + 'T12:00:00Z').toLocaleDateString('en-US', base === 'monthly' ? { month: 'long', year: 'numeric', timeZone: 'UTC' } : { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
      hov.innerHTML = '<b>' + (base === 'weekly' ? 'Week of ' : '') + d + '</b> \u00b7 O ' + px(b.open) + ' H ' + px(b.high) + ' L ' + px(b.low) + ' C <b>' + px(b.close) + '</b>';
    }
    function show(k) {
      cur = bars(S, k);
      base = P[k][0];
      s.setData(cur);
      chart.timeScale().fitContent();
      say(-1);
      if (per) per.querySelectorAll('[data-per]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-per') === k ? 'true' : 'false'); });
    }
    chart.subscribeCrosshairMove(function (e) {
      var t = e && e.time, i = -1;
      if (t) for (var j = 0; j < cur.length; j++) if (cur[j].time === t) { i = j; break; }
      say(i);
    });
    if (per) per.addEventListener('click', function (e) { var b = e.target.closest('[data-per]'); if (b) show(b.getAttribute('data-per')); });
    function fit() { var nw = box.clientWidth, nh = box.clientHeight; if (nw && nh && (nw !== w || nh !== h)) { w = nw; h = nh; chart.applyOptions({ width: w, height: h }); chart.timeScale().fitContent(); } }
    if (window.ResizeObserver) new ResizeObserver(fit).observe(box); else window.addEventListener('resize', fit);
    var on = per && per.querySelector('[aria-pressed="true"]');
    if (!on && per && per.querySelector('[data-per]')) { on = per.querySelectorAll('[data-per]'); on = on[on.length - 1]; }   // une cotée récente n'a pas 6 mois : la plus longue
    show(on ? on.getAttribute('data-per') : '6M');
  }
  function arm() {
    draw();
    if (done) return;
    var lib = document.querySelector('script[src*="lightweight-charts"]');
    if (lib) lib.addEventListener('load', draw);
    window.addEventListener('load', draw);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm); else arm();
})();
