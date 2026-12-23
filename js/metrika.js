/* Яндекс Метрика + цели. Номер счётчика — в админке: Настройки → «Яндекс Метрика» (CONTACTS.metrika).
   Цели (создайте в Метрике: Настройки → Цели → «JavaScript-событие» с такими идентификаторами):
   lead — отправлена заявка с формы;      phone — клик по телефону;      email — клик по почте;
   telegram / max — клик по мессенджеру;  avito — переход на Авито;      pdf — скачан PDF-каталог;
   product_view — открыта карточка товара; product_request — «Запросить цену» / «Заказать» в карточке;
   fab_open — открыто меню «Подобрать решение». */
(function () {
  'use strict';
  var ID = Number(String((window.CONTACTS || {}).metrika || '').replace(/\D/g, ''));
  if (!ID || /[?&]edit=1/.test(location.search)) return;

  (function (m, e, t, r, i, k, a) {
    m[i] = m[i] || function () { (m[i].a = m[i].a || []).push(arguments); };
    m[i].l = 1 * new Date();
    for (var j = 0; j < document.scripts.length; j++) { if (document.scripts[j].src === r) return; }
    k = e.createElement(t); a = e.getElementsByTagName(t)[0]; k.async = 1; k.src = r; a.parentNode.insertBefore(k, a);
  })(window, document, 'script', 'https://mc.yandex.ru/metrika/tag.js?id=' + ID, 'ym');
  window.ym(ID, 'init', { ssr: true, webvisor: true, clickmap: true, trackLinks: true, accurateTrackBounce: true, ecommerce: 'dataLayer' });

  var goal = function (name) { try { window.ym(ID, 'reachGoal', name); } catch (e) { /* без Метрики */ } };
  window.dcGoal = goal;

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a, button');
    if (!a) return;
    var h = (a.getAttribute('href') || '').toLowerCase();
    if (h.indexOf('tel:') === 0) goal('phone');
    else if (h.indexOf('mailto:') === 0) goal('email');
    else if (h.indexOf('t.me/') > -1) goal('telegram');
    else if (h.indexOf('max.ru/') > -1) goal('max');
    else if (h.indexOf('avito.ru') > -1) goal('avito');
    else if (/\.pdf($|\?)/.test(h)) goal('pdf');
    if (a.matches('[data-open]')) goal('product_view');
    if (a.closest('.pmodal__actions') && h.indexOf('#contact') > -1) goal('product_request');
    if (a.matches('.fab__btn') && a.getAttribute('aria-expanded') !== 'true') goal('fab_open');
  }, true);

  // заявка: цель только после успешной отправки (появилось «Спасибо!»)
  document.addEventListener('submit', function (e) {
    var f = e.target; if (!f.classList || !f.classList.contains('form')) return;
    setTimeout(function () { var ok = f.querySelector('.form__ok'); if (ok && !ok.hidden) goal('lead'); }, 50);
  });
})();
