/* Дистрклин — ненавязчивый снег поверх сайта.
   Включается/выключается в админке: Настройки → «Снег на сайте» (CONTACTS.snow в js/data/contacts.js).
   Не мешает кликам, на телефоне снежинок меньше, отключается при «уменьшить движение» и в редакторе админки. */
(function () {
  'use strict';
  var C = window.CONTACTS || {};
  if (C.snow === false) return;
  if (/[?&]edit=1/.test(location.search)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var cv = document.createElement('canvas');
  cv.className = 'snow';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  var ctx = cv.getContext('2d');
  var W = 0, H = 0, dpr = 1, flakes = [], raf = 0, last = 0, wind = 0, windT = 0;
  // Пушистая снежинка: мягкая светло-голубая точка — видна и на тёмной обложке, и на белых блоках
  var sprite = document.createElement('canvas'); sprite.width = sprite.height = 32;
  (function () {
    var g = sprite.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(232,243,255,1)');
    gr.addColorStop(0.45, 'rgba(196,222,247,.85)');
    gr.addColorStop(1, 'rgba(160,200,240,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  })();

  function count() { return W < 760 ? 26 : Math.min(70, Math.round(W / 22)); }
  function flake(top) {
    var r = Math.random();
    return {
      x: Math.random() * W,
      y: top ? -10 - Math.random() * H * 0.3 : Math.random() * H,
      s: 1.4 + r * r * 3.2,              // размер: в основном мелкие, редкие крупные
      v: 18 + Math.random() * 32,        // скорость падения, px/сек
      a: Math.random() * Math.PI * 2,    // фаза покачивания
      w: 0.4 + Math.random() * 0.9,      // частота покачивания
      o: 0.45 + Math.random() * 0.45     // прозрачность
    };
  }
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = count();
    while (flakes.length < n) flakes.push(flake(false));
    flakes.length = n;
  }
  function draw(t) {
    var dt = Math.min((t - (last || t)) / 1000, 0.05); last = t;
    windT += dt; wind = Math.sin(windT * 0.15) * 12;   // лёгкий ветер туда-сюда
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.a += f.w * dt;
      f.y += f.v * dt;
      f.x += (Math.sin(f.a) * 14 + wind) * dt;
      if (f.y > H + 10) { flakes[i] = flake(true); continue; }
      if (f.x > W + 10) f.x = -10; else if (f.x < -10) f.x = W + 10;
      var d = f.s * 2.6;
      ctx.globalAlpha = f.o;
      ctx.drawImage(sprite, f.x - d / 2, f.y - d / 2, d, d);
    }
    raf = requestAnimationFrame(draw);
  }
  function start() { if (!raf) { last = 0; raf = requestAnimationFrame(draw); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
  start();
})();
