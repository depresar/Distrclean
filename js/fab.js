/* Дистрклин — плавающая кнопка «Подобрать решение» и контакты.
   ⚙️ Все контакты сайта меняются здесь, в одном месте: */
window.CONTACTS = {
  phone: '+79251733345',                    // телефон для звонка
  telegram: 'https://t.me/+79251733345',    // Telegram (сейчас — чат по номеру телефона)
  max: ''                                   // MAX: вставьте ссылку на профиль/канал, например https://max.ru/...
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
