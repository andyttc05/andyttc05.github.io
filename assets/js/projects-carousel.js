// Pointer, wheel and keyboard navigation share the same settling animation.
(function () {
  var root = document.getElementById('projectScenes');
  if (!root) return;
  var stage = root.querySelector('.pj-stage');

  var PROJECTS = [
    {
      /* 最新项目排最前（no 也随之重排，标签上的 01 就是它） */
      no: '01',
      title: 'US Momentum Terminal',
      /* caption 是**立牌上**那一行（照片底下只放得下一句）；
         desc 是详情行里的完整介绍。两者都照仓库 README 说，不加戏。 */
      caption: '美股筛选、动量排名与策略回测',
      desc: '一个面向美股市场的量化投资研究平台，提供股票筛选、动量排名、系统化投资组合构建及历史策略回测功能。',
      tags: ['React', 'Vite', 'Python', 'pandas', 'NumPy'],
      img: '../assets/images/projects/evernight.webp',
      live: 'https://andyttc05.github.io/us-momentum-terminal/',
      link: 'https://github.com/andyttc05/us-momentum-terminal'
    },
    { no: '02', title: 'my-first-repo', caption: '学习 Git & GitHub 的第一个仓库', desc: '学习 Git & GitHub 的第一个仓库', img: '../assets/images/projects/castorice.webp?v=2', link: 'https://github.com/andyttc05/my-first-repo' },
    { no: '03', title: 'andyttc05.github.io', caption: '个人网站 · 你正看着的这个站点', desc: '个人网站 · 你正看着的这个站点', img: '../assets/images/projects/hyacine.webp?v=2', link: 'https://github.com/andyttc05/andyttc05.github.io' },
  ];

  /* 立牌上的说明是**逐字**弹出的（.pj-scene__caption-char 靠 --i 排动画延迟），
     所以英文得按词切块：整词不折行，字还是一个一个出场。 */
  function setCaption(caption, text) {
    if (caption.dataset.text === text) return;
    caption.dataset.text = text;
    caption.replaceChildren();
    var index = 0;
    for (var word of text.split(/(\s+)/)) {
      var group = document.createElement('span');
      if (/^[a-z0-9]/i.test(word)) group.style.whiteSpace = 'nowrap';
      for (var letter of word) {
        var ch = document.createElement('span');
        ch.className = 'pj-scene__caption-char';
        ch.style.setProperty('--i', index++);
        ch.textContent = letter;
        group.appendChild(ch);
      }
      caption.appendChild(group);
    }
  }

  /* 详情行：名字 + 完整介绍 + 技术栈 + 两个外链。语言切换时整条重写。
     名字原样给（都是仓库名/项目名，不翻译）。 */
  var details = document.getElementById('projectDetails');
  var shown = null;

  function updateDetails(project) {
    if (!details || shown === project) return;
    shown = project;
    details.querySelector('.project-details-name').textContent = project.title;
    details.querySelector('.project-details-tags').textContent = (project.tags || []).join(' · ');
    var live = details.querySelector('.project-live');
    live.hidden = !project.live;
    if (project.live) live.href = project.live;
    live.textContent = siteLanguage.translate('打开应用') + ' ↗';
    details.querySelector('.project-repo').href = project.link;
  }

  document.addEventListener('site-language', function () {
    shown = null;
    /* 复用中的立牌不会被重建 ⇒ 这些文字得自己再写一遍 */
    for (var i = 0; i < slots.length; i++) syncSceneText(slots[i].el, PROJECTS[wrapIdx(slots[i].j)]);
    render();
  });

  /* 立牌上所有"跟着语言走"的文字都过这一处（重用旧立牌时也要能重写）。
     完整介绍不占版面，挂在卡片的 title / aria-label 上。 */
  function syncSceneText(el, p) {
    var full = siteLanguage.translate(p.desc);
    el.querySelector('.pj-scene__rail-title').textContent = p.title;
    el.querySelector('.pj-scene__rail-eyebrow').textContent = siteLanguage.translate(p.link ? '仓库' : '草稿');
    setCaption(el.querySelector('.pj-scene__caption'), siteLanguage.translate(p.caption));
    if (el._full !== full) {
      el._full = full;
      el.title = full;
      el.setAttribute('aria-label', p.title + ' — ' + full);
    }
  }

  var ST = 280;

  var probeEl = null;
  function stepProbe() {
    if (!probeEl) {
      probeEl = document.createElement('div');
      probeEl.setAttribute('aria-hidden', 'true');
      probeEl.style.cssText = 'position:absolute;left:-9999px;top:0;height:0;width:var(--pj-step)' +
        ';visibility:hidden;pointer-events:none';
      root.appendChild(probeEl);
    }
    return probeEl.getBoundingClientRect().width;
  }
  function measure() {
    var v = stepProbe();
    if (!isFinite(v) || v <= 0) {

      var sc = stage.querySelector('.pj-scene');
      var rail = sc && sc.querySelector('.pj-scene__rail');
      if (sc && rail) {
        var railGap = 20;
        var rightPx = parseFloat(getComputedStyle(rail).right);
        if (isFinite(rightPx) && rightPx > sc.offsetWidth) railGap = rightPx - sc.offsetWidth;
        v = sc.offsetWidth + rail.offsetWidth + 2 * railGap;
      }
    }
    ST = (isFinite(v) && v > 0) ? v : 280;
  }
  function step() { return ST; }

  var WOBBLE = [
    { x: -21, y: -7, r: -5.5 },
    { x:   9, y:  5, r:  3.0 },
    { x:  23, y: -2, r:  6.5 },
    { x:  -7, y:  7, r: -2.5 }
  ];

  function setStickerWobble(el, idx) {
    if (!el) return;
    var w = WOBBLE[((idx % WOBBLE.length) + WOBBLE.length) % WOBBLE.length];
    if (el._wob === w) return;
    el._wob = w;
    el.style.translate = 'calc(-50% + ' + w.x + '%) calc(-50% + ' + w.y + '%)';
    el.style.rotate = w.r + 'deg';
  }

  var PAGE_PER_GESTURE = !/[?&]cpages=0/.test(location.search);
  var FLICK_V = 0.6;

  var FOLLOW_KNEE = 0.7;
  function originSlot(v) {
    var st = step();
    return Math.round(v / st) * st;
  }

  function railClamp(pos, base) {
    if (!PAGE_PER_GESTURE) return pos;
    var st = step();
    var d = pos - base;
    var ad = Math.abs(d);
    if (ad <= st * FOLLOW_KNEE) return pos;
    var u = ad / st;
    var tail = 1 - FOLLOW_KNEE;
    var sat = st * (1 - tail * Math.exp(-(u - FOLLOW_KNEE) / tail));
    return base + (d < 0 ? -sat : sat);
  }

  var PHOTO_DRAG = !/[?&]cphoto=0/.test(location.search);

  var SOFT_RAW = (location.search.match(/[?&]csoft=([^&]*)/) || [])[1];
  var SOFT_WALL = SOFT_RAW === 'wall';
  var SOFT_FOLLOW = SOFT_RAW !== '0';
  var CAR_COMMIT_FRAC = 0.22;
  var CAR_COMMIT_MIN = 46;
  var CAR_COMMIT_MAX = 110;
  var CAR_FOLLOW_FRAC = 0.09;
  function carCommitDist(st) {
    return Math.max(CAR_COMMIT_MIN, Math.min(st * CAR_COMMIT_FRAC, CAR_COMMIT_MAX));
  }
  function carFollowCap(st) { return Math.max(12, Math.round(st * CAR_FOLLOW_FRAC)); }

  function carFollow(d, st) {
    var cap = carFollowCap(st);
    var v = d * (cap / carCommitDist(st));
    return v > cap ? cap : (v < -cap ? -cap : v);
  }

  function photoFollow(pos, base, stepping) {
    if (!PAGE_PER_GESTURE) return pos;
    if (!PHOTO_DRAG || !stepping) return railClamp(pos, base);
    return base + carFollow(pos - base, step());
  }

  function instantReturn(target) {
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = null; }
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    FIN = null; lastFrameT = 0; dragVel = 0;
    x = xTarget = target;
    render();
  }

  function returnTo(target) {
    if (!SLOT_ANIM) { instantReturn(target); return; }
    startFinish(target, 0, FIN_TMAX_RETURN);
  }
  function slotAnchor() {

    var v = FIN ? FIN.to : (raf ? xTarget : x);
    return originSlot(v);
  }
  function pageLanding(base, pos, vel) {
    var st = step();
    var k = Math.round((pos - base) / st);
    if (k > 1) k = 1; else if (k < -1) k = -1;
    if (k === 0 && Math.abs(vel) >= FLICK_V) k = vel > 0 ? 1 : -1;
    return base + k * st;
  }

  var n = PROJECTS.length;
  var slots = [];
  var pool = [];
  var RENDER_RANGE = 2.4;

  var CLICK_MAX_U = 2.4;

  var CLICK_SLOP = 24;

  var STEP_K = 0.15;
  var x = 0, xTarget = 0;
  var raf = null;
  var tapSlotJ = -1;
  var tapHit = false;

  var tapU = -1;
  var tapWasAnimating = false;
  var lastInputT = 0;
  var tapInputGap = 1e9;
  var OPEN_IDLE_GATE = 800;
  var dragging = false, dragStartX = 0, dragBaseX = 0;
  var dragOriginSlot = 0;
  var dragEngaged = false;
  var dragTarget = 0, dragRaf = null;
  var dragLastT = 0;

  var dragVel = 0, dragPrevX = NaN, dragPrevT = 0;
  var velSamples = [];

  function wrapIdx(i) { return ((i % n) + n) % n; }

  function fadeInImage(img) {
    img.classList.remove('is-loaded');
    img.classList.add('is-pending');
    var done = function () {
      img.classList.remove('is-pending');
      img.classList.add('is-loaded');
    };
    if (img.complete) { done(); return; }
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  }

  PROJECTS.forEach(function (p) {
    var im = new Image();
    im.src = p.img;
    if (im.decode) im.decode().catch(function () {});
  });

  var SCENE_HTML =
    '<div class="pj-scene__swing">' +
      '<div class="pj-scene__zoomer">' +
      '<div class="pj-scene__rail" aria-hidden="true">' +
        '<span class="pj-scene__rail-dot"></span>' +
        '<span class="pj-scene__rail-eyebrow"></span>' +
        '<span class="pj-scene__rail-line"></span>' +
        '<span class="pj-scene__rail-title"></span>' +
      '</div>' +
      '<div class="pj-scene__card">' +
        '<span class="pj-scene__tape" aria-hidden="true"></span>' +
        '<span class="pj-scene__sticker" aria-hidden="true"></span>' +
        '<div class="pj-scene__frame">' +
          '<img class="pj-scene__image" alt="" decoding="async" draggable="false">' +
        '</div>' +
        '<div class="pj-scene__band">' +
          '<svg class="pj-scene__doodles" viewBox="0 0 720 96" fill="none" preserveAspectRatio="none" aria-hidden="true">' +
            '<path class="pj-scene__doodle-pencil" d="M46 70q13-10 26 0t26 0"/>' +
            '<circle class="pj-scene__doodle-pencil" cx="196" cy="30" r="7"/>' +
            '<path class="pj-scene__doodle-pencil" d="M556 74l24-5m10-4 16-3"/>' +
            '<path class="pj-scene__doodle-accent" d="M660 22l4 10 10 4-10 4-4 10-4-10-10-4 10-4z"/>' +
          '</svg>' +
          '<p class="pj-scene__caption"></p>' +
        '</div>' +
        '<span class="pj-scene__stamp">' +
          '<span class="pj-scene__stamp-text"></span>' +
          '<svg class="pj-scene__stamp-art" viewBox="0 0 104 10" fill="none" aria-hidden="true">' +
            '<path class="pj-scene__stamp-flourish" pathLength="1" d="M2 7q22-6 44-1t56-3"/>' +
          '</svg>' +
        '</span>' +
      '</div>' +
      '</div>' +
    '</div>';

  var pendingEnter = null, enterRaf = null;

  var ENTER_QUIET = 50;
  var ENTER_NEAR = 0.2;

  var lastWheelT = -1e9;

  function railCanEnter() {
    if (dragging) return false;
    var st = step();

    if (!PAGE_PER_GESTURE && performance.now() - lastWheelT < ENTER_QUIET) return false;

    var dest = PAGE_PER_GESTURE ? (FIN ? FIN.to : Math.round(x / st) * st)
                                : (FIN ? FIN.to : xTarget);
    if (Math.abs(dest - Math.round(dest / st) * st) > 1) return false;
    return Math.abs(dest - x) <= ENTER_NEAR * st;
  }
  function enterStart(el) {
    void el.offsetWidth;
    el._enterT = performance.now();
    el.classList.add('is-enter');
  }

  var ENTER_MS = 1100;
  function clearEnter(el) {
    if (el._enterOff) { clearTimeout(el._enterOff); el._enterOff = null; }
    el._enterT = 0;
    el.classList.remove('is-enter');
  }
  function dropEnter(el) {
    if (!el.classList.contains('is-enter')) { el._enterT = 0; return; }
    var left = el._enterT ? ENTER_MS - (performance.now() - el._enterT) : 0;
    if (left <= 0) { clearEnter(el); return; }
    if (el._enterOff) clearTimeout(el._enterOff);
    el._enterOff = setTimeout(function () { el._enterOff = null; clearEnter(el); }, left);
  }

  function flushEnter(schedule) {
    if (!pendingEnter) {
      if (enterRaf) { cancelAnimationFrame(enterRaf); enterRaf = null; }
      return;
    }
    if (!railCanEnter()) {
      if (schedule && !enterRaf) {
        enterRaf = requestAnimationFrame(function () { enterRaf = null; flushEnter(true); });
      }
      return;
    }
    if (enterRaf) { cancelAnimationFrame(enterRaf); enterRaf = null; }
    var pe = pendingEnter;
    pendingEnter = null;
    enterStart(pe);
  }

  function playEnter(el) {
    if (railCanEnter()) { pendingEnter = null; enterStart(el); return; }
    pendingEnter = el;
    flushEnter(true);
  }

  var railMoveT = -1e9, railPrevX = NaN;
  function render() {
    if (!isFinite(railPrevX) || Math.abs(x - railPrevX) >= 0.5) {
      railMoveT = performance.now();
      railPrevX = x;
    }
    var st = step();
    updateDetails(PROJECTS[wrapIdx(Math.round(-x / st))]);
    var jmin = Math.ceil((-RENDER_RANGE * st - x) / st);
    var jmax = Math.floor((RENDER_RANGE * st - x) / st);
    for (var k = slots.length - 1; k >= 0; k--) {
      if (slots[k].j < jmin || slots[k].j > jmax) {

        var pel = slots[k].el;
        pel.classList.remove('is-active');
        clearEnter(pel);
        pel._active = false;
        if (pendingEnter === pel) pendingEnter = null;
        pool.push(pel);
        slots.splice(k, 1);
      }
    }
    for (var j = jmin; j <= jmax; j++) {
      var slot = null;
      for (var s = 0; s < slots.length; s++) {
        if (slots[s].j === j) { slot = slots[s]; break; }
      }
      if (!slot) {
        var el = pool.pop();
        if (!el) {
          el = document.createElement('article');
          el.className = 'pj-scene';
          el.innerHTML = SCENE_HTML;
          stage.appendChild(el);
        }
        var p = PROJECTS[wrapIdx(j)];
        var img = el.querySelector('.pj-scene__image');
        if (img.getAttribute('src') !== p.img) {
          img.setAttribute('src', p.img);
          img.alt = p.title;
          if (img.decode) img.decode().catch(function () {});
          fadeInImage(img);
        }

        el.querySelector('.pj-scene__sticker').textContent = p.no;

        setStickerWobble(el.querySelector('.pj-scene__sticker'), wrapIdx(j));
        el.querySelector('.pj-scene__stamp-text').textContent = p.no + ' / ' + (n < 10 ? '0' : '') + n;

        syncSceneText(el, p);
        el.classList.toggle('has-link', !!p.link);

        el.classList.toggle('pj-scene--raised', wrapIdx(j) % 2 === 1);

        el._zoom = el.querySelector('.pj-scene__zoomer');
        slot = { j: j, el: el, img: img };
        slots.push(slot);
      }
      var m = j * st + x;
      var t = m / st;
      var u = Math.abs(t);

      slot.el._slotJ = j;
      slot.el._slotU = u;

      slot.el.style.transform = 'translateX(' + m + 'px)';
      slot.el._zoom.style.transform = 'scale(' + (1 - 0.06 * Math.min(1, u)).toFixed(3) + ')';
      slot.el.style.opacity = Math.max(0, 1 - 0.57 * u).toFixed(3);
      var zi = Math.max(0, 2 - Math.round(u));
      if (slot.el._zi !== zi) { slot.el._zi = zi; slot.el.style.zIndex = zi; }
      var active = u <= 0.5;
      if (slot.el._active !== active) {
        slot.el._active = active;
        slot.el.classList.toggle('is-active', active);

        if (active) { clearEnter(slot.el); playEnter(slot.el); }
        else { dropEnter(slot.el); if (pendingEnter === slot.el) pendingEnter = null; }
      }
    }

    flushEnter(false);
  }

  var xK = 0.6;
  var xTargetPrev = 0;
  var lastFrameT = 0;

  var FIN = null;
  var lastFinV0 = 0;

  var lastFinVel = 0;

  var FIN_TMAX_SLOT = 300;

  var FIN_TMAX_RETURN = 150;

  var SLOT_ANIM = !/[?&]canim=0/.test(location.search);
  var FIN_TMIN = 140;
  var FIN_VFLOOR = 250;
  var FIN_U0MAX = 2.8;
  function tick(ts) {
    raf = null;
    if (FIN) {
      var f = FIN;

      if (!f.t0) f.t0 = ts - 16.6667;
      var u = (ts - f.t0) / f.T;
      if (u >= 1) {
        FIN = null; lastFrameT = 0; x = xTarget = f.to; render(); return;
      }
      var s = u, s2 = s * s, om = 1 - s;
      var p = (3 * s2 - 2 * s2 * s) + f.u0 * s * om * om;

      lastFinVel = (f.to - f.from) * (om * (6 * s + f.u0 * (1 - 3 * s))) / (f.T / 1000);
      x = xTarget = f.from + (f.to - f.from) * p;
      render();
      raf = requestAnimationFrame(tick);
      return;
    }
    var k = xK;
    if (lastFrameT) {
      var dtF = (ts - lastFrameT) / 16.6667;
      if (dtF > 0) k = 1 - Math.pow(1 - xK, dtF);
    }
    lastFrameT = ts;
    x += (xTarget - x) * k;
    render();
    if (Math.abs(xTarget - x) > 0.5) {
      raf = requestAnimationFrame(tick);
    } else {
      lastFrameT = 0;
      x = xTarget;
      render();
    }
  }

  function stopTick() {
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    FIN = null;
    lastFrameT = 0;
  }

  function animateTo(target, k) {
    cancelCoast();
    FIN = null;
    xK = (k === undefined) ? 0.6 : k;
    if (Math.abs(target - x) < 0.5) { x = xTarget = target; render(); return; }
    xTarget = target;
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function stepTo(dir, k) {
    var st = step();
    if (!SLOT_ANIM) { animateTo(Math.round(x / step()) * step() + dir * step(), k); return; }

    var from = PAGE_PER_GESTURE ? slotAnchor() : Math.round(x / st) * st;
    startFinish(from + dir * st, 0, FIN_TMAX_SLOT);
  }
  function next(k) { stepTo(-1, k); }
  function prev(k) { stepTo(1, k); }

  function cancelCoast() {

  }

  function snapToSlot() {
    var st = step();
    animateTo(Math.round(x / st) * st);
  }
  function snapFromDrag(vel, raw) {

    var st = step();
    if (PAGE_PER_GESTURE && PHOTO_DRAG) {

      var commit = Math.abs(raw) >= carCommitDist(st);
      if (!commit && Math.abs(vel) >= FLICK_V) commit = true;
      if (!commit) { returnTo(dragOriginSlot); return; }
      var dirP = commit && Math.abs(raw) >= carCommitDist(st) ? (raw > 0 ? 1 : -1)
                                                             : (vel > 0 ? 1 : -1);
      startFinish(dragOriginSlot + dirP * st, vel * 1000, FIN_TMAX_SLOT);
      return;
    }
    var nearest = Math.round(x / st) * st;
    var dx = x - nearest, dir = 0;
    if (Math.abs(dx) >= st / 2) dir = dx > 0 ? 1 : -1;
    else if (Math.abs(vel) >= FLICK_V) dir = vel > 0 ? 1 : -1;

    var target = PAGE_PER_GESTURE ? pageLanding(dragOriginSlot, x, vel) : nearest + dir * st;
    startFinish(target, vel * 1000, FIN_TMAX_SLOT);
  }

  function startFinish(target, v0, tmax) {
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    lastFrameT = 0;
    var D = target - x, ad = Math.abs(D);
    if (ad < 0.5 && (!isFinite(v0) || Math.abs(v0) < 40)) {
      FIN = null; x = xTarget = target; render(); return;
    }
    var vIn = (isFinite(v0) && v0 * D > 0) ? Math.min(Math.abs(v0), 4000) : 0;
    var T = Math.round(Math.min(tmax, Math.max(FIN_TMIN, 3000 * ad / Math.max(vIn, FIN_VFLOOR))));
    lastFinV0 = vIn;
    FIN = { t0: 0, from: x, to: target, T: T, u0: Math.min(FIN_U0MAX, vIn * (T / 1000) / ad), v0: vIn };
    xTarget = x;
    raf = requestAnimationFrame(tick);
  }

  function retargetFinish(target, tmax) {
    if (!FIN) return false;
    startFinish(target, lastFinVel, tmax);
    return true;
  }

  root.tabIndex = 0;
  root.addEventListener('keydown', function (e) {
    if (dragging) resetDrag();
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(STEP_K); voidWheelRound(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); next(STEP_K); voidWheelRound(); }
    else if (e.key === 'Enter' && !e.repeat) {
      var project = PROJECTS[wrapIdx(Math.round(-x / step()))];
      if (project.link) window.open(project.link, '_blank', 'noopener');
    }
    lastInputT = Date.now();
  });

  function setDraggingClass(on) {

    stage.classList.toggle('is-dragging', on);
    for (var i = 0; i < slots.length; i++) slots[i].el.classList.toggle('is-dragging', on);
  }
  stage.addEventListener('pointerdown', function (e) {

    tapInputGap = Date.now() - lastInputT;
    lastInputT = Date.now();

    tapWasAnimating = !!(raf || dragRaf);
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = null; }
    cancelCoast();
    if (wheelIdleTimer) { clearTimeout(wheelIdleTimer); wheelIdleTimer = null; }
    wheeling = false;

    var tc = e.target;
    while (tc && tc !== stage && !tc.classList.contains('pj-scene')) tc = tc.parentNode;
    tapHit = !!(tc && tc !== stage && tc._slotJ !== undefined && tc._slotU <= CLICK_MAX_U);
    tapSlotJ = tapHit ? tc._slotJ : -1;
    tapU = (tc && tc !== stage && tc._slotU !== undefined) ? tc._slotU : -1;
    velSamples = [];
    dragVel = 0; dragPrevX = NaN; dragPrevT = 0;
    dragging = true;
    dragEngaged = false;
    dragStartX = e.clientX;
    dragBaseX = x;
    if (stage.setPointerCapture) stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', function (e) {
    if (!dragging) return;

    if (e.buttons === 0) {
      endDrag(e);
      return;
    }

    if (!dragEngaged && Math.abs(e.clientX - dragStartX) > 8) {
      dragEngaged = true;
      stopTick();
      dragBaseX = x;

      dragOriginSlot = PAGE_PER_GESTURE ? slotAnchor() : originSlot(x);
      dragTarget = x;
      dragPrevT = 0; dragPrevX = NaN;
      setDraggingClass(true);
    }
    if (dragEngaged) {

      dragTarget = photoFollow(dragBaseX + (e.clientX - dragStartX), dragOriginSlot);
      if (!dragRaf) { dragLastT = 0; dragRaf = requestAnimationFrame(dragTick); }
    }
    velSamples.push({ t: e.timeStamp, x: e.clientX });
    while (velSamples.length > 1 && e.timeStamp - velSamples[0].t > 40) velSamples.shift();
  });

  var DRAG_K = 0.95;
  function dragTick(ts) {
    dragRaf = null;
    var k = DRAG_K;
    if (dragLastT) {
      var dtF = (ts - dragLastT) / 16.6667;
      if (dtF > 0 && dtF < 4) k = 1 - Math.pow(1 - DRAG_K, dtF);
    }
    dragLastT = ts;
    x += (dragTarget - x) * k;

    if (dragPrevT) {
      var dtSec = (ts - dragPrevT) / 1000;
      if (dtSec > 0 && dtSec < 0.2) dragVel = (x - dragPrevX) / dtSec;
    }
    dragPrevX = x;
    dragPrevT = ts;
    render();
    if (dragging && Math.abs(dragTarget - x) > 0.3) {
      dragRaf = requestAnimationFrame(dragTick);
    } else {

      dragVel = 0;
    }
  }
  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    voidWheelRound();
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = null; }
    setDraggingClass(false);
    var moved = Math.abs(e.clientX - dragStartX);

    while (velSamples.length > 1 && e.timeStamp - velSamples[0].t > 40) velSamples.shift();
    var s0 = velSamples[0], s1 = velSamples[velSamples.length - 1];
    var vTail = (s1 && s0 && s1.t > s0.t && e.timeStamp - s1.t <= 40)
      ? (s1.x - s0.x) / (s1.t - s0.t) : 0;
    var vCard = (isFinite(dragVel) && Math.abs(dragVel) < 6000) ? dragVel / 1000 : 0;
    var vel = (Math.abs(vTail) >= Math.abs(vCard)) ? vTail : vCard;
    velSamples = [];

    if ((!dragEngaged || moved <= CLICK_SLOP) && Math.abs(vel) < 0.5) {

      var j = tapSlotJ;
      var hasJ = tapHit;
      if (!hasJ) {
        var hit = document.elementFromPoint(e.clientX, e.clientY);
        while (hit && hit !== stage && !hit.classList.contains('pj-scene')) hit = hit.parentNode;
        if (hit && hit !== stage && hit._slotJ !== undefined && hit._slotU <= CLICK_MAX_U) {
          j = hit._slotJ; hasJ = true;
        }
      }
      if (hasJ) {

        var stT = step();
        var pj = PROJECTS[wrapIdx(j)];
        var uAtDown = (tapU >= 0) ? tapU : Math.abs((j * stT + x) / stT);

        var isolated = tapInputGap >= OPEN_IDLE_GATE;
        if (pj.link && uAtDown <= 0.5 && !tapWasAnimating && isolated) {
          window.open(pj.link, '_blank', 'noopener');
        } else {

          if (SLOT_ANIM) startFinish(-j * stT, 0, FIN_TMAX_SLOT);
          else animateTo(-j * stT, STEP_K);
          voidWheelRound();
        }
      }
      return;
    }
    snapFromDrag(vel, e.clientX - dragStartX);
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  function resetDrag() {
    if (!dragging) return;
    dragging = false;
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = null; }
    setDraggingClass(false);
    velSamples = [];
  }
  window.addEventListener('blur', resetDrag);
  if (document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) resetDrag();
    });
  }

  var TP_MERGE = 2, TP_ANALYZE = 5, TP_ACC_MIN = 0.6, TP_ACC_MAX = 0.96;
  var TP_SMOOTH = 4, TP_CLIFF = 0.5, TP_CANCEL_JUMP = 2, TP_CANCEL_MIN = 2;
  var TP_END_FLOOR = 300;
  function tpNew() {
    var started = false, momentum = false, lastAbs = 0, willEndMs = TP_END_FLOOR;
    var toMerge = [], points = [], vel = [0, 0], accs = [], startPub = false, negZero = false;
    var timer = null, ratioRun = 0;
    var res = { start: false, momentum: false, cancel: false, cliff: false };
    function reset() {
      if (timer) { clearTimeout(timer); timer = null; }
      started = false; momentum = false; lastAbs = 0; willEndMs = TP_END_FLOOR;
      toMerge = []; points = []; vel = [0, 0]; accs = []; startPub = false; negZero = false;
      ratioRun = 0;
    }
    function start() { reset(); started = true; }
    function end() { started = false; momentum = false; }
    function arm() { if (timer) clearTimeout(timer); timer = setTimeout(end, willEndMs); }
    function rateInRange(f) { return f === 0 ? true : (f >= TP_ACC_MIN && f <= TP_ACC_MAX); }
    function detect() {
      if (accs.length < TP_ANALYZE) return;
      if (negZero) {
        negZero = false;
        if (Math.abs(vel[0]) >= 0.2 || Math.abs(vel[1]) >= 0.2) momentum = true;
      }
      var recent = accs.slice(-TP_ANALYZE), ok = true, i, k;
      for (i = 0; i < recent.length && ok; i++) {
        for (k = 0; k < recent[i].length; k++) if (!rateInRange(recent[i][k])) { ok = false; break; }
      }
      if (ok) momentum = true;
      accs = recent;
    }
    function setWillEnd(dt) {
      var nt = Math.ceil(dt / 10) * 10 * 1.2;
      if (!momentum) nt = Math.max(100, nt * 2);
      willEndMs = Math.min(1000, Math.round(Math.max(nt, TP_END_FLOOR)));
    }
    function merge() {
      if (toMerge.length === TP_MERGE) {
        var d = [0, 0], t = 0, j;
        for (j = 0; j < toMerge.length; j++) { d[0] += toMerge[j][0]; d[1] += toMerge[j][1]; t += toMerge[j][2]; }
        t /= TP_MERGE;
        var prevPoint = points[0];
        points[0] = [d, t];
        if (prevPoint) {
          var dt = t - prevPoint[1];
          if (dt > 0) {
            var v = [d[0] / dt, d[1] / dt];
            accs.push([v[0] / (vel[0] || 1), v[1] / (vel[1] || 1)]);
            vel = v;
            setWillEnd(dt);
          }
        }
        toMerge = [];
        if (!momentum) detect();
      } else if (!startPub && toMerge.length) {
        var l = toMerge[toMerge.length - 1];
        vel = [l[0] / willEndMs, l[1] / willEndMs];
      }
    }
    return {
      reset: reset,
      feed: function (dx, dy, t) {
        var dmax = Math.max(Math.abs(dx), Math.abs(dy));
        res.start = false; res.cancel = false; res.cliff = false;
        if (!started) { start(); res.start = true; }
        else if (momentum && dmax > Math.max(TP_CANCEL_MIN, lastAbs * TP_CANCEL_JUMP)) {
          end(); res.cancel = true; start(); res.start = true;
        }
        if (dmax === 0 && typeof Object.is === 'function' && Object.is(dx, -0)) {
          negZero = true;
          res.momentum = momentum;
          return res;
        }
        if (lastAbs > 0) {
          var r = dmax / lastAbs;
          if (r <= TP_CLIFF && ratioRun >= TP_SMOOTH) { ratioRun = 0; res.cliff = true; }
          else if (r >= 0.7 && r <= 1.0) ratioRun++;
          else ratioRun = 0;
        }
        lastAbs = dmax;
        toMerge.push([dx, dy, t]);
        merge();
        res.momentum = momentum;
        startPub = true;
        arm();
        return res;
      }
    };
  }
  var tp = tpNew();

  var tpWasMomentum = false;
  var W_REARM_LEFT = 0.8;

  var W_CARRY_KEEP = 1000;

  var W_TOUCH_GAP = 60;
  var W_TOUCH_MIN_EV = 4;
  var TOUCH_SPLIT = !/[?&]ctouch=0/.test(location.search);
  var burstN = 0;
  var lastRealT = -1e9;
  var W_NOTCH_MIN = 60;
  var W_NOTCH_GAP = 40;

  var NOTCH_OLD = /[?&]cnotch=1/.test(location.search);
  var wheelNotchy = false;
  var sawFine = false;

  var W_CARRY_MAX = 0.6;

  var wheelSegSpent = false;
  var segs = 0;

  var W_K = 0.95;
  var wheeling = false, wheelBase = 0, wheelAcc = 0, wheelIdleTimer = null;

  var wheelVis = 0;
  var wHist = [];
  var W_IDLE = parseInt((location.search.match(/[?&]cwidle=(\d+)/) || [])[1], 10) || 120;

  function voidWheelRound() {
    if (!PAGE_PER_GESTURE || !PHOTO_DRAG) return;
    wheelBase = slotAnchor();
    wheelAcc = 0; wheelVis = 0; wheelSegSpent = false; burstN = 0;
    sawFine = false;
  }
  function wheelEnd() {
    wheelIdleTimer = null;
    if (!wheeling) return;
    wheeling = false;

    var vIn = 0;
    if (wHist.length >= 2) {
      var h0 = wHist[0], h1 = wHist[wHist.length - 1], dtH = (h1.t - h0.t) / 1000;
      if (dtH > 0.02) vIn = (h1.a - h0.a) / dtH;
    }
    wHist.length = 0;

    var st = step();
    var target;
    if (PAGE_PER_GESTURE) {
      var k = Math.round(wheelAcc / st);

      if (!wheelNotchy) { if (k > 1) k = 1; else if (k < -1) k = -1; }

      target = wheelBase + k * st;
      wheelBase += k * st;

      if (k !== 0) {
        wheelSegSpent = true;
        wheelAcc -= k * st;
        if (!wheelNotchy) {

          var cap = W_CARRY_MAX * carCommitDist(st);
          if (wheelAcc > cap) wheelAcc = cap; else if (wheelAcc < -cap) wheelAcc = -cap;
        }

      }
    } else {
      target = Math.round(x / st) * st;
      wheelBase = 0; wheelAcc = 0;
    }

    wheelVis = 0; burstN = 0;
    if (Math.abs(target - x) > 0.5) {

      if (PAGE_PER_GESTURE && k === 0 && SLOT_ANIM) returnTo(target);
      else startFinish(target, vIn, FIN_TMAX_SLOT);
    }
  }

  function pageTakesWheel(e) {
    var de = document.documentElement;
    var room = de.scrollHeight - de.clientHeight;
    if (room <= 1) return false;
    var dy = e.deltaY, dx = e.deltaX;
    if (!dy || Math.abs(dy) <= Math.abs(dx)) return false;
    var y = window.pageYOffset || de.scrollTop || 0;
    return dy < 0 ? y > 0 : y < room - 1;
  }
  root.addEventListener('wheel', function (e) {

    if (pageTakesWheel(e)) return;
    e.preventDefault();
    e.stopPropagation();

    resetDrag();
    lastInputT = Date.now();
    var tNow = performance.now();
    var wheelGap = tNow - lastWheelT;
    lastWheelT = tNow;

    var d = -e.deltaX - e.deltaY;
    if (e.deltaMode === 1) d *= 20;
    else if (e.deltaMode === 2) d *= step();

    var st1 = step();

    if (PAGE_PER_GESTURE && wheelGap >= W_CARRY_KEEP) {
      wheelBase = slotAnchor();
      wheelAcc = 0; wheelVis = 0; wheelSegSpent = false; burstN = 0;
      segs = 0;
    }

    if (PAGE_PER_GESTURE && !PHOTO_DRAG && Math.abs(x - wheelBase) > st1 * 1.05) {
      wheelBase = slotAnchor();
      wheelAcc = 0; wheelVis = 0;
    }

    var tpRes = tp.feed(d, 0, e.timeStamp);
    var tpNewAction = tpRes.cancel || tpRes.start || (tpRes.cliff && tpWasMomentum);
    tpWasMomentum = tpRes.momentum;

    var realGap = tNow - lastRealT;
    if (!tpRes.momentum) { lastRealT = tNow; }

    if (TOUCH_SPLIT && PAGE_PER_GESTURE && !tpRes.momentum && !wheelNotchy &&
        burstN >= W_TOUCH_MIN_EV && realGap >= W_TOUCH_GAP) {
      tpNewAction = true;
      burstN = 0;
    }

    if (tpNewAction || PAGE_PER_GESTURE && wheelGap >= W_CARRY_KEEP) wheelNotchy = false;

    if (PAGE_PER_GESTURE && wheelGap >= W_CARRY_KEEP) sawFine = false;
    if (tpNewAction) burstN = 0;
    var notchHit = !tpRes.momentum && Math.abs(d) >= W_NOTCH_MIN && wheelGap >= W_NOTCH_GAP;
    if (NOTCH_OLD) {
      if (notchHit) wheelNotchy = true;
    } else {
      if (notchHit && !sawFine) wheelNotchy = true;
      else { sawFine = true; wheelNotchy = false; }
    }

    var exhausted = PAGE_PER_GESTURE &&
      (wheelSegSpent || Math.abs(wheelAcc) >= W_REARM_LEFT * st1);
    if (PAGE_PER_GESTURE && wheeling && exhausted && tpNewAction) {

      var lv = Math.round(wheelAcc / st1);
      if (!wheelNotchy) { if (lv > 1) lv = 1; else if (lv < -1) lv = -1; }
      wheelBase = wheelBase + lv * st1;
      wheelAcc = 0; wheelVis = 0; wHist.length = 0; wheelSegSpent = false;
      segs++;
      if (PHOTO_DRAG && lv !== 0 && Math.abs(wheelBase - x) > 0.5) startFinish(wheelBase, 0, FIN_TMAX_SLOT);
    }
    if (!wheeling) {
      wheeling = true;

      if (!PAGE_PER_GESTURE) { wheelBase = x; wheelAcc = 0; }
      wheelVis = 0;
      wheelSegSpent = false;
      burstN = 0;

      wHist.length = 0;
      segs++;
    }
    wheelAcc += d;
    wheelVis += d;
    if (!tpRes.momentum) burstN++;

    var tNow = performance.now();
    wHist.push({ t: tNow, a: wheelAcc });
    while (wHist.length > 2 && tNow - wHist[0].t > 140) wHist.shift();

    var followPos = photoFollow(wheelBase + wheelVis, wheelBase, wheelNotchy || SOFT_WALL);

    if (SOFT_FOLLOW && PHOTO_DRAG && SLOT_ANIM) {
      if (!retargetFinish(followPos, FIN_TMAX_SLOT)) startFinish(followPos, 0, FIN_TMAX_SLOT);
    }
    else if (PHOTO_DRAG && FIN && SLOT_ANIM) retargetFinish(followPos, FIN_TMAX_SLOT);
    else if (!(PHOTO_DRAG && FIN)) animateTo(followPos, W_K);
    if (wheelIdleTimer) clearTimeout(wheelIdleTimer);
    wheelIdleTimer = setTimeout(wheelEnd, W_IDLE);
  }, { passive: false });

  if (document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { resetDrag(); }
      else {

        if (Math.abs(xTarget - x) > 0.5 && !raf && !dragging && !wheeling) {
          raf = requestAnimationFrame(tick);
        }
      }
    });
  }

  var rTimer = null;
  window.addEventListener('resize', function () {
    if (rTimer) return;
    rTimer = setTimeout(function () { rTimer = null; measure(); render(); }, 150);
  });

  measure();
  render();

})();
