/* ==========================================================================
   지원레이더 (Grant Radar) — 메인 레이더 앱
   - data/grants.json 로드 → 히어로 통계 / 마감 임박 D-7 픽 / 카드 그리드 렌더
   - 대상·분야·지역 필터, 실시간 검색, 정렬(마감 임박/지원금 큰순/최신), 찜, 상세 모달, 공유
   - config.js 값에 따라 AdSense / 쿠팡 파트너스 / GA4 활성화
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.GRANT_RADAR_CONFIG || {};
  var GR = window.GR || { toast: function () {}, copyText: function () { return Promise.resolve(); }, ensureAdsense: function () { return false; } };

  var BANNER_AD_EVERY = 8; // 카드 8개마다 인피드 광고 1개
  var COUPANG_INFEED_EVERY = 12; // 쿠팡 파트너스 인피드: 카드 12개마다 1개
  var COUPANG_INFEED_MAX = 3; // 한 화면 최대 3개

  /* ---------- 상태 ---------- */
  var state = {
    data: null,
    grants: [],
    targetById: {},
    fieldById: {},
    regionById: {},
    target: 'all',
    field: 'all',
    region: 'all',
    view: 'all', // 'all' | 'bookmarks'
    q: '',
    sort: 'deadline', // deadline | amount | latest
    hideEnded: true,
    bookmarks: new Set(),
    modalId: null,
    lastFocused: null
  };

  /* ---------- 유틸 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function wonShort(n) {
    n = Number(n) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '억';
    if (n >= 10000) return Math.round(n / 10000).toLocaleString('ko-KR') + '만';
    return n.toLocaleString('ko-KR');
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
  }
  function fmtDateTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function track(name, params) {
    if (typeof window.gtag === 'function' && CFG.GA4_MEASUREMENT_ID) window.gtag('event', name, params || {});
  }
  function safeStorageGet(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function safeStorageSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage blocked */ }
  }

  /* ---------- 아이콘 ---------- */
  var I = {
    heartLine: '<svg class="ico-line" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 12.6 12 20l-7.5-7.4a5 5 0 1 1 7.5-6.6 5 5 0 1 1 7.5 6.6Z"/></svg>',
    heartFill: '<svg class="ico-fill" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21c-.3 0-.6-.1-.8-.3C8.6 18.6 3.5 14.6 2.2 10.6 1 7 3.3 3.8 6.9 3.8c1.9 0 3.5.9 5.1 2.6 1.6-1.7 3.2-2.6 5.1-2.6 3.6 0 5.9 3.2 4.7 6.8-1.3 4-6.4 8-9 10.1-.2.2-.5.3-.8.3Z"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.4 13.4 7.2 4.2M15.6 6.4 8.4 10.6"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:14px;height:14px"><path d="M7 17 17 7M9 7h8v8"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  };

  /* ---------- 상태 계산 (D-day 자동 계산) ---------- */
  function getStatus(g) {
    var now = new Date();
    if (g.deadline) {
      var dl = new Date(g.deadline);
      var t = dl.getTime();
      if (!isNaN(t)) {
        if (t < now.getTime()) return { key: 'ended', label: '마감됨', sub: '', tone: 'muted', ended: true, endedAt: t, days: -1 };
        if (sameDay(dl, now)) return { key: 'today', label: '오늘 마감', sub: fmtDateTime(g.deadline).slice(-5), tone: 'urgent', ended: false, endedAt: t, days: 0 };
        var days = Math.ceil((t - now.getTime()) / 86400000);
        var tone = days <= 3 ? 'urgent' : (days <= 7 ? 'warn' : 'normal');
        return { key: 'dday', label: 'D-' + days, sub: days <= 7 ? '마감임박' : '마감', tone: tone, ended: false, endedAt: t, days: days };
      }
    }
    if (g.statusOverride) return { key: 'override', label: g.statusOverride, sub: '', tone: 'notice', ended: false, endedAt: Infinity, days: Infinity };
    if (g.upcoming) return { key: 'upcoming', label: '공고 예정', sub: '', tone: 'upcoming', ended: false, endedAt: Infinity, days: Infinity };
    return { key: 'always', label: '상시', sub: '', tone: 'always', ended: false, endedAt: Infinity, days: Infinity };
  }

  function ddayHTML(st) {
    if (st.sub) return '<span class="dday dday--' + st.tone + '">' + esc(st.label) + ' <small>' + esc(st.sub) + '</small></span>';
    return '<span class="dday dday--' + st.tone + '">' + esc(st.label) + '</span>';
  }

  function kindLabel(g) {
    if (g.kind === 'loan') return '융자·대출';
    if (g.kind === 'education') return '국비 교육';
    if (g.kind === 'notice') return '통합 공고';
    return '지원금·혜택';
  }
  function kindClass(g) { return g.kind === 'loan' ? ' bp-kind--loan' : ''; }

  function isAffiliateItem(item) {
    var map = CFG.AFFILIATE_URL_MAP || {};
    if (map[item.id]) return true;
    if (!CFG.COUPANG_PARTNERS_ENABLED || !CFG.COUPANG_PARTNERS_TAG) return false;
    if (item.productKey) return true;
    // lptag 가 붙은 검색 링크도 파트너스 제휴 링크다.
    var tpl = CFG.COUPANG_SEARCH_TEMPLATE || '';
    return !!((item.query || item.title) && tpl.indexOf('lptag=') !== -1);
  }
  function resolveAffiliateUrl(item) {
    var map = CFG.AFFILIATE_URL_MAP || {};
    if (map[item.id]) return map[item.id];
    if (CFG.COUPANG_PARTNERS_ENABLED && CFG.COUPANG_PARTNERS_TAG && item.productKey && CFG.COUPANG_DEEPLINK_TEMPLATE) {
      return CFG.COUPANG_DEEPLINK_TEMPLATE
        .replace('{tag}', encodeURIComponent(CFG.COUPANG_PARTNERS_TAG))
        .replace('{productKey}', encodeURIComponent(item.productKey));
    }
    var tpl = CFG.COUPANG_SEARCH_TEMPLATE || 'https://www.coupang.com/np/search?q={query}&channel=user&lptag={tag}';
    return tpl
      .replace('{query}', encodeURIComponent(item.query || item.title || ''))
      .replace('{tag}', encodeURIComponent(CFG.COUPANG_PARTNERS_TAG || ''));
  }

  /* ---------- AdSense 슬롯 (미설정 시 박스 자체를 렌더링하지 않음) ---------- */
  function adConfigured(key) {
    var slots = CFG.ADSENSE_SLOTS || {};
    return !!(CFG.ADSENSE_CLIENT_ID && slots[key]);
  }
  function adSlotHTML(key) {
    if (!adConfigured(key)) return '';
    var slots = CFG.ADSENSE_SLOTS || {};
    return '<ins class="adsbygoogle" style="display:block" data-ad-client="' + esc(CFG.ADSENSE_CLIENT_ID) + '" data-ad-slot="' + esc(slots[key]) +
      '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
  }

  function fillAdSlot(el) {
    if (!el) return;
    var key = el.getAttribute('data-ad-slot');
    var live = adConfigured(key);
    if (!live) { el.remove(); return; }
    el.hidden = false;
    el.innerHTML = adSlotHTML(key);
    if (live) {
      GR.ensureAdsense();
      el.classList.add('is-live');
      el.style.border = 'none';
      el.style.background = 'transparent';
      el.style.padding = '0';
      el.style.minHeight = '0';
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* noop */ }
    }
  }

  function fillStaticAdSlots() {
    $all('.ad-slot[data-ad-slot]').forEach(function (el) {
      if (el.closest('#dealGrid') || el.closest('#modal')) return;
      fillAdSlot(el);
    });
  }

  /* ---------- 렌더: 필터 칩 ---------- */
  function countBy(key) {
    var c = {};
    state.grants.forEach(function (g) {
      if (key === 'target') {
        (g.target || []).forEach(function (t) { c[t] = (c[t] || 0) + 1; });
      } else {
        c[g[key]] = (c[g[key]] || 0) + 1;
      }
    });
    return c;
  }

  function renderChips() {
    var tWrap = $('#targetChips');
    var fWrap = $('#fieldChips');
    var rWrap = $('#regionChips');
    if (!tWrap || !fWrap || !rWrap) return;

    var tCount = countBy('target');
    var fCount = countBy('field');
    var rCount = countBy('region');

    var tHtml = '';
    tHtml += '<button type="button" class="chip chip--bookmark' + (state.view === 'bookmarks' ? ' is-active' : '') + '" data-view="bookmarks" aria-pressed="' + (state.view === 'bookmarks') + '">' +
      '<span aria-hidden="true">♥</span> 찜한 공고 <span class="chip-count">' + state.bookmarks.size + '</span></button>';
    state.data.targets.forEach(function (t) {
      var active = state.view === 'all' && state.target === t.id;
      var count = t.id === 'all' ? state.grants.length : (tCount[t.id] || 0);
      var dot = t.id === 'all' ? '' : '<span class="t-dot" style="--dot: var(--t-' + esc(t.id) + ')"></span>';
      tHtml += '<button type="button" class="chip' + (active ? ' is-active' : '') + '" data-target="' + esc(t.id) + '" aria-pressed="' + active + '">' +
        dot + (t.id === 'all' ? '<span aria-hidden="true">' + esc(t.emoji || '') + '</span> ' : '') + esc(t.label) + ' <span class="chip-count">' + count + '</span></button>';
    });
    tWrap.innerHTML = tHtml;

    var fHtml = '';
    state.data.fields.forEach(function (f) {
      var active = state.field === f.id;
      var count = f.id === 'all' ? state.grants.length : (fCount[f.id] || 0);
      var dot = f.id === 'all' ? '' : '<span class="f-dot" style="--dot: var(--f-' + esc(f.id) + ')"></span>';
      fHtml += '<button type="button" class="chip' + (active ? ' is-active' : '') + '" data-field="' + esc(f.id) + '" aria-pressed="' + active + '">' +
        dot + (f.id === 'all' ? '<span aria-hidden="true">' + esc(f.emoji || '') + '</span> ' : '') + esc(f.label) + ' <span class="chip-count">' + count + '</span></button>';
    });
    fWrap.innerHTML = fHtml;

    var rHtml = '';
    state.data.regions.forEach(function (r) {
      var active = state.region === r.id;
      var count = r.id === 'all' ? state.grants.length : (rCount[r.id] || 0);
      rHtml += '<button type="button" class="chip' + (active ? ' is-active' : '') + '" data-region="' + esc(r.id) + '" aria-pressed="' + active + '">' +
        esc(r.label) + ' <span class="chip-count">' + count + '</span></button>';
    });
    rWrap.innerHTML = rHtml;
  }

  /* ---------- 렌더: 카드 ---------- */
  function targetBadges(g, max) {
    var list = g.target || [];
    var html = '';
    list.slice(0, max || 2).forEach(function (t) {
      var meta = state.targetById[t] || { label: t };
      html += '<span class="badge badge-target" style="--t: var(--t-' + esc(t) + ')">' + esc(meta.label) + '</span>';
    });
    return html;
  }

  function cardHTML(g) {
    var field = state.fieldById[g.field] || { label: g.field };
    var region = state.regionById[g.region] || { label: g.region };
    var st = getStatus(g);
    var isBm = state.bookmarks.has(g.id);
    var cls = 'deal-card' + (isBm ? ' is-bookmarked' : '') + (st.ended ? ' is-ended' : '') +
      (st.key === 'upcoming' || st.key === 'always' || st.key === 'override' ? ' is-upcoming' : '');
    var regionText = g.region === 'nation' ? '전국' : (g.regionDetail || region.label);

    return '' +
      '<article class="' + cls + '" data-id="' + esc(g.id) + '" tabindex="0" role="button" aria-label="' + esc(g.name) + ' 상세 보기">' +
        '<div class="card-strip">' +
          '<div class="card-thumb" data-field="' + esc(g.field) + '" aria-hidden="true">' + esc(g.emoji || '📋') + '</div>' +
          '<div class="card-head-text">' +
            '<div class="card-org">' + esc(g.org) + '</div>' +
            '<div style="margin-top:4px;display:flex;gap:5px;align-items:center;flex-wrap:wrap">' + ddayHTML(st) +
              (g.kind === 'loan' ? '<span class="bp-kind bp-kind--loan">융자</span>' : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="card-top">' +
          targetBadges(g, 2) +
          '<span class="badge badge-field" style="--f: var(--f-' + esc(g.field) + ')">' + esc(field.label) + '</span>' +
          '<span class="badge badge-region">' + esc(regionText) + '</span>' +
        '</div>' +
        '<h3 class="card-title">' + esc(g.name) + '</h3>' +
        '<div class="card-benefit">' + esc(g.benefit) + '</div>' +
        '<p class="card-summary">' + esc(g.summary) + '</p>' +
        '<div class="card-elig"><span class="elig-ico" aria-hidden="true">🎯</span><span>자격: ' + esc(g.eligibilityShort) + '</span></div>' +
        '<div class="card-site-row"><span class="card-site-label">공식 신청처</span><span class="badge badge-site">🏛 ' + esc(g.applySite) + '</span></div>' +
        '<div class="card-actions">' +
          '<button type="button" class="btn btn-sm btn-primary js-detail" data-id="' + esc(g.id) + '">상세 보기</button>' +
          '<button type="button" class="btn btn-sm btn-outline btn-icon js-bookmark' + (isBm ? ' is-on' : '') + '" data-id="' + esc(g.id) + '" aria-pressed="' + isBm + '" aria-label="' + (isBm ? '찜 해제' : '찜하기') + '" title="' + (isBm ? '찜 해제' : '찜하기') + '">' + (isBm ? I.heartFill.replace('class="ico-fill"', '') : I.heartLine.replace('class="ico-line"', '')) + '</button>' +
          '<button type="button" class="btn btn-sm btn-outline btn-icon js-share" data-id="' + esc(g.id) + '" aria-label="공유" title="공유">' + I.share + '</button>' +
        '</div>' +
      '</article>';
  }

  /* ---------- 렌더: 마감 임박 D-7 하이라이트 ---------- */
  function urgentList() {
    return state.grants.map(function (g) { return { g: g, st: getStatus(g) }; })
      .filter(function (x) { return (x.st.key === 'today' || x.st.key === 'dday') && x.st.days <= 7; })
      .sort(function (a, b) { return (b.g.score - a.g.score) || (a.st.endedAt - b.st.endedAt); });
  }

  function renderPicks() {
    var wrap = $('#topPicks');
    if (!wrap) return;
    var picks = urgentList().slice(0, 3).map(function (x) { return x.g; });
    if (!picks.length) {
      wrap.innerHTML = '<p style="color:var(--muted);font-size:13.5px;grid-column:1/-1">지금은 7일 안에 마감하는 공고가 없습니다. 아래 전체 목록에서 ‘공고 예정’·‘상시’ 공고를 확인해 보세요.</p>';
      return;
    }
    wrap.innerHTML = picks.map(function (g, i) {
      var st = getStatus(g);
      var region = state.regionById[g.region] || { label: g.region };
      var regionText = g.region === 'nation' ? '전국' : (g.regionDetail || region.label);
      return '<article class="pick" data-id="' + esc(g.id) + '" tabindex="0" role="button" aria-label="' + esc(g.name) + ' 상세 보기">' +
        '<span class="pick-rank">#' + (i + 1) + ' 마감 임박</span>' +
        '<div class="pick-top">' +
          '<span class="pick-thumb" data-field="' + esc(g.field) + '" aria-hidden="true">' + esc(g.emoji || '📋') + '</span>' +
          '<div class="pick-meta">' +
            '<span class="pick-org">' + esc(g.org) + '</span>' +
            '<div class="pick-badges">' + ddayHTML(st) + '<span class="badge badge-region">' + esc(regionText) + '</span>' + '</div>' +
          '</div>' +
        '</div>' +
        '<h3 class="pick-name">' + esc(g.name) + '</h3>' +
        '<div class="pick-benefit">' + esc(g.benefit) + '</div>' +
        '<p class="pick-reason">' + esc(g.summary) + '</p>' +
        '<div class="pick-foot">' +
          '<span class="badge badge-site">🏛 ' + esc(g.applySite) + '</span>' +
          '<span class="pick-more">자세히 보기 →</span>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  /* ---------- 렌더: 히어로 통계 ---------- */
  function renderStats() {
    var wrap = $('#heroStats');
    if (!wrap) return;
    var all = state.grants;
    var urgent = urgentList();
    var maxAmount = 0, maxGrant = null;
    all.forEach(function (g) {
      if (g.kind === 'loan') return;
      var amt = Number(g.benefitAmount) || 0;
      if (amt > maxAmount) { maxAmount = amt; maxGrant = g; }
    });
    var kdtCount = all.filter(function (g) { return g.field === 'kdt'; }).length;

    var items = [
      { label: '⏰ 7일 내 마감', value: urgent.length, unit: '건', sub: '오늘 ~ D-7 안에 접수가 끝나는 공고', cls: ' stat--urgent' },
      { label: '💰 최대 지원금', value: maxAmount ? wonShort(maxAmount) : '-', unit: maxAmount ? '원' : '', sub: maxGrant ? maxGrant.name : '', cls: '' },
      { label: '🎓 국비·무료 교육', value: kdtCount, unit: '개', sub: '국민내일배움카드 · KDT · K-디지털 크레딧', cls: '' },
      { label: '📋 전체 공고', value: all.length, unit: '개', sub: '지원금·바우처·국비지원·창업·주거·금융', cls: '' }
    ];
    wrap.innerHTML = items.map(function (it) {
      return '<div class="stat' + it.cls + '"><div class="stat-label">' + esc(it.label) + '</div>' +
        '<div class="stat-value">' + esc(String(it.value)) + '<small>' + esc(it.unit) + '</small></div>' +
        '<div class="stat-sub">' + esc(it.sub) + '</div></div>';
    }).join('');

    var dial = $('#heroDialCount');
    if (dial) dial.textContent = 'D-' + (urgent.length ? Math.min.apply(null, urgent.map(function (x) { return x.st.days; })) : 0);
  }

  /* ---------- 필터/정렬 ---------- */
  function haystack(g) {
    var field = state.fieldById[g.field] || {};
    var region = state.regionById[g.region] || {};
    var targets = (g.target || []).map(function (t) { return (state.targetById[t] || {}).label || t; }).join(' ');
    return [g.name, g.org, g.benefit, g.benefitNote || '', g.summary, g.eligibilityShort, g.applySite, g.applyMethod,
      g.regionDetail || '', field.label || '', region.label || '', targets].join(' ').toLowerCase();
  }

  function visibleGrants() {
    var qParts = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var list = state.grants.map(function (g) { return { g: g, st: getStatus(g) }; });

    list = list.filter(function (x) {
      var g = x.g;
      if (state.view === 'bookmarks' && !state.bookmarks.has(g.id)) return false;
      if (state.view === 'all' && state.target !== 'all' && (g.target || []).indexOf(state.target) === -1) return false;
      if (state.field !== 'all' && g.field !== state.field) return false;
      if (state.region !== 'all' && g.region !== state.region) return false;
      if (state.hideEnded && x.st.ended) return false;
      if (qParts.length) {
        var hs = haystack(g);
        for (var i = 0; i < qParts.length; i++) { if (hs.indexOf(qParts[i]) === -1) return false; }
      }
      return true;
    });

    var sort = state.sort;
    list.sort(function (a, b) {
      var ga = a.g, gb = b.g;
      if (sort === 'amount') {
        var aa = ga.benefitAmount == null ? -1 : Number(ga.benefitAmount);
        var ab = gb.benefitAmount == null ? -1 : Number(gb.benefitAmount);
        if (a.st.ended !== b.st.ended) return a.st.ended ? 1 : -1;
        return (ab - aa) || (gb.score - ga.score);
      }
      if (sort === 'latest') {
        var la = String(ga.addedAt || ''), lb = String(gb.addedAt || '');
        if (la !== lb) return la < lb ? 1 : -1;
        return (gb.score - ga.score);
      }
      // deadline (마감 임박순): 열린 날짜 공고 → 날짜순, 그다음 상시·공고 예정, 마감됨은 맨 뒤
      var da = a.st.key === 'today' || a.st.key === 'dday';
      var db = b.st.key === 'today' || b.st.key === 'dday';
      if (da && db) return (a.st.endedAt - b.st.endedAt) || (gb.score - ga.score);
      if (da !== db) {
        if (a.st.ended !== b.st.ended) return a.st.ended ? 1 : -1;
        return da ? -1 : 1;
      }
      if (a.st.ended !== b.st.ended) return a.st.ended ? 1 : -1;
      return (gb.score - ga.score);
    });

    return list.map(function (x) { return x.g; });
  }

  function renderGrid() {
    var grid = $('#dealGrid');
    var empty = $('#emptyState');
    if (!grid) return;
    var list = visibleGrants();

    if (!list.length) {
      grid.innerHTML = '';
      if (empty) {
        empty.hidden = false;
        var h = $('#emptyTitle'), p = $('#emptyDesc');
        if (state.view === 'bookmarks') {
          if (h) h.textContent = '아직 찜한 공고가 없어요';
          if (p) p.textContent = '카드의 ♥ 버튼을 누르면 관심 있는 지원사업을 이곳에 모아 볼 수 있습니다.';
        } else {
          if (h) h.textContent = '조건에 맞는 공고가 없습니다';
          if (p) p.textContent = '검색어를 바꾸거나 필터를 초기화해 보세요.';
        }
      }
    } else {
      if (empty) empty.hidden = true;
      var html = '';
      list.forEach(function (g, i) {
        html += cardHTML(g);
        var cpSlot = coupangInfeedSlot(i, list.length);
        // 애드센스 인피드와 같은 자리(24번째 등)에서는 겹치지 않게 애드센스를 우선한다.
        if (cpSlot >= 0 && !((i + 1) % BANNER_AD_EVERY === 0 && adConfigured('INFEED'))) {
          html += affiliateInfeedHTML(cpSlot);
        }
        if ((i + 1) % BANNER_AD_EVERY === 0 && i !== list.length - 1 && adConfigured('INFEED')) {
          html += '<div class="ad-slot is-infeed" data-ad-slot="INFEED" aria-label="광고"></div>';
        }
      });
      grid.innerHTML = html;
      $all('.ad-slot.is-infeed', grid).forEach(fillAdSlot);
    }

    var countEl = $('#resultsCount');
    if (countEl) {
      var bits = [];
      if (state.view === 'bookmarks') bits.push('찜한 공고');
      else if (state.target !== 'all') bits.push((state.targetById[state.target] || {}).label || state.target);
      if (state.field !== 'all') bits.push((state.fieldById[state.field] || {}).label || state.field);
      if (state.region !== 'all') bits.push((state.regionById[state.region] || {}).label || state.region);
      if (state.q.trim()) bits.push('“' + state.q.trim() + '” 검색');
      countEl.innerHTML = '총 <b>' + list.length + '</b>개 공고' + (bits.length ? ' · ' + esc(bits.join(' · ')) : '');
    }
    var resetBtn = $('#resetFilters');
    var dirty = state.target !== 'all' || state.field !== 'all' || state.region !== 'all' || state.q.trim() !== '' || state.view !== 'all' || state.sort !== 'deadline' || !state.hideEnded;
    if (resetBtn) resetBtn.hidden = !dirty;
  }

  function render() {
    renderChips();
    renderGrid();
  }

  /* ---------- 찜(localStorage) ---------- */
  function loadBookmarks() {
    var arr = safeStorageGet(CFG.BOOKMARK_STORAGE_KEY || 'grantRadar.bookmarks.v1', []);
    state.bookmarks = new Set(Array.isArray(arr) ? arr : []);
  }
  function persistBookmarks() {
    safeStorageSet(CFG.BOOKMARK_STORAGE_KEY || 'grantRadar.bookmarks.v1', Array.from(state.bookmarks));
  }
  function syncBookmarkButtons(id) {
    var on = state.bookmarks.has(id);
    var sel = '.js-bookmark[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]';
    $all(sel).forEach(function (b) {
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
      var lab = on ? '찜 해제' : '찜하기';
      b.setAttribute('aria-label', lab);
      b.setAttribute('title', lab);
      b.innerHTML = on ? I.heartFill.replace('class="ico-fill"', '') : I.heartLine.replace('class="ico-line"', '');
    });
    $all('.deal-card[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]').forEach(function (c) {
      c.classList.toggle('is-bookmarked', on);
    });
    var mb = $('#modalBookmark');
    if (mb && mb.getAttribute('data-id') === id) {
      mb.classList.toggle('is-on', on);
      mb.setAttribute('aria-pressed', String(on));
      mb.setAttribute('aria-label', on ? '찜 해제' : '찜하기');
      mb.innerHTML = on ? I.heartFill.replace('class="ico-fill"', '') : I.heartLine.replace('class="ico-line"', '');
    }
  }
  function toggleBookmark(id) {
    var g = byId(id);
    if (!g) return;
    var added = !state.bookmarks.has(id);
    if (added) state.bookmarks.add(id); else state.bookmarks.delete(id);
    persistBookmarks();
    syncBookmarkButtons(id);
    render();
    GR.toast(added ? '찜한 공고에 저장했습니다 ♥' : '찜을 해제했습니다');
    track(added ? 'add_to_bookmark' : 'remove_bookmark', { item_id: id, item_name: g.name });
  }

  function byId(id) {
    for (var i = 0; i < state.grants.length; i++) if (state.grants[i].id === id) return state.grants[i];
    return null;
  }

  /* ---------- 공유 ---------- */
  function shareGrant(id) {
    var g = byId(id);
    if (!g) return;
    var url = location.origin + location.pathname + '?grant=' + encodeURIComponent(id);
    var text = g.name + ' — ' + g.benefit;
    if (navigator.share) {
      navigator.share({ title: g.name + ' | ' + (CFG.SITE_NAME || '지원레이더'), text: text, url: url })
        .then(function () { track('share', { method: 'native', item_id: id }); })
        .catch(function (err) {
          if (err && err.name === 'AbortError') return;
          GR.copyText(url).then(function () { GR.toast('링크가 복사되었습니다'); });
        });
      return;
    }
    GR.copyText(url).then(function () { GR.toast('링크가 복사되었습니다'); });
    track('share', { method: 'copy', item_id: id });
  }

  /* ---------- 쿠팡 파트너스 추천 박스 ---------- */
  function affiliateItemHTML(it, compact) {
    var aff = isAffiliateItem(it);
    var url = resolveAffiliateUrl(it);
    var rel = 'noopener noreferrer' + (aff ? ' sponsored' : '');
    return '<a class="affiliate-item js-affiliate" href="' + esc(url) + '" target="_blank" rel="' + rel + '" data-affiliate="' + (aff ? '1' : '0') + '">' +
      '<span class="ai-emoji" aria-hidden="true">' + esc(it.emoji || '🛒') + '</span>' +
      '<span class="ai-main"><span class="ai-title">' + esc(it.title) + '</span>' +
      (compact ? '' : '<br><span class="ai-desc">' + esc(it.desc || '') + '</span>') + '</span>' +
      '<span class="ai-go">' + (compact ? '보기 ↗' : '쿠팡에서 보기 ↗') + '</span></a>';
  }
  // 공고 분야에 따라 모달 추천 순서를 바꾼다 (예: 창업이면 장부·USB 먼저).
  var AFFILIATE_FIELD_ORDER = {
    startup: ['bookkeeping', 'usb-drive', 'laptop-stand', 'book-cert'],
    kdt: ['book-cert', 'laptop-stand', 'usb-drive', 'bookkeeping'],
    finance: ['bookkeeping', 'usb-drive', 'book-cert', 'laptop-stand'],
    housing: ['usb-drive', 'bookkeeping', 'laptop-stand', 'book-cert'],
    voucher: ['book-cert', 'laptop-stand', 'bookkeeping', 'usb-drive']
  };
  function affiliateBoxHTML(g) {
    if (!CFG.COUPANG_PARTNERS_ENABLED) return '';
    var items = (CFG.AFFILIATE_ITEMS || []).slice();
    if (!items.length) return '';
    var order = (g && AFFILIATE_FIELD_ORDER[g.field]) || [];
    if (order.length) {
      items.sort(function (a, b) {
        var ia = order.indexOf(a.id); if (ia === -1) ia = order.length;
        var ib = order.indexOf(b.id); if (ib === -1) ib = order.length;
        return ia - ib;
      });
    }
    var rows = items.map(function (it) { return affiliateItemHTML(it, false); }).join('');
    return '' +
      '<div class="affiliate-box" id="affiliateBox" aria-label="광고 · 추천 상품">' +
        '<div class="affiliate-head"><span class="badge badge-ad">광고</span><h4>국비지원·창업 준비에 함께 쓰는 필수템</h4></div>' +
        '<p class="affiliate-note partners-disclosure">아래 링크는 쿠팡 파트너스 제휴 링크입니다. 구매 시 일정액의 수수료를 받을 수 있으며, 지원 여부와는 무관합니다.</p>' +
        '<div class="affiliate-list">' + rows + '</div>' +
        '<p class="affiliate-disclosure partners-disclosure" data-disclosure>' + esc(CFG.COUPANG_DISCLOSURE_TEXT || '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.') + '</p>' +
      '</div>';
  }

  // 목록 인피드 광고 자리: 카드 12개마다 1개, 최대 3개, 마지막 카드 뒤에는 넣지 않는다.
  function coupangInfeedSlot(idx, total) {
    var n = idx + 1;
    if (n % COUPANG_INFEED_EVERY !== 0 || idx >= total - 1) return -1;
    var slot = n / COUPANG_INFEED_EVERY - 1;
    return slot < COUPANG_INFEED_MAX ? slot : -1;
  }
  function rotateAffiliateItems(items, slot, count) {
    if (!items.length) return [];
    var n = Math.min(count, items.length);
    var start = ((slot % items.length) + items.length) % items.length;
    var out = [];
    for (var k = 0; k < n; k++) out.push(items[(start + k) % items.length]);
    return out;
  }
  function affiliateInfeedHTML(slot) {
    if (!CFG.COUPANG_PARTNERS_ENABLED || !CFG.COUPANG_PARTNERS_TAG) return '';
    var pool = CFG.COUPANG_INFEED_ITEMS || CFG.AFFILIATE_ITEMS || [];
    var picked = rotateAffiliateItems(pool, slot, 3);
    if (!picked.length) return '';
    var rows = picked.map(function (it) { return affiliateItemHTML(it, true); }).join('');
    return '<aside class="affiliate-box affiliate-infeed" aria-label="광고 · 쿠팡 파트너스 추천 상품">' +
      '<div class="affiliate-head"><span class="badge badge-ad">광고</span><h4>준비물도 함께 챙겨 보세요</h4></div>' +
      '<div class="affiliate-list">' + rows + '</div>' +
      '<p class="affiliate-disclosure partners-disclosure">' + esc(CFG.COUPANG_DISCLOSURE_TEXT || '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.') + '</p>' +
      '</aside>';
  }

  /* ---------- 상세 모달 ---------- */
  function deadlineText(g, st) {
    if (g.deadline) return fmtDateTime(g.deadline);
    if (g.deadlineNote) return g.deadlineNote;
    if (g.statusOverride) return g.statusOverride;
    return '상시 (예산 소진 시 마감)';
  }
  function startText(g) {
    if (g.startDate) return fmtDate(g.startDate);
    if (g.deadlineNote) return '공고 후 안내';
    return '별도 기간 없음';
  }

  function modalHTML(g) {
    var field = state.fieldById[g.field] || { label: g.field };
    var region = state.regionById[g.region] || { label: g.region };
    var st = getStatus(g);
    var isBm = state.bookmarks.has(g.id);
    var regionText = g.region === 'nation' ? '전국' : (g.regionDetail || region.label);
    var disclosure = '공식 기관의 공고 페이지로 이동합니다. 표시된 마감일·지원 금액은 스냅샷 기준이며, 신청 전 공식 공고 원문에서 자격·일정을 최종 확인하세요.';

    return '' +
      '<div class="modal-handle" aria-hidden="true"></div>' +
      '<div class="modal-head">' +
        '<div class="mh-main">' +
          '<div class="modal-badges">' +
            targetBadges(g, 4) +
            '<span class="badge badge-field" style="--f: var(--f-' + esc(g.field) + ')">' + esc(field.label) + '</span>' +
            '<span class="badge badge-region">' + esc(regionText) + '</span>' +
          '</div>' +
          '<h3 class="modal-title" id="modalTitle">' + esc(g.name) + '</h3>' +
          '<p class="modal-org">' + esc(g.org) + '</p>' +
        '</div>' +
        '<button type="button" class="icon-btn modal-close" id="modalClose" aria-label="상세 닫기">' + I.close + '</button>' +
      '</div>' +
      '<div class="modal-body" id="modalBody">' +
        '<div class="benefit-panel">' +
          '<div class="bp-head">' + ddayHTML(st) + '<span class="bp-kind' + kindClass(g) + '">' + esc(kindLabel(g)) + '</span></div>' +
          '<div class="bp-benefit">' + esc(g.benefit) + '</div>' +
          (g.benefitNote ? '<div class="bp-note">' + esc(g.benefitNote) + '</div>' : '') +
          '<div class="bp-grid">' +
            '<div class="bp-cell"><span>접수 마감</span><b>' + esc(deadlineText(g, st)) + '</b></div>' +
            '<div class="bp-cell"><span>접수 시작</span><b>' + esc(startText(g)) + '</b></div>' +
            '<div class="bp-cell"><span>지역</span><b>' + esc(regionText) + '</b></div>' +
            '<div class="bp-cell"><span>공식 신청처</span><b>' + esc(g.applySite) + '</b></div>' +
          '</div>' +
        '</div>' +

        '<div class="modal-section"><h4>💰 지원 내용</h4><p class="modal-text">' + esc(g.support) + '</p></div>' +
        '<div class="modal-section"><h4>🧑‍🤝‍🧑 지원 대상</h4><p class="modal-text">' + esc(g.targetDesc) + '</p></div>' +
        '<div class="modal-section"><h4>✅ 자격요건 체크리스트</h4><ul class="check-list">' +
          (g.requirements || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') +
        '</ul></div>' +
        '<div class="modal-section"><h4>📄 필요 서류</h4><ul class="doc-list">' +
          (g.documents || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') +
        '</ul></div>' +
        '<div class="modal-section"><h4>🧭 신청 절차</h4><ol class="step-list">' +
          (g.procedure || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') +
        '</ol></div>' +
        '<div class="modal-section"><h4>⚠️ 주의사항</h4><ul class="caution-list">' +
          (g.cautions || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') +
        '</ul></div>' +
        '<div class="modal-section"><h4>🔗 공식 신청처 · 공고 원문</h4>' +
          '<div class="apply-box">' +
            '<div class="ab-text"><b>' + esc(g.applyMethod) + '</b><br><code>' + esc(g.url) + '</code></div>' +
            '<a class="btn btn-sm btn-primary js-official" href="' + esc(g.url) + '" target="_blank" rel="noopener noreferrer" data-id="' + esc(g.id) + '">공식 공고 보기 ' + I.arrow + '</a>' +
          '</div>' +
        '</div>' +
        affiliateBoxHTML(g) +
        (adConfigured('DETAIL') ? '<div class="modal-section ad-slot" data-ad-slot="DETAIL" aria-label="광고"></div>' : '') +
        '<p class="modal-meta">기준 시각: ' + esc(fmtDateTime(state.data.meta.updatedAt)) + ' 스냅샷 · ' + esc(state.data.meta.dataNotice || '') + '</p>' +
      '</div>' +
      '<div class="modal-foot">' +
        '<div class="mf-actions">' +
          '<a class="btn btn-primary js-official" href="' + esc(g.url) + '" target="_blank" rel="noopener noreferrer" data-id="' + esc(g.id) + '">공식 신청 페이지로 이동 ' + I.arrow + '</a>' +
          '<button type="button" class="btn btn-outline btn-icon js-share" data-id="' + esc(g.id) + '" aria-label="공유" title="공유">' + I.share + '</button>' +
          '<button type="button" class="btn btn-outline btn-icon' + (isBm ? ' is-on' : '') + '" id="modalBookmark" data-id="' + esc(g.id) + '" aria-pressed="' + isBm + '" aria-label="' + (isBm ? '찜 해제' : '찜하기') + '">' + (isBm ? I.heartFill.replace('class="ico-fill"', '') : I.heartLine.replace('class="ico-line"', '')) + '</button>' +
        '</div>' +
        '<p class="mf-disclosure">' + esc(disclosure) + '</p>' +
      '</div>';
  }

  function openModal(id, opts) {
    var g = byId(id);
    if (!g || !modalEl) return;
    state.modalId = id;
    state.lastFocused = document.activeElement;
    modalEl.innerHTML = modalHTML(g);
    var adEl = modalEl.querySelector('.ad-slot[data-ad-slot="DETAIL"]');
    fillAdSlot(adEl);
    backdrop.hidden = false;
    requestAnimationFrame(function () { backdrop.classList.add('is-open'); });
    document.body.classList.add('modal-open');
    var closeBtn = modalEl.querySelector('#modalClose');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
    if (!opts || !opts.fromUrl) {
      try {
        var u = new URL(location.href);
        u.searchParams.set('grant', id);
        history.replaceState(null, '', u.toString());
      } catch (e) { /* noop */ }
    }
    track('view_grant', { item_id: g.id, item_name: g.name });
  }

  function closeModal() {
    if (!modalEl || backdrop.hidden) return;
    backdrop.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    var id = state.modalId;
    state.modalId = null;
    try {
      var u = new URL(location.href);
      u.searchParams.delete('grant');
      history.replaceState(null, '', u.toString());
    } catch (e) { /* noop */ }
    setTimeout(function () { backdrop.hidden = true; modalEl.innerHTML = ''; }, 220);
    if (state.lastFocused && typeof state.lastFocused.focus === 'function') {
      try { state.lastFocused.focus({ preventScroll: true }); } catch (e2) { /* noop */ }
    }
    if (id) track('close_detail', { item_id: id });
  }

  /* ---------- 이벤트 연결 ---------- */
  var backdrop = null, modalEl = null;

  function bindEvents() {
    var grid = $('#dealGrid');
    if (grid) {
      grid.addEventListener('click', function (e) {
        var bm = e.target.closest('.js-bookmark');
        if (bm) { e.preventDefault(); e.stopPropagation(); toggleBookmark(bm.getAttribute('data-id')); return; }
        var sh = e.target.closest('.js-share');
        if (sh) { e.preventDefault(); e.stopPropagation(); shareGrant(sh.getAttribute('data-id')); return; }
        var card = e.target.closest('.deal-card');
        if (card) openModal(card.getAttribute('data-id'));
      });
      grid.addEventListener('keydown', function (e) {
        if (e.target.classList && e.target.classList.contains('deal-card') && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          openModal(e.target.getAttribute('data-id'));
        }
      });
    }

    var picks = $('#topPicks');
    if (picks) {
      var openPick = function (el) { if (el) openModal(el.getAttribute('data-id')); };
      picks.addEventListener('click', function (e) {
        var p = e.target.closest('.pick');
        if (p) openPick(p);
      });
      picks.addEventListener('keydown', function (e) {
        if (e.target.classList && e.target.classList.contains('pick') && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault(); openPick(e.target);
        }
      });
    }

    // 대상 / 찜 탭
    var tWrap = $('#targetChips');
    if (tWrap) {
      tWrap.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        if (chip.hasAttribute('data-view')) {
          state.view = state.view === 'bookmarks' ? 'all' : 'bookmarks';
          if (state.view === 'bookmarks') { state.target = 'all'; track('view_bookmarks'); }
        } else {
          state.view = 'all';
          state.target = chip.getAttribute('data-target');
        }
        render();
      });
    }
    // 분야
    var fWrap = $('#fieldChips');
    if (fWrap) {
      fWrap.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        state.field = chip.getAttribute('data-field');
        render();
      });
    }
    // 지역
    var rWrap = $('#regionChips');
    if (rWrap) {
      rWrap.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        state.region = chip.getAttribute('data-region');
        render();
      });
    }
    // 검색
    var input = $('#searchInput');
    var clearBtn = $('#searchClear');
    if (input) {
      var timer = null;
      input.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          state.q = input.value;
          if (clearBtn) clearBtn.hidden = !input.value;
          render();
        }, 110);
      });
      input.addEventListener('search', function () { state.q = input.value; render(); });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (input) { input.value = ''; input.focus(); }
        state.q = '';
        clearBtn.hidden = true;
        render();
      });
    }
    // 정렬
    var sortSel = $('#sortSelect');
    if (sortSel) {
      sortSel.addEventListener('change', function () { state.sort = sortSel.value; render(); });
    }
    // 마감된 공고 숨기기
    var hideEnded = $('#hideEnded');
    if (hideEnded) {
      hideEnded.addEventListener('change', function () { state.hideEnded = hideEnded.checked; render(); });
    }
    // 필터 초기화
    var resetBtn = $('#resetFilters');
    if (resetBtn) resetBtn.addEventListener('click', resetAll);
    var emptyReset = $('#emptyReset');
    if (emptyReset) {
      emptyReset.addEventListener('click', function () {
        if (state.view === 'bookmarks') state.view = 'all';
        resetAll();
      });
    }

    // 모달
    backdrop = $('#modalBackdrop');
    modalEl = $('#modal');
    if (backdrop && modalEl) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) closeModal();
      });
      modalEl.addEventListener('click', function (e) {
        if (e.target.closest('#modalClose')) { closeModal(); return; }
        var off = e.target.closest('.js-official');
        if (off) { var og = byId(off.getAttribute('data-id')); track('go_official', { item_id: off.getAttribute('data-id'), item_name: og ? og.name : '' }); return; }
        var sh = e.target.closest('.js-share');
        if (sh) { shareGrant(sh.getAttribute('data-id')); return; }
        var bm = e.target.closest('#modalBookmark');
        if (bm) { toggleBookmark(bm.getAttribute('data-id')); return; }
      });
      document.addEventListener('keydown', function (e) {
        if (backdrop.hidden) return;
        if (e.key === 'Escape') { closeModal(); return; }
        if (e.key === 'Tab') {
          var focusables = $all('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])', modalEl)
            .filter(function (el) { return el.offsetParent !== null; });
          if (!focusables.length) return;
          var first = focusables[0], last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      });
    }
  }

  function resetAll() {
    state.target = 'all'; state.field = 'all'; state.region = 'all'; state.view = 'all';
    state.q = ''; state.sort = 'deadline'; state.hideEnded = true;
    var input = $('#searchInput'); if (input) input.value = '';
    var clearBtn = $('#searchClear'); if (clearBtn) clearBtn.hidden = true;
    var sortSel = $('#sortSelect'); if (sortSel) sortSel.value = 'deadline';
    var hideEnded = $('#hideEnded'); if (hideEnded) hideEnded.checked = true;
    render();
  }

  /* ---------- 데이터 로드 ---------- */
  function hydrate(data) {
    state.data = data;
    state.grants = data.grants || [];
    (data.targets || []).forEach(function (t) { state.targetById[t.id] = t; });
    (data.fields || []).forEach(function (f) { state.fieldById[f.id] = f; });
    (data.regions || []).forEach(function (r) { state.regionById[r.id] = r; });

    var meta = data.meta || {};
    var e1 = $('#heroEyebrowText');
    if (e1 && meta.dateLabel) e1.textContent = meta.dateLabel + ' · ' + fmtDateTime(meta.updatedAt).slice(-5) + ' 기준 업데이트';
    var e2 = $('#dataNoticeText');
    if (e2 && meta.dataNotice) e2.textContent = meta.dataNotice;
    var e3 = $('#footerUpdated');
    if (e3 && meta.updatedAt) e3.textContent = '데이터 기준: ' + fmtDateTime(meta.updatedAt) + ' 스냅샷';

    renderStats();
    renderPicks();
    render();
  }

  function loadData() {
    var path = CFG.DATA_PATH || 'data/grants.json';
    return fetch(path, { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) { hydrate(data); })
      .catch(function (err) {
        var grid = $('#dealGrid');
        if (grid) {
          grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1">' +
            '<div class="empty-emoji">📡</div><h3>공고 데이터를 불러오지 못했습니다</h3>' +
            '<p>' + esc(path) + ' 파일을 확인하거나, 로컬 파일(file://)로 열었다면 간단한 로컬 서버로 열어 주세요.<br>' +
            '<code>python3 -m http.server 8000</code> → <code>http://localhost:8000/</code></p></div>';
        }
        var countEl = $('#resultsCount');
        if (countEl) countEl.textContent = '데이터 로드 실패';
        if (window.console) console.error('[지원레이더] grants.json 로드 실패:', err);
      });
  }

  /* ---------- 부트 ---------- */
  function boot() {
    loadBookmarks();
    bindEvents();
    fillStaticAdSlots();
    loadData().then(function () {
      try {
        var params = new URLSearchParams(location.search);
        var qParam = params.get('q');
        if (qParam) {
          state.q = qParam;
          var inputEl = $('#searchInput');
          if (inputEl) inputEl.value = qParam;
          var clearEl = $('#searchClear');
          if (clearEl) clearEl.hidden = false;
          render();
        }
        var grantId = params.get('grant');
        if (grantId && byId(grantId)) openModal(grantId, { fromUrl: true });
      } catch (e) { /* noop */ }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
