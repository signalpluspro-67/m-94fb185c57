/* Page GEX levels : bougies, murs, flip, cône des cinq séances, gamma par strike (puts à gauche, calls à droite),
   courbe du gamma selon le prix, recherche et changement de titre sans recharger la page.
   PI_GEX.draw(el, data) -> {add(bars), range(n), past(on)} ; data = gex_page.view().chart.
   Couleurs : PI_CHART et pi-theme.css seulement (calls cyan, puts sable). */
(function () {
  'use strict';
  function fmt(v) { return v == null ? '' : Number(v).toFixed(2).replace(/\.00$/, ''); }
  function usd(m) { var a = Math.abs(m); return (m < 0 ? '-' : '') + '$' + (a >= 1000 ? (a / 1000).toFixed(1) + 'B' : a >= 10 ? a.toFixed(0) + 'M' : a.toFixed(1) + 'M'); }
  function div(cls, parent) { var e = document.createElement('div'); e.className = cls; if (parent) parent.appendChild(e); return e; }
  function put(e, html) { e.textContent = ''; html.forEach(function (x) { var n = document.createElement(x[1] ? 'b' : 'span'); n.textContent = x[0]; e.appendChild(n); if (x[2]) e.appendChild(document.createElement('br')); }); }

  /* le gamma par strike, sur le même axe de prix que les bougies */
  function side(el, c, d) {
    var box = el.parentNode.querySelector('.gx-side');
    if (!box) return { paint: function () {}, hit: function () {}, use: function () {} };
    var rows = [], hit, tip, MID = 0.42;
    function paint() {
      box.textContent = ''; rows = [];
      var a = div('gx-side-h', box), b = div('gx-side-h', box); a.textContent = 'Puts'; b.textContent = 'Calls';
      a.style.right = (100 - MID * 100 + 3) + '%'; b.style.left = (MID * 100 + 3) + '%';
      var H = el.clientHeight - 28;
      d.strikes.forEach(function (s) { var y = c.priceToCoordinate(s.k); if (y != null && y > 22 && y < H) rows.push({ s: s, y: y }); });
      if (!rows.length) return;
      var peak = Math.max.apply(null, rows.map(function (r) { return Math.max(r.s.c, r.s.p); })) || 1, gap = 99;
      for (var i = 1; i < rows.length; i++) gap = Math.min(gap, Math.abs(rows[i].y - rows[i - 1].y));
      var h = Math.max(1.5, Math.min(9, gap * 0.7));
      rows.forEach(function (r) {
        [['p', 'gx-sp', d.pw], ['c', 'gx-sc', d.cw]].forEach(function (k) {
          var v = r.s[k[0]] / peak; if (v < 0.01) return;
          var e = document.createElement('i'), wall = r.s.k === k[2];
          e.className = k[1] + (wall ? ' on' : ''); e.style.top = (r.y - h / 2) + 'px'; e.style.height = h + 'px';
          if (k[0] === 'p') { e.style.right = (100 - MID * 100) + '%'; e.style.width = v * (MID * 100 - 3) + '%'; }
          else { e.style.left = MID * 100 + '%'; e.style.width = v * (97 - MID * 100) + '%'; }
          box.appendChild(e);
        });
      });
      [[d.cw, 'c'], [d.pw, 'p']].forEach(function (w) {
        var r = rows.filter(function (x) { return x.s.k === w[0]; })[0]; if (!r) return;
        var l = div('gx-side-l', box); l.style.top = (r.y + (w[1] === 'c' ? -h / 2 - 8 : h / 2 + 8)) + 'px'; l.textContent = fmt(w[0]) + ' · ' + usd(r.s[w[1]]);
      });
      var py = d.price && c.priceToCoordinate(d.price); if (py) div('gx-side-now', box).style.top = py + 'px';
      hit = div('gx-side-hit', box); tip = div('gx-tip', box); hit.hidden = tip.hidden = true;
    }
    function show(y) {
      if (!hit) return;
      var best = y == null ? null : rows.reduce(function (m, r) { return !m || Math.abs(r.y - y) < Math.abs(m.y - y) ? r : m; }, null);
      hit.hidden = tip.hidden = !best; if (!best) return;
      hit.style.top = best.y + 'px';
      put(tip, [[fmt(best.s.k) + ' strike', 1, 1], ['Calls ' + usd(best.s.c), 0, 1], ['Puts ' + usd(best.s.p), 0]]);
      tip.style.top = Math.max(20, Math.min(el.clientHeight - 90, best.y + 10)) + 'px';
    }
    box.addEventListener('mousemove', function (e) { show(e.clientY - box.getBoundingClientRect().top); });
    box.addEventListener('mouseleave', function () { show(null); });
    return { paint: paint, hit: show, use: function (x) { d = x; } };
  }

  /* v2 (flag gex_v2) : un strike rond par barre, sans addition, les plus gros chiffrés, et à droite les contrats
     ouverts (barre pleine) ou fermés (barre creuse) depuis le dernier comptage */
  function side2(el, c, d) {
    var box = el.parentNode.querySelector('.gx-side');
    if (!box) return { paint: function () {}, hit: function () {}, use: function () {} };
    var rows = [], hit, tip;
    function cnt(v) { var a = Math.abs(v); return (v > 0 ? '+' : '-') + (a >= 1000 ? (a / 1000).toFixed(a >= 10000 ? 0 : 1) + 'k' : a); }
    function bar(cls, r, h, cx, w, right) { var e = document.createElement('i'); e.className = cls; e.style.top = (r.y - h / 2) + 'px'; e.style.height = h + 'px'; e.style.width = w + '%'; e.style[right ? 'left' : 'right'] = (right ? cx : 100 - cx) + '%'; box.appendChild(e); }
    function label(txt, r, cx, w, right) { var l = div('gx-side-v', box); l.textContent = txt; l.style.top = r.y + 'px'; l.style[right ? 'left' : 'right'] = (right ? cx + w : 100 - cx + w) + '%'; l.style.margin = right ? '0 0 0 3px' : '0 3px 0 0'; }
    function tops(key, n) {   // les n plus grandes barres, sans deux chiffres à moins de 12 px
      var out = [];
      rows.slice().sort(function (a, b) { return key(b) - key(a); }).forEach(function (r) {
        if (out.length < n && key(r) > 0 && out.every(function (o) { return Math.abs(o.y - r.y) >= 12; })) out.push(r);
      });
      return out;
    }
    function paint() {
      box.textContent = ''; rows = [];
      var H = el.clientHeight - 28, all = [];
      d.strikes.forEach(function (s) { var y = c.priceToCoordinate(s.k); if (y != null && y > 34 && y < H) all.push({ s: s, y: y }); });
      if (!all.length) return;
      var a0 = all[0], a1 = all[all.length - 1], per = a1.s.k !== a0.s.k ? Math.abs(a1.y - a0.y) / Math.abs(a1.s.k - a0.s.k) : 99;
      var step = [0.5, 1, 2.5, 5, 10, 25, 50, 100, 250].filter(function (x) { return x * per >= 9; })[0] || 250;
      rows = all.filter(function (r) { var q = r.s.k / step; return Math.abs(q - Math.round(q)) < 1e-6 || r.s.k === d.cw || r.s.k === d.pw; });
      var gap = 99; for (var i = 1; i < rows.length; i++) gap = Math.min(gap, Math.abs(rows[i].y - rows[i - 1].y));
      var h = Math.max(3, Math.min(11, gap * 0.66));
      var has = box.clientWidth >= 170 && rows.some(function (r) { return r.s.nc || r.s.np; });   // téléphone : le gamma seul
      var G = has ? 30 : 46, GW = has ? 14 : 30, N = 76, NW = 10;   // centre et demi-largeur des deux colonnes, en % de la boîte
      box.classList.toggle('gx-two', has);
      var t = div('gx-side-h gx-side-t', box); t.textContent = 'Gamma by strike'; t.style.left = G + '%';
      if (has) { t = div('gx-side-h gx-side-t', box); t.textContent = 'New contracts'; t.style.left = N + '%'; }
      [[G, 'Puts', 'Calls']].concat(has ? [[N, 'Puts', 'Calls']] : []).forEach(function (k) {
        var p = div('gx-side-h gx-side-s', box), q = div('gx-side-h gx-side-s', box); p.textContent = k[1]; q.textContent = k[2];
        p.style.right = (100 - k[0] + 2) + '%'; q.style.left = (k[0] + 2) + '%';
        div('gx-side-m', box).style.left = k[0] + '%';
      });
      var pg = Math.max.apply(null, rows.map(function (r) { return Math.max(r.s.c, r.s.p); })) || 1;
      var pn = Math.max.apply(null, rows.map(function (r) { return Math.max(Math.abs(r.s.nc || 0), Math.abs(r.s.np || 0)); })) || 1;
      rows.forEach(function (r) {
        if (r.s.p / pg >= 0.01) bar('gx-sp' + (r.s.k === d.pw ? ' on' : ''), r, h, G, r.s.p / pg * GW, false);
        if (r.s.c / pg >= 0.01) bar('gx-sc' + (r.s.k === d.cw ? ' on' : ''), r, h, G, r.s.c / pg * GW, true);
        if (!has) return;
        [['np', 'gx-sp', false], ['nc', 'gx-sc', true]].forEach(function (k) {
          var v = r.s[k[0]] || 0; if (Math.abs(v) / pn < 0.02) return;
          bar(k[1] + ' on' + (v < 0 ? ' ho' : ''), r, h, N, Math.abs(v) / pn * NW, k[2]);
        });
      });
      tops(function (r) { return Math.max(r.s.c, r.s.p); }, 5).forEach(function (r) { var cs = r.s.c >= r.s.p; label(usd(cs ? r.s.c : r.s.p), r, G, (cs ? r.s.c : r.s.p) / pg * GW, cs); });
      if (has) tops(function (r) { return Math.max(Math.abs(r.s.nc || 0), Math.abs(r.s.np || 0)); }, 3).forEach(function (r) {
        var cs = Math.abs(r.s.nc || 0) >= Math.abs(r.s.np || 0), v = cs ? r.s.nc : r.s.np; label(cnt(v), r, N, Math.abs(v) / pn * NW, cs);
      });
      var py = d.price && c.priceToCoordinate(d.price); if (py) div('gx-side-now', box).style.top = py + 'px';
      hit = div('gx-side-hit', box); tip = div('gx-tip', box); hit.hidden = tip.hidden = true;
    }
    function show(y) {
      if (!hit) return;
      var best = y == null ? null : rows.reduce(function (m, r) { return !m || Math.abs(r.y - y) < Math.abs(m.y - y) ? r : m; }, null);
      hit.hidden = tip.hidden = !best; if (!best) return;
      hit.style.top = best.y + 'px';
      var t = [[fmt(best.s.k) + ' strike', 1, 1], ['Calls ' + usd(best.s.c), 0, 1], ['Puts ' + usd(best.s.p), 0, 1]];
      if (best.s.nc) t.push(['Call contracts ' + cnt(best.s.nc), 0, 1]);
      if (best.s.np) t.push(['Put contracts ' + cnt(best.s.np), 0]);
      put(tip, t);
      tip.style.top = Math.max(20, Math.min(el.clientHeight - 120, best.y + 10)) + 'px';
    }
    box.addEventListener('mousemove', function (e) { show(e.clientY - box.getBoundingClientRect().top); });
    box.addEventListener('mouseleave', function () { show(null); });
    return { paint: paint, hit: show, use: function (x) { d = x; } };
  }

  function draw(el, d) {
    var LW = window.LightweightCharts;
    if (!el || !LW || !window.PI_CHART || !d || !d.bars.length) return null;
    var d0 = d, bars = d.bars, n = 0, cone = d.reach || [], N0 = d.v2 ? 63 : d.touches && d.touches.length ? 130 : d.steps && d.steps.length ? 22 : 0;
    var zc = div('gx-zone gx-zone-c', el), zp = div('gx-zone gx-zone-p', el), legend = div('gx-ohlc', el);
    var ch = PI_CHART.create(el, { width: el.clientWidth, height: el.clientHeight, handleScroll: { mouseWheel: false, vertTouchDrag: false },
      handleScale: { mouseWheel: false, axisPressedMouseMove: false }, localization: { locale: 'en-US' } });
    var c = ch.addSeries(LW.CandlestickSeries, Object.assign(PI_CHART.candles(), { priceLineVisible: false,
      autoscaleInfoProvider: function (orig) {
        var r = orig(); if (!r || !r.priceRange) return r;
        var lo = r.priceRange.minValue, hi = r.priceRange.maxValue;
        [d.cw, d.pw].forEach(function (v) { if (v) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
        var m = (hi - lo) * 0.06; r.priceRange.minValue = lo - m; r.priceRange.maxValue = hi + m;
        return r;
      } }));
    PI_CHART.bind(ch, c, function () { return PI_CHART.candles(); });
    if (d.v2) ch.priceScale('right').applyOptions({ scaleMargins: { top: 0.08, bottom: 0.05 } });   // l'axe serré sur les bougies et les murs : la marge vient déjà de l'autoscale
    c.setData(bars);
    function thin(data, tone, a, type, style) {
      var o = function (T) { return { color: T.rgba(tone, a) }; };
      var s = ch.addSeries(LW.LineSeries, Object.assign({ lineWidth: 1, lineType: type, lineStyle: style, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, o(PI_CHART.theme())));
      s.setData(data); PI_CHART.bind(ch, s, o); return s;
    }
    var last = bars[bars.length - 1], cones = [];
    if (cone.length) ['hi', 'lo'].forEach(function (k) {
      cones.push(thin([{ time: last.time, value: last.close }].concat(cone.map(function (p) { return { time: p.time, value: p[k] }; })), 'mute', 0.9, 0, 1));
    });
    var past = [];
    var lines = [['cw', 'Call wall', 's2', 0], ['pw', 'Put wall', 's3', 0], ['flip', 'Flip', 'mute', 2]].filter(function (l) { return d[l[0]]; }).map(function (l) {
      var opt = function () { var v = d[l[0]]; return { price: v || last.close, title: el.clientWidth < 420 ? '' : l[1], color: PI_CHART.theme()[l[2]], lineWidth: l[3] ? 1 : 2, lineStyle: l[3], axisLabelVisible: !!v, lineVisible: !!v }; };
      var pl = c.createPriceLine(opt()), redo = function () { pl.applyOptions(opt()); };
      PI_CHART.track(ch, redo); return redo;
    });
    var sd = d.v2 ? side2(el, c, d) : side(el, c, d);
    function zones() {
      var w = el.clientWidth - ch.priceScale('right').width(), H = el.clientHeight - ch.timeScale().height();
      var a = d.cw && c.priceToCoordinate(d.cw), b = d.pw && c.priceToCoordinate(d.pw);
      zc.style.cssText = 'top:0;width:' + w + 'px;height:' + Math.max(0, a || 0) + 'px';
      zp.style.cssText = 'top:' + (b || H) + 'px;width:' + w + 'px;height:' + Math.max(0, H - (b || H)) + 'px';
    }
    var marks = (d.touches || []).map(function (t) { return { t: t, e: div('gx-hitmark', el) }; });
    function circles() {   // les retournements passés au mur, entourés
      var w = el.clientWidth - ch.priceScale('right').width();
      marks.forEach(function (m) {
        var x = ch.timeScale().timeToCoordinate(m.t.time), y = c.priceToCoordinate(m.t.price);
        m.e.hidden = d !== d0 || x == null || y == null || x < 8 || x > w - 8; m.e.style.left = x + 'px'; m.e.style.top = y + 'px';
      });
    }
    function paint() { if (el.isConnected) { zones(); circles(); sd.paint(); } }
    function later() { requestAnimationFrame(function () { requestAnimationFrame(paint); }); setTimeout(paint, 250); }   // onglet en arrière-plan : pas d'image d'animation
    var due = 0;   // chaque redessin de la librairie (période, axe, taille) rappelle paint : cercles, zones et profil suivent l'échelle
    var draws = [{ renderer: function () { return { draw: function () { clearTimeout(due); due = setTimeout(paint, 0); } }; } }];
    c.attachPrimitive({ updateAllViews: function () {}, paneViews: function () { return draws; } });
    function range(k) {
      n = k; var len = bars.length;
      if (!k) ch.timeScale().fitContent();
      else ch.timeScale().setVisibleLogicalRange({ from: Math.max(0, len - k) - 0.5, to: len + (cone.length || 1) + 0.5 });
      later();
    }
    function tell(b) {
      if (!b) { legend.textContent = ''; return; }
      put(legend, [[b.time + '  O ' + fmt(b.open) + '  H ' + fmt(b.high) + '  L ' + fmt(b.low) + '  C ' + fmt(b.close), 0]]);
    }
    ch.subscribeCrosshairMove(function (p) { tell(p && p.seriesData && p.seriesData.get(c)); sd.hit(p && p.point && p.time !== undefined ? p.point.y : null); });
    ch.timeScale().subscribeVisibleLogicalRangeChange(function () { requestAnimationFrame(paint); });
    var w0 = el.clientWidth, h0 = el.clientHeight;
    function size() { if (!el.isConnected) return; ch.applyOptions({ width: el.clientWidth, height: el.clientHeight }); range(n); }
    new ResizeObserver(function () { if (el.clientWidth !== w0 || el.clientHeight !== h0) { w0 = el.clientWidth; h0 = el.clientHeight; size(); } }).observe(el);
    range(N0);
    return { range: range,
      swap: function (alt) {   // les murs d'après l'échéance, ou null pour revenir
        d = alt ? Object.assign({}, d0, alt) : d0; sd.use(d); lines.forEach(function (f) { f(); }); range(n);
      }, first: N0 || 22,
      add: function (more) { cones.forEach(function (s) { s.setData([]); }); cone = []; bars = d.bars.concat(more); c.setData(bars); range(n); },
      past: function (on) {
        past.forEach(function (s) { ch.removeSeries(s); }); past = [];
        if (on) [['cw', 's2'], ['pw', 's3']].forEach(function (k) {
          past.push(thin(d.steps.map(function (p) { return p[k[0]] ? { time: p.time, value: p[k[0]] } : { time: p.time }; }), k[1], 0.75, 1, 0));
        });
        later();
      } };
  }

  /* courbe du gamma total selon le prix */
  function curve(el, d) {
    var W = el.clientWidth || 480, H = el.clientHeight || 220, L = 50, R = 8, T = 18, B = 22, NS = 'http://www.w3.org/2000/svg';
    var lo = Math.min.apply(null, d.g.concat([0])), hi = Math.max.apply(null, d.g.concat([0])), px = d.px;
    var X = function (p) { return L + (p - px[0]) / (px[px.length - 1] - px[0]) * (W - L - R); }, Y = function (v) { return T + (hi - v) / ((hi - lo) || 1) * (H - T - B); };
    var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Dealer gamma at prices around the last close');
    function add(t, a, css, txt) { var e = document.createElementNS(NS, t); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); e.style.cssText = css; if (txt != null) e.textContent = txt; svg.appendChild(e); return e; }
    var MUTE = 'fill:rgb(var(--pi-ink-mute));font-size:var(--pi-t11,.7rem)', z = Y(0);
    [[hi, 1], [lo, -1]].forEach(function (v) { if (v[0]) add('text', { x: L - 6, y: Y(v[0]) + 4, 'text-anchor': 'end' }, MUTE, usd(v[0])); });
    var pos = 'M' + X(px[0]) + ' ' + z, neg = pos, ln = '';
    px.forEach(function (p, i) {
      var v = d.g[i], x = X(p);
      if (i && (v < 0) !== (d.g[i - 1] < 0)) { var q = X(px[i - 1] + (p - px[i - 1]) * Math.abs(d.g[i - 1]) / (Math.abs(d.g[i - 1]) + Math.abs(v))); pos += 'L' + q + ' ' + z; neg += 'L' + q + ' ' + z; }
      pos += 'L' + x + ' ' + (v >= 0 ? Y(v) : z); neg += 'L' + x + ' ' + (v < 0 ? Y(v) : z); ln += (i ? 'L' : 'M') + x + ' ' + Y(v);
    });
    var end = 'L' + X(px[px.length - 1]) + ' ' + z + 'Z';
    add('path', { d: pos + end }, 'fill:rgb(var(--pi-series-2) / .22)'); add('path', { d: neg + end }, 'fill:rgb(var(--pi-series-3) / .32)');
    add('line', { x1: L, x2: W - R, y1: z, y2: z }, 'stroke:rgb(var(--pi-border))');
    add('path', { d: ln }, 'fill:none;stroke:rgb(var(--pi-ink));stroke-width:1.75');
    [[d.price, 'Price ' + fmt(d.price), ''], [d.flip, 'Flip ' + fmt(d.flip), '3 3']].forEach(function (m, i) {
      if (!m[0] || m[0] < px[0] || m[0] > px[px.length - 1]) return;
      add('line', { x1: X(m[0]), x2: X(m[0]), y1: T, y2: H - B, 'stroke-dasharray': m[2] }, 'stroke:rgb(var(--pi-ink-mute))');
      var close = d.flip && Math.abs(X(d.price) - X(d.flip)) < 90, right = close ? (i === 0) === (d.price > d.flip) : null;
      if (X(m[0]) > W - 45) right = false; else if (X(m[0]) < L + 30) right = true;
      add('text', { x: X(m[0]) + (right == null ? 0 : right ? 4 : -4), y: 11, 'text-anchor': right == null ? 'middle' : right ? 'start' : 'end' }, MUTE, m[1]);
    });
    [px[0], px[px.length - 1]].forEach(function (p, i) { add('text', { x: X(p), y: H - 6, 'text-anchor': i ? 'end' : 'start' }, MUTE, fmt(p)); });
    var dot = add('circle', { r: 4, cx: -9, cy: -9 }, 'fill:rgb(var(--pi-accent))'), tip = div('gx-tip', el); tip.hidden = true;
    el.appendChild(svg);
    el.addEventListener('mousemove', function (e) {
      var x = e.clientX - el.getBoundingClientRect().left, i = Math.round((x - L) / (W - L - R) * (px.length - 1)); i = Math.max(0, Math.min(px.length - 1, i));
      dot.setAttribute('cx', X(px[i])); dot.setAttribute('cy', Y(d.g[i])); tip.hidden = false;
      put(tip, [['At ' + fmt(px[i]), 1, 1], [usd(d.g[i]) + ' per 1% move', 0]]);
      tip.style.top = '26px'; tip.style.right = 'auto'; tip.style.left = Math.min(W - 130, Math.max(L, X(px[i]) + 10)) + 'px';
    });
    el.addEventListener('mouseleave', function () { tip.hidden = true; dot.setAttribute('cx', -9); });
  }

  var main = null, keep = { n: 0, past: false };
  function all() {
    document.querySelectorAll('[data-gex-chart]').forEach(function (el) {
      if (el.dataset.done) return; el.dataset.done = '1';
      try { var g = draw(el, JSON.parse(el.dataset.gexChart)); if (el.closest('#gx-live')) main = g; } catch (e) { console.error('gex chart', e); }
    });
    document.querySelectorAll('[data-gex-curve]').forEach(function (el) {
      if (el.dataset.done) return; el.dataset.done = '1';
      try { curve(el, JSON.parse(el.dataset.gexCurve)); } catch (e) { console.error('gex curve', e); }
    });
    set();
  }
  function set() {   // la période et les anciens murs choisis restent d'un titre à l'autre
    var live = document.getElementById('gx-live'); if (!live || !main) return;
    live.querySelectorAll('[data-n]').forEach(function (b) { var on = +b.dataset.n === (keep.n || main.first); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    var p = document.getElementById('gx-past'); if (p) p.setAttribute('aria-pressed', keep.past);
    main.range(keep.n || main.first); main.past(keep.past && !!p);
  }

  /* changer de titre ou d'échéance sans recharger */
  var seen = {}, want = '';
  function get(url) {
    if (!seen[url]) { seen[url] = fetch(url, { credentials: 'same-origin' }).then(function (r) { if (!r.ok || r.redirected) throw r.status; return r.text(); }); seen[url].catch(function () { delete seen[url]; }); }
    return seen[url];
  }
  function go(url, push) {
    var live = document.getElementById('gx-live'); if (!live) { location.href = url; return; }
    want = url; live.setAttribute('aria-busy', 'true');
    var bar = live.querySelector('.gx-tiles'), x = bar ? bar.scrollLeft : 0;
    get(url).then(function (t) {
      if (want !== url) return;
      var next = new DOMParser().parseFromString(t, 'text/html').getElementById('gx-live'); if (!next) throw 'page';
      live.innerHTML = next.innerHTML; live.removeAttribute('aria-busy'); main = null;
      if (push) history.pushState({ gx: 1 }, '', url);
      bar = live.querySelector('.gx-tiles'); if (bar) bar.scrollLeft = x;
      all();
    }).catch(function () { location.href = url; });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-gx]');
    if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); go(a.getAttribute('href'), true); return; }
    var b = e.target.closest && e.target.closest('#gx-live [data-n], #gx-past, #gx-after-b'); if (!b) return;
    if (b.id === 'gx-after-b') {
      var on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', on); b.textContent = on ? b.dataset.on : b.dataset.off;
      if (main) main.swap(on ? JSON.parse(document.getElementById('gx-after').dataset.after) : null);
      if (on) document.querySelector('.gx-main').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    if (b.id === 'gx-past') keep.past = !keep.past; else keep.n = +b.dataset.n;
    set();
  });
  document.addEventListener('mouseover', function (e) { var a = e.target.closest && e.target.closest('a[data-gx]'); if (a) get(a.getAttribute('href')).catch(function () {}); });
  window.addEventListener('popstate', function () { if (document.getElementById('gx-live')) go(location.pathname + location.search, false); });

  function finder() {
    var f = document.getElementById('gx-find'); if (!f) return;
    var i = f.querySelector('input'), box = document.getElementById('gx-sug'), at = 0, timer, turn = 0;
    function shut() { box.hidden = true; i.setAttribute('aria-expanded', 'false'); }
    function pick(t) { shut(); i.value = ''; i.blur(); go('/gamma?t=' + encodeURIComponent(t), true); }
    function mark() { [].forEach.call(box.children, function (a, k) { a.setAttribute('aria-selected', k === at); }); }
    i.addEventListener('input', function () {
      clearTimeout(timer); var q = i.value.trim(), me = ++turn; if (!q) { shut(); return; }
      timer = setTimeout(function () {
        fetch('/search/suggest?kind=stock&limit=6&q=' + encodeURIComponent(q), { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (rows) {
          if (me !== turn) return;
          box.textContent = ''; at = 0;
          rows.filter(function (r) { return r.ticker; }).slice(0, 6).forEach(function (r) {
            var a = document.createElement('a'), b = document.createElement('b'), s = document.createElement('span');
            a.href = '/gamma?t=' + encodeURIComponent(r.ticker); a.setAttribute('role', 'option'); b.textContent = r.ticker; s.textContent = r.company || r.name || ''; a.append(b, s);
            a.addEventListener('mousedown', function (e) { e.preventDefault(); pick(r.ticker); }); a.addEventListener('click', function (e) { e.preventDefault(); });
            box.appendChild(a);
          });
          box.hidden = !box.children.length; i.setAttribute('aria-expanded', String(!box.hidden)); mark();
        }).catch(shut);
      }, 120);
    });
    i.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') shut();
      if (box.hidden || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + box.children.length) % box.children.length; mark();
    });
    i.addEventListener('blur', shut);
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var a = !box.hidden && box.children[at]; var t = a ? a.querySelector('b').textContent : i.value.trim().toUpperCase(); if (t) pick(t);
    });
  }
  window.PI_GEX = { draw: draw, all: all };
  function start() {
    all(); finder();
    var bar = document.querySelector('.gx-tiles'), on = bar && bar.querySelector('.on');
    if (on) bar.scrollLeft = Math.max(0, on.offsetLeft - bar.offsetLeft - 60);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
