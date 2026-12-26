// Click a column title: the table sorts on it. Flag table_sort.
// One listener for every table of the app, tables loaded later included. First click: largest on top
// (A to Z for text), second click: the reverse, third click: the order the page gave.
// A table that already sorts by itself (a link, a handler or a sort class in its titles) is left alone,
// and so is a table marked data-nosort. A capped table (data-cap) is capped again after the sort,
// so "Show all (N)" keeps the top of the new ranking.
(function (root) {
  var MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  var MULT = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
  var DAY = 864e5;

  function clean(s) { return String(s == null ? '' : s).replace(/[\u2212\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim(); }
  function blank(s) { return !/[0-9a-z]/i.test(s) || /^(n\/?a|none|null)$/i.test(s); }

  // "$8.8B", "467.2K", "0.7x", "-4%", "+83% deep ITM", "(1.2)", "1,234": the leading number and its unit ($, %, x or none)
  function read(s) {
    var m = /^[^0-9a-z(+\-.$€£]*(\()?\s*([+-])?\s*([$€£])?\s*([+-])?\s*(\d[\d,]*\.?\d*|\.\d+)\s*([kmbt](?![a-z]))?\s*(%|x(?![a-z]))?/i.exec(s);
    if (!m) return null;
    var v = parseFloat(m[5].replace(/,/g, ''));
    if (isNaN(v)) return null;
    if (m[6]) v *= MULT[m[6].toLowerCase()];
    return { v: (m[1] || m[2] === '-' || m[4] === '-') ? -v : v, u: m[3] ? '$' : (m[7] || '').toLowerCase() };
  }
  function num(s) { var r = read(s); return r ? r.v : null; }

  // a day without its year is the one nearest to today ("Jan 4" read in December is next January)
  function near(mo, d, now) {
    var y = new Date(now).getUTCFullYear(), best = null;
    [y - 1, y, y + 1].forEach(function (yy) {
      var t = Date.UTC(yy, mo, d);
      if (best === null || Math.abs(t - now) < Math.abs(best - now)) best = t;
    });
    return best;
  }

  // "2026-12-22", "Dec 22", "Mar 19, 2027", "Mon Dec 22", "22 Dec 2026", "Dec 2026", "12/22", "12/22/26": a time, else null
  function day(s, now) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
    m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(s);
    if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) {
      if (!m[3]) return near(+m[1] - 1, +m[2], now);
      return Date.UTC(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1] - 1, +m[2]);
    }
    m = /^(?:[a-z]{3,9},? )?([a-z]{3,9})\.? (\d{1,2})(?:,? (\d{4}))?(?![\d.%])/i.exec(s);
    if (m && MON[m[1].slice(0, 3).toLowerCase()] !== undefined && +m[2] <= 31) {
      var mo = MON[m[1].slice(0, 3).toLowerCase()];
      return m[3] ? Date.UTC(+m[3], mo, +m[2]) : near(mo, +m[2], now);
    }
    m = /^(\d{1,2}) ([a-z]{3,9})\.?(?:,? (\d{4}))?$/i.exec(s);
    if (m && MON[m[2].slice(0, 3).toLowerCase()] !== undefined) {
      var mo2 = MON[m[2].slice(0, 3).toLowerCase()];
      return m[3] ? Date.UTC(+m[3], mo2, +m[1]) : near(mo2, +m[1], now);
    }
    m = /^([a-z]{3,9})\.? (\d{4})$/i.exec(s);
    if (m && MON[m[1].slice(0, 3).toLowerCase()] !== undefined) return Date.UTC(+m[2], MON[m[1].slice(0, 3).toLowerCase()], 1);
    return null;
  }

  // The column's kind and one key per cell. A date or a number column needs 80% of its filled cells to read
  // as such; a cell that does not read sorts with the empty ones, at the bottom. A number column that mixes
  // units ("55%", "$4.6", "0.81" in one column) has no order that means something: it does not sort.
  function keys(texts, now) {
    now = now || Date.now();
    var vals = texts.map(clean), none = { kind: 'none', keys: vals.map(function () { return null; }) };
    var full = vals.filter(function (v) { return !blank(v); }).length;
    if (!full) return none;
    var ks = vals.map(function (v) { return blank(v) ? null : day(v, now); });
    if (ks.filter(function (k) { return k !== null; }).length >= 0.8 * full) return { kind: 'date', keys: ks };
    var rs = vals.map(function (v) { return blank(v) ? null : read(v); }), units = {}, n = 0, top = 0;
    rs.forEach(function (r) { if (r) { n++; units[r.u] = (units[r.u] || 0) + 1; if (units[r.u] > top) top = units[r.u]; } });
    if (n >= 0.8 * full) return top >= 0.8 * n ? { kind: 'num', keys: rs.map(function (r) { return r ? r.v : null; }) } : none;
    return { kind: 'text', keys: vals.map(function (v) { return blank(v) ? null : v.toLowerCase(); }) };
  }

  // The new order as a list of positions. Empty keys stay last in both directions; ties keep the page's order.
  function order(ks, kind, dir) {
    var idx = ks.map(function (_, i) { return i; }), sign = dir === 'asc' ? 1 : -1;
    return idx.sort(function (a, b) {
      var x = ks[a], y = ks[b];
      if (x === null || y === null) return x === y ? a - b : (x === null ? 1 : -1);
      var c = kind === 'text' ? x.localeCompare(y, 'en', { numeric: true }) : x - y;
      return c ? c * sign : a - b;
    });
  }

  var api = { num: num, day: day, keys: keys, order: order };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.piTableSort = api;
  if (typeof document === 'undefined') return;

  var OWN = 'a[href],button,input,select,textarea,label,[hx-get],[hx-post],[onclick]';
  var TAKEN = '[class*="sort"],.cursor-pointer,[onclick],[hx-get],[data-sort],[data-k],[data-key],[data-v],[data-ps],[data-ls],[data-dir]';
  var PIN = /^(totals?|all|average|avg|median|sum|overall)\b/i;
  var state = new WeakMap();   // table -> { tbody, orig, col, dir }

  // the rows that sort, each with the full-width detail rows that follow it; null when the table does not sort
  function plan(table) {
    if (!table || table.closest('[data-nosort]') || table.matches('[class*="sort"]')) return null;   // .ft-sort: the page sorts it
    var head = table.tHead, tb = table.tBodies;
    if (!head || head.rows.length !== 1 || tb.length !== 1) return null;
    var hc = head.rows[0].cells, n = hc.length, i;
    if (n < 2) return null;
    for (i = 0; i < n; i++) if (hc[i].colSpan > 1 || hc[i].matches(TAKEN) || hc[i].querySelector(OWN + ',' + TAKEN)) return null;
    var rows = tb[0].rows, groups = [];
    for (i = 0; i < rows.length; i++) {
      var r = rows[i], cells = r.cells, wide = 0;
      for (var j = 0; j < cells.length; j++) { if (cells[j].rowSpan > 1) return null; wide += cells[j].colSpan; }
      if (cells.length > 1 && wide === n) groups.push([r]);        // a row of the table; it may merge a few cells
      else if (groups.length) groups[groups.length - 1].push(r);   // a full-width detail row follows the row above it
      else return null;                                            // a heading row on top: the table is grouped
    }
    return groups.length < 2 ? null : { tbody: tb[0], groups: groups, head: hc };
  }

  // the text of a row under a title; a cell merged over several columns reads as empty
  function text(row, col) {
    for (var i = 0, at = 0; i < row.cells.length; at += row.cells[i].colSpan, i++) {
      if (at !== col) continue;
      var c = row.cells[i], d = c.getAttribute('data-sort');
      return c.colSpan > 1 ? '' : (d !== null ? d : c.textContent);
    }
    return '';
  }
  function pinned(g) { return /total/i.test(g[0].className) || PIN.test(clean(g[0].cells[0].textContent)); }

  function mark(p, col, dir) {
    for (var i = 0; i < p.head.length; i++) {
      var th = p.head[i], c = th.querySelector('.pi-tcol-caret');
      if (c) c.remove();
      th.classList.remove('pi-tcol-on'); th.removeAttribute('aria-sort');
    }
    if (col == null) return;
    var on = p.head[col], s = document.createElement('span');
    s.className = 'pi-tcol-caret'; s.setAttribute('aria-hidden', 'true'); s.textContent = dir === 'desc' ? '\u25BC' : '\u25B2';
    on.appendChild(s); on.classList.add('pi-tcol-on'); on.setAttribute('aria-sort', dir === 'desc' ? 'descending' : 'ascending');
  }

  // "Show all (N)" folds the rows past the 8th by a class on the row (hidden, js-more-row). The fold must hide
  // the bottom of the NEW order, not the rows the page hid first. Rows hidden here and there are a filter: left as they are.
  function folded(g) { var c = g[0].classList; return c.contains('hidden') || c.contains('js-more-row'); }
  function fold(groups) {
    var list = groups.filter(function (g) { return !pinned(g); }), i = list.length, j;
    while (i > 0 && folded(list[i - 1])) i--;
    if (i === list.length || i === 0) return null;
    for (j = 0; j < i; j++) if (folded(list[j])) return null;
    var hid = list.slice(i), seen = list.slice(0, i);
    var tokens = Array.prototype.filter.call(hid[0][0].classList, function (t) {
      return hid.every(function (g) { return g[0].classList.contains(t); }) && !seen.some(function (g) { return g[0].classList.contains(t); });
    });
    return { n: hid.length, tokens: tokens };
  }

  function put(table, p, groups) {
    var f = document.createDocumentFragment(), fd = fold(p.groups);
    groups.forEach(function (g) { g.forEach(function (r) { f.appendChild(r); }); });
    p.tbody.appendChild(f);
    if (fd) {
      var list = groups.filter(function (g) { return !pinned(g); });
      list.forEach(function (g, i) { fd.tokens.forEach(function (t) { g[0].classList.toggle(t, i >= list.length - fd.n); }); });
    }
    if (root.piCap && p.tbody.hasAttribute('data-cap') && table.parentNode) root.piCap(table.parentNode);
  }

  // sorts on `col`; dir null = the column's first direction. Returns the direction used, or null when nothing sorts.
  function sort(table, p, col, dir) {
    var top = [], bottom = [], body = p.groups.slice();
    if (body.length > 2 && pinned(body[0])) top.push(body.shift());
    if (body.length > 2 && pinned(body[body.length - 1])) bottom.push(body.pop());
    var k = keys(body.map(function (g) { return text(g[0], col); }));
    if (k.kind === 'none') return null;
    dir = dir || (k.kind === 'text' ? 'asc' : 'desc');
    put(table, p, top.concat(order(k.keys, k.kind, dir).map(function (i) { return body[i]; }), bottom));
    mark(p, col, dir);
    return { dir: dir, first: k.kind === 'text' ? 'asc' : 'desc' };
  }

  function fresh(st, p) {   // the rows the page gave are still the ones in the table
    if (!st || st.tbody !== p.tbody || st.orig.length !== p.groups.length) return false;
    for (var i = 0; i < st.orig.length; i++) if (st.orig[i][0].parentNode !== p.tbody) return false;
    return true;
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (e.defaultPrevented || e.button || !t || !t.closest) return;
    var th = t.closest('thead th, thead td');
    if (!th || t.closest(OWN)) return;
    if (root.getSelection && String(root.getSelection())) return;   // the member is selecting text
    var table = th.closest('table'), p = plan(table);
    if (!p) return;
    var st = state.get(table), col = th.cellIndex;
    if (!fresh(st, p)) { st = { tbody: p.tbody, orig: p.groups.slice(), col: null, dir: null, first: null }; state.set(table, st); }
    if (st.col === col && st.dir !== st.first) {   // third click: back to the page's order
      put(table, p, st.orig); mark(p, null); st.col = st.dir = st.first = null;
    } else {
      var r = sort(table, p, col, st.col === col ? (st.dir === 'desc' ? 'asc' : 'desc') : null);
      if (!r) return;
      st.col = col; st.dir = r.dir; st.first = r.first;
    }
    if (root.piTrack) root.piTrack('sort ' + clean(th.textContent).replace(/[\u25B2\u25BC]/g, '').trim().slice(0, 24));
  });

  // the pointer says a title sorts: marked on first hover, so a table loaded later needs nothing.
  // A column with nothing to sort (empty, or mixed units) keeps the plain pointer.
  document.addEventListener('mouseover', function (e) {
    var th = e.target && e.target.closest ? e.target.closest('thead th, thead td') : null;
    if (!th || th.classList.contains('pi-tcol')) return;
    var p = plan(th.closest('table'));
    if (p && keys(p.groups.map(function (g) { return text(g[0], th.cellIndex); })).kind !== 'none') th.classList.add('pi-tcol');
  }, { passive: true });

  // HTMX swapped the rows of a sorted table: the member's sort is applied to the new rows
  document.addEventListener('htmx:afterSettle', function (e) {
    var el = e.target;
    if (!el || !el.closest) return;
    var tables = el.closest('table') ? [el.closest('table')] : (el.querySelectorAll ? el.querySelectorAll('table') : []);
    Array.prototype.forEach.call(tables, function (table) {
      var st = state.get(table);
      if (!st || st.col === null) return;
      var p = plan(table);
      if (!p || fresh(st, p)) return;
      if (st.col >= p.head.length) { state.delete(table); return; }
      st.tbody = p.tbody; st.orig = p.groups.slice();
      sort(table, p, st.col, st.dir);
    });
  });
})(typeof window !== 'undefined' ? window : this);
