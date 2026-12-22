/* ------------------------------------------------------------------
   Myanmar Villages — client app
   Data: MIMU Myanmar P-Codes Release 9.7 (Jan 2026)
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  var DATA = null;      // raw payload
  var IDX = null;       // flat search index
  var CHILDREN = {};    // lazily built parent -> children maps

  var LEVELS = {
    sr: { label: 'State / Region', short: 'State', weight: 7 },
    ds: { label: 'District',       short: 'District', weight: 6 },
    ts: { label: 'Township',       short: 'Township', weight: 5 },
    tw: { label: 'Town',           short: 'Town', weight: 4 },
    vt: { label: 'Village Tract',  short: 'Village Tract', weight: 3 },
    wd: { label: 'Ward',           short: 'Ward', weight: 2 },
    vg: { label: 'Village',        short: 'Village', weight: 1 }
  };

  var $ = function (id) { return document.getElementById(id); };
  var MM_RE = /[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]/;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function squash(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function nf(n) { return Number(n).toLocaleString('en-US'); }

  /* ================================================================
     Accessors — turn a (type, index) pair into a normalised record
     ================================================================ */
  function rec(type, i) {
    var a;
    switch (type) {
      case 'sr': a = DATA.sr[i]; return { type: 'sr', i: i, code: a[0], en: a[1], mm: a[2] };
      case 'ds': a = DATA.ds[i]; return { type: 'ds', i: i, code: a[0], sr: a[1], en: a[2], mm: a[3],
                                          isSaz: /S\d/.test(a[0]) };
      case 'ts': a = DATA.ts[i]; return { type: 'ts', i: i, code: a[0], ds: a[1], en: a[2], mm: a[3] };
      case 'vt': a = DATA.vt[i]; return { type: 'vt', i: i, code: a[0], ts: a[1], en: a[2], mm: a[3] };
      case 'tw': a = DATA.tw[i]; return { type: 'tw', i: i, code: a[0], ts: a[1], en: a[2], mm: a[3] };
      case 'wd': a = DATA.wd[i]; return { type: 'wd', i: i, code: a[0], ts: a[1], tw: a[2], en: a[3], mm: a[4] };
      case 'vg': a = DATA.vg[i]; return { type: 'vg', i: i, code: a[0], vt: a[1], ts: a[2], en: a[3], mm: a[4],
                                          lat: a[5], lon: a[6] };
    }
    return null;
  }

  /* Ancestor chain, closest parent first. */
  function chainOf(r) {
    var out = [], p;
    if (r.type === 'vg') {
      if (r.vt >= 0) out.push(rec('vt', r.vt));
      out.push(rec('ts', r.ts));
    } else if (r.type === 'vt') {
      out.push(rec('ts', r.ts));
    } else if (r.type === 'wd') {
      if (r.tw >= 0) out.push(rec('tw', r.tw));
      out.push(rec('ts', r.ts));
    } else if (r.type === 'tw') {
      out.push(rec('ts', r.ts));
    } else if (r.type === 'ts') {
      out.push(rec('ds', r.ds));
    } else if (r.type === 'ds') {
      out.push(rec('sr', r.sr));
    } else {
      return out;
    }
    // walk up from the township / district already pushed
    var last = out[out.length - 1];
    while (last && last.type !== 'sr') {
      if (last.type === 'ts') p = rec('ds', last.ds);
      else if (last.type === 'ds') p = rec('sr', last.sr);
      else break;
      out.push(p); last = p;
    }
    return out;
  }

  /* "Taung Pauk Village, Seik Ka Lay Village Tract, Kyainseikgyi Township, Kayin State, Myanmar" */
  function fullAddress(r, lang) {
    var parts = [], ch = chainOf(r), i, x;
    parts.push(labelled(r, lang));
    for (i = 0; i < ch.length; i++) { x = labelled(ch[i], lang); if (x) parts.push(x); }
    parts.push(lang === 'mm' ? 'မြန်မာနိုင်ငံ' : 'Myanmar');
    return parts.join(lang === 'mm' ? '၊ ' : ', ');
  }
  function labelled(r, lang) {
    if (lang === 'mm') return r.mm || r.en;
    var n = r.en;
    if (r.type === 'vg') return n + ' Village';
    if (r.type === 'vt') return n + ' Village Tract';
    if (r.type === 'ts') return n + ' Township';
    if (r.type === 'ds') return r.isSaz ? n : n + ' District';
    if (r.type === 'sr') return /Region|Territory/i.test(n) ? n : n + ' State';
    if (r.type === 'tw') return n + ' Town';
    if (r.type === 'wd') return n + ' Ward';
    return n;
  }
  /* short breadcrumb used in result rows */
  function shortPath(r) {
    return chainOf(r).map(function (x) { return x.en; }).join(' · ');
  }
  function hrefOf(r) { return '#/' + r.type + '/' + encodeURIComponent(r.code); }

  /* ================================================================
     Navigation history

     Links are intercepted and pushed with a depth counter, so the back
     control can step back through exactly the places you walked into
     instead of jumping all the way home.
     ================================================================ */
  function depth() {
    return (history.state && typeof history.state.d === 'number') ? history.state.d : 0;
  }
  function navTo(href, replace) {
    if (!href) return;
    if (replace) history.replaceState({ d: depth() }, '', href);
    else history.pushState({ d: depth() + 1 }, '', href);
    route();
  }
  function initNav() {
    history.replaceState({ d: depth() }, '', location.hash || '#/');
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href^="#/"]') : null;
      if (!a) return;
      e.preventDefault();
      var href = a.getAttribute('href');
      if (href === (location.hash || '#/')) return;
      navTo(href);
    });
    var busy = false;
    function onPop() {
      if (busy) return;
      busy = true;
      setTimeout(function () { busy = false; }, 0);
      route();
    }
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onPop);
  }

  /* ================================================================
     Multi-term queries

     "Taung Pauk, Kyainseikgyi, Kayin" — the first term is what you are
     looking for, the rest narrow it down to places that sit under them.
     Commas, Myanmar's ၊ and ။, the Arabic comma and semicolons all split.
     ================================================================ */
  function splitTerms(q) {
    return String(q || '').split(/[,;\u060C\u104A\u104B]+/)
      .map(function (s) { return s.trim(); })
      .filter(Boolean);
  }
  /* every name on the way up, in both scripts, plus the country */
  function contextOf(r) {
    var en = [labelled(r, 'en')], mm = [r.mm || r.en], ch = chainOf(r), i;
    for (i = 0; i < ch.length; i++) {
      en.push(labelled(ch[i], 'en'));
      mm.push(ch[i].mm || ch[i].en);
    }
    en.push('Myanmar'); mm.push('\u1019\u103C\u1014\u103A\u1019\u102C\u1014\u102D\u102F\u1004\u103A\u1004\u1036');
    return { en: norm(en.join(' ~ ')), mm: mm.join(' ~ ') };
  }
  function matchesTerms(r, terms) {
    if (!terms.length) return true;
    var ctx = contextOf(r), i, t;
    for (i = 0; i < terms.length; i++) {
      t = terms[i];
      if (MM_RE.test(t)) { if (ctx.mm.indexOf(t) < 0) return false; }
      else if (ctx.en.indexOf(norm(t)) < 0) return false;
    }
    return true;
  }

  /* ================================================================
     Search index
     ================================================================ */
  function buildIndex() {
    var types = ['sr', 'ds', 'ts', 'tw', 'vt', 'wd', 'vg'];
    var n = 0, t, i;
    for (i = 0; i < types.length; i++) n += DATA[types[i]].length;

    var ty = new Array(n), ix = new Int32Array(n);
    var low = new Array(n), sq = new Array(n), mm = new Array(n), code = new Array(n), w = new Float32Array(n);
    var k = 0, arr, r;
    for (t = 0; t < types.length; t++) {
      var type = types[t];
      arr = DATA[type];
      // position of the English name inside each row of this level's array
      var enPos = (type === 'sr') ? 1 : ((type === 'wd' || type === 'vg') ? 3 : 2);
      var mmPos = enPos + 1;
      var weight = LEVELS[type].weight;
      for (i = 0; i < arr.length; i++) {
        var en = arr[i][enPos] || '';
        ty[k] = type; ix[k] = i;
        low[k] = norm(en); sq[k] = squash(en);
        mm[k] = arr[i][mmPos] || '';
        code[k] = String(arr[i][0]).toLowerCase();
        w[k] = weight;
        k++;
      }
    }
    IDX = { n: n, ty: ty, ix: ix, low: low, sq: sq, mm: mm, code: code, w: w };
  }

  function search(query, limit) {
    var terms = splitTerms(query);
    if (!terms.length) return { items: [], total: 0, main: '', filters: [] };
    var q = terms[0];
    var filters = terms.slice(1);
    var isMM = MM_RE.test(q);
    var qn = norm(q), qs = squash(q);
    var isCode = /^(mmr[0-9a-z]*|\d{3,})$/i.test(qn.replace(/\s/g, ''));
    var qc = qn.replace(/\s/g, '');
    var hits = [], i, s, pos, hay;

    for (i = 0; i < IDX.n; i++) {
      s = 0;
      if (isMM) {
        hay = IDX.mm[i];
        if (!hay) continue;
        pos = hay.indexOf(q);
        if (pos < 0) continue;
        s = pos === 0 ? (hay.length === q.length ? 1000 : 700) : 320;
      } else {
        hay = IDX.low[i];
        pos = hay.indexOf(qn);
        if (pos === 0) s = (hay.length === qn.length) ? 1000 : 700;
        else if (pos > 0) s = /[\s(\-\/]/.test(hay.charAt(pos - 1)) ? 500 : 300;
        else if (qs.length > 2 && IDX.sq[i].indexOf(qs) >= 0) s = 220;
        else if (isCode && IDX.code[i].indexOf(qc) >= 0) s = IDX.code[i] === qc ? 980 : 400;
        else continue;
      }
      s += IDX.w[i] * 6;
      s -= Math.min(hay.length, 40) * 0.6;
      hits.push([s, i]);
    }
    hits.sort(function (a, b) { return b[0] - a[0] || IDX.low[a[1]].localeCompare(IDX.low[b[1]]); });

    var out = [], r0;
    if (filters.length) {
      /* keep only the places that sit under every one of the extra terms.
         Only the best-scoring 8000 are walked: past that the first term is
         so broad that the rest could not be meaningful matches anyway. */
      var scan = Math.min(hits.length, 8000);
      for (i = 0; i < scan; i++) {
        r0 = rec(IDX.ty[hits[i][1]], IDX.ix[hits[i][1]]);
        if (matchesTerms(r0, filters)) out.push(r0);
      }
      return { items: out.slice(0, limit), total: out.length, main: q, filters: filters };
    }
    for (i = 0; i < hits.length && i < limit; i++) out.push(rec(IDX.ty[hits[i][1]], IDX.ix[hits[i][1]]));
    return { items: out, total: hits.length, main: q, filters: filters };
  }

  function highlight(text, query) {
    if (!query) return esc(text);
    var isMM = MM_RE.test(query);
    var hay = isMM ? String(text) : norm(text);
    var needle = isMM ? query.trim() : norm(query);
    var p = hay.indexOf(needle);
    if (p < 0) return esc(text);
    return esc(text.slice(0, p)) + '<mark>' + esc(text.slice(p, p + needle.length)) + '</mark>' +
           esc(text.slice(p + needle.length));
  }

  /* ================================================================
     Children lookup
     ================================================================ */
  function childrenOf(r) {
    var key = r.type + ':' + r.i;
    if (CHILDREN[key]) return CHILDREN[key];
    var out = [], i, a;
    if (r.type === 'sr') {
      for (i = 0; i < DATA.ds.length; i++) if (DATA.ds[i][1] === r.i) out.push(rec('ds', i));
    } else if (r.type === 'ds') {
      for (i = 0; i < DATA.ts.length; i++) if (DATA.ts[i][1] === r.i) out.push(rec('ts', i));
    } else if (r.type === 'ts') {
      for (i = 0; i < DATA.tw.length; i++) if (DATA.tw[i][1] === r.i) out.push(rec('tw', i));
      for (i = 0; i < DATA.vt.length; i++) if (DATA.vt[i][1] === r.i) out.push(rec('vt', i));
      for (i = 0; i < DATA.wd.length; i++) if (DATA.wd[i][1] === r.i && DATA.wd[i][2] < 0) out.push(rec('wd', i));
    } else if (r.type === 'tw') {
      for (i = 0; i < DATA.wd.length; i++) if (DATA.wd[i][2] === r.i) out.push(rec('wd', i));
    } else if (r.type === 'vt') {
      for (i = 0; i < DATA.vg.length; i++) if (DATA.vg[i][1] === r.i) out.push(rec('vg', i));
    }
    out.sort(function (a, b) {
      return (LEVELS[b.type].weight - LEVELS[a.type].weight) || a.en.localeCompare(b.en);
    });
    CHILDREN[key] = out;
    return out;
  }

  /* count villages under any node (cached) */
  var VCOUNT = null;
  function villageCounts() {
    if (VCOUNT) return VCOUNT;
    var byTs = {}, byDs = {}, bySr = {}, i, a, ts, ds, sr;
    for (i = 0; i < DATA.vg.length; i++) {
      ts = DATA.vg[i][2];
      byTs[ts] = (byTs[ts] || 0) + 1;
    }
    for (ts in byTs) {
      ds = DATA.ts[ts][1]; byDs[ds] = (byDs[ds] || 0) + byTs[ts];
    }
    for (ds in byDs) {
      sr = DATA.ds[ds][1]; bySr[sr] = (bySr[sr] || 0) + byDs[ds];
    }
    VCOUNT = { ts: byTs, ds: byDs, sr: bySr };
    return VCOUNT;
  }

  /* ================================================================
     Rendering
     ================================================================ */
  function rowHtml(r, query) {
    var path = shortPath(r);
    return '<li><a class="row" href="' + hrefOf(r) + '">' +
      '<span class="badge lv-' + r.type + '">' + esc(LEVELS[r.type].short) + '</span>' +
      '<span class="row-body">' +
        '<span class="row-name">' + highlight(r.en, query) + '</span>' +
        (r.mm ? '<span class="row-mm">' + highlight(r.mm, query) + '</span>' : '') +
        (path ? '<span class="row-path">' + esc(path) + '</span>' : '') +
      '</span>' +
      '<span class="row-go"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span>' +
      '</a></li>';
  }

  function showView(name) {
    ['boot', 'home', 'results', 'detail'].forEach(function (v) {
      var el = $(v); if (el) el.hidden = (v !== name);
    });
  }

  function renderHome() {
    var c = DATA.meta.counts, vc = villageCounts();
    $('stats').innerHTML =
      '<span class="stat"><b>' + nf(c.vg) + '</b> villages</span>' +
      '<span class="stat"><b>' + nf(c.vt) + '</b> village tracts</span>' +
      '<span class="stat"><b>' + nf(c.ts) + '</b> townships</span>' +
      '<span class="stat"><b>' + nf(c.ds) + '</b> districts</span>' +
      '<span class="stat"><b>' + nf(c.sr) + '</b> states &amp; regions</span>';

    var html = '', i, r;
    var order = DATA.sr.map(function (_, idx) { return rec('sr', idx); })
      .sort(function (a, b) { return a.en.localeCompare(b.en); });
    for (i = 0; i < order.length; i++) {
      r = order[i];
      html += '<a class="card" href="' + hrefOf(r) + '">' +
        '<div class="card-name">' + esc(r.en) + '</div>' +
        '<div class="card-mm mm">' + esc(r.mm) + '</div>' +
        '<div class="card-meta">' + nf(vc.sr[r.i] || 0) + ' villages</div>' +
        '</a>';
    }
    $('srGrid').innerHTML = html;
    showView('home');
  }

  var lastResults = null, shownCount = 0, PAGE = 60;

  function renderResults(query) {
    var res = search(query, 1200);
    lastResults = { res: res, query: res.main || query };
    shownCount = Math.min(PAGE, res.items.length);
    $('emptyState').hidden = res.items.length > 0;
    $('resultsHead').innerHTML = res.items.length
      ? '<span>' + nf(res.total) + ' result' + (res.total === 1 ? '' : 's') +
        ' for \u201C' + esc(res.main) + '\u201D' +
        (res.filters.length
          ? ' <span class="filter-note">within ' +
            res.filters.map(function (f) {
              return '<span class="filter-chip' + (MM_RE.test(f) ? ' mm' : '') + '">' + esc(f) + '</span>';
            }).join(' ') + '</span>'
          : '') + '</span>'
      : '';
    paintRows();
    showView('results');
  }
  function paintRows() {
    var items = lastResults.res.items, q = lastResults.query, html = '', i;
    for (i = 0; i < shownCount; i++) html += rowHtml(items[i], q);
    $('resultList').innerHTML = html;
    var more = $('moreBtn');
    more.hidden = shownCount >= items.length;
    if (!more.hidden) {
      more.textContent = 'Show ' + Math.min(PAGE, items.length - shownCount) + ' more of ' +
                         nf(lastResults.res.total);
    }
  }

  function renderDetail(r) {
    var ch = chainOf(r), i, x;
    var addrEn = fullAddress(r, 'en'), addrMm = fullAddress(r, 'mm');
    var h = '';

    var chev = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg> ';
    /* one step back through the places actually walked into, not straight home */
    h += '<div class="detail-top">' + (depth() > 0
      ? '<button class="back-link" id="backBtn" type="button">' + chev + 'Back</button>'
      : '<a class="back-link" href="#/">' + chev + 'Back to search</a>') + '</div>';

    h += '<div class="detail-card">';
    h += '<div class="detail-hero">' +
      '<span class="badge lv-' + r.type + '">' + esc(LEVELS[r.type].label) + '</span>' +
      '<h1>' + esc(r.en) + '</h1>' +
      (r.mm ? '<div class="mm">' + esc(r.mm) + '</div>' : '') +
      '<div class="full-address">' +
        '<span class="fa-label">Full address</span>' +
        '<div id="addrEn">' + esc(addrEn) + '</div>' +
        '<div class="fa-mm mm">' + esc(addrMm) + '</div>' +
      '</div>' +
      '</div>';

    h += '<ul class="chain">';
    h += chainRow('P-Code', '<div><strong>' + esc(r.code) + '</strong></div>');
    for (i = 0; i < ch.length; i++) {
      x = ch[i];
      h += chainRow(LEVELS[x.type].label,
        '<a href="' + hrefOf(x) + '">' + esc(x.en) + '</a>' +
        (x.mm ? '<div class="mm">' + esc(x.mm) + '</div>' : '') +
        '<div class="code">' + esc(x.code) + '</div>');
    }
    h += chainRow('Country', '<div>Myanmar</div><div class="mm">မြန်မာနိုင်ငံ</div>');
    if (r.type === 'vg') {
      h += chainRow('Coordinates', (r.lat != null && r.lon != null)
        ? '<div style="font-variant-numeric:tabular-nums">' + r.lat + ', ' + r.lon + '</div>' +
          '<div class="code">WGS84 decimal degrees</div>'
        : '<div style="color:var(--txt-3)">Not recorded by MIMU</div>');
    }
    h += '</ul>';

    h += '<div class="actions">';
    if (r.type === 'vg' && r.lat != null && r.lon != null) {
      h += '<a class="btn btn-primary" target="_blank" rel="noopener" href="https://www.google.com/maps?q=' +
           r.lat + ',' + r.lon + '">' +
           '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
           'stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>' +
           '<circle cx="12" cy="10" r="3"/></svg> Open in Google Maps</a>';
    }
    h += '<button class="btn" data-copy="' + esc(addrEn) + '">' + copyIco() + ' Copy address</button>';
    if (r.mm) h += '<button class="btn" data-copy="' + esc(addrMm) + '">' + copyIco() + ' Copy <span class="mm">မြန်မာ</span></button>';
    if (r.type === 'vg' && r.lat != null) {
      h += '<button class="btn" data-copy="' + r.lat + ', ' + r.lon + '">' + copyIco() + ' Copy coordinates</button>';
    }
    h += '<button class="btn" data-copy="' + esc(location.href) + '">' + copyIco() + ' Copy link</button>';
    h += '</div></div>';

    // children
    var kids = childrenOf(r);
    if (kids.length) {
      var label = { sr: 'Districts', ds: 'Townships', ts: 'Village tracts, towns &amp; wards',
                    tw: 'Wards', vt: 'Villages' }[r.type] || 'Contains';
      h += '<div class="children"><div class="section-head"><h2>' + label +
           ' <span style="text-transform:none;letter-spacing:0">(' + nf(kids.length) + ')</span></h2></div>' +
           '<ul class="list" id="kidList"></ul>' +
           (kids.length > PAGE ? '<button class="more-btn" id="kidMore"></button>' : '') + '</div>';
    }

    $('detail').innerHTML = h;
    var bb = $('backBtn');
    if (bb) bb.addEventListener('click', function () { history.back(); });
    if (kids.length) paintKids(kids, PAGE);
    showView('detail');
    window.scrollTo(0, 0);
  }

  function paintKids(kids, n) {
    var html = '', i, lim = Math.min(n, kids.length);
    for (i = 0; i < lim; i++) html += rowHtml(kids[i], '');
    $('kidList').innerHTML = html;
    var mb = $('kidMore');
    if (mb) {
      if (lim >= kids.length) { mb.hidden = true; }
      else {
        mb.hidden = false;
        mb.textContent = 'Show ' + Math.min(PAGE, kids.length - lim) + ' more of ' + nf(kids.length);
        mb.onclick = function () { paintKids(kids, lim + PAGE); };
      }
    }
  }

  function chainRow(k, v) {
    return '<li><span class="chain-k">' + k + '</span><span class="chain-v">' + v + '</span></li>';
  }
  function copyIco() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
      'stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/>' +
      '<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  }

  /* ================================================================
     Routing
     ================================================================ */
  function findByCode(type, code) {
    var arr = DATA[type], i;
    for (i = 0; i < arr.length; i++) if (String(arr[i][0]) === String(code)) return rec(type, i);
    return null;
  }

  function route() {
    if (!DATA) return;
    var h = location.hash.replace(/^#\/?/, '');
    var parts = h.split('/').filter(Boolean);

    if (parts.length === 0) {
      $('q').value = '';
      $('clearBtn').hidden = true;
      renderHome();
      return;
    }
    if (parts[0] === 'search') {
      var q = decodeURIComponent(parts.slice(1).join('/'));
      if ($('q').value !== q) $('q').value = q;
      $('clearBtn').hidden = !q;
      if (q) renderResults(q); else renderHome();
      return;
    }
    if (LEVELS[parts[0]] && parts[1]) {
      var r = findByCode(parts[0], decodeURIComponent(parts[1]));
      if (r) { renderDetail(r); return; }
    }
    navTo('#/', true);
  }

  /* ================================================================
     Boot
     ================================================================ */
  function setProgress(p) { $('progBar').style.width = Math.round(p * 100) + '%'; }

  function loadData() {
    return fetch('data/places.json', { cache: 'force-cache' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var total = +res.headers.get('content-length') || 0;
      if (!res.body || !total) { setProgress(0.6); return res.json(); }
      var reader = res.body.getReader(), chunks = [], got = 0;
      return (function pump() {
        return reader.read().then(function (r) {
          if (r.done) {
            setProgress(1);
            var buf = new Uint8Array(got), off = 0;
            chunks.forEach(function (c) { buf.set(c, off); off += c.length; });
            return JSON.parse(new TextDecoder('utf-8').decode(buf));
          }
          chunks.push(r.value); got += r.value.length;
          setProgress(Math.min(0.97, got / total));
          return pump();
        });
      })();
    });
  }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem('mmv-theme'); } catch (e) {}
    var sys = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', saved || (sys ? 'dark' : 'light'));
    $('themeBtn').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme');
      var next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('mmv-theme', next); } catch (e) {}
    });
  }

  function initSearch() {
    var input = $('q'), timer = null;
    function run() {
      var v = input.value;
      $('clearBtn').hidden = !v;
      var target = v.trim() ? '#/search/' + encodeURIComponent(v.trim()) : '#/';
      if (location.hash !== target) {
        history.replaceState({ d: depth() }, '', target);
        route();
      }
    }
    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(run, 90);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { input.value = ''; run(); }
      if (e.key === 'Enter') {
        var first = document.querySelector('#resultList .row');
        if (first) { input.blur(); navTo(first.getAttribute('href')); }
      }
      if (e.key === 'ArrowDown') {
        var f = document.querySelector('#resultList .row');
        if (f) { e.preventDefault(); f.focus(); }
      }
    });
    $('clearBtn').addEventListener('click', function () { input.value = ''; run(); input.focus(); });
    $('moreBtn').addEventListener('click', function () {
      shownCount = Math.min(shownCount + PAGE, lastResults.res.items.length);
      paintRows();
    });
    // keyboard: "/" focuses search
    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && document.activeElement !== input) { e.preventDefault(); input.focus(); input.select(); }
    });
    // copy buttons (delegated)
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-copy]') : null;
      if (!b) return;
      var text = b.getAttribute('data-copy');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast('Copied'); },
                                                 function () { toast('Could not copy'); });
      } else {
        var ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); toast('Copied'); } catch (err) { toast('Could not copy'); }
        document.body.removeChild(ta);
      }
    });
    // arrow navigation within the list
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var rows = Array.prototype.slice.call(document.querySelectorAll('.row'));
      var at = rows.indexOf(document.activeElement);
      if (at < 0) return;
      e.preventDefault();
      var next = rows[at + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) next.focus(); else if (e.key === 'ArrowUp') $('q').focus();
    });
  }

  function start() {
    initTheme();
    loadData().then(function (payload) {
      DATA = payload;
      buildIndex();
      $('builtOn').textContent = 'data built ' + DATA.meta.built;
      initSearch();
      initNav();
      route();
      if (!location.hash || location.hash === '#/') setTimeout(function () {
        if (window.innerWidth > 720) $('q').focus();
      }, 60);
    }).catch(function (err) {
      $('boot').innerHTML = '<div class="boot-card"><p class="boot-title">Could not load the place database</p>' +
        '<p class="boot-sub">' + esc(err.message) + '</p></div>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
