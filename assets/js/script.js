(function () {
  var navEl = document.getElementById('nav');
  var scrollProgressEl = document.getElementById('scrollProgress');
  var btn = document.getElementById('hamburgerBtn');
  var menu = document.getElementById('navMenu');
  var body = document.body;

  var navCloseTimer = 0;

  var mqMobile = window.matchMedia('(max-width: 768px)');
  var menuScrolled = false;
  var menuWarmed = false;

  menu.inert = true;

  var themeToggle = document.getElementById('themeToggle');
  var themeLabelMobile = document.getElementById('themeLabelMobile');
  var metaTheme = document.querySelector('meta[name="theme-color"]');

  var isDark = document.documentElement.classList.contains('theme-dark');

  function applyTheme(dark, persist) {

    var root = document.documentElement;
    root.classList.add('theme-switching');
    isDark = dark;
    document.documentElement.classList.toggle('theme-dark', dark);
    var label = dark ? 'Light' : 'Dark';

    setRollingText(themeLabelMobile, label);
    if (metaTheme) metaTheme.setAttribute('content', dark ? '#131a26' : '#eef3fb');

    window.RainFluid && window.RainFluid.setTheme(dark);

    if (persist !== false) {
      try { localStorage.setItem('rainmeow-theme', dark ? 'dark' : 'light'); } catch {}
    }
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        root.classList.remove('theme-switching');
      });
    });
  }
  function toggleTheme() {
    applyTheme(!isDark);
  }

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (e) {
    try { if (localStorage.getItem('rainmeow-theme')) return; } catch {}
    applyTheme(e.matches, false);
  });

  themeToggle.addEventListener('click', toggleTheme);

  function menuFocusables() {
    return Array.prototype.slice.call(
      menu.querySelectorAll('a[href], button:not([disabled])')
    );
  }

  var navHidden = false;
  var lastNavY = window.scrollY || 0;
  var navQueued = false;
  function setNavHidden(hide) {
    if (hide === navHidden) return;
    navHidden = hide;
    navEl.classList.toggle('is-hidden', hide);
    if (hide && document.activeElement && navEl.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }
  function onNavScroll() {
    if (navQueued) return;
    navQueued = true;
    requestAnimationFrame(function () {
      navQueued = false;
      var y = window.scrollY || 0;
      if (document.body.classList.contains('nav-open')) { lastNavY = y; return; }
      if (y <= 60) setNavHidden(false);
      else if (y > lastNavY + 6) setNavHidden(true);
      else if (y < lastNavY - 6) setNavHidden(false);
      lastNavY = y;
    });
  }
  window.addEventListener('scroll', onNavScroll, { passive: true });
  onNavScroll();

  function cycleMenuBtnText(opening) {
    var inner = btn.querySelector('.menu-btn-inner');
    btn.setAttribute('aria-label', siteLanguage.translate(opening ? '关闭目录' : '打开目录'));
    if (!inner) return;
    inner.style.transform = opening ? 'translateY(-50%)' : 'translateY(0)';
  }

  function setRollingText(el, text) {
    if (!el) return;
    var track = el.querySelector('.menu-roll-track');
    if (!track) { el.textContent = text; return; }

    for (var i = 0; i < track.children.length; i++) track.children[i].textContent = text;
  }
  function seedRollingText(el) {
    if (!el || el.querySelector('.menu-roll-track')) return;
    var label = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!label) return;
    var track = document.createElement('span');
    track.className = 'menu-roll-track';
    var line = document.createElement('span');
    line.className = 'menu-roll-line';
    line.textContent = label;
    var copy = line.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    track.appendChild(line);
    track.appendChild(copy);
    el.textContent = '';
    el.appendChild(track);
  }
  (function seedMenuRollingText() {
    var els = menu.querySelectorAll('.menu-link-text, .menu-tool-label');
    for (var i = 0; i < els.length; i++) seedRollingText(els[i]);
  })();

  /* 导航文字是滚动轨道（两行同字），语言切了要整轨换字。
     语言按钮自己的标签归 i18n.js —— 它要在首绘前就写对，不能等这条 defer 脚本。 */
  const navLabels = Array.from(menu.querySelectorAll('.menu-link-text'), el => {
    const line = el.querySelector('.menu-roll-line');
    return [el, line ? line.textContent : el.textContent];
  });
  function updateNavLanguage() {
    for (const [el, source] of navLabels) setRollingText(el, siteLanguage.translate(source));
    cycleMenuBtnText(menu.classList.contains('open'));
  }
  updateNavLanguage();
  document.addEventListener('site-language', updateNavLanguage);

  function resetCardPose(cards) {

    var i;
    for (i = 0; i < cards.length; i++) cards[i].style.transition = 'none';
    void getComputedStyle(cards[0]).opacity;
    for (i = 0; i < cards.length; i++) cards[i].style.transition = '';
  }
  function openMenu() {

    var wasClosing = body.classList.contains('nav-closing');
    clearTimeout(navCloseTimer);
    body.classList.remove('nav-closing');

    var cards = menu.querySelectorAll('.menu-card');
    if (wasClosing && cards.length) resetCardPose(cards);
    btn.classList.add('open');
    menu.classList.add('open');

    menu.classList.remove('is-warm');
    btn.setAttribute('aria-expanded', 'true');
    cycleMenuBtnText(true);

    menu.setAttribute('aria-hidden', 'false');
    menu.inert = false;

    document.body.classList.add('nav-open');

    if (menuScrolled && mqMobile.matches) { menu.scrollTop = 0; menuScrolled = false; }
    var f = menuFocusables();
    if (f.length) { f[0].focus({ preventScroll: true }); }
  }
  function closeMenu() {
    btn.classList.remove('open');
    menu.classList.remove('open');

    body.classList.add('nav-closing');
    btn.setAttribute('aria-expanded', 'false');
    cycleMenuBtnText(false);

    btn.focus({ preventScroll: true });
    menu.setAttribute('aria-hidden', 'true');
    menu.inert = true;

    document.body.classList.remove('nav-open');
    clearTimeout(navCloseTimer);
    navCloseTimer = setTimeout(function () {
      body.classList.remove('nav-closing');
    }, 520);
  }

  function warmMenu() {
    if (menuWarmed) return;
    if (menu.classList.contains('open')) return;
    if (body.classList.contains('nav-closing')) return;
    menuWarmed = true;
    menu.classList.add('is-warm');
  }

  btn.addEventListener('click', function(e) {
    e.stopPropagation();
    if (menu.classList.contains('open')) { closeMenu(); }
    else { openMenu(); }
  });

  btn.addEventListener('pointerdown', warmMenu, { passive: true });
  btn.addEventListener('focus', warmMenu);

  function idleWarm() {
    if ('requestIdleCallback' in window) {
      requestIdleCallback(warmMenu, { timeout: 2500 });
    } else {
      setTimeout(warmMenu, 1600);
    }
  }
  if (document.readyState === 'complete') idleWarm();
  else window.addEventListener('load', idleWarm, { once: true });

  menu.addEventListener('scroll', function () {
    menuScrolled = menu.scrollTop > 0;
  }, { passive: true });

  menu.addEventListener('click', function(e) {
    if (e.target.closest('a')) { closeMenu(); }
  });

  document.addEventListener('pointerdown', function (e) {
    if (!menu.classList.contains('open')) return;
    var t = e.target;
    if (!t || !t.closest) return;
    if (menu.contains(t)) {
      if (t.closest('.menu-card')) return;
      if (mqMobile.matches) { closeMenu(); }
      return;
    }
    if (btn.contains(t)) return;
    closeMenu();
  }, { passive: true });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || !menu.classList.contains('open')) return;
    var focusables = [btn].concat(menuFocusables());
    if (!focusables.length) return;
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  });
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape' && menu.classList.contains('open')) {
      closeMenu();
    }
  });

  (function () {
    var PTR_KEY = 'rm-ptr';

    var HOVER_SEL = '.nav-brand, .menu-btn';

    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    var px = null, py = null;
    window.addEventListener('pointermove', function (e) {
      px = e.clientX; py = e.clientY;
    }, { passive: true });

    function storePt() {
      if (px === null) return;
      try { sessionStorage.setItem(PTR_KEY, px + ',' + py + ',' + Date.now()); } catch (e) {}
    }
    window.addEventListener('pointerdown', storePt, { passive: true });
    window.addEventListener('pagehide', storePt);

    var raw = null;
    try { raw = sessionStorage.getItem(PTR_KEY); } catch (e) {}
    if (!raw) return;
    var parts = raw.split(',');
    var x = parseFloat(parts[0]), y = parseFloat(parts[1]), t = parseFloat(parts[2]);
    if (!isFinite(x) || !isFinite(y)) return;
    var sameSite = false;
    try {
      sameSite = !!document.referrer && new URL(document.referrer).origin === location.origin;
    } catch (e) {}
    var fresh = isFinite(t) && (Date.now() - t) < 3000;
    if (!sameSite && !fresh) return;
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return;

    px = x; py = y;

    function hitTest() {
      var list = document.querySelectorAll(HOVER_SEL);
      for (var i = 0; i < list.length; i++) {
        var r = list[i].getBoundingClientRect();
        if (r.width > 0 && r.height > 0 &&
            x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return list[i];
      }
      return null;
    }
    var RETRY_MS = 1500;
    var forced = null, done = false, rafId = 0, t0 = performance.now();

    function dropForced() {
      var el = forced;
      forced = null;
      if (!el) return;
      el.classList.remove('is-hover');
      requestAnimationFrame(function () {
        try { el.dispatchEvent(new CustomEvent('rm-resync')); } catch (x) {}
      });
    }
    function detachInput() {
      window.removeEventListener('pointermove', settle, true);
      window.removeEventListener('pointerdown', settle, true);
      window.removeEventListener('touchstart', settle, true);
      window.removeEventListener('keydown', settle, true);
    }
    function inBox(el, cx, cy) {
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 &&
             cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
    }

    function settle(e) {
      done = true;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (!forced) { detachInput(); return; }
      var c = null;
      if (e.type !== 'keydown' && typeof e.clientX === 'number') c = [e.clientX, e.clientY];
      else if (e.touches && e.touches[0]) c = [e.touches[0].clientX, e.touches[0].clientY];
      else if (px !== null) c = [px, py];
      if (c && inBox(forced, c[0], c[1])) return;
      dropForced();
      detachInput();
    }
    window.addEventListener('pointermove', settle, true);
    window.addEventListener('pointerdown', settle, true);
    window.addEventListener('touchstart', settle, true);
    window.addEventListener('keydown', settle, true);

    function attempt() {
      rafId = 0;
      if (done || forced) return;
      var hit = hitTest();
      if (hit) {

        var prev = hit.style.transition;
        hit.style.transition = 'none';
        hit.classList.add('is-hover');
        void hit.offsetWidth;
        hit.style.transition = prev;
        forced = hit;

        try { hit.dispatchEvent(new CustomEvent('rm-hover')); } catch (e) {}
        return;
      }

      if (performance.now() - t0 < RETRY_MS) rafId = requestAnimationFrame(attempt);
    }
    attempt();
  })();

  (function () {

    var PRESS_SEL = '.album-back, .album-nav-link, .dy-expand, ' +
      '.hero-cta, .nav-brand, .menu-btn, ' +
      '.album-tile, .album-shot, .pj-scene.has-link, ' +
      '.menu-tool, .menu-links a';
    var MIN_MS = 180;
    var SLOP = 8;
    if (!window.matchMedia('(hover: none)').matches) return;

    var held = null, t0 = 0, timer = 0, sx = 0, sy = 0;
    function drop(el) { if (el) el.classList.remove('is-press'); }

    function release() {
      if (!held) return;
      var el = held;
      held = null;
      var wait = Math.max(0, MIN_MS - (performance.now() - t0));
      clearTimeout(timer);
      timer = setTimeout(function () { drop(el); }, wait);
    }

    function cancelNow() {
      clearTimeout(timer);
      if (held) { drop(held); held = null; }
    }
    function press(el) {
      clearTimeout(timer);
      if (held && held !== el) drop(held);
      held = el;
      t0 = performance.now();
      el.classList.add('is-press');
    }
    document.addEventListener('pointerdown', function (e) {
      sx = e.clientX; sy = e.clientY;
      var n = e.target;
      var el = n && n.closest ? n.closest(PRESS_SEL) : null;
      if (el) press(el);
      else if (held) release();
    }, { passive: true, capture: true });

    document.addEventListener('pointermove', function (e) {
      if (!held) return;
      if (Math.abs(e.clientX - sx) > SLOP || Math.abs(e.clientY - sy) > SLOP) cancelNow();
    }, { passive: true, capture: true });
    document.addEventListener('pointerup', release, { passive: true, capture: true });
    document.addEventListener('pointercancel', cancelNow, { passive: true, capture: true });
    window.addEventListener('blur', cancelNow);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') cancelNow();
    });
  })();

  (function () {
    var rail = scrollProgressEl;
    if (!rail) return;
    var MIN_THUMB = 0.2;
    var IDLE_MS = 500;
    var FADE_PER_S = 2;

    var MIN_RANGE = 8;

    var trackH = 0;
    var visible = 0;
    var lastMoveAt = -1e9;
    var running = false;
    var lastTs = 0;
    var lastY = 0;
    var wroteOpacity = -1, wroteThumbH = -1, wroteThumbY = -1;

    function measure() {
      trackH = rail.getBoundingClientRect().height || 0;
    }

    function metrics() {
      var de = document.documentElement;
      var max = de.scrollHeight - de.clientHeight;
      var y = window.scrollY || 0;
      if (y < 0) y = 0;
      else if (y > max) y = max;
      return { max: max, y: y };
    }
    function progress(m) {
      return m.max > MIN_RANGE ? Math.min(1, Math.max(0, m.y / m.max)) : 0;
    }
    function paint() {
      if (!trackH) return;
      var thumbH = trackH * MIN_THUMB;
      var thumbY = (trackH - thumbH) * progress(metrics());
      if (thumbH !== wroteThumbH) {
        rail.style.setProperty('--thumb-h', thumbH + 'px');
        wroteThumbH = thumbH;
      }
      if (thumbY !== wroteThumbY) {
        rail.style.setProperty('--thumb-y', thumbY + 'px');
        wroteThumbY = thumbY;
      }
    }

    function hide() {
      lastMoveAt = -1e9;
      running = false;
      lastTs = 0;
      if (visible !== 0) {
        visible = 0;
        rail.style.opacity = 0;
        wroteOpacity = 0;
      }
    }
    function frame(ts) {

      if (!running) return;
      var dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 1 / 60;
      lastTs = ts;
      var target = ts - lastMoveAt < IDLE_MS ? 1 : 0;
      if (visible < target) visible = Math.min(target, visible + FADE_PER_S * dt);
      else if (visible > target) visible = Math.max(target, visible - FADE_PER_S * dt);
      if (visible !== wroteOpacity) {
        rail.style.opacity = visible;
        wroteOpacity = visible;
      }
      paint();
      if (target === 0 && visible === 0) { running = false; lastTs = 0; return; }
      requestAnimationFrame(frame);
    }

    var bornAt = performance.now();
    var SETTLE_MS = 700;
    var userActed = false;
    function markUser() { userActed = true; }
    ['wheel', 'touchstart', 'keydown', 'pointerdown', 'mousedown'].forEach(function (ev) {
      window.addEventListener(ev, markUser, { passive: true, once: true });
    });

    function wake() {
      var m = metrics();

      if (m.max <= MIN_RANGE) { hide(); return; }

      if (m.y === lastY) return;
      lastY = m.y;
      if (!userActed && performance.now() - bornAt < SETTLE_MS) return;
      lastMoveAt = performance.now();
      if (!running) { running = true; lastTs = 0; requestAnimationFrame(frame); }
    }

    measure();
    lastY = metrics().y;
    paint();
    window.addEventListener('scroll', wake, { passive: true });

    window.addEventListener('resize', function () {
      measure();
      var m = metrics();
      lastY = m.y;
      if (m.max <= MIN_RANGE) hide();
      paint();
    }, { passive: true });
  })();

  (function () {
    var hero = document.getElementById('hero');
    if (!hero) return;

    function heroEnter() {
      requestAnimationFrame(function () {
        hero.classList.add('entered');
      });
    }
    if (document.documentElement.classList.contains('page-ready')) {
      heroEnter();
    } else {
      document.addEventListener('pageReady', heroEnter, { once: true });
      window.addEventListener('load', function () {
        setTimeout(heroEnter, 1000);
      }, { once: true });
    }

    var timeEl = document.getElementById('heroTime');
    var dateEl = document.getElementById('heroDate');
    var greetEl = document.getElementById('heroGreet');
    var locEl = document.getElementById('heroLoc');
    var locSepEl = document.getElementById('heroLocSep');
    var clockTimer = null;
    var tickClock = null;

    var buildFmts = null;

    function setText(el, s) { if (el && el.textContent !== s) el.textContent = s; }

    function greetFor(hour) {
      if (hour >= 5 && hour < 11) return '早安呀，新的一天，慢慢来。';
      if (hour >= 11 && hour < 13) return '午安呀，记得好好吃饭。';
      if (hour >= 13 && hour < 18) return '下午好呀，累了就歇一歇。';
      if (hour >= 18 && hour < 23) return '晚上好呀，今天也辛苦了。';
      return '夜深了，早点休息，照顾好自己。';
    }
    if (timeEl && dateEl) {
      var fmtLang;

      var netTz = '';
      var timeFmt, dateFmt, hourFmt;

      buildFmts = function () {
        /* 时钟/日期跟着语言走：中文 24 小时制 + “2026年11月29日星期日”，
           英文 en-GB 的 “Sunday, 29 November 2026”。 */
        var zh = siteLanguage.lang !== 'en';
        fmtLang = zh ? 'zh-CN' : 'en-GB';
        var tz = netTz || undefined;
        timeFmt = new Intl.DateTimeFormat(fmtLang, {
          hour: '2-digit', minute: '2-digit', second: '2-digit',

          hour12: zh ? false : undefined,
          timeZone: tz
        });
        dateFmt = new Intl.DateTimeFormat(fmtLang, {
          year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
          timeZone: tz
        });

        hourFmt = new Intl.DateTimeFormat('en-GB', {
          hour: '2-digit', hour12: false, timeZone: tz
        });
      };
      buildFmts();
      tickClock = function () {
        var now = new Date();
        setText(timeEl, timeFmt.format(now));
        setText(dateEl, dateFmt.format(now));

        if (greetEl) setText(greetEl, siteLanguage.translate(greetFor(parseInt(hourFmt.format(now), 10) % 24)));
      };
      tickClock();
      document.addEventListener('site-language', function () { buildFmts(); tickClock(); });
      clockTimer = setInterval(tickClock, 1000);
    }
    function stopClock() {
      if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
    }
    function startClock() {
      if (!tickClock || clockTimer) return;
      tickClock();
      clockTimer = setInterval(tickClock, 1000);
    }

    if (locEl && tickClock) {
      var GEO_KEY = 'rm-geo-v1';
      var GEO_TTL = 6 * 60 * 60 * 1000;

      var CITY_ZH = {
        'Hong Kong': '香港', 'Kowloon': '九龙', 'Beijing': '北京', 'Shanghai': '上海',
        'Shenzhen': '深圳', 'Guangzhou': '广州', 'Zhuhai': '珠海', 'Macao': '澳门',
        'Macau': '澳门', 'Taipei': '台北', 'Hangzhou': '杭州', 'Chengdu': '成都',
        'Nanjing': '南京', 'Wuhan': '武汉', "Xi'an": '西安', 'Xian': '西安',
        'Singapore': '新加坡', 'Tokyo': '东京', 'Osaka': '大阪', 'Kyoto': '京都',
        'Seoul': '首尔', 'Bangkok': '曼谷', 'Kuala Lumpur': '吉隆坡',
        'London': '伦敦', 'Paris': '巴黎', 'Berlin': '柏林', 'Amsterdam': '阿姆斯特丹',
        'New York': '纽约', 'Los Angeles': '洛杉矶', 'San Francisco': '旧金山',
        'Seattle': '西雅图', 'Chicago': '芝加哥', 'Toronto': '多伦多',
        'Vancouver': '温哥华', 'Sydney': '悉尼', 'Melbourne': '墨尔本'
      };

      function cityLabel(g) {
        if (!g) return '';
        if (siteLanguage.lang === 'en') {
          return g.country === 'HK' ? 'Hong Kong' : g.country === 'MO' ? 'Macao' : g.city;
        }
        if (g.country === 'HK') return '香港';
        if (g.country === 'MO') return '澳门';
        if (g.country === 'CN' && g.city === 'Zhuhai') return '珠海';
        return CITY_ZH[g.city] || g.city || '';
      }
      var currentGeo;
      document.addEventListener('site-language', function () { if (currentGeo) applyGeo(currentGeo); });
      function applyGeo(g) {
        currentGeo = g;
        var label = cityLabel(g);
        if (!label) return;

        if (g.tz && g.tz !== netTz) { netTz = g.tz; buildFmts(); }
        setText(locEl, label);
        locEl.hidden = false;
        if (locSepEl) locSepEl.hidden = false;

        var box = locEl.closest ? locEl.closest('.hero-meta') : null;
        if (box) box.classList.add('has-loc');
        tickClock();
      }
      function readGeoCache() {
        try {
          var raw = sessionStorage.getItem(GEO_KEY);
          if (!raw) return null;
          var c = JSON.parse(raw);
          if (!c || !c.city || !(Date.now() - c.t < GEO_TTL)) return null;
          return c;
        } catch (e) { return null; }
      }
      function writeGeoCache(g) {
        try {
          sessionStorage.setItem(GEO_KEY, JSON.stringify({
            city: g.city, country: g.country, tz: g.tz, t: Date.now()
          }));
        } catch (e) {}
      }
      function geoFetch(url, pick) {
        var ctrl = new AbortController();
        var guard = setTimeout(function () { ctrl.abort(); }, 4000);
        return fetch(url, { signal: ctrl.signal })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) { clearTimeout(guard); return pick(d); })
          .catch(function () { clearTimeout(guard); return null; });
      }

      function fromIpwho(d) {
        if (!d || d.success === false || !d.city) return null;
        return { city: d.city, country: d.country_code, tz: d.timezone && d.timezone.id };
      }
      function fromIpinfo(d) {

        if (!d || d.bogon || !d.city) return null;
        return { city: d.city, country: d.country, tz: d.timezone };
      }
      var GEO_PROVIDERS = [
        ['https://ipwho.is/', fromIpwho],
        ['https://ipinfo.io/json', fromIpinfo]
      ];
      function askGeo(i) {
        if (i >= GEO_PROVIDERS.length) return Promise.resolve(null);
        return geoFetch(GEO_PROVIDERS[i][0], GEO_PROVIDERS[i][1]).then(function (g) {
          return g || askGeo(i + 1);
        });
      }
      var cached = readGeoCache();
      if (cached) {
        applyGeo(cached);
      } else {
        askGeo(0).then(function (g) {
          if (!g) return;
          writeGeoCache(g);
          applyGeo(g);
        });
      }
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) startClock();
        else stopClock();
      }).observe(hero);
    }
  })();

  (function () {
    var tiles = document.querySelectorAll('.game-tile');
    if (!tiles.length) return;
    if (!('PointerEvent' in window)) return;

    var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    function readVar(el, name, fb) {
      var v = getComputedStyle(el).getPropertyValue(name).trim();
      return v || fb;
    }
    function tfAt(tile, scaleVal) {
      var wrap = tile.closest('.game-tile-wrap');
      var hovered = fine && !!(wrap && wrap.matches(':hover'));
      var tilt = hovered ? '0deg' : readVar(tile, '--gt-tilt', '0deg');
      var x = hovered ? '0px' : readVar(tile, '--gt-x', '0px');
      var y = hovered ? readVar(tile, '--gt-hover-y', '-8px') : readVar(tile, '--gt-y', '0px');
      return 'rotate(' + tilt + ') translateX(' + x + ') translateY(' + y + ') scale(' + scaleVal + ')';
    }
    Array.prototype.forEach.call(tiles, function (tile) {
      var pressAnim = null, releaseAnim = null, pressed = false;

      function release(quick) {
        if (!pressed) return;
        pressed = false;
        var from = getComputedStyle(tile).transform;
        if (pressAnim) { pressAnim.cancel(); pressAnim = null; }
        var to = tfAt(tile, 1);
        lastTo = to;
        releaseAnim = tile.animate([
          { transform: from, offset: 0 },
          { transform: to, offset: 1 }
        ], { duration: quick ? 120 : 280, easing: quick ? 'ease-out' : 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
        releaseAnim.onfinish = function () { releaseAnim = null; };
      }

      var lastTo = '';
      function retargetRelease() {
        if (!releaseAnim || pressed) return;
        var to = tfAt(tile, 1);
        if (to === lastTo) return;
        lastTo = to;
        var from = getComputedStyle(tile).transform;
        releaseAnim.cancel();
        releaseAnim = tile.animate([
          { transform: from, offset: 0 },
          { transform: to, offset: 1 }
        ], { duration: 280, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
        releaseAnim.onfinish = function () { releaseAnim = null; };
      }
      tile.addEventListener('pointerenter', retargetRelease);
      tile.addEventListener('pointerleave', retargetRelease);
      tile.addEventListener('pointerdown', function (e) {

        if (e && e.button !== undefined && e.button !== 0) return;
        if (pressed) return;
        pressed = true;

        if (releaseAnim) { releaseAnim.cancel(); releaseAnim = null; }
        var from = getComputedStyle(tile).transform;
        pressAnim = tile.animate([
          { transform: from, offset: 0 },
          { transform: tfAt(tile, 0.97), offset: 1 }
        ], { duration: 60, easing: 'ease-out', fill: 'forwards' });
      });
      window.addEventListener('pointerup', function () { release(false); });
      window.addEventListener('pointercancel', function () { release(true); });
    });
  })();

  (function () {
    var cards = document.querySelectorAll('.contact-card');
    if (!cards.length) return;
    if (!('PointerEvent' in window)) return;
    var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    function tfAt(card, scaleVal) {
      var hovered = fine && card.matches(':hover');
      return 'translateY(' + (hovered ? '-4px' : '0px') + ') scale(' + scaleVal + ')';
    }
    Array.prototype.forEach.call(cards, function (card) {
      var pressAnim = null, releaseAnim = null, pressed = false;
      function release(quick) {
        if (!pressed) return;
        pressed = false;
        var from = getComputedStyle(card).transform;
        if (pressAnim) { pressAnim.cancel(); pressAnim = null; }
        var to = tfAt(card, 1);
        lastTo = to;
        releaseAnim = card.animate([
          { transform: from, offset: 0 },
          { transform: to, offset: 1 }
        ], { duration: quick ? 120 : 280, easing: quick ? 'ease-out' : 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
        releaseAnim.onfinish = function () { releaseAnim = null; };
      }

      var lastTo = '';
      function retargetRelease() {
        if (!releaseAnim || pressed) return;
        var to = tfAt(card, 1);
        if (to === lastTo) return;
        lastTo = to;
        var from = getComputedStyle(card).transform;
        releaseAnim.cancel();
        releaseAnim = card.animate([
          { transform: from, offset: 0 },
          { transform: to, offset: 1 }
        ], { duration: 280, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
        releaseAnim.onfinish = function () { releaseAnim = null; };
      }
      card.addEventListener('pointerenter', retargetRelease);
      card.addEventListener('pointerleave', retargetRelease);
      card.addEventListener('pointerdown', function (e) {

        if (e && e.button !== undefined && e.button !== 0) return;
        if (pressed) return;
        pressed = true;

        if (releaseAnim) { releaseAnim.cancel(); releaseAnim = null; }
        var from = getComputedStyle(card).transform;
        pressAnim = card.animate([
          { transform: from, offset: 0 },
          { transform: tfAt(card, 0.97), offset: 1 }
        ], { duration: 60, easing: 'ease-out', fill: 'forwards' });
      });
      window.addEventListener('pointerup', function () { release(false); });
      window.addEventListener('pointercancel', function () { release(true); });
    });
  })();

  (function () {
    var goTop = false;
    try {
      goTop = sessionStorage.getItem('rm-top-on-load') === '1';
      if (goTop) sessionStorage.removeItem('rm-top-on-load');
    } catch (e) {}

    if (goTop) {

      try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) {}
      function pin() { if ((window.scrollY || 0) > 0) window.scrollTo(0, 0); }
      document.addEventListener('pageReady', function () { setTimeout(pin, 0); });
      window.addEventListener('load', function () { setTimeout(pin, 100); });
    } else {

      try { if ('scrollRestoration' in history) history.scrollRestoration = 'auto'; } catch (e) {}
    }

    (function () {
      var POS_KEY = 'rm-pos';
      var MAX_DELTA = 2;

      var settled = false;
      function markSettled() { settled = true; }

      ['wheel', 'touchstart', 'mousedown', 'pointerdown'].forEach(function (ev) {
        window.addEventListener(ev, markSettled, { once: true, passive: true });
      });
      window.addEventListener('keydown', function (e) {
        if (!e.metaKey && !e.ctrlKey) markSettled();
      }, { once: true, passive: true });
      window.addEventListener('load', function () {
        var a = null;
        (function step() {
          var y = Math.round(window.scrollY || 0);
          if (a === y) { markSettled(); return; }
          a = y;
          requestAnimationFrame(step);
        })();
      });
      setTimeout(markSettled, 4000);

      function posStr(authoritative) {
        if (!settled) return;
        try {
          sessionStorage.setItem(POS_KEY,
            location.pathname + '|' + Math.round(window.scrollY || 0) + (authoritative ? '|u' : ''));
        } catch (e) {}
      }
      if (goTop) {
        try { sessionStorage.removeItem(POS_KEY); } catch (e) {}
        return;
      }

      var posTimer = null;
      window.addEventListener('scroll', function () {
        if (posTimer !== null) return;
        posTimer = setTimeout(function () { posTimer = null; posStr(false); }, 250);
      }, { passive: true });
      window.addEventListener('pagehide', function () { posStr(true); });
      window.addEventListener('beforeunload', function () { posStr(true); });

      var navType = '';
      try {
        var navEntry = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
        navType = navEntry ? navEntry.type : '';
      } catch (e) {}
      if (navType !== 'reload') return;
      var raw = null;
      try { raw = sessionStorage.getItem(POS_KEY); } catch (e) {}
      if (!raw) return;
      var parts = raw.split('|');
      if (parts.length < 2 || parts[0] !== location.pathname) return;
      var want = parseInt(parts[1], 10);
      if (isNaN(want) || want < 0) return;
      var authoritative = parts[2] === 'u';

      if (!authoritative && want === 0) return;

      function correct() {
        var cur = window.scrollY || 0;
        if (Math.abs(cur - want) <= MAX_DELTA) return;
        if (!authoritative && cur !== 0) return;
        var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (max <= 0) return;
        window.scrollTo(0, Math.min(want, max));
        window.__rmFallbackRestored = want;
      }
      requestAnimationFrame(correct);

      var taken = false;
      ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (ev) {
        window.addEventListener(ev, function () { taken = true; }, { once: true, passive: true });
      });
      window.addEventListener('load', function () {
        requestAnimationFrame(function () {
          if (taken) return;
          var cur = window.scrollY || 0;
          if (Math.abs(cur - want) <= MAX_DELTA) return;
          if (!authoritative && cur !== 0) return;
          var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          if (max <= 0) return;
          window.scrollTo(0, Math.min(want, max));
          window.__rmFallbackRestored = want;
        });
      });
    })();

    var brand = document.querySelector('.nav-brand');
    if (brand) {
      brand.addEventListener('click', function (e) {
        var isIndex = location.pathname === '/' ||
          location.pathname.toLowerCase().endsWith('/index.html');
        if (!isIndex) return;
        e.preventDefault();
        try { sessionStorage.setItem('rm-top-on-load', '1'); } catch (err) {}
        location.reload();
      });
    }
  })();
})();
