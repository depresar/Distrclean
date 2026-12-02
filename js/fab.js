/* Дистрклин — плавающая кнопка «Подобрать решение» и контакты.
   ⚙️ Все контакты сайта меняются здесь, в одном месте: */
window.CONTACTS = {
  phone: '+79251733345',                    // телефон для звонка
  telegram: 'https://t.me/+79251733345',    // Telegram (сейчас — чат по номеру телефона)
  max: 'https://max.ru/join/6GpnnR9eTiUBH7mHo5LJrflM82vClnwvkssFDJnFTH0' // MAX
};
(function () {
  'use strict';
  var C = window.CONTACTS;
  // Проставляем ссылки во все кнопки соцсетей на странице (шапка, подвал, плавающая кнопка)
  document.querySelectorAll('.icon-btn--tg, [data-contact="tg"]').forEach(function (a) { a.href = C.telegram; a.target = '_blank'; a.rel = 'noopener'; });
  document.querySelectorAll('.icon-btn--max, [data-contact="max"]').forEach(function (a) {
    if (C.max) { a.href = C.max; a.target = '_blank'; a.rel = 'noopener'; }
    else if (a.dataset.contact === 'max') { a.parentElement.hidden = true; }
  });
  document.querySelectorAll('[data-contact="phone"]').forEach(function (a) { a.href = 'tel:' + C.phone; });

  var fab = document.querySelector('.fab');
  if (!fab) return;
  var btn = fab.querySelector('.fab__btn');
  var menu = fab.querySelector('.fab__menu');
  var setOpen = function (o) {
    fab.classList.toggle('is-open', o);
    btn.setAttribute('aria-expanded', String(o));
    menu.hidden = !o;
  };
  btn.addEventListener('click', function () { setOpen(menu.hidden); });
  menu.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('click', function (e) { if (!fab.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { setOpen(false); btn.focus(); } });

  // На главной показываем кнопку, когда пролистали обложку (там уже есть такая же кнопка)
  var hero = document.querySelector('.hero');
  var update = function () {
    var show = !hero || window.scrollY > hero.offsetHeight * 0.6;
    fab.classList.toggle('is-visible', show);
    if (!show) setOpen(false);
  };
  window.addEventListener('scroll', update, { passive: true });
  update();
})();

/* ---------- Кнопка «Наверх» с кольцом прогресса прокрутки ---------- */
(function () {
  'use strict';
  var R = 22, LEN = 2 * Math.PI * R;
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'totop';
  btn.setAttribute('aria-label', 'Наверх');
  btn.innerHTML =
    '<svg class="totop__ring" viewBox="0 0 52 52" aria-hidden="true">' +
      '<circle cx="26" cy="26" r="' + R + '" class="totop__track"/>' +
      '<circle cx="26" cy="26" r="' + R + '" class="totop__bar" stroke-dasharray="' + LEN + '" stroke-dashoffset="' + LEN + '"/>' +
    '</svg>' +
    '<svg class="totop__arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m0 0-6 6m6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var fab = document.querySelector('.fab');
  (fab ? fab.parentNode : document.body).insertBefore(btn, fab ? fab.nextSibling : null);
  var bar = btn.querySelector('.totop__bar');
  var ticking = false;

  function update() {
    ticking = false;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var k = max > 0 ? Math.min(window.scrollY / max, 1) : 0;
    bar.style.strokeDashoffset = String(LEN * (1 - k));
    btn.classList.toggle('is-visible', window.scrollY > 400);
    btn.classList.toggle('is-shifted', !!(fab && fab.classList.contains('is-visible')));
    btn.classList.toggle('is-hidden', !!(fab && fab.classList.contains('is-open')));
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  document.addEventListener('click', function () { setTimeout(onScroll, 0); });
  btn.addEventListener('click', function () {
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  });
  update();
})();
