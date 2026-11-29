// The album and post galleries share three reusable image slots.
(function () {
  'use strict';

  var lb = document.getElementById('dyLb');

  if (!lb) return;
  var lbStage = document.getElementById('dyLbStage');
  var lbPrev = document.getElementById('dyLbPrev');
  var lbNext = document.getElementById('dyLbNext');
  var lbDots = document.getElementById('dyLbDots');
  var lbRotate = document.getElementById('dyLbRotate');

  var lbSlotPrev = document.getElementById('dyLbSlotPrev');
  var lbSlotCur = document.getElementById('dyLbSlotCur');
  var lbSlotNext = document.getElementById('dyLbSlotNext');
  var lbSlots = [lbSlotPrev, lbSlotCur, lbSlotNext];

  var lbPhotos = [];
  var lbIndex = 0;
  var lbNode = null;
  var lbPhase = 'idle';
  var lbTo = 0;
  var lbTimer = null;

  var lbSeq = 0;
  var lbWarm = {};
  var background = [];
  var lbLastFocus = null;

  /* 2026-11-29：右上角那枚 × 撤掉了 —— 关箱只有三条路（点空白 / Esc / 触摸下滑）。
     键盘用户落在对话框本体上（`tabindex="-1"`），Esc 照旧能走，见 open() 与 keydown。 */

  var LB_SPEED = (function () {
    var m = /[?&]lbspeed=([0-9.]+)/.exec(location.search);
    var v = m ? parseFloat(m[1]) : 1;
    return (v >= 0.4 && v <= 3) ? v : 1;
  })();

  var LB_GAP = 26;
  var LB_DRAG_MIN = 8;
  var LB_COMMIT_FRAC = 0.22;
  var LB_COMMIT_MAX = 110;
  var LB_COMMIT_MIN = 46;
  var LB_FLICK = 0.45;
  var LB_FLICK_MIN = 12;

  var LB_NUDGE = 32;

  var LB_MS_K = 0.75;

  var LB_OUT_MS = 170 * LB_MS_K;
  var LB_IN_MS = 210 * LB_MS_K;
  var LB_OUT_EASE = 'cubic-bezier(.4,0,.2,1)';
  var LB_IN_EASE = 'cubic-bezier(0,0,.2,1)';

  var lbReduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function lbIsReduced() { return !!(lbReduceMQ && lbReduceMQ.matches); }

  var LB_DRAG_CAP = LB_NUDGE;
  var LB_DRAG_DAMP = LB_NUDGE / LB_COMMIT_MAX;

  var LB_NOTCH_MIN = 60;
  var LB_NOTCH_GAP = 40;
  var lbLastWheelT = 0;

  var LB_WHEEL_MIN = 24;

  var LB_TP_MERGE = 2;
  var LB_TP_ANALYZE = 5;
  var LB_TP_ACC_MIN = 0.6;
  var LB_TP_ACC_MAX = 0.96;
  var LB_TP_SMOOTH = 4;
  var LB_TP_CLIFF = 0.5;
  var LB_TP_CANCEL_JUMP = 2;
  var LB_TP_CANCEL_MIN = 2;

  var LB_TP_END_FLOOR = 300;

  var LB_CLICK_MUTE = 260;

  function lbMs(base) { return lbIsReduced() ? 0 : Math.round(base / LB_SPEED); }

  function lbWarmSrc(src) {
    if (!src || lbWarm[src]) return;
    var im = new Image();
    im.decoding = 'async';
    lbWarm[src] = im;
    im.src = src;
    if (im.decode) im.decode().catch(function () {});
  }

  function lbWarmNear(i) {
    var n = lbPhotos.length;
    if (n < 2) return;
    lbWarmSrc(lbPhotos[lbWrapIdx(i - 1)].src);
    lbWarmSrc(lbPhotos[lbWrapIdx(i + 1)].src);
  }

  function lbPick(ph) {
    if (ph.src) {
      if (!lbWarm[ph.src]) lbWarmSrc(ph.src);
      var im = lbWarm[ph.src];
      im.alt = siteLanguage.translate(ph.alt || '');
      im.draggable = false;
      return im;
    }
    var sp = document.createElement('span');
    sp.className = 'dy-lb-emoji';
    sp.textContent = ph.emoji || '\u{1F5BC}';
    return sp;
  }

  function lbFx(el, tMs, tEase, oMs, oEase, oDelay) {
    el.style.transition = 'transform ' + tMs + 'ms ' + tEase +
                          ', opacity ' + oMs + 'ms ' + oEase +
                          (oDelay ? ' ' + oDelay + 'ms' : '');
  }

  function lbFx0(el) { el.style.transition = 'none'; }

  var lbCap = document.getElementById('dyLbCap');
  var lbCapRows = false;

  function lbCapSpan(cls, text) {
    var n = document.createElement('span');
    n.className = 'dy-lb-cap-' + cls;
    n.textContent = text;
    return n;
  }

  function lbMeasureCap() {
    if (!lbCap || !lbCapRows) { lb.style.setProperty('--lb-cap-h', '0px'); return; }

    var gap = parseFloat(getComputedStyle(lb).getPropertyValue('--lb-cap-gap')) || 12;
    var h = lbCap.getBoundingClientRect().height;
    lb.style.setProperty('--lb-cap-h', (h ? Math.ceil(h + gap) : 0) + 'px');
  }

  function lbSyncCap() {
    if (!lbCap || !lbCapRows) return;
    var p = lbPhotos[lbIndex] || {};
    lbCap.textContent = '';
    if (p.cap) lbCap.appendChild(lbCapSpan('t', p.cap));
    if (p.cap && p.meta) lbCap.appendChild(lbCapSpan('s', '\u00b7'));
    if (p.meta) lbCap.appendChild(lbCapSpan('m', p.meta));

    lbMeasureCap();
  }

  var lbThumbTrack = null;
  var lbThumbK = 0;
  var lbThumbWinL = -1, lbThumbWinR = -1;
  var lbThumbLast = -1;

  var LB_THUMB_MAX = 25, LB_THUMB_FADE = 2, LB_THUMB_BLUR = 2;

  var LB_THUMB_ENTER = 1.5;

  function lbVarPx(name, dflt) {
    var v = parseFloat(getComputedStyle(lb).getPropertyValue(name));
    return isNaN(v) ? dflt : v;
  }

  function lbThumbFit(n) {
    var h = lbVarPx('--lb-thumb-h', 26);
    var w = h * 0.75, gap = 4;
    if (lbThumbTrack) gap = parseFloat(getComputedStyle(lbThumbTrack).columnGap) || gap;
    var cw = lbDots.clientWidth || 0;

    var fit = Math.floor((cw - 8 - (h - w) + gap) / (w + gap));
    var k = Math.min(n, LB_THUMB_MAX, fit);

    if (k < n && k > 5 && k % 2 === 0) k--;
    return Math.max(1, Math.min(n, k));
  }

  function lbThumbWin(a) {
    var n = lbPhotos.length;
    if (n <= lbThumbK) return [0, n - 1];
    var half = (lbThumbK - 1) / 2;
    return [Math.max(0, a - half), Math.min(n - 1, a + half)];
  }

  function lbThumbGap(a) {
    if (!lbThumbTrack) return;
    var q = lbVarPx('--lb-thumb-h', 26) * 0.125, kids = lbThumbTrack.children, k, ii;
    for (k = 0; k < kids.length; k++) {
      ii = Number(kids[k].dataset.i);
      kids[k].style.setProperty('--lb-th-sh', ii === a ? '0px' : (ii < a ? '-' + q + 'px' : q + 'px'));
    }
  }

  function lbThumbShift() {
    if (!lbThumbTrack) return null;
    var cw = lbDots.clientWidth, n = lbPhotos.length, tx, lo, hi;
    var on = lbThumbTrack.querySelector('.dy-lb-thumb.is-on');
    if (!on) return null;
    var a = Number(on.dataset.i);
    var kids = lbThumbTrack.children;

    var hh = lbVarPx('--lb-thumb-h', 26), qq = hh * 0.125;
    var shift = function (i) { return i === a ? 0 : (i < a ? -qq : qq); };
    var vleft = function (i) { return kids[i].offsetLeft + shift(i) - (i === a ? qq : 0); };
    var vwid = function (i) { return i === a ? hh : hh * 0.75; };
    if (n <= lbThumbK) {

      lo = 0; hi = n - 1;
    } else {

      var w = lbThumbWin(a); lo = w[0]; hi = w[1];
    }
    tx = cw / 2 - (vleft(lo) + vleft(hi) + vwid(hi)) / 2;
    lbThumbTrack.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,0,0)';
    return tx;
  }

  function lbThumbEnter(tx, dir) {
    if (!lbThumbTrack) return;
    var hh = lbVarPx('--lb-thumb-h', 26);
    var gap = parseFloat(getComputedStyle(lbThumbTrack).columnGap) || 4;
    var d = (hh * 0.75 + gap) * LB_THUMB_ENTER;
    var st = lbThumbTrack.style;
    st.transition = 'none';
    st.transform = 'translate3d(' + (tx + dir * d).toFixed(1) + 'px,0,0)';
    st.opacity = '0';
    void lbThumbTrack.offsetWidth;
    st.transition = '';
    st.transform = 'translate3d(' + tx.toFixed(1) + 'px,0,0)';
    st.opacity = '1';
  }

  function lbThumbRamp(a) {
    if (!lbThumbTrack) return;
    var kids = lbThumbTrack.children, win = lbPhotos.length > lbThumbK;
    var half = (lbThumbK - 1) / 2, k, d, dist, t;
    for (k = 0; k < kids.length; k++) {
      d = kids[k];
      dist = Math.abs(Number(d.dataset.i) - a);
      if (!win) {
        d.style.removeProperty('--lb-th-t');
        d.style.removeProperty('--lb-th-blur');
        d.classList.remove('is-out');
        continue;
      }
      t = Math.min(1, Math.max(0, (dist - (half - LB_THUMB_FADE)) / LB_THUMB_FADE));
      if (t === 0) {
        d.style.removeProperty('--lb-th-t');
        d.style.removeProperty('--lb-th-blur');
      } else {
        d.style.setProperty('--lb-th-t', String(Math.round((1 - t) * 1000) / 1000));
        d.style.setProperty('--lb-th-blur', (t * LB_THUMB_BLUR).toFixed(2) + 'px');
      }
      d.classList.toggle('is-out', dist > half);
    }
  }

  function lbDotsMark(i) {
    if (!lbThumbTrack) return;
    var kids = lbThumbTrack.children, k;
    for (k = 0; k < kids.length; k++) {
      kids[k].classList.toggle('is-on', Number(kids[k].dataset.i) === i);
    }
    lbThumbGap(i);

    var first = lbThumbWinL < 0;
    var w = lbThumbWin(i);
    var jump = !((w[0] <= lbThumbWinR) && (w[1] >= lbThumbWinL));
    if (jump) lbDots.classList.add('is-jump');
    lbThumbRamp(i);
    var tx = lbThumbShift();
    lbThumbWinL = w[0]; lbThumbWinR = w[1];
    if (jump) {
      void lbDots.offsetWidth;
      lbDots.classList.remove('is-jump');

      if (!first && lbThumbLast >= 0 && tx !== null) {
        var n = lbPhotos.length;
        var step = ((i - lbThumbLast) % n + n) % n;
        lbThumbEnter(tx, step <= n / 2 ? 1 : -1);
      }
    }
    lbThumbLast = i;
  }

  function lbSyncChrome(at) {
    var n = lbPhotos.length;
    var i = lbWrapIdx(at === undefined ? lbIndex : at);

    lbPrev.disabled = n < 2;
    lbNext.disabled = n < 2;
    lbDotsMark(i);
  }

  function lbWrapIdx(i) {
    var n = lbPhotos.length;
    if (n < 1) return 0;
    return ((i % n) + n) % n;
  }

  function lbShow(i) {

    lbIndex = lbWrapIdx(i);
    lbFill();
  }

  function lbSlotPut(slot, ph) {
    var want = ph ? lbPick(ph) : null;
    if (slot.firstChild === want) return want;
    if (slot.firstChild) slot.removeChild(slot.firstChild);
    if (want) slot.appendChild(want);
    return want;
  }

  function lbW(el) { return el ? el.getBoundingClientRect().width : 0; }

  function lbDims() {
    var n = lbPhotos.length;
    var hasP = n > 1, hasN = n > 1;
    var wc = lbW(lbSlotCur.firstChild), wp = lbW(lbSlotPrev.firstChild), wn = lbW(lbSlotNext.firstChild);
    return {
      c: wc, wp: wp, wn: wn, hasP: hasP, hasN: hasN,
      p: hasP ? (wc + wp) / 2 + LB_GAP : 0,
      n: hasN ? (wc + wn) / 2 + LB_GAP : 0
    };
  }

  function lbRest() {
    var d = lbDims(), k;
    for (k = 0; k < 3; k++) lbFx0(lbSlots[k]);
    lbSlotCur.style.transform = 'translateX(0px)';
    lbSlotPrev.style.transform = 'translateX(' + (-d.p) + 'px)';
    lbSlotNext.style.transform = 'translateX(' + (d.n) + 'px)';
    lbSlotCur.style.opacity = '1';
    lbSlotPrev.style.opacity = '0';
    lbSlotNext.style.opacity = '0';
  }

  function lbShift(v) {
    lbSlotCur.style.transform = 'translateX(' + v + 'px)';
    lbSlotPrev.style.opacity = '0';
    lbSlotNext.style.opacity = '0';
  }

  function lbDragVis(dx) {
    var v = dx * LB_DRAG_DAMP;
    if (v > LB_DRAG_CAP) v = LB_DRAG_CAP;
    if (v < -LB_DRAG_CAP) v = -LB_DRAG_CAP;
    return v;
  }

  function lbFill() {
    var n = lbPhotos.length;
    lbNode = lbSlotPut(lbSlotCur, lbPhotos[lbIndex]);

    lbSlotPut(lbSlotPrev, n > 1 ? lbPhotos[lbWrapIdx(lbIndex - 1)] : null);
    lbSlotPut(lbSlotNext, n > 1 ? lbPhotos[lbWrapIdx(lbIndex + 1)] : null);
    lbRest();
    lbSyncChrome();
    lbSyncCap();
    lbWarmNear(lbIndex);

    for (var s = 0; s < 3; s++) {
      var el = lbSlots[s].firstChild;
      if (el && el.tagName === 'IMG' && !el.naturalWidth && el.decode) {
        el.decode().then(lbRestFix, lbRestFix);
      }
    }
  }
  function lbRestFix() { if (lbPhase === 'idle' && !lbDrag) lbRest(); }

  function lbSettle() {
    if (lbTimer) { clearTimeout(lbTimer); lbTimer = null; }
    lbSeq++;
    /* 2026-11-29 起两段式（出/进）合成了一段**交叉淡化**：过渡期间 `lbSlotCur` 里仍是
       上一张、新的一张在隔壁槽里淡入 ⇒ 中断时必须重建三槽，别只判 `out`。 */
    if (lbPhase !== 'idle') lbFill();
    lbPhase = 'idle';
    lbTo = lbIndex;
    lbDrag = null; lbDragDim = null;
    lbWheel.acc = 0; lbWheel.dir = 0; lbWheel.lock = false;
    if (lbTp) lbTp.reset();
    lb.classList.remove('is-dragging');
    lb.classList.remove('is-switching');
    lbRest();
  }

  function lbGoSlide(target, forceDir) {
    var n = lbPhotos.length;
    if (n < 2 || !lbNode) return;
    if (lbPhase !== 'idle') lbSettle();
    target = lbWrapIdx(target);
    if (target === lbIndex) return;
    var nxt = lbWrapIdx(lbIndex + 1), prv = lbWrapIdx(lbIndex - 1);
    var dir = forceDir ? forceDir
      : (target === nxt ? 1 : (target === prv ? -1 : (target > lbIndex ? 1 : -1)));
    lbTo = target;
    var seq = ++lbJump;
    var ph = lbPhotos[target];
    lbWarmSrc(ph.src);
    /* 排队期间用户又点了几下 ⇒ 只让最新那一次真的落位，旧的 decode 回调直接作废
       （否则几张照片会按 decode 完成的先后顺序依次闪过去）。 */
    var go = function () { if (seq !== lbJump) return; lbSwitchTo(dir, target); };
    var im = lbWarm[ph.src];
    if (im && !im.naturalWidth && im.decode) im.decode().then(go).catch(go);
    else go();
  }

  /* `lbTo` = **用户要的那一张**。换片的最后一步是等 decode（`lbGoSlide`），
     decode 没回来时 `lbIndex` 还没动 —— 连点时若每次都从 `lbIndex` 重算，
     六下箭头会被吞成一张。所以这里以 `lbTo` 为基准往前推一格（`lbSwitchTo` /
     `lbSettle` / `lbMount` 都会把它同步回已提交的那一张）。 */
  function lbGo(dir) {
    if (lbPhotos.length < 2) return;
    if (lbPhase !== 'idle') lbSettle();
    var d = dir > 0 ? 1 : -1;
    var next = lbWrapIdx(lbTo + d);
    lbTo = next;
    lbGoSlide(next, d);
  }

  var lbDrag = null;
  var lbDragDim = null;
  var lbJump = 0;
  var lbClickMute = 0;
  var lbWheel = { acc: 0, dir: 0, lock: false, dim: null };

  function lbCommitDist(step) {
    if (!step) return LB_COMMIT_MAX;
    return Math.max(LB_COMMIT_MIN, Math.min(step * LB_COMMIT_FRAC, LB_COMMIT_MAX));
  }

  /* 换片 = 一次**交叉淡化**（2026-11-29 第三百四十批）。
     退出「先整块淡到全透明、停 30ms、再从全透明淡回来」那套两段式 —— 两段之间那 ~~40ms
     是纯底色，连甩时被看成"闪一下"；现在是：旧图在 `lbSlotCur` 里淡出并退开一点点，
     新图从隔壁那只**本来就装着它**的槽里淡入、滑到正中 ⇒ 屏幕上永远至少有一张不透明的照片，
     没有空档、也没有二次覆盖的闪。
     · 只给 26px 的位移 + 纯透明度，不缩放、不回弹（主人要的「别乱动」）。
     · 隔壁槽的图片是 `lbFill()` 预先摆好的；缩略图/滚动跳到任意一张时现塞进去也一样。
     · 全程 `is-switching` ⇒ 两张图都还能接 pointer-events（点在图上的那一下不许被当成点空白）。 */
  function lbSwitchTo(dir, targetIdx) {
    var n = lbPhotos.length;
    if (n < 2 || !lbNode) return;
    dir = dir > 0 ? 1 : -1;
    var target = (targetIdx === undefined || targetIdx === null) ? lbIndex + dir : targetIdx;
    target = lbWrapIdx(target);
    if (target === lbIndex) return;

    var outMs = lbMs(LB_OUT_MS), inMs = lbMs(LB_IN_MS);
    var nudge = lbIsReduced() ? 0 : LB_NUDGE;
    var inSlot = dir > 0 ? lbSlotNext : lbSlotPrev;
    var outSlot = lbSlotCur;
    var seq = ++lbSeq;

    lbIndex = target;
    lbTo = target;

    lbWarmSrc(lbPhotos[target].src);
    lbSlotPut(inSlot, lbPhotos[target]);

    lbFx0(inSlot);
    inSlot.style.transform = 'translateX(' + (nudge * dir) + 'px)';
    inSlot.style.opacity = '0';
    void inSlot.offsetWidth;

    lb.classList.add('is-switching');

    lbFx(outSlot, outMs, LB_OUT_EASE, outMs, LB_OUT_EASE, 0);
    outSlot.style.transform = 'translateX(' + (-nudge * dir) + 'px)';
    outSlot.style.opacity = '0';

    lbFx(inSlot, inMs, LB_IN_EASE, inMs, LB_IN_EASE, 0);
    inSlot.style.transform = 'translateX(0px)';
    inSlot.style.opacity = '1';

    lbPhase = 'in';
    lbSyncChrome(target);

    lbTimer = setTimeout(function () {
      if (seq !== lbSeq) return;
      lbTimer = null;
      lbPhase = 'idle';
      lb.classList.remove('is-switching');
      lbFill();
    }, Math.max(outMs, inMs) + 16);
  }

  lbStage.addEventListener('pointerdown', function (e) {
    if (!lb.classList.contains('is-open')) return;
    if (e.button) return;
    if (lbPhotos.length < 2) return;

    lbDrag = {
      id: e.pointerId, x0: e.clientX, y0: e.clientY,
      axis: 0, v: 0, raw: 0, moved: false,
      hist: [{ x: e.clientX, t: performance.now() }]
    };
    lbDragDim = lbDims();
  });

  window.addEventListener('pointermove', function (e) {
    if (!lbDrag || e.pointerId !== lbDrag.id) return;
    var dx = e.clientX - lbDrag.x0, dy = e.clientY - lbDrag.y0;
    if (!lbDrag.axis) {
      if (Math.abs(dx) < LB_DRAG_MIN && Math.abs(dy) < LB_DRAG_MIN) return;
      lbDrag.axis = Math.abs(dx) > Math.abs(dy) ? 1 : 2;
      if (lbDrag.axis === 2) { lbDrag = null; return; }

      if (lbPhase !== 'idle') {
        var keepDrag = lbDrag;
        lbSettle();
        lbDrag = keepDrag;
        lbDragDim = lbDims();
      }
      lb.classList.add('is-dragging');
      lbFx0(lbSlotPrev); lbFx0(lbSlotCur); lbFx0(lbSlotNext);
    }
    if (e.cancelable) e.preventDefault();

    lbDrag.raw = dx;
    lbDrag.v = lbDragVis(dx);
    lbDrag.moved = true;
    var now = performance.now();
    lbDrag.hist.push({ x: e.clientX, t: now });
    while (lbDrag.hist.length > 2 && now - lbDrag.hist[0].t > 90) lbDrag.hist.shift();
    lbShift(lbDrag.v);
  }, { passive: false });

  function lbDragEnd(e) {
    if (!lbDrag || (e && e.pointerId !== lbDrag.id)) return;
    var g = lbDrag, dim = lbDragDim;
    lbDrag = null; lbDragDim = null;
    if (!g.axis || !g.moved) return;
    lb.classList.remove('is-dragging');
    lbClickMute = performance.now() + LB_CLICK_MUTE;

    var v = g.raw;
    var a = g.hist[0], b = g.hist[g.hist.length - 1];
    var vel = (b.x - a.x) / Math.max(1, b.t - a.t);
    var dir = 0;
    if (v <= -lbCommitDist(dim.n) || (vel < -LB_FLICK && v < -LB_FLICK_MIN)) dir = 1;
    else if (v >= lbCommitDist(dim.p) || (vel > LB_FLICK && v > LB_FLICK_MIN)) dir = -1;

    if (dir) { lbSwitchTo(dir); return; }

    lbRest();
    lbPhase = 'idle';
    lbTo = lbIndex;
  }
  window.addEventListener('pointerup', lbDragEnd);
  window.addEventListener('pointercancel', lbDragEnd);

  function lbTpNew() {
    var started = false, momentum = false, lastAbs = 0, willEndMs = LB_TP_END_FLOOR;
    var toMerge = [], points = [], vel = [0, 0], accs = [], startPub = false, negZero = false;
    var timer = null, ratioRun = 0;
    var res = { start: false, momentum: false, cancel: false, cliff: false };

    function reset() {
      if (timer) { clearTimeout(timer); timer = null; }
      started = false; momentum = false; lastAbs = 0; willEndMs = LB_TP_END_FLOOR;
      toMerge = []; points = []; vel = [0, 0]; accs = []; startPub = false; negZero = false;
      ratioRun = 0;
    }
    function start() { reset(); started = true; }
    function end() { started = false; momentum = false; }
    function arm() { if (timer) clearTimeout(timer); timer = setTimeout(end, willEndMs); }
    function rateInRange(f) { return f === 0 ? true : (f >= LB_TP_ACC_MIN && f <= LB_TP_ACC_MAX); }

    function detect() {
      if (accs.length < LB_TP_ANALYZE) return;
      if (negZero) {
        negZero = false;
        if (Math.abs(vel[0]) >= 0.2 || Math.abs(vel[1]) >= 0.2) momentum = true;
      }
      var recent = accs.slice(-LB_TP_ANALYZE), ok = true, i, k;
      for (i = 0; i < recent.length && ok; i++) {
        for (k = 0; k < recent[i].length; k++) if (!rateInRange(recent[i][k])) { ok = false; break; }
      }
      if (ok) momentum = true;
      accs = recent;
    }
    function setWillEnd(dt) {
      var nt = Math.ceil(dt / 10) * 10 * 1.2;
      if (!momentum) nt = Math.max(100, nt * 2);
      willEndMs = Math.min(1000, Math.round(Math.max(nt, LB_TP_END_FLOOR)));
    }

    function merge() {
      if (toMerge.length === LB_TP_MERGE) {
        var d = [0, 0], t = 0, j;
        for (j = 0; j < toMerge.length; j++) { d[0] += toMerge[j][0]; d[1] += toMerge[j][1]; t += toMerge[j][2]; }
        t /= LB_TP_MERGE;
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
        else if (momentum && dmax > Math.max(LB_TP_CANCEL_MIN, lastAbs * LB_TP_CANCEL_JUMP)) {
          end(); res.cancel = true; start(); res.start = true;
        }
        if (dmax === 0 && typeof Object.is === 'function' && Object.is(dx, -0)) {
          negZero = true;
          res.momentum = momentum;
          return res;
        }

        if (lastAbs > 0) {
          var r = dmax / lastAbs;
          if (r <= LB_TP_CLIFF && ratioRun >= LB_TP_SMOOTH) { ratioRun = 0; res.cliff = true; }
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
  var lbTp = lbTpNew();

  /* 左右两块**看不见的感应带**（2026-11-29 第三百四十批）。
     以前判的是"指针离箭头自己的矩形 96px 以内" —— 箭头藏在视口最边上、还垂直居中，
     于是"左边这一片"其实是一条很窄的竖带，鼠标从照片上滑过去经常整个错过它。
     现在改成按**舞台的左右边缘**分带：宽度 clamp(88, 舞台宽 14%, 220)，
     纵向只认舞台那一段（预览带与标题区不算）。感应带是纯几何判定，
     没有任何透明浮层压在画面上 ⇒ 点空白关箱那一下一点都不受影响。
     `n < 2` 时不判（单张照片没有上一张/下一张，箭头也不在）。 */
  var LB_NEAR_MIN = 88;
  var LB_NEAR_FRAC = 0.14;
  var LB_NEAR_MAX = 220;
  var lbNearRaf = 0, lbNearPt = null, lbNearState = 0;
  function lbNearApply() {
    lbNearRaf = 0;
    var p = lbNearPt;
    if (!p) return;
    var near = 0;
    if (lbPhotos.length > 1) {
      var r = lbStage.getBoundingClientRect();
      if (p.y >= r.top && p.y <= r.bottom && r.width > 0) {
        var zone = Math.min(LB_NEAR_MAX, Math.max(LB_NEAR_MIN, r.width * LB_NEAR_FRAC));
        if (p.x <= r.left + zone) near = 1;
        else if (p.x >= r.right - zone) near = 2;
      }
    }
    if (near === lbNearState) return;
    lbNearState = near;
    if (lbPrev) lbPrev.classList.toggle('is-near', near === 1);
    if (lbNext) lbNext.classList.toggle('is-near', near === 2);
  }
  window.addEventListener('pointermove', function (e) {
    if (!lb.classList.contains('is-open')) return;
    if (e.pointerType === 'touch') return;
    lbNearPt = { x: e.clientX, y: e.clientY };
    if (!lbNearRaf) lbNearRaf = requestAnimationFrame(lbNearApply);
  });

  function lbNearReset() {
    lbNearState = 0; lbNearPt = null;
    if (lbPrev) lbPrev.classList.remove('is-near');
    if (lbNext) lbNext.classList.remove('is-near');
  }

  window.addEventListener('wheel', function (e) {
    if (!lb.classList.contains('is-open')) return;

    if (e.ctrlKey) return;
    var dx = e.deltaX, dy = e.deltaY;

    var vert = Math.abs(dy) > Math.abs(dx);
    var ax = vert ? dy : dx;
    if (!ax) return;
    e.preventDefault();
    var now = (typeof e.timeStamp === 'number' && e.timeStamp > 0) ? e.timeStamp : performance.now();
    var st = vert ? lbTp.feed(dy, dx, now) : lbTp.feed(dx, dy, now);

    var notch = !st.momentum && Math.abs(ax) >= LB_NOTCH_MIN &&
                (now - lbLastWheelT) >= LB_NOTCH_GAP;
    lbLastWheelT = now;
    if (notch) { lbWheel.lock = false; lbWheel.acc = 0; }
    var unlocked = st.start || st.cancel || st.cliff;
    if (st.momentum && !unlocked) { lbWheel.acc = 0; return; }
    if (unlocked) {
      lbWheel.acc = 0; lbWheel.lock = false;

      lbWheel.dim = lbDims();
    }
    if (!lbWheel.dim) lbWheel.dim = lbDims();
    if (lbWheel.lock) return;

    lbWheel.acc += ax;
    if (Math.abs(lbWheel.acc) < LB_WHEEL_MIN) return;
    var dir = lbWheel.acc > 0 ? 1 : -1;

    if (!lbWheel.dim.hasN && !lbWheel.dim.hasP) { lbWheel.acc = 0; return; }
    lbWheel.dir = dir;
    lbWheel.lock = true;
    lbSwitchTo(dir);
  }, { passive: false });

  function lbMount(list, idx) {
    lbSettle();
    for (var s = 0; s < 3; s++) {
      if (lbSlots[s].firstChild) lbSlots[s].removeChild(lbSlots[s].firstChild);
    }
    lbNode = null;
    lbPhotos = list;
    idx = idx < 0 ? 0 : (idx > list.length - 1 ? list.length - 1 : idx);
    lbIndex = idx;
    lbTo = idx;

    lbDots.innerHTML = '';
    lbThumbTrack = null;
    lbThumbK = 0;
    lbThumbWinL = lbThumbWinR = -1;
    lbThumbLast = -1;
    lbDots.hidden = list.length <= 1;

    lbDots.classList.remove('is-window');
    lb.classList.toggle('is-single', list.length < 2);
    lb.classList.toggle('has-thumbs', !lbDots.hidden);
    lbDots.classList.toggle('is-thumbs', !lbDots.hidden);
    if (!lbDots.hidden) {
      var track = document.createElement('div');
      track.className = 'dy-lb-thumb-track';
      lbDots.appendChild(track);
      lbThumbTrack = track;
      lbThumbK = lbThumbFit(list.length);
      lbDots.classList.toggle('is-window', list.length > lbThumbK);
      for (var i = 0; i < list.length; i++) {
        var ph = list[i] || {};
        var d = document.createElement('button');
        d.type = 'button';
        d.className = 'dy-lb-thumb' + (i === idx ? ' is-on' : '');
        d.dataset.i = String(i);
        d.setAttribute('aria-label', document.documentElement.lang === 'en' ? 'Photo ' + (i + 1) : '第 ' + (i + 1) + ' 张');
        if (ph.thumb || ph.src) {
          var im = document.createElement('img');
          im.src = ph.thumb || ph.src;
          im.alt = '';
          im.loading = 'lazy';
          im.decoding = 'async';
          im.draggable = false;
          d.appendChild(im);
        } else {

          var sp = document.createElement('span');
          sp.className = 'dy-lb-thumb-emoji';
          sp.textContent = ph.emoji || '\u{1F5BC}';
          d.appendChild(sp);
        }
        track.appendChild(d);
      }
      lbThumbGap(idx);
      lbThumbRamp(idx);
      lbThumbShift();
    }

    lbCapRows = list.some(function (p) { return !!(p && (p.cap || p.meta)); });
    if (lbCap) lbCap.hidden = !lbCapRows;
    lbShow(idx);

    var rest = list.slice(Math.max(0, idx - 1), Math.min(list.length, idx + 2));
    setTimeout(function () { for (var k = 0; k < rest.length; k++) lbWarmSrc(rest[k].src); }, 400);

  }

  function open(list, idx) {
    if (!list || !list.length) return;
    idx = idx < 0 ? 0 : (idx > list.length - 1 ? list.length - 1 : idx);
    lbLastFocus = document.activeElement;
    lbMount(list, idx);
    lb.classList.add('is-open');
    lb.inert = false;
    lb.setAttribute('aria-hidden', 'false');
    /* 焦点落在对话框本体（HTML 上有 tabindex="-1"）。以前落在 × 上 —— × 撤了，
       键盘仍能 Tab 到左右箭头、Esc 关箱、←/→ 翻页。 */
    lb.focus({ preventScroll: true });
    background = Array.from(document.body.children).filter(function (el) {
      return el !== lb && !el.inert && !['SCRIPT', 'STYLE', 'LINK'].includes(el.tagName);
    });
    background.forEach(function (el) { el.inert = true; });

    document.body.classList.add('dy-lb-open');
    lbNearReset();

    document.documentElement.style.overscrollBehaviorX = 'none';
  }

  function lbRestoreFocus() {
    var t = lbLastFocus;
    lbLastFocus = null;
    if (t && document.contains(t) && t.focus) t.focus({ preventScroll: true });
  }

  function closeLb() {

    if (lbImmersive) lbSetImmersive(false);
    lbLockLandscape(false);
    lbExitFullscreen();
    lb.classList.remove('is-open');
    background.forEach(function (el) { el.inert = false; });
    background = [];
    lbRestoreFocus();
    lb.inert = true;
    lb.setAttribute('aria-hidden', 'true');
    lbSettle();
    document.body.classList.remove('dy-lb-open');
    lbNearReset();
    document.documentElement.style.overscrollBehaviorX = '';
  }

  document.addEventListener('click', function (e) {
    if (!lb.classList.contains('is-open')) return;

    if (!lb.contains(e.target)) return;
    if (performance.now() < lbClickMute) return;

    if (e.target.closest && (e.target.closest('.dy-lb-btn') ||
                             e.target.closest('.dy-lb-dots') ||
                             e.target.closest('.dy-lb-thumb') ||
                             e.target.closest('.dy-lb-stage img') ||
                             e.target.closest('.dy-lb-emoji'))) return;
    closeLb();
  });

  document.addEventListener('keydown', function (e) {
    if (!lb.classList.contains('is-open')) return;
    if (e.key === 'Escape') closeLb();
    else if (e.key === 'ArrowLeft') { e.preventDefault(); lbGo(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); lbGo(1); }
  });

  lbPrev.addEventListener('click', function (e) { e.stopPropagation(); lbGo(-1); });
  lbNext.addEventListener('click', function (e) { e.stopPropagation(); lbGo(1); });

  var lbImmersive = false;

  var lbTouchMQ = window.matchMedia ? window.matchMedia('(hover: none) and (pointer: coarse)') : null;
  function lbIsTouch() { return !!(lbTouchMQ && lbTouchMQ.matches); }

  function lbFullscreen() {
    var el = document.documentElement;
    if (el.requestFullscreen) return el.requestFullscreen();
    if (el.webkitRequestFullscreen) { el.webkitRequestFullscreen(); return Promise.resolve(); }
    return Promise.reject(new Error('no fullscreen api'));
  }
  function lbExitFullscreen() {
    if (!document.fullscreenElement && !document.webkitFullscreenElement) return;
    if (document.exitFullscreen) {
      var p = document.exitFullscreen();
      if (p && p.catch) p.catch(function () {});
    } else if (document.webkitExitFullscreen) {
      try { document.webkitExitFullscreen(); } catch (err) {}
    }
  }
  function lbLockLandscape(on) {
    if (!screen.orientation || typeof screen.orientation.lock !== 'function') return;
    try {
      if (on) {
        var p = screen.orientation.lock('landscape');
        if (p && p.catch) p.catch(function () {});
      } else if (screen.orientation.unlock) {
        screen.orientation.unlock();
      }
    } catch (err) {}
  }

  function lbSetImmersive(on) {
    lbImmersive = !!on;
    lb.classList.toggle('is-immersive', lbImmersive);

    if (lbRotate) {
      lbRotate.setAttribute('aria-pressed', lbImmersive ? 'true' : 'false');
      lbRotate.setAttribute('aria-label', siteLanguage.translate(lbImmersive ? '退出横屏观看' : '横屏观看'));
      lbRotate.classList.toggle('is-on', lbImmersive);
    }

    requestAnimationFrame(function () { lbRestFix(); });
  }

  function lbToggleRotate() {
    if (lbImmersive) {
      lbSetImmersive(false);
      lbLockLandscape(false);
      lbExitFullscreen();
      return;
    }
    lbSetImmersive(true);
    lbFullscreen()
      .then(function () { lbLockLandscape(true); })
      .catch(function () {});
  }

  if (lbRotate) {
    lbRotate.addEventListener('click', function (e) {
      e.stopPropagation();
      lbToggleRotate();
    });
  }

  lbStage.addEventListener('click', function (e) {
    if (!lb.classList.contains('is-open')) return;
    if (performance.now() < lbClickMute) return;
    if (!e.target.closest || !e.target.closest('.dy-lb-stage img')) return;
    if (!lbIsTouch()) return;
    lbToggleRotate();
  });

  ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (ev) {
    document.addEventListener(ev, function () {
      if (!document.fullscreenElement && !document.webkitFullscreenElement && lbImmersive) {
        lbSetImmersive(false);
      }
    });
  });

  window.addEventListener('resize', function () {
    if (!lb.classList.contains('is-open')) return;

    lbMeasureCap();
    lbRestFix();

    if (lbThumbTrack) {
      lbThumbK = lbThumbFit(lbPhotos.length);
      lbDots.classList.toggle('is-window', lbPhotos.length > lbThumbK);
      lbThumbGap(lbIndex);
      lbThumbRamp(lbIndex);
      lbThumbShift();
    }
  });

  lbDots.addEventListener('click', function (e) {
    var d = e.target.closest ? e.target.closest('.dy-lb-thumb') : null;
    if (!d) return;
    e.stopPropagation();
    var i = parseInt(d.dataset.i, 10);
    if (isNaN(i) || i === lbIndex) return;
    lbGoSlide(i);
  });

  window.RMLightbox = {
    open: open,
    close: closeLb,
    isOpen: function () { return lb.classList.contains('is-open'); },
    mount: lbMount
  };
})();
