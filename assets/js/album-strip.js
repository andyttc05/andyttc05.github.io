(function () {
  'use strict';

  function rows2layout(items, avail, gap, target) {
    var minH = Math.max(96, target * 0.62);
    var maxH = target * 1.8;
    var ar = function (it) { return it.w / it.h || 1; };
    var clamp = function (h) { return Math.max(minH, Math.min(maxH, h)); };
    var N = items.length;
    if (!N) return [];

    var pre = [0], i, j;
    for (i = 0; i < N; i++) pre.push(pre[i] + ar(items[i]));

    var cost = function (a, b, isLast) {
      var n = b - a, sum = pre[b] - pre[a];

      if (n === 1 && ar(items[a]) * minH > avail) {
        var hp = avail / ar(items[a]);
        return { h: Math.round(hp), nat: hp, fit: hp, fill: 1,
                 c: Math.pow((hp - target) / target, 2) * 10000 };
      }
      var nat = (avail - gap * (n - 1)) / sum;
      var fit = clamp(nat);
      if (isLast) fit = Math.min(fit, target);
      var fill = (fit * sum + gap * (n - 1)) / avail;
      var c = Math.pow((fit - target) / target, 2) * 10000 + 900 * Math.abs(1 - fill);
      if (n === 1 && N > 1) c += 12000;
      return { h: Math.round(fit), nat: nat, fit: fit, fill: fill, c: c };
    };

    var INF = Infinity, best = [], from = [], meta = [];
    for (i = 0; i <= N; i++) { best.push(INF); from.push(-1); meta.push(null); }
    best[0] = 0;
    for (j = 1; j <= N; j++) {
      for (i = j - 1; i >= 0; i--) {
        if (best[i] === INF) continue;
        var n = j - i, r = cost(i, j, j === N);

        if (!(n === 1 && ar(items[i]) * minH > avail) && r.nat < minH) break;
        var tot = best[i] + r.c;
        if (tot < best[j]) { best[j] = tot; from[j] = i; meta[j] = r; }
      }
    }

    var rows = [];
    j = N;
    while (j > 0) {
      i = from[j];
      rows.push({ items: items.slice(i, j), height: meta[j].h, fit: meta[j].fit });
      j = i;
    }
    return rows.reverse();
  }

  function targetFor(avail) {
    return avail < 620 ? 168 : avail < 1000 ? 224 : 262;
  }

  function readGap(strip) {
    var probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;' +
                          'width:var(--strip-gap);height:0';
    strip.appendChild(probe);
    var g = parseFloat(getComputedStyle(probe).width);
    strip.removeChild(probe);
    return g > 0 ? g : 8;
  }

  function paint(strip) {
    if (!strip) return;
    var shots = strip.querySelectorAll('.album-shot');
    if (!shots.length) return;
    var avail = strip.clientWidth;
    if (!avail) return;
    var gap = readGap(strip);
    var rows = rows2layout(toItems(shots), avail, gap, targetFor(avail));

    var frag = document.createDocumentFragment();
    for (var r = 0; r < rows.length; r++) {
      var rowEl = document.createElement('div');
      rowEl.className = 'album-strip-row';
      var row = rows[r];
      for (var k = 0; k < row.items.length; k++) {
        var it = row.items[k];
        it.el.style.height = row.height + 'px';

        it.el.style.width = Math.floor((row.fit != null ? row.fit : row.height) * (it.w / it.h)) + 'px';
        rowEl.appendChild(it.el);
      }
      frag.appendChild(rowEl);
    }

    strip.textContent = '';
    strip.appendChild(frag);
  }

  function toItems(shots) {
    var items = [];
    for (var i = 0; i < shots.length; i++) {
      var ar = parseFloat(shots[i].style.getPropertyValue('--ar')) || 1.5;
      items.push({ el: shots[i], w: ar, h: 1 });
    }
    return items;
  }

  window.RMAlbumStrip = { paint: paint, layout: rows2layout, targetFor: targetFor, gap: readGap };
})();
