/* Дистрклин — блок «Новости» на главной.
   Чтобы добавить новость: допишите объект в начало массива NEWS.
   video — путь к видео (необязательно), poster — картинка-обложка,
   text — абзацы через пустую строку. На главной показываются 3 последние. */
// Данные новостей — в js/data/news.js (правятся в админке)
window.NEWS = window.NEWS || [];

(function () {
  'use strict';
  var grid = document.querySelector('[data-news]');
  if (!grid) return;
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var play = '<span class="ncard__play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor"/></svg></span>';

  grid.innerHTML = window.NEWS.slice(0, 3).map(function (n) {
    return '<article class="ncard">' +
      '<button type="button" class="ncard__link" data-news-open="' + n.id + '" aria-label="Читать полностью: ' + esc(n.title) + '"></button>' +
      '<div class="ncard__media"><img src="' + n.poster + '" alt="" loading="lazy">' + (n.video ? play : '') + '<span class="ncard__tag">' + esc(n.tag) + '</span></div>' +
      '<div class="ncard__body"><h3 class="ncard__title">' + esc(n.title) + '</h3>' +
      '<p class="ncard__text">' + esc(n.text[0]) + '</p>' +
      '<span class="ncard__more">Читать полностью<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m0 0-5-5m5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span></div>' +
    '</article>';
  }).join('');

  // Окно с полной новостью
  var modal = document.querySelector('.nmodal');
  var body = modal.querySelector('.nmodal__body');
  var last = null;
  function open(id) {
    var n = window.NEWS.filter(function (x) { return x.id === id; })[0]; if (!n) return;
    last = document.activeElement;
    var max = (window.CONTACTS && window.CONTACTS.max) || '#';
    body.innerHTML =
      (n.video ? '<div class="nmodal__media"><video src="' + n.video + '" poster="' + n.poster + '" controls playsinline autoplay></video></div>'
               : '<div class="nmodal__media nmodal__media--photo"><img src="' + n.poster + '" alt=""></div>') +
      '<div class="nmodal__info"><span class="ncard__tag ncard__tag--inline">' + esc(n.tag) + '</span>' +
      '<h2 class="nmodal__title" id="nmodal-title">' + esc(n.title) + '</h2>' +
      n.text.map(function (p, i) {
        var html = '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>';
        if (n.compare && i === (n.compareAfter || 0)) {
          html += '<div class="ncompare">' +
            '<figure><img src="' + n.compare[0] + '" alt="До обработки" loading="lazy"><figcaption>До</figcaption></figure>' +
            '<figure><img src="' + n.compare[1] + '" alt="После обработки" loading="lazy"><figcaption class="is-after">После</figcaption></figure>' +
          '</div>';
        }
        return html;
      }).join('') +
      '<a class="btn btn--max" href="' + max + '" target="_blank" rel="noopener">Больше новостей в MAX</a></div>';
    modal.hidden = false;
    document.documentElement.classList.add('modal-open');
    modal.querySelector('.nmodal__close').focus();
  }
  function close() {
    var v = body.querySelector('video'); if (v) v.pause();
    body.innerHTML = '';
    modal.hidden = true;
    document.documentElement.classList.remove('modal-open');
    if (last) last.focus();
  }
  grid.addEventListener('click', function (e) { var b = e.target.closest('[data-news-open]'); if (b) open(b.dataset.newsOpen); });
  modal.addEventListener('click', function (e) { if (e.target === modal || e.target.closest('.nmodal__close')) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) close(); });

  // Кнопка «Все новости в MAX» в заголовке блока
  document.querySelectorAll('[data-contact="max-news"]').forEach(function (a) {
    if (window.CONTACTS && window.CONTACTS.max) a.href = window.CONTACTS.max;
  });
})();
