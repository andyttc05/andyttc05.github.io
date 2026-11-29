(function () {
  'use strict';

  var BROKEN_RETRY_MS = 1200;

  var BROKEN_OUTAGE_AT = 3;
  var failStreak = 0;
  var fadedOnce = Object.create(null);

  function brokenMark(img, on) {
    img.classList[on ? 'add' : 'remove']('is-broken');
    var box = img.parentNode;
    if (box && box.classList) box.classList[on ? 'add' : 'remove']('is-broken');

    var stage = img.closest ? img.closest('.album-tile-cover') : null;
    if (stage && stage.classList) {
      var noBox = !box || (window.getComputedStyle && getComputedStyle(box).display === 'contents');
      stage.classList[on && noBox ? 'add' : 'remove']('is-broken');
    }
  }

  function fadeIn(img) {
    var key = img.getAttribute('src');
    if (key && fadedOnce[key]) return;
    if (key) fadedOnce[key] = 1;
    img.classList.add('is-pending');
    var done = function () {
      failStreak = 0;
      brokenMark(img, false);
      img.classList.remove('is-pending');
      img.classList.add('is-loaded');
    };
    var failed = function () {
      failStreak += 1;
      if (!img.dataset.retried && failStreak < BROKEN_OUTAGE_AT) {
        img.dataset.retried = '1';
        setTimeout(function () {

          img.src = img.src + (img.src.indexOf('?') < 0 ? '?' : '&') + 'r=' + Date.now();
        }, BROKEN_RETRY_MS);
        return;
      }
      img.classList.remove('is-pending');
      brokenMark(img, true);
    };

    if (img.complete) {
      if (img.getAttribute('src') && !img.naturalWidth) failed(); else done();
      return;
    }
    img.addEventListener('load', done);
    img.addEventListener('error', failed);
  }

  function hydrate(root) {
    var imgs = (root || document).querySelectorAll('.album-tile-cover img, .album-shot img');
    for (var i = 0; i < imgs.length; i++) {
      if (!imgs[i].getAttribute('src')) continue;
      fadeIn(imgs[i]);
    }
  }

  window.RMPlate = { hydrate: hydrate, fadeIn: fadeIn };
})();
