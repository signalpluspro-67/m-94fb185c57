/* Globe (flag globe_map, 26/12/2026) : le globe des marchés.
   Lit le JSON #wd-data (app/data/globe.py), le redemande chaque minute à /globe/data.
   Globe : vendor/globe.gl.min.js, chargé après le premier affichage. Terre de jour et de nuit mêlées dans le matériau du globe (onBeforeCompile), selon la
   place du soleil à l'heure de la page. Les couleurs viennent des variables du cadre .pi-space : aucune couleur en dur.
   Sans WebGL : le cadre se replie (classe flat), la fiche du pays et le tableau restent.
   Rejeu (flag globe_replay) : /globe/replay donne sept jours de cours par marché, demandés au premier « Since ». Le curseur choisit le moment de
   départ, Replay fait défiler l'heure jusqu'au dernier relevé : soleil, bourses ouvertes et variations suivent. */
(function () {
  'use strict';
  var root = document.getElementById('globe'), raw = document.getElementById('wd-data');
  if (!root || !raw) return;
  var D;
  try { D = JSON.parse(raw.textContent); } catch (e) { return; }
  var $ = function (s) { return root.querySelector(s); }, $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var css = getComputedStyle(root), tri = function (n) { return css.getPropertyValue(n).trim().split(/\s+/).join(','); };
  var C = { good: tri('--pi-good'), bad: tri('--pi-bad'), level: tri('--pi-series-2'), ink: tri('--pi-ink'), rim: tri('--pi-rim') };
  var ink = function (a) { return 'rgba(' + C.ink + ',' + a + ')'; };
  var SCALE = { d1: 1, w1: 2, m1: 4 }, PLAB = { d1: 'Last session', w1: '1 week', m1: '1 month' };
  var MAJOR = { USA: 1, CAN: 1, MEX: 1, BRA: 1, ARG: 1, GBR: 1, DEU: 1, TUR: 1, SAU: 1, ZAF: 1, IND: 1, CHN: 1, JPN: 1, KOR: 1, SGP: 1, AUS: 1, NZL: 1 };
  var TOP = { USA: 1, GBR: 1, JPN: 1, CHN: 1, IND: 1, BRA: 1, AUS: 1 }, LEFT = { GBR: 1, MEX: 1, CHN: 1, IND: 1, ARG: 1, CAN: 1 };
  var REGIONS = [['Asia-Pacific', ['Asia-Pacific'], 20, 115], ['Europe, Middle East & Africa', ['Europe', 'Middle East & Africa'], 35, 15], ['Americas', ['Americas'], 18, -85]];
  var st = { view: 'stocks', period: 'd1', since: '', anchor: null, t: null, sel: null, hover: null, all: false, ev: { a: true, b: false }, evAll: false };
  var R = null, rAsk = false, rOff = false, play = null;      // R : la semaine de cours ; play : le rejeu en cours ; st.t : l'heure rejouée (null = maintenant)
  var M, BY, world = null, sunU = { x: 1, y: 0, z: 0 }, ctrl = null, FEATURES = null;
  var mob = function () { return window.innerWidth <= 760; };
  var now = function () { return Date.now() / 1000; };
  var clock = function () { return st.t != null ? st.t : now(); };
  var ET = function (t, wd) {
    var o = { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
    if (wd) o.weekday = 'short';
    return new Intl.DateTimeFormat('en-US', o).format(new Date(t * 1000)) + ' ET';
  };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var fmt = function (v) { return v == null ? '' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%'; };
  var cls = function (v) { return v > 0 ? 'up' : v < 0 ? 'dn' : ''; };
  var dur = function (sec) { var m = Math.max(1, Math.floor(sec / 60)); return m >= 60 ? Math.floor(m / 60) + 'h ' + ('0' + m % 60).slice(-2) : m + ' min'; };
  function load(d) {
    D = d; M = D.markets; BY = {}; M.forEach(function (m) { BY[m.iso] = m; });
    if (st.since && st.since !== 'pick' && !(D.anchors || []).some(function (a) { return a.id === st.since; })) st.since = '';
    if (st.since && !play && (!R || R.computed_at !== D.computed_at)) { rOff = false; ask(); }      // nouveau relevé : la semaine de cours se redemande
  }
  load(D);
  var more0 = document.getElementById('wd-more');
  if (more0 && more0.hidden) st.all = true;      // « Show all » cliqué avant ce script : on garde tout ouvert

  // ce qui vient, par pays (flag globe_events) : `a` taux et votes, `b` géopolitique ; la liste arrive triée par date
  var EV = function () { return ((D.events || {}).list || []).filter(function (e) { return st.ev[e.k] && BY[e.iso]; }); };
  var evOf = function (iso) { return EV().filter(function (e) { return e.iso === iso; }); };
  // « Jan 27 » à moins de trois mois, « Apr 2027 » au-delà : une échéance lointaine n'a pas besoin de son jour
  var when = function (d) { return Date.parse(d + 'T12:00:00Z') / 1000 - now() < 90 * 86400 ? day(d) : day(d).split(' ')[0] + ' ' + d.slice(0, 4); };
  var place = function (e) { return e.short === 'ECB' ? 'Euro area' : BY[e.iso].country; };

  // la valeur d'un marché pour la vue et la période choisies
  function anchorTs() {
    if (st.since === 'pick') return st.anchor;
    var a = (D.anchors || []).filter(function (x) { return x.id === st.since; })[0];
    return a ? a.ts : null;
  }
  function at(p, t) { var lo = 0, hi = p.length, mid; while (lo < hi) { mid = (lo + hi) >> 1; if (p[mid][0] <= t) lo = mid + 1; else hi = mid; } return lo ? p[lo - 1] : null; }
  // même règle que `move` de world_snapshot.py (dépôt des données) : cours de base = dernier point connu au moment choisi ; rien tant que le marché n'a pas
  // coté plus de 20 minutes après
  function moveAt(p, a, t) {
    if (!p) return null;
    var b = at(p, a + 60), c = at(p, t);
    return !b || !c || c[0] <= a + 1200 || b[1] <= 0 ? null : Math.round(10000 * (c[1] / b[1] - 1)) / 100;
  }
  // la semaine de cours sert au moment choisi à la main et pendant un rejeu ; sinon le relevé porte déjà les variations des trois moments fixes
  function replaying() { return !!R && !!st.since && (st.since === 'pick' || st.t != null); }
  function pick(o, m, fx) {
    if (!o) return null;
    if (!st.since) return o[st.period];
    if (!replaying()) return o.since && o.since[st.since] != null ? o.since[st.since] : null;
    var e = R.markets[m.iso], a = anchorTs(), T = st.t != null ? st.t : R.computed_at, v;
    if (!e || a == null) return null;
    if (!fx) return moveAt(e.s, a, T);
    v = e.fx ? moveAt(R.fx[e.fx], a, T) : null;
    return v == null ? null : Math.round(100 * e.sign * v) / 100;
  }
  function val(m) { return st.view === 'stocks' ? pick(m.src, m) : st.view === 'fx' ? pick(m.fx, m, true) : (m.bank ? m.bank.rate : null); }
  function mag(v) { return st.view === 'rates' ? Math.min(1, v / 6) : Math.min(1, Math.abs(v) / (st.since ? 1 : SCALE[st.period]) / 2); }
  function color(v, k) {
    if (v == null) return ink(0.02);
    if (st.view === 'rates') return 'rgba(' + C.level + ',' + ((0.3 + 0.55 * mag(v)) * k).toFixed(2) + ')';
    return 'rgba(' + (v >= 0 ? C.good : C.bad) + ',' + Math.min(1, (0.38 + 0.5 * mag(v)) * k).toFixed(2) + ')';
  }
  function status(m, t) {
    var e = st.t != null && R ? R.markets[m.iso] : null, ss = e ? e.S : (m.sessions || []), i, s, next = null;      // pendant un rejeu : les séances passées
    for (i = 0; i < ss.length; i++) {
      s = ss[i];
      if (s.o <= t && t < s.c) {
        if (s.l0 && s.l0 <= t && t < s.l1) return { s: 'lunch', txt: 'Lunch break · back in ' + dur(s.l1 - t) };
        return { s: 'open', txt: 'Open · closes in ' + dur(s.c - t) };
      }
      if (s.o > t && (next == null || s.o < next)) next = s.o;
    }
    return { s: 'closed', txt: next != null && next - t <= 86400 ? 'Closed · opens in ' + dur(next - t) : 'Closed' };
  }
  function local(m) {
    try { return new Intl.DateTimeFormat('en-GB', { timeZone: m.tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(clock() * 1000)).replace(',', ''); } catch (e) { return ''; }
  }
  function sun(t) {
    var d = new Date(t * 1000), doy = (d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
    return { lng: -((d.getUTCHours() + d.getUTCMinutes() / 60) - 12) * 15, lat: -23.44 * Math.cos(2 * Math.PI * (doy + 10) / 365) };
  }
  function day(s) { return s ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+s.slice(5, 7) - 1] + ' ' + +s.slice(8, 10) : ''; }
  function plabel() {
    if (!st.since) return PLAB[st.period];
    if (st.since === 'pick') return st.anchor != null ? 'Since ' + ET(st.anchor) : 'Since a time I choose';
    var a = (D.anchors || []).filter(function (x) { return x.id === st.since; })[0];
    return a ? 'Since the ' + a.label : PLAB[st.period];
  }
  var stHtml = function (s, k) { return '<span class="' + (k || 'pi-wd-st') + ' ' + s.s + '"><u></u>' + s.txt + '</span>'; };

  // ── le globe ────────────────────────────────────────────────────────────────
  function paint() {
    if (!world) return;
    world.polygonCapColor(function (f) { var m = BY[f.properties.iso]; return m ? color(val(m), f.properties.iso === st.hover || f.properties.iso === st.sel ? 1.12 : 1) : ink(0.015); })
      .polygonSideColor(function (f) { var m = BY[f.properties.iso]; return m ? color(val(m), 0.55) : ink(0); })
      .polygonAltitude(function (f) { var m = BY[f.properties.iso], v = m ? val(m) : null; return v == null ? 0.004 : 0.012 + 0.05 * mag(v) + (f.properties.iso === st.sel ? 0.035 : f.properties.iso === st.hover ? 0.018 : 0); });
  }
  function aim(ms) { if (world) world.pointOfView({ lat: 22, lng: sun(now()).lng - 42, altitude: mob() ? 1.95 : 2.45 }, ms); }
  function size() {
    var el = $('#globe-canvas');
    world.width(el.clientWidth).height(el.clientHeight);
    if (world.globeOffset) world.globeOffset(mob() ? [0, 0] : [-160, -30]);
  }
  function dayNight(mat, night) {
    // jour et nuit dans le matériau du globe : la texture de nuit là où le soleil est couché, une lueur sur le bord
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.wdNight = { value: night }; sh.uniforms.wdSun = { value: sunU };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wdN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nwdN = normalize(mat3(modelMatrix) * normal);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D wdNight; uniform vec3 wdSun; varying vec3 wdN;')
        .replace('#include <opaque_fragment>', [
          '#include <opaque_fragment>',
          'float wdK = dot(normalize(wdN), normalize(wdSun));',
          'vec3 wdDay = texture2D(map, vMapUv).rgb;',
          'vec3 wdNig = texture2D(wdNight, vMapUv).rgb * 1.35 + vec3(0.012, 0.018, 0.035);',
          'float wdRim = pow(1.0 - max(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)), 0.0), 2.6);',
          'gl_FragColor.rgb = mix(wdNig, wdDay, smoothstep(-0.14, 0.16, wdK)) + vec3(0.25, 0.42, 0.75) * wdRim * 0.5;'].join('\n'));
    };
    mat.customProgramCacheKey = function () { return 'wd-day-night'; };
    mat.needsUpdate = true;
  }
  function setSun() {
    if (!world) return;
    var s = sun(clock()), p = world.getCoords(s.lat, s.lng, 1);
    sunU.x = p.x; sunU.y = p.y; sunU.z = p.z;
  }
  function globe() {
    var el = $('#globe-canvas');
    if (typeof Globe !== 'function') throw new Error('no globe');
    // sans carte graphique (rendu logiciel) le globe tourne à 2 images par seconde et fige la page : on garde la fiche et le tableau
    var gl = document.createElement('canvas').getContext('webgl'), info = gl && gl.getExtension('WEBGL_debug_renderer_info');
    if (!gl || (info && /swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))) throw new Error('no gpu');
    var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    world = new Globe(el, { animateIn: !calm })
      .backgroundColor('rgba(' + C.ink + ',0)').backgroundImageUrl(root.dataset.sky).globeImageUrl(root.dataset.day)
      .atmosphereColor('rgb(' + C.rim + ')').atmosphereAltitude(0.19)
      .polygonStrokeColor(function (f) { return BY[f.properties.iso] ? ink(0.55) : ink(0.13); })
      .polygonsTransitionDuration(350)
      .polygonLabel(function (f) {
        var m = BY[f.properties.iso]; if (!m) return '';
        var v = val(m), s = status(m, clock());
        return '<div class="pi-space pi-wd"><div class="pi-wd-tip"><b>' + esc(m.country) + '</b> ' + (v == null ? '' : st.view === 'rates' ? v.toFixed(2) + '%' : '<span class="' + cls(v) + '">' + fmt(v) + '</span>') + '<br>' + s.txt + ' · ' + local(m) + '</div></div>';
      })
      .onPolygonHover(function (f) { st.hover = f && BY[f.properties.iso] ? f.properties.iso : null; el.style.cursor = st.hover ? 'pointer' : 'grab'; paint(); })
      .onPolygonClick(function (f) { if (BY[f.properties.iso]) choose(f.properties.iso, true); })
      .ringColor(function () { return function (t) { return ink(((1 - t) * 0.9).toFixed(2)); }; }).ringMaxRadius(2.6).ringPropagationSpeed(1.3).ringRepeatPeriod(1500).ringAltitude(0.03)
      .arcColor(function () { return [ink(0.05), ink(0.55)]; }).arcStroke(0.3).arcDashLength(0.4).arcDashGap(0.6).arcDashAnimateTime(4200).arcAltitudeAutoScale(0.32)
      .htmlAltitude(0.035).htmlTransitionDuration(0);
    if (world.htmlElementVisibilityModifier) world.htmlElementVisibilityModifier(function (e, vis) { e.style.opacity = vis ? 1 : 0; e.style.pointerEvents = vis ? 'auto' : 'none'; });
    size(); window.addEventListener('resize', size);
    ctrl = world.controls(); ctrl.autoRotate = !calm; ctrl.autoRotateSpeed = 0.38; ctrl.minDistance = 150; ctrl.maxDistance = 600; ctrl.enableDamping = true;
    el.addEventListener('pointerdown', function () { ctrl.autoRotate = false; if (play) play.follow = false; });
    aim(0); setSun();
    world.onGlobeReady(function () {
      var mat = world.globeMaterial(), img = new Image();
      img.onload = function () {
        if (!mat.map) return;
        // une texture neuve : un clone partagerait l'image du jour, et la nuit couvrirait tout le globe
        var night = new mat.map.constructor(img); night.colorSpace = mat.map.colorSpace; night.needsUpdate = true;
        dayNight(mat, night);
      };
      img.src = root.dataset.night;
    });
    fetch(root.dataset.countries).then(function (r) { if (!r.ok) throw new Error('countries'); return r.json(); })
      .then(function (g) { FEATURES = g.features; world.polygonsData(FEATURES); paint(); })
      .catch(function () { root.classList.add('flat'); });      // sans les contours, un globe nu ne dit rien : restent la fiche et le tableau
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { if (es[0].isIntersecting) world.resumeAnimation(); else world.pauseAnimation(); }).observe(el);
  }
  function choose(iso, fly) {
    st.sel = iso;
    var m = BY[iso];
    if (fly && world && m) { ctrl.autoRotate = false; world.pointOfView({ lat: m.lat, lng: m.lng, altitude: mob() ? 2.2 : 1.75 }, 1100); }
    draw();
  }

  // ── la page ─────────────────────────────────────────────────────────────────
  function draw() {
    var t = clock(), S = {}, rs;
    M.forEach(function (m) { S[m.iso] = status(m, t); });
    if (world) {
      setSun(); paint();
      world.ringsData(M.filter(function (m) { return S[m.iso].s === 'open'; }));
      var P = ['JPN', 'GBR', 'USA', 'AUS'].map(function (k) { return BY[k]; });
      if (P.every(Boolean)) world.arcsData([[0, 1], [1, 2], [2, 3]].map(function (p) { return { startLat: P[p[0]].lat, startLng: P[p[0]].lng, endLat: P[p[1]].lat, endLng: P[p[1]].lng }; }));
      world.htmlElementsData(M.map(function (m) { return { iso: m.iso, lat: m.lat, lng: m.lng, city: m.city, country: m.country, s: S[m.iso].s, v: val(m), k: [st.view, st.period, st.since, st.sel, st.ev.a, st.ev.b, D.computed_at, Math.floor(t / 60)].join() }; }))
        .htmlElement(function (d) {
          var w = document.createElement('div'); w.className = 'pi-wd-mkw';
          var lab = (MAJOR[d.iso] && !(mob() && d.iso !== st.sel && !TOP[d.iso])) || d.iso === st.sel;
          w.innerHTML = '<div class="pi-wd-mk ' + d.s + (d.iso === st.sel ? ' sel' : '') + (LEFT[d.iso] ? ' left' : '') + '" title="' + esc(d.country) + '"><i></i>' + pin(d.iso) +
            (lab && d.v != null ? '<span>' + esc(d.city) + '<b class="' + (st.view === 'rates' ? '' : cls(d.v)) + '">' + (st.view === 'rates' ? d.v.toFixed(2) + '%' : fmt(d.v)) + '</b></span>' : '') + '</div>';
          w.firstChild.onclick = function (ev) { ev.stopPropagation(); choose(d.iso, true); };
          return w;
        });
    }
    // vue Currencies : une devise compte une fois (l'euro sert dix marchés) et le dollar, mesuré contre un panier, ne se compte pas contre lui-même
    var uniq = function (ms) {
      if (st.view !== 'fx') return ms;
      var seen = {};
      return ms.filter(function (m) { if (!m.fx || m.iso === 'USA' || seen[m.fx.name]) return false; seen[m.fx.name] = 1; return true; });
    };
    var have = uniq(M).filter(function (m) { return val(m) != null; }), up = have.filter(function (m) { return val(m) > 0; }).length;
    var open = M.filter(function (m) { return S[m.iso].s === 'open'; }).length;
    $('#wd-fig').textContent = (st.view === 'rates' ? have.length + ' markets with a policy rate' : up + ' of ' + have.length + (st.view === 'fx' ? ' currencies up against the dollar' : ' markets up')) + ' · ' + open + ' exchanges open';
    var seen = new Date(D.computed_at * 1000);
    $('#wd-asof').textContent = 'Quotes delayed at least 15 minutes · as of ' + new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(seen) + ' ET';
    $('#wd-relay').innerHTML = REGIONS.map(function (r) {
      var ms = M.filter(function (m) { return r[1].indexOf(m.region) >= 0; }), vs = uniq(ms).map(val).filter(function (v) { return v != null; });
      var op = ms.filter(function (m) { return S[m.iso].s === 'open'; }).length, av = vs.length ? vs.reduce(function (a, b) { return a + b; }, 0) / vs.length : null;
      return '<button type="button" data-lat="' + r[2] + '" data-lng="' + r[3] + '"><em>' + r[0] + '</em><b class="' + (st.view === 'rates' ? '' : cls(av)) + '">' +
        (av == null ? '&nbsp;' : st.view === 'rates' ? av.toFixed(2) + '%' : fmt(av)) + '</b><span>' + (op ? op + ' of ' + ms.length + ' exchanges open' : 'None of ' + ms.length + ' open') + '</span></button>';
    }).join('');
    // tableau : la source affichée de chaque marché, le plus gros mouvement d'abord
    var mv = function (m) { return pick(m.src, m); };
    rs = M.filter(function (m) { return m.src && mv(m) != null; }).sort(function (a, b) { return Math.abs(mv(b)) - Math.abs(mv(a)); });
    if (!rs.length) rs = M.filter(function (m) { return m.src; });
    if (!st.sel || !BY[st.sel]) st.sel = rs.length ? rs[0].iso : M[0].iso;
    var sc = st.since ? 1 : SCALE[st.period];
    var cell = function (v) { return v == null ? '' : '<span class="pi-wd-cell" style="background:rgb(var(--pi-' + (v >= 0 ? 'good' : 'bad') + ') / ' + Math.min(0.4, 0.06 + Math.abs(v) / sc * 0.12).toFixed(2) + ')">' + fmt(v) + '</span>'; };
    var second = st.period === 'w1' && !st.since ? 'm1' : 'w1';
    if (!play) document.getElementById('wd-rows').innerHTML = rs.map(function (m, i) {      // pendant un rejeu le tableau attend : il se retrierait huit fois par seconde
      var f = pick(m.fx, m, true);
      return '<tr class="pi-wd-row border-b border-sepia-border' + (m.iso === st.sel ? ' sel' : '') + (i >= 8 && !st.all ? ' hidden wd-extra' : '') + '" data-iso="' + m.iso + '">' +
        '<td class="px-3 py-2"><b>' + esc(m.country) + '</b> <span class="text-xs text-ink-mute hidden sm:inline">' + esc(m.src.name) + ' · ' + day(m.src.day) + '</span></td>' +
        '<td class="px-3 py-2 text-right nums">' + cell(mv(m)) + '</td>' +
        '<td class="px-3 py-2 text-right nums hidden sm:table-cell">' + fmt(m.src[second]) + '</td>' +
        '<td class="px-3 py-2 hidden sm:table-cell">' + (m.fx && f != null ? esc(m.fx.name) + (m.iso === 'USA' ? ' vs a basket' : '') + ' <span class="nums">' + fmt(f) + '</span>' : '') + '</td>' +
        '<td class="px-3 py-2">' + stHtml(S[m.iso], 'pi-wd-lst') + '</td><td class="px-3 py-2 text-right nums hidden sm:table-cell">' + local(m) + '</td></tr>';
    }).join('');
    document.getElementById('wd-th1').textContent = plabel();
    document.getElementById('wd-th2').textContent = PLAB[second];
    var more = document.getElementById('wd-more');
    if (more) { more.hidden = st.all || rs.length <= 8; more.onclick = function () { st.all = true; draw(); }; }
    side(BY[st.sel], S[st.sel]); calendar();
    $$('#globe [data-view]').forEach(function (b) { b.classList.toggle('on', b.dataset.view === st.view); });
    $$('#globe [data-period]').forEach(function (b) { b.classList.toggle('on', !st.since && b.dataset.period === st.period); });
    var sel = document.getElementById('wd-since'); if (sel) { sel.value = st.since; sel.classList.toggle('on', !!st.since); }
    timeline();
  }
  // le losange du pays : son prochain événement. Londres, Paris et Francfort se touchent : Paris passe sous son point
  function pin(iso) {
    var e = evOf(iso)[0];
    if (!e || (mob() && iso !== st.sel && !TOP[iso])) return '';
    return '<u class="' + (e.k === 'b' ? 'geo ' : '') + (iso === 'FRA' ? 'low' : '') + '">' + esc(e.short) + ' ' + when(e.end) + (e.pct == null ? '' : ' · ' + e.pct + '%') + '</u>';
  }
  function calendar() {
    var box = document.getElementById('wd-cal'); if (!box) return;
    var seen = {}, at = (D.events || {}).at;
    // un événement épinglé sur deux pays (Chine et Taïwan) tient une ligne ; pendant un rejeu le passé occupe l'écran, la liste attend
    var es = EV().filter(function (e) { if (!e.slug) return true; if (seen[e.slug]) return false; seen[e.slug] = 1; return true; });
    var n = es.length > 7 && !st.evAll ? 6 : es.length;
    box.hidden = !es.length || !!play;
    box.innerHTML = '<h3>Coming up</h3>' + es.slice(0, n).map(function (e) {
      return '<button type="button" data-go="' + e.iso + '" title="' + esc(e.title) + '"><time>' + when(e.end) + '</time><span>' + (e.k === 'b' && / /.test(e.short) ? '<b>' + esc(e.short) + '</b>' : '<b>' + esc(place(e)) + '</b> <small>' + esc(e.short) + '</small>') + '</span><i>' + (e.pct == null ? '' : e.pct + '%') + '</i></button>';
    }).join('') + (n < es.length ? '<button type="button" class="all" data-evall>Show all ' + es.length + ' ▾</button>' : '') +
      (at && es.slice(0, n).some(function (e) { return e.pct != null; }) ? '<p>Odds from Polymarket, ' + esc(at) + '</p>' : '');
    $$('#globe [data-ev]').forEach(function (b) { b.classList.toggle('on', st.ev[b.dataset.ev]); b.setAttribute('aria-pressed', st.ev[b.dataset.ev]); });
  }
  function side(m, s) {
    if (!m) return;
    var h = '<h2>' + esc(m.country) + '</h2><div class="pi-wd-w">' + esc(m.exchange) + ', ' + esc(m.city) + ' · ' + local(m) + '</div>' + stHtml(s), src = m.src;
    if (src) {
      var sp = src.spark || [], lo = Math.min.apply(null, sp), hi = Math.max.apply(null, sp), rg = (hi - lo) || 1;
      var pts = sp.map(function (v, i) { return (300 * i / Math.max(1, sp.length - 1)).toFixed(1) + ',' + (47 - 43 * (v - lo) / rg).toFixed(1); }).join(' ');
      var lvl = src.last.toLocaleString('en-US', { maximumFractionDigits: src.last > 1000 ? 0 : 2 });
      var tri3 = [['Session', src.d1], ['1 week', src.w1], ['1 month', src.m1]].filter(function (x) { return x[1] != null; });
      h += '<div class="pi-wd-big">' + (src.kind === 'fund' ? '$' : '') + lvl + ' <span class="' + cls(src.d1) + '">' + fmt(src.d1) + '</span><small>' + esc(src.name) + ' · session of ' + day(src.day) + '</small></div>' +
        '<div class="pi-wd-trio">' + tri3.map(function (x) { return '<div><span>' + x[0] + '</span><b class="' + cls(x[1]) + '">' + fmt(x[1]) + '</b></div>'; }).join('') + '</div>' +
        (sp.length > 2 ? '<svg viewBox="0 0 300 50" preserveAspectRatio="none" role="img" aria-label="' + esc(src.name) + ', last ' + sp.length + ' sessions"><polyline points="' + pts + '"/></svg>' : '');
    }
    var es = evOf(m.iso);
    if (es.length) h += '<dl><dt>Coming up</dt></dl><ul class="pi-wd-ev">' + es.map(function (e) {
      var sub = e.pct == null ? [] : [e.lead ? 'In front: ' + esc(e.lead) : 'Chance it happens'];
      sub.push(when(e.end));
      if (e.vol != null) sub.push('$' + e.vol + 'M traded');
      return '<li>' + (e.pct == null ? '' : '<i>' + e.pct + '%</i>') + '<b>' + esc(e.title) + '</b><small>' + sub.join(' · ') + '</small></li>';
    }).join('') + '</ul>';
    h += '<dl>';
    if (st.since && st.view !== 'rates') {
      var sa = pick(src, m), sf = pick(m.fx, m, true), bits = [];
      if (sa != null) bits.push(esc(src.name) + ' <span class="' + cls(sa) + '">' + fmt(sa) + '</span>');
      if (sf != null) bits.push('the ' + esc(m.fx.name) + ' <span class="' + cls(sf) + '">' + fmt(sf) + '</span>');
      if (bits.length) h += '<dt>' + esc(plabel()) + '</dt><dd>' + bits.join(' · ') + '</dd>';
    }
    if (m.fund && src && src.kind === 'index') h += '<dt>US-listed fund</dt><dd><a href="/name/' + encodeURIComponent(m.fund.t) + '">$' + esc(m.fund.t) + '</a> <span class="' + cls(m.fund.d1) + '">' + fmt(m.fund.d1) + '</span> on ' + day(m.fund.day) + ', in dollars</dd>';
    if (m.fx) h += '<dt>Currency</dt><dd>The ' + esc(m.fx.name) + ' <span class="' + cls(m.fx.d1) + '">' + fmt(m.fx.d1) + '</span> against ' + (m.iso === 'USA' ? 'a basket of currencies' : 'the dollar') + ', last session</dd>';
    if (m.bank) h += '<dt>Central bank</dt><dd>' + esc(m.bank.name) + ' · policy rate ' + m.bank.rate.toFixed(2) + '%' + (m.bank.bps && m.bank.since ? ', ' + (m.bank.bps > 0 ? '+' : '−') + Math.abs(m.bank.bps) + ' bps, in effect since ' + day(m.bank.since) : '') + '</dd>';
    if (m.names && m.names.length) h += '<dt>US-listed names based there' + (D.names_day ? ' · ' + day(D.names_day) + ' close' : '') + '</dt><dd class="pi-wd-nm">' + m.names.map(function (n) { return '<a href="/name/' + encodeURIComponent(n.t) + '">$' + esc(n.t) + '<i class="' + cls(n.d1) + '">' + fmt(n.d1) + '</i></a>'; }).join('') + '</dd>';
    $('#wd-side').innerHTML = h + '</dl>';
  }

  // ── le rejeu ────────────────────────────────────────────────────────────────
  var tl = document.getElementById('wd-time'), rng = document.getElementById('wd-anchor'), btn = document.getElementById('wd-play');
  function span() { return [Math.ceil(R.first / 900) * 900, Math.floor((R.computed_at - 1800) / 900) * 900]; }
  function clamp(a) { var z = span(); return Math.min(z[1], Math.max(z[0], Math.round(a / 900) * 900)); }
  function firstAnchor() {
    var a = (D.anchors || []).filter(function (x) { return x.id === 'us_close'; })[0];
    return clamp(a ? a.ts : R.computed_at - 86400);
  }
  function ask() {
    if (!root.dataset.replay || rAsk || rOff) return;
    rAsk = true;
    fetch(root.dataset.replay, { credentials: 'same-origin' }).then(function (r) { return r.ok && !r.redirected ? r.json() : null; }).then(function (d) {
      rAsk = false;
      if (!d || !d.markets || !d.fx) { noReplay(); return; }
      Object.keys(d.markets).forEach(function (k) {
        var e = d.markets[k];
        e.S = (e.sess || []).map(function (a) { var s = { o: a[0], c: a[1] }; if (a.length > 3) { s.l0 = a[2]; s.l1 = a[3]; } return s; });
      });
      R = d;
      if (st.since === 'pick') st.anchor = st.anchor == null ? firstAnchor() : clamp(st.anchor);
      draw();
    }).catch(function () { rAsk = false; noReplay(); });
  }
  // semaine de cours absente ou d'un autre relevé : le moment choisi à la main n'a plus de cours, on revient à la séance ; les trois moments fixes restent
  function noReplay() { R = null; rOff = true; stop(); if (st.since === 'pick') st.since = ''; draw(); }
  function stop() { play = null; st.t = null; }
  function start() {
    var a = anchorTs();
    if (!R || a == null || R.computed_at - a < 1800) return;
    var len = R.computed_at - a, calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // une journée en huit secondes, la semaine en vingt ; jusqu'à trois jours la vue suit le soleil, donc les bourses ouvertes
    play = { a: a, len: len, ms: Math.min(20000, Math.max(8000, len / 86400 * 4000)), t0: null, last: 0, follow: !!world && !calm && len <= 3 * 86400 };
    if (ctrl) ctrl.autoRotate = false;
    requestAnimationFrame(tick);
  }
  function tick(ts) {
    var p = play;
    if (!p) return;
    if (p.t0 == null) p.t0 = ts;
    var k = Math.min(1, (ts - p.t0) / p.ms);
    st.t = p.a + k * p.len;
    if (world) {
      setSun();
      if (p.follow) world.pointOfView({ lat: 22, lng: sun(st.t).lng, altitude: mob() ? 2.4 : 2.1 });
    }
    if (k >= 1) { stop(); draw(); return; }
    if (ts - p.last > 120) { p.last = ts; draw(); }
    requestAnimationFrame(tick);
  }
  function timeline() {
    if (!tl) return;
    var a = R && st.since ? anchorTs() : null, on = a != null;
    tl.hidden = !on; root.classList.toggle('timed', on);
    if (!on) return;
    var z = span(), pos = function (t) { return Math.min(1, Math.max(0, (t - z[0]) / Math.max(1, z[1] - z[0]))); };
    var T = st.t != null ? st.t : R.computed_at, bar = document.getElementById('wd-prog');
    rng.min = z[0]; rng.max = z[1]; rng.value = clamp(a);
    // le trait va du moment choisi à l'heure affichée (le dernier relevé hors rejeu) ; 8 px = demi-largeur du curseur
    bar.style.left = 'calc(8px + ' + pos(a).toFixed(4) + ' * (100% - 16px))';
    bar.style.width = 'calc(' + Math.max(0, pos(T) - pos(a)).toFixed(4) + ' * (100% - 16px))';
    document.getElementById('wd-when').textContent = st.t != null ? ET(st.t, true) : 'From ' + ET(a, true);
    btn.textContent = play ? '❚❚ Stop' : '▶ Replay';
    rng.setAttribute('aria-valuetext', ET(a, true));
  }
  if (rng) rng.addEventListener('input', function () { if (!R) return; stop(); st.since = 'pick'; st.anchor = clamp(+rng.value); draw(); });
  if (btn) btn.addEventListener('click', function () { if (play) { stop(); draw(); } else { start(); draw(); } });

  document.addEventListener('click', function (e) {
    var b = e.target.closest('#globe [data-view],#globe [data-period]');
    if (b) { if (b.dataset.view) st.view = b.dataset.view; if (b.dataset.period) { st.period = b.dataset.period; st.since = ''; stop(); } draw(); return; }
    var ev = e.target.closest('#globe [data-ev]');
    if (ev) { st.ev[ev.dataset.ev] = !st.ev[ev.dataset.ev]; draw(); return; }
    if (e.target.closest('#wd-cal [data-evall]')) { st.evAll = true; calendar(); return; }
    var go = e.target.closest('#wd-cal [data-go]');
    if (go) { choose(go.dataset.go, true); return; }
    var r = e.target.closest('#wd-relay button');
    if (r && world) { ctrl.autoRotate = false; world.pointOfView({ lat: +r.dataset.lat, lng: +r.dataset.lng, altitude: mob() ? 2.4 : 2.0 }, 1100); return; }
    var tr = e.target.closest('#wd-rows tr[data-iso]');
    if (tr) { choose(tr.dataset.iso, true); if (!mob() && world) root.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  });
  var since = document.getElementById('wd-since');
  if (since) since.addEventListener('change', function () {
    stop(); st.since = since.value;
    if (st.since === 'pick' && R) st.anchor = st.anchor == null ? firstAnchor() : clamp(st.anchor);
    if (st.since && !R) { rOff = false; ask(); }
    draw();
  });

  draw();
  // la bibliothèque du globe (1,9 Mo) et ses textures arrivent après le premier affichage : la fiche et le tableau n'attendent pas
  function boot() {
    var s = document.createElement('script');
    s.src = root.dataset.globe;
    s.onload = function () { try { globe(); } catch (e) { world = null; root.classList.add('flat'); } draw(); window.__globeReady = true; };
    s.onerror = function () { root.classList.add('flat'); window.__globeReady = true; };
    document.head.appendChild(s);
  }
  if (document.readyState === 'complete') setTimeout(boot, 0); else window.addEventListener('load', function () { setTimeout(boot, 0); });
  // l'heure avance (ouvertures, clôtures, soleil) et le relevé revient toutes les 15 minutes : on redemande chaque minute
  setInterval(function () {
    if (document.hidden) return;
    fetch(root.dataset.url, { credentials: 'same-origin' }).then(function (r) {
      // relevé trop vieux (404), accès retiré (403) ou session finie (redirection vers l'offre) : la page se recharge et dit ce qu'il en est, au lieu de garder d'anciens cours
      if (r.status === 404 || r.status === 403 || r.redirected) { location.reload(); return null; }
      return r.ok ? r.json() : null;
    }).then(function (d) { if (d && d.markets) load(d); draw(); }).catch(function () { draw(); });
  }, 60000);
})();
